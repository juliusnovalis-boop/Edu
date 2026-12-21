/**
 * TESTS D'INTÉGRATION E2E — Phase 2 (EduGabon)
 *
 * Prérequis :
 *  1. Base PostgreSQL dédiée contenant `test` dans son nom (ex. edugabon_test),
 *     schéma poussé (`drizzle-kit push --config drizzle.config.demo.ts`),
 *     index uniques (`0006_document_center_communications.sql`) et tables de
 *     limitation (`scripts/sql/05_rate_limit_tables.sql`).
 *  2. Données injectées via `scripts/seed-test-phase2.ts`.
 *  3. Serveur Next.js lancé avec `APP_ENV=demo` pointant vers `edugabon_test`.
 *
 * Exécution :
 *   TEST_BASE_URL=http://127.0.0.1:3000 \
 *   TEST_FIXTURE_PASSWORD="<mot_de_passe_test>" \
 *   npx tsx scripts/test-phase2-integration.ts
 *
 * Aucun secret codé en dur. Aucune écriture sur une base de production.
 */

import assert from "node:assert/strict";

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const PASSWORD = process.env.TEST_FIXTURE_PASSWORD ?? "";
const ALLOW_REMOTE = String(process.env.ALLOW_REMOTE_TEST_URL ?? "").toLowerCase() === "true";

if (!PASSWORD) {
  console.error("[test-phase2] REFUSÉ : TEST_FIXTURE_PASSWORD manquant.");
  process.exit(2);
}

const parsedUrl = new URL(BASE_URL);
const isLocal = ["127.0.0.1", "localhost", "::1"].includes(parsedUrl.hostname);
if (!isLocal && !ALLOW_REMOTE) {
  console.error(
    `[test-phase2] REFUSÉ : cible non locale (${parsedUrl.hostname}). Définissez ALLOW_REMOTE_TEST_URL=true uniquement pour un serveur de test dédié.`,
  );
  process.exit(2);
}

type SessionClient = {
  label: string;
  cookie: string;
  userId: string;
  request: (path: string, init?: RequestInit) => Promise<Response>;
};

async function login(label: string, identifier: string): Promise<SessionClient> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BASE_URL },
    body: JSON.stringify({ identifier, password: PASSWORD }),
  });
  const text = await res.text();
  assert.equal(res.status, 200, `[${label}] login attendu 200, reçu ${res.status}: ${text}`);
  const data = JSON.parse(text) as { user?: { id?: string } };
  const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  const cookieHeader = setCookies
    .map((c) => c.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
  assert.ok(cookieHeader.includes("="), `[${label}] cookie de session manquant`);
  return {
    label,
    cookie: cookieHeader,
    userId: String(data.user?.id ?? ""),
    request(path: string, init: RequestInit = {}) {
      const headers = new Headers(init.headers);
      headers.set("Cookie", cookieHeader);
      headers.set("Origin", BASE_URL);
      if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
      return fetch(`${BASE_URL}${path}`, { ...init, headers });
    },
  };
}

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error("       ", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}

async function main() {
  console.log(`[test-phase2] Cible : ${BASE_URL}`);

  // 0. Refus anonyme
  await test("Anonyme : 401 sur les endpoints protégés", async () => {
    for (const path of [
      "/api/data/messages",
      "/api/communications/receipts?summary=1",
      "/api/document-templates?kind=BULLETIN",
      "/api/notifications",
    ]) {
      const res = await fetch(`${BASE_URL}${path}`);
      assert.equal(res.status, 401, `${path} doit répondre 401, reçu ${res.status}`);
    }
  });

  // Authentification des 6 comptes de test
  const admin = await login("admin", "TEST-ADM-01");
  const teacher = await login("teacher", "TEST-ENS-01");
  const student1 = await login("student1", "TEST-ELV-01");
  const student2 = await login("student2", "TEST-ELV-02");
  const parent1 = await login("parent1", "TEST-PAR-01");
  const parent2 = await login("parent2", "TEST-PAR-02");

  const runTag = `P2-${Date.now().toString(36)}`;
  let msg1Id = "";
  let msg2Id = "";
  let parent1CopyId = "";

  // ── Scénario A : Enseignant → Élève → Parent ──────────────────────
  await test("Scénario A1 : teacher envoie un message à test-student-1", async () => {
    const res = await teacher.request("/api/data/messages", {
      method: "POST",
      body: JSON.stringify({
        recipient_type: "student",
        recipient_id: "test-student-1",
        subject: `Message 1 ${runTag}`,
        body: "Contenu test scénario A",
        date: new Date().toISOString().slice(0, 10),
      }),
    });
    assert.equal(res.status, 201, `POST /api/data/messages attendu 201, reçu ${res.status}`);
    const row = (await res.json()) as { id: string; sender_name: string };
    msg1Id = row.id;
    assert.equal(row.sender_name, "Prof Test", "sender_name doit être imposé depuis le compte enseignant");
  });

  await test("Scénario A2 : student1 lit le message adressé à students.id", async () => {
    const res = await student1.request("/api/data/messages");
    assert.equal(res.status, 200);
    const rows = (await res.json()) as { id: string; subject: string }[];
    assert.ok(rows.some((r) => r.id === msg1Id), "student1 doit voir son message adressé via students.id");
  });

  await test("Scénario A3 : parent1 reçoit la copie [Parent] automatiquement", async () => {
    const res = await parent1.request("/api/data/messages");
    assert.equal(res.status, 200);
    const rows = (await res.json()) as { id: string; subject: string; recipient_type: string }[];
    const copy = rows.find((r) => r.recipient_type === "parent" && r.subject.includes(runTag));
    assert.ok(copy, "parent1 doit recevoir automatiquement la copie [Parent]");
    parent1CopyId = copy.id;
  });

  await test("Scénario A4 : notification individuelle vers student1 répliquée vers parent1", async () => {
    const title = `Notif indiv ${runTag}`;
    const res = await admin.request("/api/notifications/create", {
      method: "POST",
      body: JSON.stringify({
        scope: "individual",
        user_id: "test-student-u1",
        category: "SCOLARITE",
        title,
        body: "Vérification réplication parent",
      }),
    });
    assert.equal(res.status, 200, `notifications/create attendu 200, reçu ${res.status}`);
    const sNotifs = (await (await student1.request("/api/notifications")).json()) as { items?: { title: string }[] };
    const pNotifs = (await (await parent1.request("/api/notifications")).json()) as { items?: { title: string }[] };
    const p2Notifs = (await (await parent2.request("/api/notifications")).json()) as { items?: { title: string }[] };
    assert.ok((sNotifs.items ?? []).some((n) => n.title === title), "student1 doit recevoir la notification");
    assert.ok((pNotifs.items ?? []).some((n) => n.title === title), "parent1 doit recevoir la notification répliquée");
    assert.ok(!(p2Notifs.items ?? []).some((n) => n.title === title), "parent2 ne doit PAS recevoir la notification");
  });

  // ── Scénario B : Isolation par rôle & refus d'accès ──────────────
  await test("Scénario B1 : student2 et parent2 ne voient pas le message de student1", async () => {
    const s2 = (await (await student2.request("/api/data/messages")).json()) as { id: string; subject: string }[];
    const p2 = (await (await parent2.request("/api/data/messages")).json()) as { id: string; subject: string }[];
    assert.ok(!s2.some((r) => r.id === msg1Id || r.subject.includes(runTag)), "student2 ne doit pas voir msg1");
    assert.ok(!p2.some((r) => r.subject.includes(runTag)), "parent2 ne doit pas voir la copie parent1");
  });

  await test("Scénario B2 : refus 403 anti-usurpation, anti-IDOR et confidentialité", async () => {
    const spoof = await student1.request("/api/data/messages", {
      method: "POST",
      body: JSON.stringify({ recipient_type: "student", recipient_id: "test-student-2", sender_name: "Direction", subject: "Spoof", body: "No" }),
    });
    assert.equal(spoof.status, 403, "student1 ne doit pas pouvoir envoyer un message via /api/data/messages");

    const del = await parent1.request(`/api/data/messages/${parent1CopyId}`, { method: "DELETE" });
    assert.equal(del.status, 403, "parent1 ne doit pas pouvoir supprimer un message");

    const badReceipt = await student2.request(`/api/communications/receipts?message_id=${encodeURIComponent(msg1Id)}`);
    assert.equal(badReceipt.status, 403, "student2 ne doit pas voir les accusés de msg1");

    const confVersions = await student1.request("/api/document-templates?versions=test-tpl-conf-1");
    assert.equal(confVersions.status, 403, "student1 ne doit pas voir l'historique d'un modèle confidentiel");
  });

  // ── Scénario C : Accusés de réception (message_id, user_id) ──────
  await test("Scénario C1 : accusé initial transmis (read_at null) puis lecture sans écraser msg1", async () => {
    const resInit = await teacher.request(`/api/communications/receipts?message_id=${encodeURIComponent(msg1Id)}`);
    assert.equal(resInit.status, 200);
    const initData = (await resInit.json()) as { rows: { user_id: string; delivered_at: string | null; read_at: string | null }[] };
    const stInit = initData.rows.find((r) => r.user_id === "test-student-u1");
    assert.ok(stInit?.delivered_at, "delivered_at doit être renseigné dès la transmission");
    assert.equal(stInit?.read_at, null, "read_at doit être null avant lecture");

    const mark1 = await student1.request("/api/communications/receipts", {
      method: "POST",
      body: JSON.stringify({ message_id: msg1Id }),
    });
    assert.equal(mark1.status, 200);
    const m1 = (await mark1.json()) as { read_at: string; read_count: number };
    assert.ok(m1.read_at, "read_at retourné pour msg1");

    // Second message à test-student-1
    const res2 = await teacher.request("/api/data/messages", {
      method: "POST",
      body: JSON.stringify({
        recipient_type: "student",
        recipient_id: "test-student-1",
        subject: `Message 2 ${runTag}`,
        body: "Second message pour vérifier le couple (message_id, user_id)",
        date: new Date().toISOString().slice(0, 10),
      }),
    });
    assert.equal(res2.status, 201);
    msg2Id = ((await res2.json()) as { id: string }).id;

    const mark2 = await student1.request("/api/communications/receipts", {
      method: "POST",
      body: JSON.stringify({ message_id: msg2Id }),
    });
    assert.equal(mark2.status, 200);

    // Relire msg1 : read_at ne doit PAS avoir été modifié par msg2 !
    const check1 = (await (await student1.request(`/api/communications/receipts?message_id=${encodeURIComponent(msg1Id)}`)).json()) as {
      rows: { user_id: string; read_at: string | null }[];
    };
    assert.equal(check1.rows.length, 1, "student1 ne doit voir que son propre accusé");
    assert.equal(check1.rows[0].read_at, m1.read_at, "La lecture de msg2 ne doit JAMAIS écraser read_at de msg1");

    // Summary endpoint
    const sumRes = await teacher.request("/api/communications/receipts?summary=1");
    assert.equal(sumRes.status, 200);
    const sumData = (await sumRes.json()) as { summary: Record<string, { delivered: number; read: number }> };
    assert.ok((sumData.summary[msg1Id]?.read ?? 0) >= 1, "summary doit compter msg1 comme lu");
    assert.ok((sumData.summary[msg2Id]?.read ?? 0) >= 1, "summary doit compter msg2 comme lu");
  });

  // ── Scénario D : Bulletins personnalisés + anti-IDOR ─────────────
  await test("Scénario D1 : GET /api/document-templates?kind=BULLETIN retourne le modèle personnalisé", async () => {
    const res = await admin.request("/api/document-templates?kind=BULLETIN");
    assert.equal(res.status, 200);
    const data = (await res.json()) as { rows: { id: string }[] };
    assert.ok(data.rows.some((r) => r.id === "test-tpl-bulletin-1"), "Le modèle personnalisé BULLETIN doit être visible");
  });

  await test("Scénario D2 : génération réelle du bulletin avec moyenne 14.44, rang 1er/1, absences 2/1", async () => {
    for (const caller of [admin, teacher, student1, parent1]) {
      const res = await caller.request("/api/documents/generate", {
        method: "POST",
        body: JSON.stringify({
          template_id: "test-tpl-bulletin-1",
          student_id: "test-student-1",
          term: "T1",
        }),
      });
      assert.equal(res.status, 200, `[${caller.label}] generate attendu 200, reçu ${res.status}`);
      const data = (await res.json()) as { html: string; meta: { moyenne: number; rang: number; effectif: number; absences: number; retards: number } };
      assert.equal(data.meta.moyenne, 14.44, "Moyenne pondérée attendue = 14.44");
      assert.equal(data.meta.rang, 1, "Rang attendu = 1");
      assert.equal(data.meta.effectif, 1, "Effectif attendu = 1");
      assert.equal(data.meta.absences, 2, "Absences attendues = 2");
      assert.equal(data.meta.retards, 1, "Retards attendus = 1");
      assert.ok(data.html.includes("Collège Pilote Test EduGabon"), "Nom d'établissement manquant");
      assert.ok(data.html.includes("2026-2027"), "Année scolaire active manquante");
      assert.ok(data.html.includes("14.44/20"), "Moyenne injectée manquante");
      assert.ok(data.html.includes("Excellent travail"), "Appréciation manquante");
    }
  });

  await test("Scénario D3 : anti-IDOR bulletin (student2, parent2, teacher hors classe 5e B → 403)", async () => {
    const rS2 = await student2.request("/api/documents/generate", {
      method: "POST",
      body: JSON.stringify({ template_id: "test-tpl-bulletin-1", student_id: "test-student-1", term: "T1" }),
    });
    assert.equal(rS2.status, 403, "student2 ne doit pas générer le bulletin de student1");

    const rP2 = await parent2.request("/api/documents/generate", {
      method: "POST",
      body: JSON.stringify({ template_id: "test-tpl-bulletin-1", student_id: "test-student-1", term: "T1" }),
    });
    assert.equal(rP2.status, 403, "parent2 ne doit pas générer le bulletin de student1");

    const rTeacherOther = await teacher.request("/api/documents/generate", {
      method: "POST",
      body: JSON.stringify({ template_id: "test-tpl-bulletin-1", student_id: "test-student-2", term: "T1" }),
    });
    assert.equal(rTeacherOther.status, 403, "teacher ne doit pas générer le bulletin d'un élève hors de ses classes");
  });

  console.log(`\n[test-phase2] Résultat : ${passed} test(s) réussi(s).`);
}

void main();
