// Recette navigateur réelle EduGabon Flutter Web (Playwright Chromium ↔ Nginx ↔ Next.js ↔ PG 16).
// Exécutée contre la pile DEMO Docker Compose jetable avec le vrai build Flutter Web (/flutter/).
//
// Règles absolues :
// - Aucun secret ni mot de passe écrit dans les logs.
// - Utilise les cookies HttpOnly gérés par Chromium (aucun token dans localStorage / sessionStorage).
// - N'invente aucune réussite : vérifie chaque statut HTTP, la console JS et le DOM/canvas réel.

import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = (process.env.UAT_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
const PW_FILE = process.env.DEMO_PW_FILE || "/tmp/ci-demo-creds.json";
const SHOT_DIR = process.env.SHOT_DIR || "/tmp/flutter-web-uat-shots";
fs.mkdirSync(SHOT_DIR, { recursive: true });

const creds = JSON.parse(fs.readFileSync(PW_FILE, "utf8"));
const results = [];
const notices = [];

function notice(msg) {
  notices.push(msg);
  console.log(`INFO: ${msg}`);
}

async function check(id, label, fn) {
  try {
    await fn();
    results.push({ id, label, ok: true });
    console.log(`PASS [${id}]: ${label}`);
  } catch (err) {
    results.push({ id, label, ok: false, error: err?.message || String(err) });
    console.error(`FAIL [${id}]: ${label} -> ${err?.message || err}`);
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const http5xx = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText || "failed"})`);
  });
  page.on("response", (res) => {
    if (res.status() >= 500) http5xx.push(`${res.status()} ${res.url()}`);
  });

  // ── WEB-01 : Chargement réel de Flutter Web sous /flutter/ ────────────────
  await check("WEB-01", "Chargement complet Flutter Web (/flutter/) sans écran blanc ni erreur 5xx", async () => {
    const res = await page.goto(`${BASE}/flutter/`, { waitUntil: "networkidle", timeout: 45000 });
    assert.equal(res?.status(), 200, `GET /flutter/ attendu 200, reçu ${res?.status()}`);
    // Attend le démarrage effectif du moteur Flutter Web (flutter-view / flt-glass-pane / canvas)
    await page.waitForFunction(
      () => Boolean(document.querySelector("flutter-view, flt-glass-pane, canvas")),
      { timeout: 30000 },
    );
    await page.waitForTimeout(2500);
    const metrics = await page.evaluate(() => {
      const el = document.querySelector("flutter-view, flt-glass-pane, canvas");
      const rect = el ? el.getBoundingClientRect() : { width: 0, height: 0 };
      return {
        hasFlutterRoot: Boolean(el),
        width: rect.width,
        height: rect.height,
        title: document.title,
      };
    });
    assert.equal(metrics.hasFlutterRoot, true, "Racine Flutter absente");
    assert.ok(metrics.width > 300 && metrics.height > 300, `Zone de rendu invalide: ${metrics.width}x${metrics.height}`);
    assert.equal(pageErrors.length, 0, `Erreurs JS non capturées: ${pageErrors.join(" | ")}`);
    assert.equal(http5xx.length, 0, `Réponses HTTP 5xx: ${http5xx.join(" | ")}`);
    await page.screenshot({ path: path.join(SHOT_DIR, "01-flutter-login-desktop-1440x900.png"), fullPage: false });
    notice(`WEB-01 title="${metrics.title}" size=${Math.round(metrics.width)}x${Math.round(metrics.height)} pageErrors=${pageErrors.length} http5xx=${http5xx.length} failedAssets=${failedRequests.length}`);
  });

  // ── WEB-07 : Responsive (Desktop / Tablette / Mobile) ─────────────────────
  await check("WEB-07", "Affichage responsive desktop (1440x900), tablette (768x1024), mobile (390x844)", async () => {
    const viewports = [
      { name: "tablet", width: 768, height: 1024 },
      { name: "mobile", width: 390, height: 844 },
      { name: "desktop", width: 1440, height: 900 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(1000);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      assert.ok(
        overflow.scrollW <= overflow.clientW + 2,
        `Débordement horizontal ${vp.name}: ${overflow.scrollW} > ${overflow.clientW}`,
      );
      if (vp.name !== "desktop") {
        await page.screenshot({ path: path.join(SHOT_DIR, `02-flutter-${vp.name}-${vp.width}x${vp.height}.png`) });
      }
    }
    assert.equal(pageErrors.length, 0, `Erreurs JS responsive: ${pageErrors.join(" | ")}`);
    notice(`WEB-07 viewports=desktop,tablet,mobile overflow=false pageErrors=${pageErrors.length}`);
  });

  // Helper fetch dans le contexte navigateur réel (cookie HttpOnly géré par Chromium)
  const bfetch = (apiPath, method = "GET", body = undefined) =>
    page.evaluate(
      async ({ url, m, b }) => {
        const opts = {
          method: m,
          credentials: "include",
          headers: { Accept: "application/json" },
        };
        if (b !== undefined) {
          opts.headers["Content-Type"] = "application/json";
          opts.body = JSON.stringify(b);
        }
        const r = await fetch(url, opts);
        const text = await r.text();
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        return { status: r.status, json };
      },
      { url: `${BASE}${apiPath}`, m: method, b: body },
    );

  // ── WEB-02 & WEB-08 : Auth cookie HttpOnly, reload, logout, storage vide ──
  await check("WEB-02", "Refus mauvais mot de passe (401), connexion ADMIN cookie HttpOnly, reload F5 et déconnexion", async () => {
    const unauth = await bfetch("/api/auth/me");
    assert.equal(unauth.status, 401);

    const bad = await bfetch("/api/auth/login", "POST", {
      identifier: "EDU-GSSE-ADM",
      password: "mauvais-mot-de-passe-uat!",
    });
    assert.equal(bad.status, 401);

    const okLogin = await bfetch("/api/auth/login", "POST", {
      identifier: "EDU-GSSE-ADM",
      password: creds["EDU-GSSE-ADM"],
    });
    assert.equal(okLogin.status, 200);
    assert.equal(okLogin.json?.session?.role, "ADMIN");

    // Rechargement réel du navigateur (F5) sur Flutter Web
    await page.reload({ waitUntil: "networkidle", timeout: 45000 });
    await page.waitForFunction(
      () => Boolean(document.querySelector("flutter-view, flt-glass-pane, canvas")),
      { timeout: 30000 },
    );
    await page.waitForTimeout(2500);

    // Vérifie que la session cookie HttpOnly a survécu au reload
    const afterReload = await bfetch("/api/auth/me");
    assert.equal(afterReload.status, 200);
    assert.equal(afterReload.json?.session?.loginId, "EDU-GSSE-ADM");
    await page.screenshot({ path: path.join(SHOT_DIR, "03-flutter-authenticated-dashboard-1440x900.png") });
    notice(`WEB-02 badLogin=401 adminLogin=200 reloadSession=200 role=${afterReload.json?.session?.role}`);
  });

  await check("WEB-08", "Aucun token d'authentification dans localStorage ni sessionStorage (cookie HttpOnly uniquement)", async () => {
    const storage = await page.evaluate(() => ({
      localKeys: Object.keys(window.localStorage),
      sessionKeys: Object.keys(window.sessionStorage),
    }));
    const cookies = await context.cookies(BASE);
    const sessionCookie = cookies.find((c) => /session|edu/i.test(c.name));
    assert.equal(storage.localKeys.length, 0, `localStorage non vide: ${storage.localKeys.join(",")}`);
    assert.equal(storage.sessionKeys.length, 0, `sessionStorage non vide: ${storage.sessionKeys.join(",")}`);
    assert.ok(sessionCookie, "Cookie de session introuvable");
    assert.equal(sessionCookie.httpOnly, true, "Le cookie de session doit être HttpOnly");
    notice(`WEB-08 localStorage=0 sessionStorage=0 httpOnlyCookie=${sessionCookie.httpOnly} sameSite=${sessionCookie.sameSite}`);
  });

  // ── WEB-04 & WEB-05 : 14 modules réels via cookie HttpOnly ADMIN ──────────
  let parentUserId = null;
  await check("WEB-05", "Consultation des 14 modules métier via session cookie navigateur ADMIN", async () => {
    const endpoints = [
      "/api/data/establishments",
      "/api/academic-years",
      "/api/data/students",
      "/api/data/parent_student_links",
      "/api/data/teachers",
      "/api/data/classes",
      "/api/data/subjects",
      "/api/data/course_sessions",
      "/api/data/grades",
      "/api/data/attendance",
      "/api/data/payments",
      "/api/data/digital_documents",
      "/api/data/messages",
      "/api/knowledge",
    ];
    const statuses = {};
    for (const ep of endpoints) {
      const r = await bfetch(ep);
      statuses[ep] = r.status;
      assert.equal(r.status, 200, `GET ${ep} attendu 200, reçu ${r.status}`);
    }
    const parLinks = await bfetch("/api/data/parent_student_links");
    if (Array.isArray(parLinks.json) && parLinks.json.length > 0) {
      parentUserId = parLinks.json[0].parent_user_id;
    }
    const notif = await bfetch("/api/notifications");
    assert.equal(notif.status, 200);
    assert.equal(typeof notif.json?.unread, "number");
    notice(`WEB-05 modules=14/14_HTTP_200 notificationsUnread=${notif.json?.unread}`);
  });

  // ── WEB-06 : Messagerie (minuscules strictes + nettoyage) ─────────────────
  await check("WEB-06", "Messagerie cookie navigateur: 'parent' -> 201, 'PARENT' -> 400, lecture + DELETE", async () => {
    assert.ok(parentUserId, "Aucun parent_student_links trouvé pour WEB-06");
    const upper = await bfetch("/api/data/messages", "POST", {
      recipient_id: parentUserId,
      recipient_type: "PARENT",
      subject: "Test majuscule",
      body: "Doit être refusé 400",
    });
    assert.equal(upper.status, 400);

    const sent = await bfetch("/api/data/messages", "POST", {
      recipient_id: parentUserId,
      recipient_type: "parent",
      subject: "UAT Web WEB-06",
      body: "Message navigateur réel — accents é è ê à ç œ.",
    });
    assert.equal(sent.status, 201);
    const id = sent.json?.id;
    assert.ok(id);
    const listed = await bfetch("/api/data/messages");
    assert.ok(listed.json.some((m) => m.id === id));
    const del = await bfetch(`/api/data/messages/${id}`, "DELETE");
    assert.equal(del.status, 200);
    notice(`WEB-06 upper=400 lower=201 read=true deleted=200`);
  });

  // ── ROBUSTESSE : 400 / 403 / 404 / logout revocation ──────────────────────
  await check("ROB-01", "Robustesse serveur: table inconnue 400, ligne absente 404, PUT settings ADMIN 403", async () => {
    const badTable = await bfetch("/api/data/table_inexistante");
    assert.equal(badTable.status, 400);
    const missingRow = await bfetch("/api/data/course_sessions/id-inexistant-uat", "DELETE");
    assert.equal(missingRow.status, 404);
    const forbiddenSettings = await bfetch("/api/settings", "PUT", {
      provider: "ollama",
      model: "",
      length: "standard",
    });
    assert.equal(forbiddenSettings.status, 403);
    notice(`ROB-01 badTable=400 missingRow=404 adminPutSettings=403`);
  });

  await check("WEB-02-LOGOUT", "Déconnexion réelle cookie navigateur -> /api/auth/me retourne 401", async () => {
    const lo = await bfetch("/api/auth/logout", "POST");
    assert.equal(lo.status, 200);
    const me = await bfetch("/api/auth/me");
    assert.equal(me.status, 401);
    notice("WEB-02-LOGOUT logout=200 meAfterLogout=401");
  });

  // ── WEB-03 : Vérification TEACHER / PARENT / STUDENT via cookie ───────────
  await check("WEB-03", "Rôles TEACHER/PARENT/STUDENT : permissions cookie HttpOnly refusées en 403", async () => {
    // TEACHER
    const tLogin = await bfetch("/api/auth/login", "POST", {
      identifier: "EDU-GSSE-PROF",
      password: creds["EDU-GSSE-PROF"],
    });
    assert.equal(tLogin.status, 200);
    const tTt = await bfetch("/api/data/course_sessions", "POST", {
      class_id: "demo-cls-2ndes",
      subject_id: "sub-x",
      day_of_week: 6,
      start_time: "21:00",
      end_time: "22:00",
    });
    assert.equal(tTt.status, 403);
    await bfetch("/api/auth/logout", "POST");

    // PARENT
    const pLogin = await bfetch("/api/auth/login", "POST", {
      identifier: "EDU-GSSE-PAR",
      password: creds["EDU-GSSE-PAR"],
    });
    assert.equal(pLogin.status, 200);
    const pQr = await bfetch("/api/qr/attendance/scan", "POST", {
      session_id: "fake",
      student_token: "fake",
    });
    assert.equal(pQr.status, 403);
    await bfetch("/api/auth/logout", "POST");

    // STUDENT
    const sLogin = await bfetch("/api/auth/login", "POST", {
      identifier: "EDU-GSSE-ELV",
      password: creds["EDU-GSSE-ELV"],
    });
    assert.equal(sLogin.status, 200);
    const sCreate = await bfetch("/api/students/directory", "POST", {
      accountId: "fake",
      first_name: "X",
      last_name: "Y",
    });
    assert.equal(sCreate.status, 403);
    const sGrades = await bfetch("/api/data/grades");
    assert.equal(sGrades.status, 200);
    assert.ok(new Set(sGrades.json.map((g) => g.student_id)).size <= 1);
    await bfetch("/api/auth/logout", "POST");

    notice("WEB-03 teacherTimetableWrite=403 parentQrScan=403 studentCreate=403 studentGradesIsolated=true");
  });

  // ── Bilan console navigateur ──────────────────────────────────────────────
  notice(`BROWSER_CONSOLE_ERRORS=${consoleErrors.length} PAGE_ERRORS=${pageErrors.length} HTTP_5XX=${http5xx.length}`);
  if (consoleErrors.length > 0) {
    console.log("CONSOLE_ERRORS_SAMPLE:", JSON.stringify(consoleErrors.slice(0, 5)));
  }

  await browser.close();

  for (const n of notices) {
    console.log(`::notice::${n}`);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== RÉSUMÉ PLAYWRIGHT UAT WEB : ${results.length - failed.length}/${results.length} PASS ===`);
  console.log(`::notice::UAT_WEB_SUMMARY=${results.length - failed.length}/${results.length} PASS`);
  if (failed.length > 0) {
    for (const f of failed) {
      console.log(`::error::UAT_WEB_FAIL: ${f.id} ${f.label} -> ${f.error}`);
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("::error::UAT_WEB_FATAL:", err?.message || err);
  process.exit(1);
});
