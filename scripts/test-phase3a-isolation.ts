/**
 * Tests d'intégration E2E Phase 3A — Isolation multi-établissements stricte (PostgreSQL 16 réel).
 * Exige un serveur Next.js démarré sur BASE_URL (défaut http://127.0.0.1:3005)
 * branché sur edugabon_test après exécution de migration 0007 + seed-test-phase3a.ts.
 */
import fs from "fs";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3005";
const PW_PATH = "/tmp/pg16-isolated/.test-pw";
const PASSWORD = fs.readFileSync(PW_PATH, "utf8").trim();

type Result = { name: string; pass: boolean; detail?: string };
const results: Result[] = [];
const createdUserIds: string[] = [];
const createdKnowledgeIds: string[] = [];

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, pass: true });
    console.log(`PASS  ${name}`);
  } catch (e) {
    const msg = (e as Error).message;
    results.push({ name, pass: false, detail: msg });
    console.error(`FAIL  ${name}\n      ${msg}`);
  }
}

async function login(loginId: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      "X-Forwarded-For": `10.3.0.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify({ identifier: loginId, password: PASSWORD }),
  });
  const setCookies = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie") ?? ""];
  const cookieHeader = setCookies.map((c) => c.split(";")[0]?.trim()).filter(Boolean).join("; ");
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Login failed for ${loginId}: HTTP ${res.status} ${JSON.stringify(body)}`);
  if (!cookieHeader.includes("=")) throw new Error(`Missing session cookie for ${loginId}`);
  return cookieHeader;
}

async function api(cookie: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Cookie: cookie,
      Origin: BASE,
      "Content-Type": "application/json",
      "X-Forwarded-For": `10.3.1.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json, text };
}

function hasId(rows: unknown, id: string): boolean {
  if (!Array.isArray(rows)) return false;
  return rows.some((r) => r && typeof r === "object" && (r as Record<string, unknown>).id === id);
}

async function main() {
  const sa = await login("P3A-SA");
  const admA = await login("P3A-ADMA");
  const admB = await login("P3A-ADMB");
  const tchA = await login("P3A-TCHA");
  const stuA1 = await login("P3A-STUA1");
  const parA = await login("P3A-PARA");

  // 1) B-01 P0: TEACHER data scoping
  await test("T01 [B-01] TEACHER_A ne voit ni paiements, ni autres profs, ni classes non affectées, ni école B", async () => {
    const pay = await api(tchA, "GET", "/api/data/payments");
    assert.equal(pay.status, 200);
    assert.deepEqual(pay.json, [], "TEACHER ne doit voir aucun paiement");

    const tch = await api(tchA, "GET", "/api/data/teachers");
    assert.equal(tch.status, 200);
    assert.equal(hasId(tch.json, "tch-p3a-a"), true);
    assert.equal(hasId(tch.json, "tch-p3a-b"), false);

    const stu = await api(tchA, "GET", "/api/data/students");
    assert.equal(stu.status, 200);
    assert.equal(hasId(stu.json, "stu-p3a-a1"), true, "élève de la classe affectée A1 visible");
    assert.equal(hasId(stu.json, "stu-p3a-a2"), false, "élève de la classe non affectée A2 invisible");
    assert.equal(hasId(stu.json, "stu-p3a-b1"), false, "élève école B invisible");

    const grd = await api(tchA, "GET", "/api/data/grades");
    assert.equal(grd.status, 200);
    assert.equal(hasId(grd.json, "grd-p3a-a1"), true);
    assert.equal(hasId(grd.json, "grd-p3a-a2"), false);
    assert.equal(hasId(grd.json, "grd-p3a-b1"), false);
  });

  // 2) Cross-school read isolation for ADMIN_A and ADMIN_B
  await test("T02 [Isolation lecture] ADMIN_A et ADMIN_B sont strictement isolés sur toutes les tables métier", async () => {
    const checks: Array<[string, string, string]> = [
      ["students", "stu-p3a-a1", "stu-p3a-b1"],
      ["teachers", "tch-p3a-a", "tch-p3a-b"],
      ["classes", "cls-p3a-a1", "cls-p3a-b1"],
      ["subjects", "sub-p3a-a", "sub-p3a-b"],
      ["grades", "grd-p3a-a1", "grd-p3a-b1"],
      ["attendance", "att-p3a-a1", "att-p3a-b1"],
      ["payments", "pay-p3a-a1", "pay-p3a-b1"],
      ["messages", "msg-p3a-a1", "msg-p3a-b1"],
      ["establishments", "est-p3a-a", "est-p3a-b"],
    ];
    for (const [tbl, idA, idB] of checks) {
      const rA = await api(admA, "GET", `/api/data/${tbl}`);
      assert.equal(rA.status, 200, `ADMIN_A GET /api/data/${tbl}`);
      assert.equal(hasId(rA.json, idA), true, `ADMIN_A doit voir ${tbl}:${idA}`);
      assert.equal(hasId(rA.json, idB), false, `ADMIN_A ne doit PAS voir ${tbl}:${idB}`);

      const rB = await api(admB, "GET", `/api/data/${tbl}`);
      assert.equal(rB.status, 200, `ADMIN_B GET /api/data/${tbl}`);
      assert.equal(hasId(rB.json, idB), true, `ADMIN_B doit voir ${tbl}:${idB}`);
      assert.equal(hasId(rB.json, idA), false, `ADMIN_B ne doit PAS voir ${tbl}:${idA}`);
    }

    const ayA = await api(admA, "GET", "/api/academic-years");
    assert.equal(ayA.status, 200);
    assert.equal(hasId(ayA.json, "ay-p3a-a"), true);
    assert.equal(hasId(ayA.json, "ay-p3a-b"), false);

    const ayB = await api(admB, "GET", "/api/academic-years");
    assert.equal(ayB.status, 200);
    assert.equal(hasId(ayB.json, "ay-p3a-b"), true);
    assert.equal(hasId(ayB.json, "ay-p3a-a"), false);

    const uA = await api(admA, "GET", "/api/auth/users");
    assert.equal(uA.status, 200);
    assert.equal(hasId(uA.json, "usr-p3a-stua1"), true);
    assert.equal(hasId(uA.json, "usr-p3a-stub1"), false);
    assert.equal(hasId(uA.json, "usr-p3a-admb"), false);
  });

  // 3) Cross-school write/update/delete/FK spoofing
  await test("T03 [Isolation écriture/FK] ADMIN_A ne peut ni écrire, ni modifier, ni supprimer dans école B", async () => {
    const spoofCreate = await api(admA, "POST", "/api/data/grades", {
      student_id: "stu-p3a-a1", class_id: "cls-p3a-a1", subject_id: "sub-p3a-a",
      school_id: "est-p3a-b", value: "10", max_value: "20", term: "T1",
    });
    assert.equal(spoofCreate.status, 403, "school_id falsifié -> 403");

    const crossFk = await api(admA, "POST", "/api/data/grades", {
      student_id: "stu-p3a-b1", class_id: "cls-p3a-a1", subject_id: "sub-p3a-a",
      value: "10", max_value: "20", term: "T1",
    });
    assert.equal(crossFk.status, 403, "FK student école B -> 403");

    const crossPut = await api(admA, "PUT", "/api/data/grades/grd-p3a-b1", { value: "0" });
    assert.equal(crossPut.status, 403, "PUT grade école B -> 403");

    const crossDel = await api(admA, "DELETE", "/api/data/grades/grd-p3a-b1");
    assert.equal(crossDel.status, 403, "DELETE grade école B -> 403");

    const createEst = await api(admA, "POST", "/api/data/establishments", { name: "Pirate" });
    assert.equal(createEst.status, 403, "ADMIN ne crée pas d'établissement");

    const delEst = await api(admA, "DELETE", "/api/data/establishments/est-p3a-b");
    assert.equal(delEst.status, 403, "ADMIN ne supprime pas d'établissement");

    const transferPut = await api(admA, "PUT", "/api/data/grades/grd-p3a-a1", { school_id: "est-p3a-b" });
    assert.equal(transferPut.status, 403, "ADMIN ne transfère pas une ligne vers école B");
  });

  // 4) Decision 2 Account Creation Policy
  await test("T04 [Décision 2] Politique stricte de création de comptes & anti-escalade", async () => {
    // Non-admin refusés en lecture ET création
    for (const [label, ck] of [["TEACHER", tchA], ["STUDENT", stuA1], ["PARENT", parA]] as const) {
      assert.equal((await api(ck, "GET", "/api/auth/users")).status, 403, `${label} GET /api/auth/users -> 403`);
      assert.equal((await api(ck, "POST", "/api/auth/users", { full_name: "X", role: "STUDENT" })).status, 403, `${label} POST -> 403`);
    }

    // ADMIN_A : refus ADMIN, SUPER_ADMIN, autre établissement
    assert.equal((await api(admA, "POST", "/api/auth/users", { full_name: "Esc1", role: "ADMIN" })).status, 403);
    assert.equal((await api(admA, "POST", "/api/auth/users", { full_name: "Esc2", role: "SUPER_ADMIN" })).status, 403);
    assert.equal((await api(admA, "POST", "/api/auth/users", { full_name: "Cross", role: "STUDENT", school_id: "est-p3a-b" })).status, 403);

    // ADMIN_A : ne peut ni s'auto-escalader ni toucher ADMIN_B
    assert.equal((await api(admA, "PUT", "/api/auth/users", { id: "usr-p3a-adma", role: "SUPER_ADMIN" })).status, 403);
    assert.equal((await api(admA, "PUT", "/api/auth/users", { id: "usr-p3a-admb", status: "SUSPENDED" })).status, 403);
    assert.equal((await api(admA, "DELETE", "/api/auth/users", { id: "usr-p3a-stub1" })).status, 403);

    // ADMIN_A : peut créer TEACHER / STUDENT / PARENT dans son établissement
    for (const role of ["TEACHER", "STUDENT", "PARENT"]) {
      const r = await api(admA, "POST", "/api/auth/users", { full_name: `Tmp ${role} P3A`, role });
      assert.equal(r.status, 201, `ADMIN_A doit pouvoir créer ${role}: ${r.text}`);
      const u = (r.json as { user: { id: string; school_id: string } }).user;
      assert.equal(u.school_id, "est-p3a-a", `${role} créé doit être rattaché à est-p3a-a`);
      createdUserIds.push(u.id);
    }

    // SUPER_ADMIN : peut créer ADMIN dans est-p3a-b
    const rAdm = await api(sa, "POST", "/api/auth/users", { full_name: "Tmp Admin P3A", role: "ADMIN", school_id: "est-p3a-b" });
    assert.equal(rAdm.status, 201, `SUPER_ADMIN crée ADMIN: ${rAdm.text}`);
    const uAdm = (rAdm.json as { user: { id: string; school_id: string } }).user;
    assert.equal(uAdm.school_id, "est-p3a-b");
    createdUserIds.push(uAdm.id);
  });

  // 5) STUDENT / PARENT strict isolation & IDOR
  await test("T05 [IDOR Élève/Parent] STUDENT_A1 et PARENT_A cantonnés à leur périmètre exact", async () => {
    const sGrades = await api(stuA1, "GET", "/api/data/grades");
    assert.equal(sGrades.status, 200);
    assert.equal(hasId(sGrades.json, "grd-p3a-a1"), true);
    assert.equal(hasId(sGrades.json, "grd-p3a-a2"), false);
    assert.equal(hasId(sGrades.json, "grd-p3a-b1"), false);

    const pGrades = await api(parA, "GET", "/api/data/grades");
    assert.equal(pGrades.status, 200);
    assert.equal(hasId(pGrades.json, "grd-p3a-a1"), true);
    assert.equal(hasId(pGrades.json, "grd-p3a-a2"), false);
    assert.equal(hasId(pGrades.json, "grd-p3a-b1"), false);

    const sDocCross = await api(stuA1, "POST", "/api/documents/generate", { template_id: "tpl-p3a-a", student_id: "stu-p3a-a2" });
    assert.equal(sDocCross.status, 403);
    const pDocCross = await api(parA, "POST", "/api/documents/generate", { template_id: "tpl-p3a-a", student_id: "stu-p3a-b1" });
    assert.equal(pDocCross.status, 403);
  });

  // 6) Dedicated routes cross-school isolation
  await test("T06 [Routes dédiées] Documents, reçus, années, bulk, audit, knowledge isolés par school_id", async () => {
    assert.equal((await api(admA, "POST", "/api/documents/generate", { template_id: "tpl-p3a-a", student_id: "stu-p3a-b1" })).status, 403);
    assert.equal((await api(admA, "POST", "/api/documents/generate", { template_id: "tpl-p3a-b", student_id: "stu-p3a-a1" })).status, 403);
    assert.equal((await api(admA, "PUT", "/api/document-templates", { id: "tpl-p3a-b", name: "Hacked" })).status, 403);
    assert.equal((await api(admA, "DELETE", "/api/document-templates?id=tpl-p3a-b")).status, 403);
    assert.equal((await api(admA, "DELETE", "/api/document-categories?id=cat-p3a-b")).status, 403);
    assert.equal((await api(admA, "PUT", "/api/academic-years", { id: "ay-p3a-b", status: "ARCHIVED" })).status, 403);

    const receipts = await api(admA, "GET", "/api/communications/receipts?summary=1");
    assert.equal(receipts.status, 200);
    const recMap = ((receipts.json as { byMessage?: Record<string, unknown> })?.byMessage) ?? {};
    assert.equal("msg-p3a-b1" in recMap, false, "ADMIN_A ne doit pas voir les reçus de l'école B");

    const bulkCross = await api(admA, "POST", "/api/students/bulk", { mode: "promote_preview", class_id: "cls-p3a-b1" });
    assert.equal(bulkCross.status, 403);

    const auditA = await api(admA, "GET", "/api/audit?limit=100");
    assert.equal(auditA.status, 200);
    assert.equal(hasId(auditA.json, "aud-p3a-a"), true);
    assert.equal(hasId(auditA.json, "aud-p3a-b"), false);

    assert.equal((await api(admA, "PUT", "/api/knowledge?id=knw-p3a-b", { title: "H", resourceType: "book", accessMode: "LOCAL_ONLY" })).status, 403);
    assert.equal((await api(admA, "DELETE", "/api/knowledge?id=knw-p3a-g")).status, 403);

    const kCreate = await api(admA, "POST", "/api/knowledge", {
      title: "Test Force Local", resourceType: "book", accessMode: "LOCAL_ONLY", scope: "GLOBAL",
    });
    assert.equal(kCreate.status, 201);
    const kItem = (kCreate.json as { item?: { id: string; scope?: string } })?.item;
    assert.equal(kItem?.scope, "ESTABLISHMENT", "ADMIN ne peut pas créer de ressource GLOBAL");
    if (kItem?.id) createdKnowledgeIds.push(kItem.id);
  });

  // 7) Notifications scope="all" stays strictly inside ADMIN_A's school
  await test("T07 [Notifications] scope=all par ADMIN_A ne cible que l'école A", async () => {
    const uniqTitle = `Annonce P3A ${Date.now()}`;
    const res = await api(admA, "POST", "/api/notifications/create", { scope: "all", title: uniqTitle });
    assert.equal(res.status, 200, res.text);
    const nA = await api(stuA1, "GET", "/api/notifications");
    const nB = await api(await login("P3A-STUB1"), "GET", "/api/notifications");
    const hasTitle = (payload: unknown) =>
      JSON.stringify(payload).includes(uniqTitle);
    assert.equal(hasTitle(nA.json), true, "Élève A1 reçoit la notif de son école");
    assert.equal(hasTitle(nB.json), false, "Élève B1 ne reçoit PAS la notif de l'école A");
  });

  // 8) SUPER_ADMIN global visibility
  await test("T08 [SUPER_ADMIN] Visibilité globale A + B confirmée", async () => {
    const st = await api(sa, "GET", "/api/data/students");
    assert.equal(st.status, 200);
    assert.equal(hasId(st.json, "stu-p3a-a1"), true);
    assert.equal(hasId(st.json, "stu-p3a-b1"), true);

    const us = await api(sa, "GET", "/api/auth/users");
    assert.equal(us.status, 200);
    assert.equal(hasId(us.json, "usr-p3a-adma"), true);
    assert.equal(hasId(us.json, "usr-p3a-admb"), true);

    const au = await api(sa, "GET", "/api/audit?limit=100");
    assert.equal(au.status, 200);
    assert.equal(hasId(au.json, "aud-p3a-a"), true);
    assert.equal(hasId(au.json, "aud-p3a-b"), true);
  });

  // Cleanup temp accounts created during T04
  for (const uid of createdUserIds) {
    await api(sa, "DELETE", "/api/auth/users", { id: uid });
  }
  for (const kid of createdKnowledgeIds) {
    await api(sa, "DELETE", `/api/knowledge?id=${kid}`);
  }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n=== RÉSUMÉ PHASE 3A E2E : ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error("[test-phase3a] FATAL:", e);
  process.exit(1);
});
