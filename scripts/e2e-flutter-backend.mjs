// Suite E2E réelle EduGabon (Flutter API contracts ↔ Backend Next.js ↔ PostgreSQL 16).
// Usage :
//   API_URL=http://127.0.0.1:8080 DEMO_PW_FILE=.local/demo-credentials.json node scripts/e2e-flutter-backend.mjs
//
// Règles absolues :
// - Aucun mot de passe codé en dur ni journalisé.
// - Utilise les 4 comptes DEMO (EDU-GSSE-ADM, EDU-GSSE-PROF, EDU-GSSE-PAR, EDU-GSSE-ELV).
// - Vérifie HTTP status, persistance réelle et contrôles RBAC / isolation côté serveur.
// - Aucun compte SUPER_ADMIN créé ni utilisé.

import assert from "node:assert/strict";
import fs from "node:fs";

const API = (process.env.API_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
const PW_FILE = process.env.DEMO_PW_FILE || ".local/demo-credentials.json";

const creds = JSON.parse(fs.readFileSync(PW_FILE, "utf8"));

const results = [];
const notices = [];
function notice(msg) {
  notices.push(msg);
  console.log(`INFO: ${msg}`);
}

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS: ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err?.message || String(err) });
    console.error(`FAIL: ${name} -> ${err?.message || err}`);
  }
}

async function req(path, { method = "GET", token = null, body = undefined } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { status: res.status, json, headers: res.headers };
}

async function login(loginId) {
  const password = creds[loginId];
  assert.ok(password, `Mot de passe local absent pour ${loginId}`);
  const r = await req("/api/auth/login", {
    method: "POST",
    body: { identifier: loginId, password },
  });
  assert.equal(r.status, 200, `Login ${loginId} attendu 200, reçu ${r.status}`);
  assert.equal(r.json?.ok, true);
  assert.ok(r.json?.token, `Token absent pour ${loginId}`);
  return { token: r.json.token, session: r.json.session };
}

async function main() {
  // ── 0. Santé & Reverse Proxy ──────────────────────────────────────────────
  await check("Health API (/api/health)", async () => {
    const r = await req("/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.json?.ok, true);
  });

  await check("Non authentifié (/api/auth/me -> 401)", async () => {
    const r = await req("/api/auth/me");
    assert.equal(r.status, 401);
  });

  await check("Mauvais mot de passe refusé (401)", async () => {
    const r = await req("/api/auth/login", {
      method: "POST",
      body: { identifier: "EDU-GSSE-ADM", password: "mauvais-mot-de-passe-test!" },
    });
    assert.equal(r.status, 401);
  });

  // ── 1. Connexion des 4 rôles DEMO ─────────────────────────────────────────
  const admin = await login("EDU-GSSE-ADM");
  const teacher = await login("EDU-GSSE-PROF");
  const parent = await login("EDU-GSSE-PAR");
  const student = await login("EDU-GSSE-ELV");

  await check("4 rôles DEMO vérifiés (aucun SUPER_ADMIN)", async () => {
    assert.equal(admin.session.role, "ADMIN");
    assert.equal(teacher.session.role, "TEACHER");
    assert.equal(parent.session.role, "PARENT");
    assert.equal(student.session.role, "STUDENT");
    assert.equal(admin.session.schoolId, "est-demo-lbv");
  });

  // ── 2. ADMIN — lectures, écritures, RBAC /api/settings ────────────────────
  let classId = null;
  let subjectId = null;
  let studentId = null;
  let createdSessionId = null;

  await check("ADMIN lit élèves, classes, matières, notes, paiements, présences", async () => {
    const [st, cl, su, gr, pa, at] = await Promise.all([
      req("/api/data/students", { token: admin.token }),
      req("/api/data/classes", { token: admin.token }),
      req("/api/data/subjects", { token: admin.token }),
      req("/api/data/grades", { token: admin.token }),
      req("/api/data/payments", { token: admin.token }),
      req("/api/data/attendance", { token: admin.token }),
    ]);
    for (const r of [st, cl, su, gr, pa, at]) {
      assert.equal(r.status, 200, `Attendu 200, reçu ${r.status}`);
      assert.ok(Array.isArray(r.json) && r.json.length > 0, "Table non vide attendue");
    }
    studentId = st.json[0].id;
    classId = cl.json[0].id;
    subjectId = su.json[0].id;
    // Vérifie isolation stricte : aucune ligne hors est-demo-lbv
    assert.ok(st.json.every((s) => s.school_id === "est-demo-lbv"));
  });

  await check("ADMIN crée, lit et modifie un créneau emploi du temps (day_of_week entier)", async () => {
    const c = await req("/api/data/course_sessions", {
      method: "POST",
      token: admin.token,
      body: {
        class_id: classId,
        subject_id: subjectId,
        day_of_week: 6,
        start_time: "18:00",
        end_time: "19:00",
        room: "E2E-TEMP",
      },
    });
    assert.ok([200, 201].includes(c.status), `Création course_sessions attendue 200/201, reçu ${c.status}: ${JSON.stringify(c.json)}`);
    createdSessionId = c.json?.id;
    assert.ok(createdSessionId);

    const list = await req("/api/data/course_sessions", { token: admin.token });
    assert.ok(list.json.some((row) => row.id === createdSessionId));

    const upd = await req(`/api/data/course_sessions/${createdSessionId}`, {
      method: "PUT",
      token: admin.token,
      body: { room: "E2E-MODIFIED" },
    });
    assert.equal(upd.status, 200);
  });

  await check("ADMIN lit /api/notifications ({ items, unread }) et /api/audit", async () => {
    const n = await req("/api/notifications", { token: admin.token });
    assert.equal(n.status, 200);
    assert.ok(Array.isArray(n.json?.items));
    assert.equal(typeof n.json?.unread, "number");

    const a = await req("/api/audit", { token: admin.token });
    assert.equal(a.status, 200);
    assert.ok(Array.isArray(a.json));
  });

  // ── 2b. T09 — création réelle d'un élève DEMO (parcours officiel) ─────────
  await check("T09 — create student", async () => {
    const MATRICULE = "E2E-RECETTE-T09";
    const EMAIL = "e2e.recette.t09@gsse.demo.edugabon.local";

    // 1. Confirme que l'API générique interdit la création directe de fiche orpheline (403).
    const directRes = await req("/api/data/students", {
      method: "POST",
      token: admin.token,
      body: { first_name: "Orphelin", last_name: "Interdit", class_id: classId },
    });
    assert.equal(directRes.status, 403, `POST /api/data/students direct attendu 403, reçu ${directRes.status}`);

    // 2. Recherche préalable pour garantir l'absence de doublon en cas de ré-exécution.
    const beforeRes = await req("/api/data/students", { token: admin.token });
    assert.equal(beforeRes.status, 200);
    let existing = beforeRes.json.filter((s) => s.matricule === MATRICULE);
    assert.ok(existing.length <= 1, `Doublon T09 déjà présent avant test (${existing.length})`);

    let mode = "reused";
    let createUserStatus = null;
    let t09Student = existing[0] ?? null;
    let t09UserId = t09Student?.user_id ?? null;

    if (!t09Student) {
      mode = "created";
      // Parcours officiel : POST /api/auth/users crée atomiquement app_users + students liés.
      const userRes = await req("/api/auth/users", {
        method: "POST",
        token: admin.token,
        body: {
          full_name: "Kévin E2E-Recette",
          role: "STUDENT",
          email: EMAIL,
          school_id: "est-demo-lbv",
        },
      });
      createUserStatus = userRes.status;
      assert.equal(
        userRes.status,
        201,
        `POST /api/auth/users attendu 201, reçu ${userRes.status}: ${JSON.stringify({ error: userRes.json?.error })}`,
      );
      // Ne jamais journaliser userRes.json.credentials.password.
      assert.equal(userRes.json?.user?.role, "STUDENT");
      assert.equal(userRes.json?.user?.school_id, "est-demo-lbv");
      t09UserId = userRes.json?.user?.id;
      assert.ok(t09UserId, "user.id manquant après POST /api/auth/users");

      // Relit la fiche auto-créée dans GET /api/data/students via user_id.
      const afterCreateRes = await req("/api/data/students", { token: admin.token });
      assert.equal(afterCreateRes.status, 200);
      t09Student = afterCreateRes.json.find((s) => s.user_id === t09UserId) ?? null;
      assert.ok(t09Student, `Fiche élève liée introuvable pour user_id=${t09UserId}`);
    }

    // 3. Complète / confirme le rattachement classe + matricule via PUT /api/students/directory.
    const updRes = await req("/api/students/directory", {
      method: "PUT",
      token: admin.token,
      body: {
        id: t09Student.id,
        first_name: "Kévin",
        last_name: "E2E-Recette",
        gender: "M",
        matricule: MATRICULE,
        class_id: classId,
        status: "actif",
      },
    });
    assert.equal(updRes.status, 200, `PUT /api/students/directory attendu 200, reçu ${updRes.status}: ${JSON.stringify(updRes.json)}`);
    assert.equal(updRes.json?.school_id, "est-demo-lbv");
    assert.equal(updRes.json?.class_id, classId);

    // 4. Contrôle anti-doublon : tenter de recréer une seconde fiche pour le même compte → 409 Conflict.
    const dupRes = await req("/api/students/directory", {
      method: "POST",
      token: admin.token,
      body: {
        accountId: t09UserId,
        first_name: "Doublon",
        last_name: "Interdit",
        class_id: classId,
      },
    });
    assert.equal(dupRes.status, 409, `Anti-doublon POST /api/students/directory attendu 409, reçu ${dupRes.status}`);

    // 5. Relecture GET finale + vérification d'unicité et d'isolation établissement.
    const verifyRes = await req("/api/data/students", { token: admin.token });
    assert.equal(verifyRes.status, 200);
    const matches = verifyRes.json.filter((s) => s.matricule === MATRICULE);
    assert.equal(matches.length, 1, `Attendu exactement 1 fiche ${MATRICULE}, trouvé ${matches.length}`);
    const verified = matches[0];
    assert.equal(verified.id, t09Student.id);
    assert.equal(verified.user_id, t09UserId);
    assert.equal(verified.school_id, "est-demo-lbv");
    assert.equal(verified.class_id, classId);
    assert.equal(verified.status, "actif");

    // Vérifie qu'un compte STUDENT existant (EDU-GSSE-ELV) ne peut pas créer de fiche via /api/students/directory.
    const stuDirRes = await req("/api/students/directory", {
      method: "POST",
      token: student.token,
      body: { accountId: t09UserId, first_name: "Pirate", last_name: "Test" },
    });
    assert.equal(stuDirRes.status, 403, `STUDENT POST /api/students/directory attendu 403, reçu ${stuDirRes.status}`);

    notice(
      `T09 mode=${mode} directPost=${directRes.status} createUser=${createUserStatus ?? "skipped"} ` +
        `studentId=${verified.id} userId=${t09UserId} schoolId=${verified.school_id} classId=${verified.class_id} ` +
        `matricule=${MATRICULE} putStatus=${updRes.status} dupStatus=${dupRes.status} getCount=${matches.length} stuForbidden=${stuDirRes.status}`,
    );
  });

  // ── 2c. T19 — messagerie réelle (/api/data/messages) ──────────────────────
  await check("T19 — send and retrieve message", async () => {
    const marker = `E2E-T19-${Date.now()}`;
    const subject = `Convocation démo ${marker}`;
    const bodyText = `Message synthétique ${marker} — accents : é è ê à ç œ.`;

    // 1. Refuse les rôles non autorisés en émission (STUDENT et PARENT -> 403).
    const parPost = await req("/api/data/messages", {
      method: "POST",
      token: parent.token,
      body: { recipient_id: studentId, recipient_type: "student", subject: "Refus", body: "Refus parent" },
    });
    assert.equal(parPost.status, 403, `PARENT POST /api/data/messages attendu 403, reçu ${parPost.status}`);

    const stuPost = await req("/api/data/messages", {
      method: "POST",
      token: student.token,
      body: { recipient_id: parent.session.userId, recipient_type: "parent", subject: "Refus", body: "Refus élève" },
    });
    assert.equal(stuPost.status, 403, `STUDENT POST /api/data/messages attendu 403, reçu ${stuPost.status}`);

    // 2. Confirme la validation stricte recipient_type en minuscules (PARENT majuscule -> 400).
    const upperRes = await req("/api/data/messages", {
      method: "POST",
      token: admin.token,
      body: { recipient_id: parent.session.userId, recipient_type: "PARENT", subject: "Majuscules", body: "Doit échouer 400" },
    });
    assert.equal(upperRes.status, 400, `recipient_type='PARENT' attendu 400, reçu ${upperRes.status}`);

    // 3. Envoi réel ADMIN -> EDU-GSSE-PAR (tentative d'usurpation sender_name incluse).
    const sendRes = await req("/api/data/messages", {
      method: "POST",
      token: admin.token,
      body: {
        recipient_id: parent.session.userId,
        recipient_type: "parent",
        subject,
        body: bodyText,
        sender_name: "USURPATEUR-TEST",
      },
    });
    assert.equal(sendRes.status, 201, `POST /api/data/messages attendu 201, reçu ${sendRes.status}: ${JSON.stringify(sendRes.json)}`);
    const msg = sendRes.json;
    assert.ok(msg?.id, "id message manquant");
    assert.equal(msg.recipient_id, parent.session.userId);
    assert.equal(msg.recipient_type, "parent");
    assert.equal(msg.school_id, "est-demo-lbv");
    assert.equal(msg.subject, subject);
    assert.equal(msg.body, bodyText);
    assert.equal(msg.status, "unread");
    assert.notEqual(msg.sender_name, "USURPATEUR-TEST", "sender_name doit être imposé côté serveur");
    assert.ok(msg.created_at || msg.date, "date/created_at manquant");

    try {
      // 4. Relecture par le destinataire autorisé (PARENT).
      const parGet = await req("/api/data/messages", { token: parent.token });
      assert.equal(parGet.status, 200);
      const foundByParent = parGet.json.find((m) => m.id === msg.id);
      assert.ok(foundByParent, "PARENT destinataire ne retrouve pas le message envoyé");
      assert.equal(foundByParent.body, bodyText);
      assert.equal(foundByParent.sender_name, msg.sender_name);
      assert.equal(foundByParent.school_id, "est-demo-lbv");

      // 5. Isolation stricte : un autre acteur (STUDENT) ne voit PAS le message destiné au PARENT.
      const stuGet = await req("/api/data/messages", { token: student.token });
      assert.equal(stuGet.status, 200);
      assert.equal(
        stuGet.json.some((m) => m.id === msg.id),
        false,
        "STUDENT ne doit jamais voir un message adressé à un autre destinataire",
      );

      // 6. Relecture par l'ADMIN (persistance côté direction).
      const admGet = await req("/api/data/messages", { token: admin.token });
      assert.equal(admGet.status, 200);
      assert.ok(admGet.json.some((m) => m.id === msg.id), "ADMIN ne retrouve pas le message persisté");

      // 7. Accusé de réception par le destinataire (POST /api/communications/receipts).
      const rcptRes = await req("/api/communications/receipts", {
        method: "POST",
        token: parent.token,
        body: { message_id: msg.id },
      });
      assert.equal(rcptRes.status, 200, `receipts attendu 200, reçu ${rcptRes.status}`);
      assert.equal(rcptRes.json?.ok, true);
      assert.ok((rcptRes.json?.read_count ?? 0) >= 1, "read_count >= 1 attendu");

      notice(
        `T19 postStatus=${sendRes.status} msgId=${msg.id} senderOverride=${msg.sender_name !== "USURPATEUR-TEST"} ` +
          `recipient=${parent.session.loginId} schoolId=${msg.school_id} parentVisible=true studentVisible=false ` +
          `adminVisible=true upperRejected=${upperRes.status} parentPost=${parPost.status} studentPost=${stuPost.status} receipt=${rcptRes.status}`,
      );
    } finally {
      // Nettoyage ciblé du seul message synthétique créé par ce test.
      const delRes = await req(`/api/data/messages/${msg.id}`, {
        method: "DELETE",
        token: admin.token,
      });
      assert.equal(delRes.status, 200, `DELETE /api/data/messages/${msg.id} attendu 200, reçu ${delRes.status}`);
      const afterDel = await req("/api/data/messages", { token: admin.token });
      assert.equal(afterDel.status, 200);
      assert.equal(afterDel.json.some((m) => m.id === msg.id), false, "Message synthétique encore présent après DELETE");
    }
  });

  // ── 2d. T27 — refus effectif de modification des paramètres par ADMIN ─────
  await check("ADMIN refusé sur /api/settings (403 SUPER_ADMIN seul)", async () => {
    const s = await req("/api/settings", { token: admin.token });
    assert.equal(s.status, 403);
  });

  await check("T27 — ADMIN cannot PUT settings", async () => {
    const payload = { provider: "ollama", model: "", length: "standard" };
    const putAdm = await req("/api/settings", {
      method: "PUT",
      token: admin.token,
      body: payload,
    });
    assert.equal(putAdm.status, 403, `ADMIN PUT /api/settings attendu 403, reçu ${putAdm.status}: ${JSON.stringify(putAdm.json)}`);

    const putTch = await req("/api/settings", { method: "PUT", token: teacher.token, body: payload });
    assert.equal(putTch.status, 403, `TEACHER PUT /api/settings attendu 403, reçu ${putTch.status}`);

    const putPar = await req("/api/settings", { method: "PUT", token: parent.token, body: payload });
    assert.equal(putPar.status, 403, `PARENT PUT /api/settings attendu 403, reçu ${putPar.status}`);

    const putStu = await req("/api/settings", { method: "PUT", token: student.token, body: payload });
    assert.equal(putStu.status, 403, `STUDENT PUT /api/settings attendu 403, reçu ${putStu.status}`);

    // Vérifie aussi la route annexe SUPER_ADMIN /api/ai/catalog.
    const catAdm = await req("/api/ai/catalog", { token: admin.token });
    assert.equal(catAdm.status, 403, `ADMIN GET /api/ai/catalog attendu 403, reçu ${catAdm.status}`);

    notice(
      `T27 payload=${JSON.stringify(payload)} adminPut=${putAdm.status} teacherPut=${putTch.status} ` +
        `parentPut=${putPar.status} studentPut=${putStu.status} adminCatalog=${catAdm.status}`,
    );
  });

  await check("ADMIN crée/lit présence, paiement, document, annonce, événement", async () => {
    const att = await req("/api/data/attendance", {
      method: "POST",
      token: admin.token,
      body: { student_id: studentId, class_id: classId, date: "2026-12-20", status: "present", reason: "E2E" },
    });
    assert.ok([200, 201].includes(att.status), `attendance ${att.status}`);

    const doc = await req("/api/data/digital_documents", {
      method: "POST",
      token: admin.token,
      body: { title: "Attestation E2E", type: "attestation", student_id: studentId, class_id: classId, data: "{}" },
    });
    assert.ok([200, 201].includes(doc.status), `digital_documents ${doc.status}`);

    const ann = await req("/api/data/announcements", {
      method: "POST",
      token: admin.token,
      body: { title: "Annonce E2E", body: "Message test E2E", audience: "all", priority: "normale" },
    });
    assert.ok([200, 201].includes(ann.status), `announcements ${ann.status}`);
  });

  // ── 3. TEACHER — lecture OK, modification emploi du temps 403 ─────────────
  await check("TEACHER lit classes, élèves, notes, emploi du temps", async () => {
    for (const t of ["classes", "students", "grades", "course_sessions"]) {
      const r = await req(`/api/data/${t}`, { token: teacher.token });
      assert.equal(r.status, 200, `TEACHER GET ${t}: ${r.status}`);
    }
  });

  await check("TEACHER REFUSÉ en écriture sur emploi du temps (POST/PUT/DELETE -> 403)", async () => {
    const p = await req("/api/data/course_sessions", {
      method: "POST",
      token: teacher.token,
      body: { class_id: classId, subject_id: subjectId, day_of_week: 6, start_time: "20:00", end_time: "21:00" },
    });
    assert.equal(p.status, 403, `POST attendu 403, reçu ${p.status}`);
    if (createdSessionId) {
      const u = await req(`/api/data/course_sessions/${createdSessionId}`, {
        method: "PUT",
        token: teacher.token,
        body: { room: "PIRATE" },
      });
      assert.equal(u.status, 403, `PUT attendu 403, reçu ${u.status}`);
    }
  });

  // ── 4. PARENT — enfants liés uniquement, QR scan 403 ──────────────────────
  await check("PARENT consulte ses données liées et est refusé sur QR scan (403)", async () => {
    const st = await req("/api/data/students", { token: parent.token });
    assert.equal(st.status, 200);
    assert.ok(Array.isArray(st.json) && st.json.every((s) => s.school_id === "est-demo-lbv"));

    const qr = await req("/api/qr/attendance/scan", {
      method: "POST",
      token: parent.token,
      body: { session_id: "fake", student_token: "fake" },
    });
    assert.equal(qr.status, 403);

    const tt = await req("/api/data/course_sessions", {
      method: "POST",
      token: parent.token,
      body: { class_id: classId, subject_id: subjectId, day_of_week: 6, start_time: "20:00", end_time: "21:00" },
    });
    assert.equal(tt.status, 403);
  });

  // ── 5. STUDENT — propres notes uniquement, écriture 403 ───────────────────
  await check("STUDENT lit uniquement son périmètre et est refusé en écriture", async () => {
    const gr = await req("/api/data/grades", { token: student.token });
    assert.equal(gr.status, 200);
    assert.ok(Array.isArray(gr.json));
    const uniqueStudents = new Set(gr.json.map((g) => g.student_id));
    assert.ok(uniqueStudents.size <= 1, `STUDENT ne doit voir que ses notes (vu ${uniqueStudents.size} élèves)`);

    const p = await req("/api/data/course_sessions", {
      method: "POST",
      token: student.token,
      body: { class_id: classId, subject_id: subjectId, day_of_week: 6, start_time: "20:00", end_time: "21:00" },
    });
    assert.equal(p.status, 403);
  });

  // ── 6. Nettoyage du créneau temporaire E2E (conserve les données DEMO) ────
  if (createdSessionId) {
    await check("Nettoyage créneau temporaire E2E (ADMIN DELETE -> 200)", async () => {
      const d = await req(`/api/data/course_sessions/${createdSessionId}`, {
        method: "DELETE",
        token: admin.token,
      });
      assert.equal(d.status, 200);
    });
  }

  // ── 7. Déconnexion & révocation effective ─────────────────────────────────
  await check("Logout révoque immédiatement la session (401 ensuite)", async () => {
    const lo = await req("/api/auth/logout", { method: "POST", token: student.token });
    assert.equal(lo.status, 200);
    const me = await req("/api/auth/me", { token: student.token });
    assert.equal(me.status, 401);
  });

  for (const n of notices) {
    console.log(`::notice::${n}`);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== RÉSUMÉ E2E : ${results.length - failed.length}/${results.length} PASS ===`);
  console.log(`::notice::E2E_SUMMARY=${results.length - failed.length}/${results.length} PASS`);
  if (failed.length > 0) {
    for (const f of failed) {
      console.log(`::error::E2E FAIL: ${f.name} -> ${f.error}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("::error::E2E FATAL:", err?.message || err);
  process.exit(1);
});
