/**
 * Tests d'intégration E2E Phase 3B — QR Codes, Cartes élèves & Présence QR (PostgreSQL 16 réel).
 * Vérifie à la fois les réponses HTTP ET les lignes réellement persistées en SQL.
 */
import fs from "fs";
import assert from "node:assert/strict";
import QRCode from "qrcode";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3005";
const PW_PATH = "/tmp/pg16-isolated/.test-pw";
const PASSWORD = fs.readFileSync(PW_PATH, "utf8").trim();
const PG_PW = fs.readFileSync("/tmp/pg16-isolated/.pgpass", "utf8").trim();

type Result = { name: string; pass: boolean; detail?: string };
const results: Result[] = [];
const createdQrIds: string[] = [];
const createdSessionIds: string[] = [];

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
      "X-Forwarded-For": `10.4.0.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify({ identifier: loginId, password: PASSWORD }),
  });
  const setCookies = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie") ?? ""];
  const cookieHeader = setCookies.map((c) => c.split(";")[0]?.trim()).filter(Boolean).join("; ");
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Login failed for ${loginId}: HTTP ${res.status} ${JSON.stringify(body)}`);
  return cookieHeader;
}

async function api(cookie: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = {
    Origin: BASE,
    "Content-Type": "application/json",
    "X-Forwarded-For": `10.4.1.${Math.floor(Math.random() * 200) + 1}`,
  };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: res.status, json, text };
}

async function main() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pg = require("/tmp/pg16-isolated/node_modules/pg");
  const sqlClient = new pg.Client({
    host: "127.0.0.1",
    port: 5433,
    user: "pgtestadmin",
    password: PG_PW,
    database: "edugabon_test",
  });
  await sqlClient.connect();

  const sa = await login("P3A-SA");
  const admA = await login("P3A-ADMA");
  const admB = await login("P3A-ADMB");
  const tchA = await login("P3A-TCHA");
  const stuA1 = await login("P3A-STUA1");
  const stuA2 = await login("P3A-STUA2");
  const parA = await login("P3A-PARA");

  let studentA1Token = "";
  let studentA1QrId = "";
  let studentB1Token = "";
  let studentB1QrId = "";
  let sessionA1Id = "";
  let sessionA1Token = "";
  let sessionB1Id = "";
  let sessionB1Token = "";

  // 1) Generation of opaque CSPRNG student QR code (no raw JSON PII)
  await test("T01 Génération QR élève : jeton CSPRNG opaque, aucune PII brute, année scolaire active", async () => {
    const rA = await api(tchA, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-a1", regenerate: true });
    assert.equal(rA.status, 201, rA.text);
    const rowA = (rA.json as { row: { id: string; token: string; payload: string | null; school_id: string; school_year: string; status: string }; verify_path: string }).row;
    const verifyPathA = (rA.json as { verify_path: string }).verify_path;
    assert.ok(rowA.token.startsWith("stu-") && rowA.token.length >= 30, "token CSPRNG opaque attendu");
    assert.equal(rowA.payload, null, "aucune PII brute stockée en payload");
    assert.equal(rowA.school_id, "est-p3a-a");
    assert.equal(rowA.school_year, "2026-2027 A");
    assert.equal(rowA.status, "active");
    assert.equal(verifyPathA, `/api/verify-qr/${rowA.token}`);
    studentA1Token = rowA.token;
    studentA1QrId = rowA.id;
    createdQrIds.push(rowA.id);

    // SQL persistence proof
    const dbRow = await sqlClient.query("SELECT id, token, school_id, school_year, status, payload FROM qr_codes WHERE id = $1", [rowA.id]);
    assert.equal(dbRow.rows.length, 1);
    assert.equal(dbRow.rows[0].token, rowA.token);
    assert.equal(dbRow.rows[0].school_id, "est-p3a-a");
    assert.equal(dbRow.rows[0].payload, null);

    // School B student QR
    const rB = await api(admB, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-b1", regenerate: true });
    assert.equal(rB.status, 201, rB.text);
    const rowB = (rB.json as { row: { id: string; token: string; school_id: string } }).row;
    assert.equal(rowB.school_id, "est-p3a-b");
    studentB1Token = rowB.token;
    studentB1QrId = rowB.id;
    createdQrIds.push(rowB.id);
  });

  // 2) Verification of valid token (public minimal + authenticated same-school)
  await test("T02 Vérification d'un jeton valide (public sans PII + authentifié même école)", async () => {
    const pub = await api(null, "GET", `/api/verify-qr/${studentA1Token}`);
    assert.equal(pub.status, 200, pub.text);
    const pj = pub.json as Record<string, unknown>;
    assert.equal(pj.valid, true);
    assert.equal(pj.status, "active");
    assert.equal(pj.school_year, "2026-2027 A");
    assert.equal("linked_id" in pj, false, "un scan public ne doit pas exposer d'ID interne");
    assert.equal("title" in pj, false, "un scan public ne doit pas exposer le nom complet");

    const auth = await api(admA, "GET", `/api/verify-qr/${studentA1Token}`);
    assert.equal(auth.status, 200, auth.text);
    assert.equal((auth.json as Record<string, unknown>).valid, true);
    assert.equal((auth.json as Record<string, unknown>).linked_id, "stu-p3a-a1");

    // SQL proof: qr_scan_history recorded with school_id
    const hist = await sqlClient.query("SELECT school_id, type FROM qr_scan_history WHERE token = $1", [studentA1Token]);
    assert.ok(hist.rows.length >= 2, "les vérifications doivent être tracées dans qr_scan_history");
    assert.ok(hist.rows.every((r: { school_id: string }) => r.school_id === "est-p3a-a"));
  });

  // 3) Refusal of invalid token
  await test("T03 Refus d'un jeton invalide (malformé 400 / inconnu 404)", async () => {
    const bad = await api(null, "GET", "/api/verify-qr/bad");
    assert.equal(bad.status, 400);
    const unk = await api(null, "GET", "/api/verify-qr/stu-doesnotexist-123456789");
    assert.equal(unk.status, 404);
    assert.equal((unk.json as { valid: boolean }).valid, false);
  });

  // 4) Refusal of revoked token (and regeneration revokes old)
  await test("T04 Refus d'un jeton révoqué et révocation automatique lors d'une régénération", async () => {
    const regen = await api(admA, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-a1", regenerate: true });
    assert.equal(regen.status, 201, regen.text);
    const newRow = (regen.json as { row: { id: string; token: string } }).row;
    createdQrIds.push(newRow.id);

    // Old token must be 410 revoked
    const oldCheck = await api(null, "GET", `/api/verify-qr/${studentA1Token}`);
    assert.equal(oldCheck.status, 410, `ancien token attendu 410, reçu ${oldCheck.status}`);
    assert.equal((oldCheck.json as { status: string }).status, "revoked");

    // SQL proof
    const oldDb = await sqlClient.query("SELECT status, revoked_at FROM qr_codes WHERE id = $1", [studentA1QrId]);
    assert.equal(oldDb.rows[0].status, "revoked");
    assert.ok(oldDb.rows[0].revoked_at);

    // Switch active token to the newly minted one
    studentA1Token = newRow.token;
    studentA1QrId = newRow.id;
  });

  // 5) Refusal of cross-school token
  await test("T05 Refus d'un jeton appartenant à un autre établissement (verify/revoke/batch)", async () => {
    const crossVerify = await api(admA, "GET", `/api/verify-qr/${studentB1Token}`);
    assert.equal(crossVerify.status, 403);
    const crossRevoke = await api(admA, "DELETE", `/api/qr/codes?id=${studentB1QrId}`);
    assert.equal(crossRevoke.status, 403);
    const crossBatch = await api(admA, "POST", "/api/qr/codes", { action: "batch_students", type: "student", class_id: "cls-p3a-b1" });
    assert.equal(crossBatch.status, 403);
    const crossIssue = await api(admA, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-b1" });
    assert.equal(crossIssue.status, 403);
  });

  // 6) Attendance session creation (real teacher_name, CSPRNG token) + authorized scans + SQL proof
  await test("T06 Création séance réelle (nom prof, jeton CSPRNG) + scan carte élève + persistance PostgreSQL", async () => {
    const sA = await api(tchA, "POST", "/api/qr/attendance/sessions", { class_id: "cls-p3a-a1", date: "2026-12-20" });
    assert.equal(sA.status, 201, sA.text);
    const sessA = (sA.json as { session: { id: string; qr_token: string; teacher_name: string; school_id: string; school_year: string } }).session;
    assert.ok(sessA.qr_token.startsWith("att-") && sessA.qr_token.length >= 30);
    assert.notEqual(sessA.teacher_name, "Direction", "jamais « Direction » codé en dur");
    assert.equal(sessA.teacher_name, "Prof Alpha");
    assert.equal(sessA.school_id, "est-p3a-a");
    assert.equal(sessA.school_year, "2026-2027 A");
    sessionA1Id = sessA.id;
    sessionA1Token = sessA.qr_token;
    createdSessionIds.push(sessA.id);

    // School B session for cross-school checks
    const sB = await api(admB, "POST", "/api/qr/attendance/sessions", { class_id: "cls-p3a-b1", date: "2026-12-20" });
    assert.equal(sB.status, 201, sB.text);
    const sessB = (sB.json as { session: { id: string; qr_token: string } }).session;
    sessionB1Id = sessB.id;
    sessionB1Token = sessB.qr_token;
    createdSessionIds.push(sessB.id);

    // Authorized scan by TEACHER_A using full printed card URL
    const scanCard = await api(tchA, "POST", "/api/qr/attendance/scan", {
      session_id: sessionA1Id,
      student_token: `${BASE}/api/verify-qr/${studentA1Token}`,
    });
    assert.equal(scanCard.status, 201, scanCard.text);

    // Direct SQL persistence proof across ALL 3 tables
    const recDb = await sqlClient.query(
      "SELECT session_id, student_id, status, school_id FROM attendance_qr_records WHERE session_id = $1 AND student_id = $2",
      [sessionA1Id, "stu-p3a-a1"],
    );
    assert.equal(recDb.rows.length, 1);
    assert.equal(recDb.rows[0].status, "present");
    assert.equal(recDb.rows[0].school_id, "est-p3a-a");

    const attDb = await sqlClient.query(
      "SELECT student_id, class_id, status, school_id, reason FROM attendance WHERE student_id = $1 AND date = $2",
      ["stu-p3a-a1", "2026-12-20"],
    );
    assert.equal(attDb.rows.length, 1);
    assert.equal(attDb.rows[0].school_id, "est-p3a-a");
    assert.equal(attDb.rows[0].reason, "Pointage QR");

    const histDb = await sqlClient.query(
      "SELECT result, school_id FROM qr_scan_history WHERE token = $1 AND result LIKE 'Présent%'",
      [sessionA1Token],
    );
    assert.equal(histDb.rows.length, 1);
    assert.equal(histDb.rows[0].school_id, "est-p3a-a");
  });

  // 7) Unauthorized role / wrong class / cross-school scan refusal
  await test("T07 Refus des scans non autorisés (PARENT, prof hors classe, élève autre classe/école)", async () => {
    const parentScan = await api(parA, "POST", "/api/qr/attendance/scan", { session_token: sessionA1Token });
    assert.equal(parentScan.status, 403);

    const wrongClassSess = await api(tchA, "POST", "/api/qr/attendance/sessions", { class_id: "cls-p3a-a2" });
    assert.equal(wrongClassSess.status, 403);

    const crossSess = await api(tchA, "POST", "/api/qr/attendance/sessions", { class_id: "cls-p3a-b1" });
    assert.equal(crossSess.status, 403);

    const stuWrongClass = await api(stuA2, "POST", "/api/qr/attendance/scan", { session_token: sessionA1Token });
    assert.equal(stuWrongClass.status, 403);

    const stuCrossSchool = await api(stuA1, "POST", "/api/qr/attendance/scan", { session_token: sessionB1Token });
    assert.equal(stuCrossSchool.status, 403);

    const crossCardScan = await api(tchA, "POST", "/api/qr/attendance/scan", {
      session_id: sessionA1Id,
      student_token: studentB1Token,
    });
    assert.equal(crossCardScan.status, 403);
  });

  // 8) Duplicate scan prevention (app + SQL unique index)
  await test("T08 Gestion des doublons : 2e scan renvoyé 409, 1 seule ligne SQL persistée", async () => {
    const dup = await api(tchA, "POST", "/api/qr/attendance/scan", {
      session_id: sessionA1Id,
      student_token: studentA1Token,
    });
    assert.equal(dup.status, 409);
    assert.equal((dup.json as { duplicate: boolean }).duplicate, true);

    // Self-scan by STUDENT_A1 with spoofed student_id=stu-p3a-a2 must STILL resolve to stu-p3a-a1 → 409 duplicate!
    const spoofDup = await api(stuA1, "POST", "/api/qr/attendance/scan", {
      session_token: sessionA1Token,
      student_id: "stu-p3a-a2",
    });
    assert.equal(spoofDup.status, 409);
    assert.equal((spoofDup.json as { duplicate: boolean }).duplicate, true);

    const countDb = await sqlClient.query(
      "SELECT count(*)::int AS n FROM attendance_qr_records WHERE session_id = $1 AND student_id = $2",
      [sessionA1Id, "stu-p3a-a1"],
    );
    assert.equal(countDb.rows[0].n, 1);
  });

  // 9) Active academic year check
  await test("T09 Vérification de l'année scolaire active : carte ancienne année refusée (410)", async () => {
    const oldYearId = `qr-oldyr-${Date.now()}`;
    const oldYearTok = `stu-oldyr-${Date.now()}`;
    await sqlClient.query(
      `INSERT INTO qr_codes (id, type, token, title, linked_id, status, school_year, school_id, created_at)
       VALUES ($1, 'student', $2, 'Ancienne carte', 'stu-p3a-a1', 'active', '2024-2025', 'est-p3a-a', $3)`,
      [oldYearId, oldYearTok, new Date().toISOString()],
    );
    createdQrIds.push(oldYearId);

    const vRes = await api(null, "GET", `/api/verify-qr/${oldYearTok}`);
    assert.equal(vRes.status, 410);
    assert.equal((vRes.json as { status: string }).status, "expired_year");

    const scanOld = await api(tchA, "POST", "/api/qr/attendance/scan", {
      session_id: sessionA1Id,
      student_token: oldYearTok,
    });
    assert.equal(scanOld.status, 410);
  });

  // 10) Printed student cards batch flow
  await test("T10 Cartes imprimées : lot classe réutilise les jetons actifs opaques + génération PNG", async () => {
    const batch = await api(admA, "POST", "/api/qr/codes", {
      action: "batch_students",
      type: "student",
      class_id: "cls-p3a-a1",
    });
    assert.equal(batch.status, 200, batch.text);
    const tokens = (batch.json as { tokens: Record<string, { token: string; verify_path: string; school_year: string }> }).tokens;
    assert.ok(tokens["stu-p3a-a1"], "jeton de stu-p3a-a1 présent");
    assert.equal(tokens["stu-p3a-a1"].token, studentA1Token, "réutilisation idempotente du jeton actif");
    assert.equal(tokens["stu-p3a-a1"].school_year, "2026-2027 A");

    const qrPng = await QRCode.toDataURL(`${BASE}${tokens["stu-p3a-a1"].verify_path}`, {
      width: 300,
      margin: 1,
      errorCorrectionLevel: "M",
    });
    assert.ok(qrPng.startsWith("data:image/png;base64,"), "QR imprimable valide");
  });

  // 11) Closed session refusal
  await test("T11 Fermeture de séance : scan et vérification refusés (409 / 410)", async () => {
    const closeRes = await api(tchA, "PATCH", "/api/qr/attendance/sessions", { id: sessionA1Id, status: "ferme" });
    assert.equal(closeRes.status, 200, closeRes.text);
    assert.equal((closeRes.json as { session: { status: string } }).session.status, "ferme");

    const vClosed = await api(null, "GET", `/api/verify-qr/${sessionA1Token}`);
    assert.equal(vClosed.status, 410);
    assert.equal((vClosed.json as { status: string }).status, "closed");

    const scanClosed = await api(tchA, "POST", "/api/qr/attendance/scan", {
      session_id: sessionA1Id,
      student_token: studentA1Token,
    });
    assert.equal(scanClosed.status, 409);
  });

  // 12) Cross-school isolation on all QR endpoints
  await test("T12 Isolation inter-établissements stricte sur les listes QR, séances et historiques", async () => {
    const codesA = await api(admA, "GET", "/api/qr/codes");
    assert.equal(codesA.status, 200);
    assert.ok(JSON.stringify(codesA.json).includes(studentA1Token));
    assert.equal(JSON.stringify(codesA.json).includes(studentB1Token), false);

    const sessA = await api(admA, "GET", "/api/qr/attendance/sessions");
    assert.equal(sessA.status, 200);
    assert.ok(JSON.stringify(sessA.json).includes(sessionA1Id));
    assert.equal(JSON.stringify(sessA.json).includes(sessionB1Id), false);

    const histA = await api(admA, "GET", "/api/data/qr_scan_history");
    assert.equal(histA.status, 200);
    assert.ok(Array.isArray(histA.json));
    assert.equal(
      (histA.json as Array<{ school_id: string }>).every((r) => r.school_id === "est-p3a-a"),
      true,
      "ADMIN_A ne voit que l'historique QR de l'école A",
    );

    // SUPER_ADMIN sees both
    const codesSa = await api(sa, "GET", "/api/qr/codes");
    assert.equal(codesSa.status, 200);
    assert.ok(JSON.stringify(codesSa.json).includes(studentA1Token));
    assert.ok(JSON.stringify(codesSa.json).includes(studentB1Token));
  });

  // Cleanup test rows created during Phase 3B run
  if (createdSessionIds.length) {
    await sqlClient.query("DELETE FROM attendance_qr_records WHERE session_id = ANY($1)", [createdSessionIds]);
    await sqlClient.query("DELETE FROM attendance_sessions WHERE id = ANY($1)", [createdSessionIds]);
  }
  await sqlClient.query("DELETE FROM attendance WHERE student_id = 'stu-p3a-a1' AND date = '2026-12-20' AND reason = 'Pointage QR'");
  await sqlClient.query("DELETE FROM qr_scan_history WHERE token LIKE 'stu-%' OR token LIKE 'att-%'");
  if (createdQrIds.length) {
    await sqlClient.query("DELETE FROM qr_codes WHERE id = ANY($1)", [createdQrIds]);
  }
  await sqlClient.end();

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n=== RÉSUMÉ PHASE 3B E2E : ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error("[test-phase3b] FATAL:", e);
  process.exit(1);
});
