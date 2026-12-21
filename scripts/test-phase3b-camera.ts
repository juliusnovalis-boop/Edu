/**
 * Phase 3B (complément caméra) — Test du pipeline complet de décodage QR pixel-à-SQL :
 *
 *   Token serveur → QRCode.create() (matrice réelle) → RGBA Uint8ClampedArray
 *   (identique à `<canvas>.getImageData()`) → `decodeQrFromRgba()` (jsQR)
 *   → `shouldIgnoreScan()` (anti-rebond) → `POST /api/qr/attendance/scan`
 *   → vérification SQL directe dans PostgreSQL 16.16 (`edugabon_test`).
 *
 * Note : l'environnement Arena ne dispose pas de caméra physique ni de Chromium ;
 * le test sur caméra réelle smartphone/tablette/webcam reste à valider sur matériel.
 */
import fs from "fs";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import {
  ANY_QR_COOLDOWN_MS,
  SAME_QR_COOLDOWN_MS,
  decodeQrFromRgba,
  mapCameraError,
  shouldIgnoreScan,
  type ScanCooldownState,
} from "../src/lib/qr-decoder";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3005";
const PASSWORD = fs.readFileSync("/tmp/pg16-isolated/.test-pw", "utf8").trim();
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
    results.push({ name, pass: false, detail: (e as Error).message });
    console.error(`FAIL  ${name}\n      ${(e as Error).message}`);
  }
}

/** Rend une chaîne en image RGBA synthétique (exactement ce que produit <canvas> pour jsQR). */
function renderQrToRgba(text: string, scale = 6, margin = 4): { data: Uint8ClampedArray; width: number; height: number } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const modules = qr.modules.size;
  const size = (modules + margin * 2) * scale;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 255;
  }
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (qr.modules.get(r, c)) {
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const x = (c + margin) * scale + dx;
            const y = (r + margin) * scale + dy;
            const idx = (y * size + x) * 4;
            // Bleu officiel EduGabon #12355B pour vérifier aussi le contraste réel des cartes
            data[idx] = 0x12; data[idx + 1] = 0x35; data[idx + 2] = 0x5b; data[idx + 3] = 255;
          }
        }
      }
    }
  }
  return { data, width: size, height: size };
}

async function login(loginId: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: BASE,
      "X-Forwarded-For": `10.5.0.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify({ identifier: loginId, password: PASSWORD }),
  });
  const setCookies = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie") ?? ""];
  const cookieHeader = setCookies.map((c) => c.split(";")[0]?.trim()).filter(Boolean).join("; ");
  if (!res.ok) throw new Error(`Login failed for ${loginId}: HTTP ${res.status}`);
  return cookieHeader;
}

async function api(cookie: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Cookie: cookie,
      Origin: BASE,
      "Content-Type": "application/json",
      "X-Forwarded-For": `10.5.1.${Math.floor(Math.random() * 200) + 1}`,
    },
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

  const tchA = await login("P3A-TCHA");
  const admB = await login("P3A-ADMB");

  await test("C01 Gestion erreurs caméra (permission refusée, absente, occupée, HTTPS)", async () => {
    assert.equal(mapCameraError({ name: "NotAllowedError" }).code, "denied");
    assert.equal(mapCameraError({ name: "PermissionDeniedError" }).code, "denied");
    assert.equal(mapCameraError({ name: "NotFoundError" }).code, "not_found");
    assert.equal(mapCameraError({ name: "NotReadableError" }).code, "busy");
    assert.equal(mapCameraError({ name: "SecurityError" }).code, "unsupported");
    assert.ok(mapCameraError({ name: "NotAllowedError" }).message.includes("saisie manuelle"));
  });

  await test("C02 Garde anti-rebond : bloque les scans répétés et les requêtes concurrentes", async () => {
    const t0 = 10_000;
    const state: ScanCooldownState = { lastRaw: "stu-abc", lastAt: t0, inFlight: false };
    assert.equal(shouldIgnoreScan({ ...state, inFlight: true }, "stu-xyz", t0 + 10_000), true, "inFlight bloque");
    assert.equal(shouldIgnoreScan(state, "stu-xyz", t0 + ANY_QR_COOLDOWN_MS - 10), true, "cooldown global");
    assert.equal(shouldIgnoreScan(state, "stu-xyz", t0 + ANY_QR_COOLDOWN_MS + 10), false, "autre QR autorisé après cooldown global");
    assert.equal(shouldIgnoreScan(state, "stu-abc", t0 + SAME_QR_COOLDOWN_MS - 10), true, "même QR bloqué pendant 4s");
    assert.equal(shouldIgnoreScan(state, "stu-abc", t0 + SAME_QR_COOLDOWN_MS + 10), false, "même QR ré-autorisé après 4s");
  });

  await test("C03 Frame sans QR (blanche) retourne null — aucun faux positif", async () => {
    const blank = new Uint8ClampedArray(120 * 120 * 4).fill(255);
    assert.equal(decodeQrFromRgba(blank, 120, 120), null);
  });

  // Prepare real session & real tokens in PostgreSQL
  const sessRes = await api(tchA, "POST", "/api/qr/attendance/sessions", { class_id: "cls-p3a-a1", date: "2026-12-21" });
  assert.equal(sessRes.status, 201, sessRes.text);
  const sess = (sessRes.json as { session: { id: string; qr_token: string } }).session;
  createdSessionIds.push(sess.id);

  const cardARes = await api(tchA, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-a1", regenerate: true });
  assert.equal(cardARes.status, 201, cardARes.text);
  const cardA = (cardARes.json as { row: { id: string; token: string }; verify_path: string });
  createdQrIds.push(cardA.row.id);

  const cardBRes = await api(admB, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-b1", regenerate: true });
  assert.equal(cardBRes.status, 201, cardBRes.text);
  const cardB = (cardBRes.json as { row: { id: string; token: string }; verify_path: string });
  createdQrIds.push(cardB.row.id);

  const revokedRes = await api(tchA, "POST", "/api/qr/codes", { type: "student", linked_id: "stu-p3a-a1", regenerate: true });
  assert.equal(revokedRes.status, 201, revokedRes.text);
  const activeA = (revokedRes.json as { row: { id: string; token: string }; verify_path: string });
  createdQrIds.push(activeA.row.id);

  const oldYrId = `qr-cam-old-${Date.now()}`;
  const oldYrTok = `stu-cam-old-${Date.now()}`;
  await sqlClient.query(
    `INSERT INTO qr_codes (id, type, token, title, linked_id, status, school_year, school_id, created_at)
     VALUES ($1, 'student', $2, 'Carte expirée cam', 'stu-p3a-a1', 'active', '2024-2025', 'est-p3a-a', $3)`,
    [oldYrId, oldYrTok, new Date().toISOString()],
  );
  createdQrIds.push(oldYrId);

  await test("C04 Décodage image QR bleu EduGabon (#12355B) → POST scan → persistance PostgreSQL", async () => {
    const url = `${BASE}${activeA.verify_path}`;
    const frame = renderQrToRgba(url);
    const decoded = decodeQrFromRgba(frame.data, frame.width, frame.height);
    assert.equal(decoded, url, "jsQR doit décoder l'URL opaque exacte depuis les pixels #12355B");

    const scan = await api(tchA, "POST", "/api/qr/attendance/scan", { session_id: sess.id, student_token: decoded });
    assert.equal(scan.status, 201, scan.text);
    assert.equal((scan.json as { student?: { name: string } }).student?.name, "Alice Aun");

    const dbRec = await sqlClient.query(
      "SELECT status, school_id FROM attendance_qr_records WHERE session_id = $1 AND student_id = 'stu-p3a-a1'",
      [sess.id],
    );
    assert.equal(dbRec.rows.length, 1);
    assert.equal(dbRec.rows[0].status, "present");
    assert.equal(dbRec.rows[0].school_id, "est-p3a-a");
  });

  await test("C05 QR répété (doublon) : image re-décodée → serveur renvoie 409 et SQL reste à 1 ligne", async () => {
    const url = `${BASE}${activeA.verify_path}`;
    const frame = renderQrToRgba(url);
    const decoded = decodeQrFromRgba(frame.data, frame.width, frame.height);
    const dup = await api(tchA, "POST", "/api/qr/attendance/scan", { session_id: sess.id, student_token: decoded });
    assert.equal(dup.status, 409);
    assert.equal((dup.json as { duplicate?: boolean }).duplicate, true);
    const cnt = await sqlClient.query("SELECT count(*)::int AS n FROM attendance_qr_records WHERE session_id = $1", [sess.id]);
    assert.equal(cnt.rows[0].n, 1);
  });

  await test("C06 QR invalide décodé → serveur refuse (400 / 404)", async () => {
    const frame = renderQrToRgba("NOT-A-VALID-EDUGABON-QR!!!");
    const decoded = decodeQrFromRgba(frame.data, frame.width, frame.height);
    assert.equal(decoded, "NOT-A-VALID-EDUGABON-QR!!!");
    const bad = await api(tchA, "POST", "/api/qr/attendance/scan", { session_id: sess.id, student_token: decoded });
    assert.equal(bad.status, 400);
  });

  await test("C07 QR d'un autre établissement décodé → serveur refuse (403)", async () => {
    const urlB = `${BASE}${cardB.verify_path}`;
    const frame = renderQrToRgba(urlB);
    const decoded = decodeQrFromRgba(frame.data, frame.width, frame.height);
    const cross = await api(tchA, "POST", "/api/qr/attendance/scan", { session_id: sess.id, student_token: decoded });
    assert.equal(cross.status, 403);
  });

  await test("C08 QR révoqué & QR année inactive décodés → serveur refuse (410)", async () => {
    const revFrame = renderQrToRgba(`${BASE}${cardA.verify_path}`);
    const revDecoded = decodeQrFromRgba(revFrame.data, revFrame.width, revFrame.height);
    assert.equal((await api(tchA, "POST", "/api/qr/attendance/scan", { session_id: sess.id, student_token: revDecoded })).status, 410);

    const oldFrame = renderQrToRgba(`${BASE}/api/verify-qr/${oldYrTok}`);
    const oldDecoded = decodeQrFromRgba(oldFrame.data, oldFrame.width, oldFrame.height);
    assert.equal((await api(tchA, "POST", "/api/qr/attendance/scan", { session_id: sess.id, student_token: oldDecoded })).status, 410);
  });

  // Cleanup
  await sqlClient.query("DELETE FROM attendance_qr_records WHERE session_id = ANY($1)", [createdSessionIds]);
  await sqlClient.query("DELETE FROM attendance_sessions WHERE id = ANY($1)", [createdSessionIds]);
  await sqlClient.query("DELETE FROM attendance WHERE student_id = 'stu-p3a-a1' AND date = '2026-12-21' AND reason = 'Pointage QR'");
  await sqlClient.query("DELETE FROM qr_scan_history WHERE token LIKE 'stu-%' OR token LIKE 'att-%'");
  await sqlClient.query("DELETE FROM qr_codes WHERE id = ANY($1)", [createdQrIds]);
  await sqlClient.end();

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n=== RÉSUMÉ PHASE 3B CAMÉRA (jsQR + PG16) : ${passed}/${results.length} PASS (${failed} FAIL) ===`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error("[test-phase3b-camera] FATAL:", e);
  process.exit(1);
});
