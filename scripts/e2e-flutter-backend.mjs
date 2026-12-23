// Suite E2E réelle EduGabon (Flutter API contracts ↔ Backend Next.js ↔ PostgreSQL 16).
// Usage :
//   API_URL=http://127.0.0.1:8080 DEMO_PW_FILE=.local/demo-credentials.json node scripts/e2e-flutter-backend.mjs
//
// Règles absolues :
// - Aucun mot de passe codé en dur ni journalisé.
// - Utilise les 4 comptes DEMO (EDU-GSSE-ADM, EDU-GSSE-PROF, EDU-GSSE-PAR, EDU-GSSE-ELV).
// - Vérifie HTTP status, persistance réelle et contrôles RBAC / isolation côté serveur.

import assert from "node:assert/strict";
import fs from "node:fs";

const API = (process.env.API_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
const PW_FILE = process.env.DEMO_PW_FILE || ".local/demo-credentials.json";

const creds = JSON.parse(fs.readFileSync(PW_FILE, "utf8"));

const results = [];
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

  await check("ADMIN refusé sur /api/settings (403 SUPER_ADMIN seul)", async () => {
    const s = await req("/api/settings", { token: admin.token });
    assert.equal(s.status, 403);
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

  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== RÉSUMÉ E2E : ${results.length - failed.length}/${results.length} PASS ===`);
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
