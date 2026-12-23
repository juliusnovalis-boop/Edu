// Recette UTILISATEUR RÉELLE EduGabon Flutter Web (Playwright Chromium + sémantique Flutter).
//
// Règles STRICTES respectées :
// 1. ZÉRO `fetch`, ZÉRO `XMLHttpRequest`, ZÉRO appel API direct pour déclencher une opération métier.
//    Toutes les actions sont réalisées par clics, saisies clavier, sélections et navigation réels.
// 2. Les requêtes réseau sont UNIQUEMENT observées (`page.on('request')`, `page.on('response')`).
// 3. Aucun secret, mot de passe, jeton ou cookie n'est jamais écrit dans les logs ou artefacts.
// 4. Aucun faux PASS : chaque scénario non abouti reste FAIL / BLOCKED / NOT TESTED avec preuve.
// 5. Enregistrement d'une trace Playwright complète (`trace.zip`), captures d'écran, journal console brut
//    et rapport JSON structuré dans `OUT_DIR`.

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = (process.env.UAT_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
const APP_PATH = process.env.UAT_APP_PATH || "/flutter/";
const APP_URL = `${BASE}${APP_PATH}`;
const PW_FILE = process.env.DEMO_PW_FILE || "/tmp/ci-demo-creds.json";
const OUT_DIR = process.env.OUT_DIR || "/tmp/flutter-web-ui-uat";
const SHOT_DIR = path.join(OUT_DIR, "screenshots");
fs.mkdirSync(SHOT_DIR, { recursive: true });

const creds = JSON.parse(fs.readFileSync(PW_FILE, "utf8"));
const secretValues = Object.values(creds).filter((v) => typeof v === "string" && v.length >= 4);

function redact(text) {
  let out = String(text ?? "");
  for (const s of secretValues) {
    out = out.split(s).join("[REDACTED]");
  }
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]");
  out = out.replace(/(cookie["']?\s*[:=]\s*["']?)[^;"'\s]+/gi, "$1[REDACTED]");
  return out;
}

const scenarios = [];
const consoleMessages = [];
const pageErrors = [];
const failedRequests = [];
const apiEvents = [];
const expectedNegatives = [];
let currentPhase = "BOOT";
let observedParentUserId = null;
let observedMessageCreatePayload = null;
let observedClassCreateStatus = null;
let observedClassDeleteStatus = null;
let observedMessageCreateStatus = null;
let observedMessageDeleteStatus = null;
let observedAdminSettingsStatus = null;
let observedParentQrStatus = null;
let observedStudentDirStatus = null;
let shotCount = 0;

function markExpectedNegative(method, pathPrefix, status) {
  expectedNegatives.push({ phase: currentPhase, method, pathPrefix, status });
}

function isExpectedNegativeConsole(text) {
  const m = text.match(/Failed to load resource: the server responded with a status of (\d{3})/i);
  if (!m) return false;
  const status = Number(m[1]);
  return [400, 401, 403, 404].includes(status) && expectedNegatives.some((e) => e.status === status);
}

function classifyConsoleError(text) {
  if (/RenderFlex|A RenderFlex overflowed|Flutter|CanvasKit|EXCEPTION CAUGHT BY|Assertion failed/i.test(text)) {
    return "FLUTTER_ERROR";
  }
  if (/TypeError|ReferenceError|SyntaxError|RangeError|Uncaught/i.test(text)) {
    return "JS_ERROR";
  }
  if (/Failed to load resource: the server responded with a status of (400|401|403|404)/i.test(text)) {
    return isExpectedNegativeConsole(text) ? "EXPECTED_HTTP_NEGATIVE" : "HTTP_CLIENT_ERROR";
  }
  if (/Failed to load resource|net::ERR_|404 \(Not Found\)|status of 5\d\d/i.test(text)) {
    return "RESOURCE_ERROR";
  }
  return "BLOCKING_OTHER";
}

async function shot(page, name) {
  shotCount += 1;
  const file = path.join(SHOT_DIR, `${String(shotCount).padStart(2, "0")}-${name}.png`);
  try {
    await page.screenshot({ path: file, fullPage: false, timeout: 15000 });
    return path.basename(file);
  } catch (err) {
    console.log(`WARN screenshot ${name}: ${redact(err?.message)}`);
    return null;
  }
}

async function record(id, group, label, fn) {
  currentPhase = id;
  const start = Date.now();
  const apiStart = apiEvents.length;
  const errStart = pageErrors.length;
  const consStart = consoleMessages.length;
  try {
    const detail = await fn();
    scenarios.push({
      id,
      group,
      label,
      status: "PASS",
      ms: Date.now() - start,
      detail: redact(detail || "ok"),
      pageErrors: pageErrors.length - errStart,
      consoleErrors: consoleMessages.slice(consStart).filter((c) => c.type === "error").length,
      apiCount: apiEvents.length - apiStart,
    });
    console.log(`PASS [${id}] (${Date.now() - start}ms): ${redact(detail || label)}`);
  } catch (err) {
    scenarios.push({
      id,
      group,
      label,
      status: "FAIL",
      ms: Date.now() - start,
      detail: redact(err?.message || String(err)),
      pageErrors: pageErrors.length - errStart,
      consoleErrors: consoleMessages.slice(consStart).filter((c) => c.type === "error").length,
      apiCount: apiEvents.length - apiStart,
    });
    console.log(`FAIL [${id}] (${Date.now() - start}ms): ${redact(err?.message || err)}`);
  }
}

function recordStatus(id, group, label, status, detail) {
  scenarios.push({ id, group, label, status, ms: 0, detail: redact(detail), pageErrors: 0, consoleErrors: 0, apiCount: 0 });
  console.log(`${status} [${id}]: ${redact(detail)}`);
}

// ── Helpers d'accessibilité / sémantique Flutter Web ─────────────────────────
async function waitForFlutterAndEnableSemantics(page, timeoutMs = 40000) {
  await page.waitForFunction(
    () => Boolean(document.querySelector("flutter-view, flt-glass-pane, canvas")),
    { timeout: timeoutMs },
  );
  await page.waitForTimeout(1200);

  // Active l'arbre DOM sémantique natif de Flutter Web (aucune modification du code applicatif)
  for (let attempt = 0; attempt < 10; attempt++) {
    const count = await page.evaluate(() => document.querySelectorAll("flt-semantics, [role='button'], input, textarea").length);
    if (count >= 3) return count;

    await page.evaluate(() => {
      const ph = document.querySelector("flt-semantics-placeholder");
      if (ph) {
        ph.focus();
        ph.click();
        ph.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      }
      const btn = document.querySelector("[aria-label='Enable accessibility']");
      if (btn) {
        btn.click();
      }
    });
    await page.waitForTimeout(700);
  }
  return await page.evaluate(() => document.querySelectorAll("flt-semantics, [role='button'], input, textarea").length);
}

async function getSemanticTextDump(page) {
  return await page.evaluate(() => {
    const parts = [];
    const seen = new Set();
    const nodes = document.querySelectorAll("flt-semantics, input, textarea, [aria-label], [role]");
    for (const el of nodes) {
      const label = (el.getAttribute("aria-label") || "").trim();
      const txt = (el.textContent || "").trim().replace(/\s+/g, " ");
      const val = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : "";
      for (const s of [label, txt, val]) {
        if (s && s.length <= 240 && !seen.has(s)) {
          seen.add(s);
          parts.push(s);
        }
      }
    }
    return parts.join(" | ");
  });
}

async function getSemanticTexts(page) {
  return await page.evaluate(() => {
    const out = [];
    const seen = new Set();
    for (const el of document.querySelectorAll("flt-semantics, input, textarea, [aria-label], [role]")) {
      const a = (el.getAttribute("aria-label") || "").trim();
      const t = (el.childElementCount === 0 ? el.textContent || "" : "").trim().replace(/\s+/g, " ");
      for (const s of [a, t]) {
        if (s && !seen.has(s)) {
          seen.add(s);
          out.push(s);
        }
      }
    }
    return out;
  });
}

async function waitForSemanticText(page, substring, timeoutMs = 15000) {
  const target = substring.toLowerCase();
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const dump = (await getSemanticTextDump(page)).toLowerCase();
    if (dump.includes(target)) return true;
    await page.waitForTimeout(350);
  }
  return false;
}

async function waitForLoadingGone(page, timeoutMs = 15000) {
  const start = Date.now();
  await page.waitForTimeout(500);
  while (Date.now() - start < timeoutMs) {
    const dump = await getSemanticTextDump(page);
    if (!/Chargement\.\.\.|Chargement des indicateurs|Vérification de la session/i.test(dump)) {
      break;
    }
    await page.waitForTimeout(350);
  }
  await page.waitForTimeout(450);
}

async function clickSemantic(page, label, { exact = false, role = null, maxX = null, timeoutMs = 10000 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = await page.evaluate(
      ({ target, isExact, reqRole, xLimit }) => {
        const want = target.toLowerCase();
        const nodes = Array.from(document.querySelectorAll("flt-semantics, [role], button, a"));
        let best = null;
        let bestScore = -1;
        for (const el of nodes) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if (xLimit !== null && r.left > xLimit) continue;
          const elRole = (el.getAttribute("role") || "").toLowerCase();
          if (reqRole && elRole !== reqRole.toLowerCase()) continue;
          const aria = (el.getAttribute("aria-label") || "").trim();
          const txt = (el.textContent || "").trim().replace(/\s+/g, " ");
          const ariaL = aria.toLowerCase();
          const txtL = txt.toLowerCase();
          const matchExact = ariaL === want || txtL === want;
          const matchPart = !isExact && (ariaL.includes(want) || txtL.includes(want));
          if (!matchExact && !matchPart) continue;
          let score = matchExact ? 100 : 50;
          if (elRole === "button" || elRole === "menuitem" || elRole === "option" || elRole === "tab" || elRole === "link") score += 20;
          if (el.childElementCount === 0) score += 10;
          // Préfère le nœud le plus précis (plus petite boîte englobante)
          score -= Math.min(30, Math.floor((r.width * r.height) / 10000));
          if (score > bestScore) {
            bestScore = score;
            best = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, aria, txt: txt.slice(0, 60), elRole };
          }
        }
        return best;
      },
      { target: label, isExact: exact, reqRole: role, xLimit: maxX },
    );
    if (found) {
      await page.mouse.click(found.x, found.y);
      await page.waitForTimeout(300);
      return found;
    }
    await page.waitForTimeout(300);
  }
  const sample = (await getSemanticTexts(page)).slice(0, 35).join(" / ");
  throw new Error(`Élément sémantique introuvable: "${label}" (role=${role || "*"}). Visibles: ${sample}`);
}

async function hasSemanticLabel(page, label, { exact = false, role = null, maxX = null } = {}) {
  return await page.evaluate(
    ({ target, isExact, reqRole, xLimit }) => {
      const want = target.toLowerCase();
      for (const el of document.querySelectorAll("flt-semantics, [role], button, a")) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (xLimit !== null && r.left > xLimit) continue;
        const elRole = (el.getAttribute("role") || "").toLowerCase();
        if (reqRole && elRole !== reqRole.toLowerCase()) continue;
        const ariaL = (el.getAttribute("aria-label") || "").trim().toLowerCase();
        const txtL = (el.textContent || "").trim().replace(/\s+/g, " ").toLowerCase();
        if (ariaL === want || txtL === want) return true;
        if (!isExact && (ariaL.includes(want) || txtL.includes(want))) return true;
      }
      return false;
    },
    { target: label, isExact: exact, reqRole: role, xLimit: maxX },
  );
}

async function fillSemanticInput(page, label, value, { indexFallback = null } = {}) {
  const start = Date.now();
  while (Date.now() - start < 10000) {
    const info = await page.evaluate(
      ({ target, idxFb }) => {
        const want = target.toLowerCase();
        const inputs = Array.from(document.querySelectorAll("input, textarea")).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        for (const inp of inputs) {
          const candidates = [
            inp.getAttribute("aria-label") || "",
            inp.getAttribute("placeholder") || "",
            inp.closest("flt-semantics")?.getAttribute("aria-label") || "",
            inp.parentElement?.getAttribute("aria-label") || "",
            inp.parentElement?.parentElement?.getAttribute("aria-label") || "",
          ].map((s) => s.toLowerCase());
          if (candidates.some((c) => c === want || c.includes(want))) {
            const r = inp.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, matched: candidates.find((c) => c.includes(want)) };
          }
        }
        // Fallback : flt-semantics portant aria-label (rôle textbox) qui focus un input au clic
        const semNodes = Array.from(document.querySelectorAll("flt-semantics[role='textbox'], flt-semantics")).filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return false;
          const a = (el.getAttribute("aria-label") || "").trim().toLowerCase();
          return a === want || a.includes(want);
        });
        if (semNodes.length > 0) {
          // Préfère textbox si présent
          const tb = semNodes.find((n) => n.getAttribute("role") === "textbox") || semNodes[0];
          const r = tb.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, matched: tb.getAttribute("aria-label") };
        }
        if (idxFb !== null && inputs[idxFb]) {
          const r = inputs[idxFb].getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, matched: `index:${idxFb}` };
        }
        return null;
      },
      { target: label, idxFb: indexFallback },
    );

    if (info) {
      await page.mouse.click(info.x, info.y);
      await page.waitForTimeout(200);
      await page.keyboard.press("Control+a");
      await page.keyboard.press("Backspace");
      if (value !== "") {
        await page.keyboard.type(value, { delay: 12 });
      }
      await page.waitForTimeout(200);
      return info;
    }
    await page.waitForTimeout(300);
  }
  const sample = (await getSemanticTexts(page)).slice(0, 35).join(" / ");
  throw new Error(`Champ texte introuvable: "${label}". Visibles: ${sample}`);
}

// Clique le bouton icône Supprimer sur la ligne contenant `rowTitle`
async function clickDeleteButtonForRow(page, rowTitle) {
  const pos = await page.evaluate((title) => {
    const want = title.toLowerCase();
    // 1. Trouve le nœud de texte contenant le titre de la ligne synthétique
    let titleRect = null;
    for (const el of document.querySelectorAll("flt-semantics, span, div")) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.height > 120) continue;
      const aria = (el.getAttribute("aria-label") || "").toLowerCase();
      const txt = (el.childElementCount === 0 ? el.textContent || "" : "").toLowerCase();
      if (aria.includes(want) || txt.includes(want)) {
        titleRect = r;
        break;
      }
    }
    if (!titleRect) return { error: `Ligne introuvable: ${title}` };
    const rowMidY = titleRect.top + titleRect.height / 2;

    // 2. Cherche le bouton Supprimer sur la même rangée horizontale (ou le plus proche verticalement)
    let best = null;
    let bestDist = Infinity;
    for (const el of document.querySelectorAll("flt-semantics, [role='button'], button")) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const aria = (el.getAttribute("aria-label") || "").trim().toLowerCase();
      if (aria === "supprimer" || aria.includes("supprimer")) {
        const dist = Math.abs(r.top + r.height / 2 - rowMidY);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x: r.left + r.width / 2, y: r.top + r.height / 2, dist, aria };
        }
      }
    }
    if (!best || bestDist > 90) {
      return { error: `Bouton Supprimer absent près de "${title}" (minDist=${bestDist})` };
    }
    return best;
  }, rowTitle);

  if (pos.error) throw new Error(pos.error);
  await page.mouse.click(pos.x, pos.y);
  await page.waitForTimeout(450);
  return pos;
}

async function loginViaUi(page, identifier, password, { expectSuccess = true } = {}) {
  await fillSemanticInput(page, "Identifiant ou e-mail", identifier, { indexFallback: 0 });
  await fillSemanticInput(page, "Mot de passe", password, { indexFallback: 1 });
  const respPromise = page.waitForResponse(
    (r) => r.url().includes("/api/auth/login") && r.request().method() === "POST",
    { timeout: 12000 },
  ).catch(() => null);
  await clickSemantic(page, "Se connecter", { role: "button", timeoutMs: 8000 });
  const resp = await respPromise;
  if (expectSuccess) {
    if (!resp || resp.status() !== 200) {
      throw new Error(`Login UI ${identifier} attendu 200, reçu ${resp ? resp.status() : "timeout"}`);
    }
    const ok = await waitForSemanticText(page, "Tableau de bord", 15000);
    if (!ok) throw new Error(`Écran Tableau de bord non affiché après connexion ${identifier}`);
    await waitForLoadingGone(page, 12000);
  }
  return resp ? resp.status() : null;
}

async function logoutViaUi(page) {
  const apiBefore = apiEvents.length;
  const respPromise = page.waitForResponse(
    (r) => r.url().includes("/api/auth/logout") && r.request().method() === "POST",
    { timeout: 10000 },
  ).catch(() => null);
  await clickSemantic(page, "Se déconnecter", { role: "button", timeoutMs: 8000 });
  const resp = await respPromise;
  const backToLogin = await waitForSemanticText(page, "Connexion à votre espace", 12000);
  if (!backToLogin) throw new Error("Écran de connexion non affiché après déconnexion");
  // Attend un bref instant pour détecter toute requête parasite post-logout (ANO-LOGOUT-401)
  await page.waitForTimeout(900);
  const afterLogoutApis = apiEvents.slice(apiBefore).filter((a) => a.path !== "/api/auth/logout");
  if (afterLogoutApis.length > 0) {
    throw new Error(`Requêtes parasites après logout (ANO-LOGOUT-401): ${JSON.stringify(afterLogoutApis)}`);
  }
  return resp ? resp.status() : null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
  const page = await context.newPage();

  // Observation passive des événements console, JS et réseau (ZÉRO fetch direct)
  page.on("pageerror", (err) => {
    pageErrors.push({ phase: currentPhase, message: redact(err.message) });
  });
  page.on("console", (msg) => {
    const type = msg.type();
    if (type === "error" || type === "warning") {
      const text = redact(msg.text());
      consoleMessages.push({
        phase: currentPhase,
        type,
        category: type === "error" ? classifyConsoleError(text) : "WARNING",
        text: text.slice(0, 500),
      });
    }
  });
  page.on("requestfailed", (req) => {
    failedRequests.push({
      phase: currentPhase,
      method: req.method(),
      url: req.url(),
      error: req.failure()?.errorText || "failed",
    });
  });
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/api/data/messages") && req.method() === "POST") {
      try {
        const pd = req.postDataJSON();
        observedMessageCreatePayload = {
          hasRecipientId: Boolean(pd?.recipient_id),
          recipient_type: pd?.recipient_type,
          hasSubject: Boolean(pd?.subject),
          hasBody: Boolean(pd?.body),
        };
      } catch {
        observedMessageCreatePayload = { parseError: true };
      }
    }
  });
  page.on("response", async (res) => {
    const url = res.url();
    if (!url.includes("/api/")) return;
    let urlPath = url;
    try {
      urlPath = new URL(url).pathname;
    } catch { /* ignore */ }
    const method = res.request().method();
    const status = res.status();
    apiEvents.push({ phase: currentPhase, method, path: urlPath, status });

    if (method === "POST" && urlPath === "/api/data/classes") observedClassCreateStatus = status;
    if (method === "DELETE" && urlPath.startsWith("/api/data/classes/")) observedClassDeleteStatus = status;
    if (method === "POST" && urlPath === "/api/data/messages") observedMessageCreateStatus = status;
    if (method === "DELETE" && urlPath.startsWith("/api/data/messages/")) observedMessageDeleteStatus = status;
    if (method === "GET" && urlPath === "/api/settings") observedAdminSettingsStatus = status;
    if (method === "GET" && urlPath === "/api/qr/attendance/sessions") observedParentQrStatus = status;
    if (method === "GET" && urlPath === "/api/students/directory") observedStudentDirStatus = status;

    // Capture passive d'un parent_user_id réel depuis la réponse UI du module Parents
    if (method === "GET" && (urlPath === "/api/data/parent_student_links" || urlPath === "/api/data/parents") && status === 200 && !observedParentUserId) {
      try {
        const body = await res.json();
        if (Array.isArray(body) && body.length > 0) {
          const id = body[0].parent_user_id || body[0].user_id || body[0].id;
          if (id) observedParentUserId = String(id);
        }
      } catch { /* ignore */ }
    }
  });

  // ── A. AUTHENTIFICATION RÉELLE VIA L'INTERFACE ────────────────────────────
  await record("A1-OPEN", "A-Auth", "Ouverture /flutter/ + activation sémantique Flutter Web", async () => {
    // Au démarrage non authentifié, Flutter appelle GET /api/auth/me -> 401 attendu
    markExpectedNegative("GET", "/api/auth/me", 401);
    const res = await page.goto(APP_URL, { waitUntil: "networkidle", timeout: 45000 });
    if (res?.status() !== 200) throw new Error(`GET ${APP_URL} attendu 200, reçu ${res?.status()}`);
    const semCount = await waitForFlutterAndEnableSemantics(page);
    const hasLogin = await waitForSemanticText(page, "Connexion à votre espace", 15000);
    if (!hasLogin) throw new Error(`Écran de login absent (semanticsCount=${semCount})`);
    await shot(page, "A1-login-initial");
    return `HTTP=200 semanticsNodes=${semCount} title="${await page.title()}"`;
  });

  await record("A2-BAD-LOGIN", "A-Auth", "Saisie identifiants incorrects -> erreur UI + HTTP 401", async () => {
    markExpectedNegative("POST", "/api/auth/login", 401);
    const st = await loginViaUi(page, "EDU-GSSE-ADM", "mauvais-mot-de-passe-uat-ui!", { expectSuccess: false });
    if (st !== 401) throw new Error(`POST /api/auth/login attendu 401, reçu ${st}`);
    await page.waitForTimeout(600);
    const dump = await getSemanticTextDump(page);
    const hasErr = /incorrect|invalide|refus|échoué|identifiant/i.test(dump);
    if (!hasErr) throw new Error(`Message d'erreur non visible dans l'UI après 401. Dump: ${dump.slice(0, 260)}`);
    await shot(page, "A2-login-invalid-error");
    return `loginStatus=${st} errorBannerVisible=true`;
  });

  await record("A3-ADMIN-LOGIN", "A-Auth", "Connexion ADMIN réelle par clavier + accès Tableau de bord", async () => {
    const st = await loginViaUi(page, "EDU-GSSE-ADM", creds["EDU-GSSE-ADM"], { expectSuccess: true });
    await shot(page, "A3-dashboard-admin");
    // Diagnostic DOM sémantique complet du Dashboard (sidebar + contenu + éventuel shadowRoot)
    const diag = await page.evaluate(() => {
      const fv = document.querySelector("flutter-view");
      const gp = document.querySelector("flt-glass-pane");
      const hasFvShadow = Boolean(fv && fv.shadowRoot);
      const hasGpShadow = Boolean(gp && gp.shadowRoot);
      const semHost = document.querySelector("flt-semantics-host");
      const allSem = semHost
        ? Array.from(semHost.querySelectorAll("*")).map((el) => ({
            id: el.id || "",
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute("role") || "",
            aria: (el.getAttribute("aria-label") || "").slice(0, 60),
            txt: el.childElementCount === 0 ? (el.textContent || "").trim().slice(0, 40) : "",
            x: Math.round(el.getBoundingClientRect().left),
            y: Math.round(el.getBoundingClientRect().top),
            w: Math.round(el.getBoundingClientRect().width),
            h: Math.round(el.getBoundingClientRect().height),
          }))
        : [];
      return {
        hasFvShadow,
        hasGpShadow,
        hasSemHost: Boolean(semHost),
        totalSemEls: allSem.length,
        compact: allSem.map((n) => `${n.id.replace("flt-semantic-node-","#")}:${n.role||n.tag}@(${n.x},${n.y},${n.w}x${n.h})${n.aria?`[a=${n.aria}]`:""}${n.txt?`[t=${n.txt}]`:""}`),
      };
    });
    fs.writeFileSync(path.join(OUT_DIR, "sidebar-dom-diag.txt"), JSON.stringify(diag));
    return `loginStatus=${st} dashboardVisible=true totalSemEls=${diag.totalSemEls}`;
  });

  await record("A4-RELOAD-SESSION", "A-Auth", "Reload F5 -> persistance session HttpOnly + storage vide", async () => {
    await page.reload({ waitUntil: "networkidle", timeout: 45000 });
    await waitForFlutterAndEnableSemantics(page);
    const ok = await waitForSemanticText(page, "Tableau de bord", 15000);
    if (!ok) throw new Error("Session perdue après F5 (Tableau de bord absent)");
    await waitForLoadingGone(page, 12000);
    const storage = await page.evaluate(() => ({
      local: Object.keys(window.localStorage).length,
      session: Object.keys(window.sessionStorage).length,
    }));
    const cookies = await context.cookies(BASE);
    const sessCookie = cookies.find((c) => /session|edu/i.test(c.name));
    if (storage.local !== 0 || storage.session !== 0) throw new Error(`Storage non vide: ${JSON.stringify(storage)}`);
    if (!sessCookie || !sessCookie.httpOnly) throw new Error("Cookie de session HttpOnly introuvable");
    return `reloadPersisted=true localStorage=0 sessionStorage=0 httpOnly=true sameSite=${sessCookie.sameSite}`;
  });

  await record("A5-LOGOUT-GUARD", "A-Auth", "Déconnexion UI + blocage accès protégé /#/students", async () => {
    const st = await logoutViaUi(page);
    if (st !== 200) throw new Error(`POST /api/auth/logout attendu 200, reçu ${st}`);
    markExpectedNegative("GET", "/api/auth/me", 401);
    await page.goto(`${APP_URL}#/students`, { waitUntil: "networkidle", timeout: 30000 });
    await waitForFlutterAndEnableSemantics(page);
    const redirected = await waitForSemanticText(page, "Connexion à votre espace", 12000);
    if (!redirected) throw new Error("Route protégée /#/students non redirigée vers /login après déconnexion");
    await shot(page, "A4-after-logout-protected-denied");
    return `logoutStatus=${st} protectedRouteRedirectedToLogin=true`;
  });

  // Reconnexion ADMIN via l'UI pour les scénarios B, C, D, F et E-ADMIN
  await record("A6-ADMIN-RELOGIN", "A-Auth", "Reconnexion ADMIN via formulaire UI pour recette modules", async () => {
    const st = await loginViaUi(page, "EDU-GSSE-ADM", creds["EDU-GSSE-ADM"], { expectSuccess: true });
    return `reloginStatus=${st}`;
  });

  // ── B. NAVIGATION RÉELLE SUR LES 14 MODULES (+ modules complémentaires) ────
  // Chaque module est cliqué dans la barre latérale réelle (`x < 240`).
  // Comme Flutter Web 3.27 ne publie pas les `ListTile` du sidebar dans `flt-semantics`
  // (prouvé par DOM_DIAG), on clique par coordonnées réelles après calibration sur B02.
  const modules = [
    { id: "B01", idx: 0, menu: "Tableau de bord", heading: "Tableau de bord", route: "#/dashboard", shotName: "B01-dashboard" },
    { id: "B02", idx: 1, menu: "Établissements", heading: "Établissements", route: "#/establishments", shotName: null },
    { id: "B03", idx: 2, menu: "Années scolaires", heading: "Années scolaires", route: "#/academic-years", shotName: null },
    { id: "B04", idx: 3, menu: "Élèves", heading: "Élèves", route: "#/students", shotName: "B04-students" },
    { id: "B05", idx: 4, menu: "Parents", heading: "Parents", route: "#/parents", shotName: "B05-parents" },
    { id: "B06", idx: 5, menu: "Enseignants", heading: "Enseignants", route: "#/teachers", shotName: null },
    { id: "B07", idx: 6, menu: "Classes", heading: "Classes", route: "#/classes", shotName: "B07-classes" },
    { id: "B08", idx: 7, menu: "Matières", heading: "Matières", route: "#/subjects", shotName: null },
    { id: "B09", idx: 8, menu: "Emploi du temps", heading: "Emploi du temps", route: "#/timetable", shotName: "B09-timetable" },
    { id: "B10", idx: 9, menu: "Notes", heading: "Notes", route: "#/grades", shotName: null },
    { id: "B11", idx: 10, menu: "Bulletins PDF", heading: "Bulletins", route: "#/report-cards", shotName: "B11-report-cards" },
    { id: "B12", idx: 11, menu: "Présences", heading: "Présences", route: "#/attendance", shotName: null },
    { id: "B13", idx: 12, menu: "Paiements", heading: "Paiements", route: "#/payments", shotName: "B13-payments" },
    { id: "B14", idx: 13, menu: "Pointage QR", heading: "Pointage QR", route: "#/qr", shotName: "B14-qr" },
    { id: "B15", idx: 14, menu: "Documents", heading: "Documents", route: "#/documents", shotName: null },
    { id: "B16", idx: 15, menu: "Notifications", heading: "Notifications", route: "#/notifications", shotName: "B16-notifications" },
    { id: "B17", idx: 16, menu: "Messagerie", heading: "Messages", route: "#/messaging", shotName: "B17-messaging" },
    { id: "B18", idx: 17, menu: "Bibliothèque", heading: "Bibliothèque", route: "#/knowledge", shotName: null },
    { id: "B19", idx: 18, menu: "Audit", heading: "Audit", route: "#/audit", shotName: "B19-audit" },
  ];

  // Défilement molette barre latérale (items virtualisés dans ListView.builder)

  async function scrollSidebarTop() {
    await page.mouse.move(120, 420);
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, -1000);
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(150);
  }

  async function scrollSidebarBottom() {
    await page.mouse.move(120, 420);
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, 1000);
      await page.waitForTimeout(80);
    }
    await page.waitForTimeout(200);
  }

  async function clickSidebarBySemantics(mod) {
    // 1. Recherche sémantique stricte dans la barre latérale (x < 250) — zéro clic par coordonnées !
    try {
      await clickSemantic(page, mod.menu, { exact: true, maxX: 250, role: "button", timeoutMs: 1800 });
      return "semantics";
    } catch { /* tenter après défilement de la barre latérale */ }

    // 2. Défile vers le haut puis vers le bas (items virtualisés dans ListView.builder)
    await scrollSidebarBottom();
    try {
      await clickSemantic(page, mod.menu, { exact: true, maxX: 250, role: "button", timeoutMs: 1800 });
      return "semantics_scrolled_bot";
    } catch { /* tenter en haut */ }

    await scrollSidebarTop();
    await clickSemantic(page, mod.menu, { exact: true, maxX: 250, role: "button", timeoutMs: 2500 });
    return "semantics_scrolled_top";
  }

  for (const mod of modules) {
    await record(mod.id, "B-Navigation", `Navigation UI → ${mod.menu}`, async () => {
      const apiBefore = apiEvents.length;
      const navMethod = await clickSidebarBySemantics(mod);
      await waitForLoadingGone(page, 12000);
      const ok = await waitForSemanticText(page, mod.heading, 10000);
      if (!ok) throw new Error(`Titre "${mod.heading}" absent après clic sémantique "${mod.menu}"`);
      const rect = await page.evaluate(() => {
        const el = document.querySelector("flutter-view, flt-glass-pane, canvas");
        const r = el ? el.getBoundingClientRect() : { width: 0, height: 0 };
        return { w: Math.round(r.width), h: Math.round(r.height) };
      });
      if (rect.w < 300 || rect.h < 300) throw new Error(`Zone de rendu invalide: ${rect.w}x${rect.h}`);
      const newApis = apiEvents.slice(apiBefore);
      const apiErrs = newApis.filter((a) => a.status >= 500);
      if (apiErrs.length > 0) throw new Error(`HTTP 5xx observé: ${JSON.stringify(apiErrs)}`);
      if (mod.shotName) await shot(page, mod.shotName);
      const statusSummary = newApis.map((a) => `${a.status}:${a.path}`).join(",");
      return `nav=${navMethod} heading="${mod.heading}" apis=[${statusSummary || "cache"}]`;
    });
  }

  // ── C. FORMULAIRES ET CRUD RÉEL (Classes : validation, annulation, création, suppression UI par nom accessible)
  const syntheticClassName = `UAT-UI-CLASSE-${Date.now().toString().slice(-6)}`;
  await record("C1-CRUD-CLASSES", "C-Forms-CRUD", "Classes : validation vide, annulation, dropdown, création, affichage et suppression UI par nom accessible", async () => {
    try {
      await clickSidebarBySemantics(modules[6]); // Classes
    } catch {
      await page.goto(`${APP_URL}#/classes`, { waitUntil: "networkidle", timeout: 30000 });
      await waitForFlutterAndEnableSemantics(page);
    }
    await waitForLoadingGone(page, 10000);

    // 1. Ouverture formulaire
    await clickSemantic(page, "Ajouter", { role: "button", timeoutMs: 8000 });
    if (!(await waitForSemanticText(page, "Ajouter — Classes", 6000))) {
      throw new Error("Dialogue Ajouter — Classes non ouvert");
    }
    await shot(page, "C1-classes-dialog-open");

    // 2. Validation des champs obligatoires (soumission vide)
    await clickSemantic(page, "Créer", { role: "button", timeoutMs: 6000 });
    await page.waitForTimeout(400);
    const hasRequired = await waitForSemanticText(page, "Champ requis", 5000);
    if (!hasRequired) throw new Error("Message 'Champ requis' absent lors de la soumission vide");
    await shot(page, "C2-classes-validation-error");

    // 3. Annulation (aucune création serveur)
    const classPostsBeforeCancel = apiEvents.filter((a) => a.method === "POST" && a.path === "/api/data/classes").length;
    await clickSemantic(page, "Annuler", { role: "button", timeoutMs: 6000 });
    await page.waitForTimeout(400);
    const classPostsAfterCancel = apiEvents.filter((a) => a.method === "POST" && a.path === "/api/data/classes").length;
    if (classPostsAfterCancel !== classPostsBeforeCancel) {
      throw new Error("Un POST /api/data/classes a été déclenché malgré l'annulation !");
    }

    // 4. Réouverture, saisie synthétique + sélection liste déroulante Niveau = Lycée
    await clickSemantic(page, "Ajouter", { role: "button", timeoutMs: 8000 });
    await waitForSemanticText(page, "Ajouter — Classes", 6000);
    await fillSemanticInput(page, "Nom de la classe", syntheticClassName);

    // Ouvre la liste Niveau (valeur par défaut 'Primaire') et choisit 'Lycée'
    let dropdownChanged = false;
    try {
      await clickSemantic(page, "Primaire", { timeoutMs: 4000 });
      await page.waitForTimeout(350);
      await clickSemantic(page, "Lycée", { exact: true, timeoutMs: 4000 });
      dropdownChanged = true;
    } catch {
      dropdownChanged = false;
    }
    await fillSemanticInput(page, "Capacité", "28");
    await fillSemanticInput(page, "Salle", "B-99");
    await shot(page, "C3-classes-filled");

    // 5. Enregistrement réel
    observedClassCreateStatus = null;
    const createRespPromise = page.waitForResponse(
      (r) => r.url().includes("/api/data/classes") && r.request().method() === "POST",
      { timeout: 10000 },
    ).catch(() => null);
    await clickSemantic(page, "Créer", { role: "button", timeoutMs: 6000 });
    const createResp = await createRespPromise;
    const cStatus = createResp ? createResp.status() : observedClassCreateStatus;
    if (cStatus !== 201 && cStatus !== 200) {
      throw new Error(`POST /api/data/classes attendu 200/201, reçu ${cStatus}`);
    }

    // 6. Vérification apparition dans la liste UI
    await waitForLoadingGone(page, 10000);
    const appeared = await waitForSemanticText(page, syntheticClassName, 10000);
    if (!appeared) throw new Error(`"${syntheticClassName}" introuvable dans l'interface après création`);
    await shot(page, "C4-classes-created");

    // 7. Nettoyage STRICTEMENT via le bouton accessible "Supprimer <nom>" + confirmation
    observedClassDeleteStatus = null;
    await clickSemantic(page, `Supprimer ${syntheticClassName}`, { role: "button", exact: true, timeoutMs: 8000 });
    await page.waitForTimeout(400);
    if (!(await waitForSemanticText(page, "Confirmer la suppression", 5000))) {
      throw new Error("Dialogue de confirmation de suppression non affiché");
    }
    await shot(page, "C5-classes-delete-confirm");
    const delRespPromise = page.waitForResponse(
      (r) => r.url().includes("/api/data/classes/") && r.request().method() === "DELETE",
      { timeout: 10000 },
    ).catch(() => null);
    await clickSemantic(page, "Supprimer", { role: "button", exact: true, timeoutMs: 5000 });
    const delResp = await delRespPromise;
    const dStatus = delResp ? delResp.status() : observedClassDeleteStatus;
    if (dStatus !== 200) throw new Error(`DELETE /api/data/classes/{id} attendu 200, reçu ${dStatus}`);
    await waitForLoadingGone(page, 10000);
    const stillThere = await waitForSemanticText(page, syntheticClassName, 1500);
    if (stillThere) throw new Error(`"${syntheticClassName}" toujours visible après suppression UI`);
    await shot(page, "C6-classes-deleted");

    return `validation=Champ_requis cancelNoPost=true dropdownLycee=${dropdownChanged} createHTTP=${cStatus} visibleInList=true deleteA11yBtn=true deleteHTTP=${dStatus} cleaned=true`;
  });

  // ── D. MESSAGERIE RÉELLE (libellés FR + valeur API minuscule + nettoyage UI)
  const syntheticMsgSubject = `UAT-UI-MSG-${Date.now().toString().slice(-6)}`;
  await record("D1-MESSAGING-UI", "D-Messaging", "Messagerie UI : libellés Élève/Parent/Enseignant, payload API 'parent', affichage et suppression UI", async () => {
    if (!observedParentUserId) {
      // Fallback observation passive depuis Parents (navigation navigateur directe si B05 n'a pas pu cliquer la sidebar)
      await page.goto(`${APP_URL}#/parents`, { waitUntil: "networkidle", timeout: 30000 });
      await waitForFlutterAndEnableSemantics(page);
      await waitForLoadingGone(page, 8000);
    }
    if (!observedParentUserId) {
      throw new Error("Aucun parent_user_id observé passivement lors de l'ouverture du module Parents");
    }
    try {
      await clickSidebarBySemantics(modules[16]); // Messagerie
    } catch {
      await page.goto(`${APP_URL}#/messaging`, { waitUntil: "networkidle", timeout: 30000 });
      await waitForFlutterAndEnableSemantics(page);
    }
    await waitForLoadingGone(page, 10000);
    await clickSemantic(page, "Ajouter", { role: "button", timeoutMs: 8000 });
    if (!(await waitForSemanticText(page, "Ajouter — Messages", 6000))) {
      throw new Error("Dialogue Ajouter — Messages non ouvert");
    }

    // Ouvre le sélecteur Type de destinataire (valeur par défaut 'Élève')
    await clickSemantic(page, "Élève", { timeoutMs: 6000 });
    await page.waitForTimeout(450);
    const hasEleve = await hasSemanticLabel(page, "Élève", { exact: true });
    const hasParent = await hasSemanticLabel(page, "Parent", { exact: true });
    const hasTeacher = await hasSemanticLabel(page, "Enseignant", { exact: true });
    await shot(page, "D1-messaging-dropdown-labels");
    if (!hasEleve || !hasParent || !hasTeacher) {
      throw new Error(`Libellés français incomplets: Élève=${hasEleve}, Parent=${hasParent}, Enseignant=${hasTeacher}`);
    }

    // Sélectionne 'Parent'
    await clickSemantic(page, "Parent", { exact: true, timeoutMs: 6000 });
    await page.waitForTimeout(300);
    await fillSemanticInput(page, "ID destinataire", observedParentUserId);
    await fillSemanticInput(page, "Objet", syntheticMsgSubject);
    await fillSemanticInput(page, "Message", "Message synthétique UAT UI — accents é è ê à ç œ.");

    // Envoie via bouton Créer et observe la requête + réponse réelle
    observedMessageCreatePayload = null;
    observedMessageCreateStatus = null;
    const msgRespPromise = page.waitForResponse(
      (r) => r.url().includes("/api/data/messages") && r.request().method() === "POST",
      { timeout: 10000 },
    ).catch(() => null);
    await clickSemantic(page, "Créer", { role: "button", timeoutMs: 6000 });
    const msgResp = await msgRespPromise;
    const mStatus = msgResp ? msgResp.status() : observedMessageCreateStatus;
    if (mStatus !== 201 && mStatus !== 200) {
      throw new Error(`POST /api/data/messages attendu 201, reçu ${mStatus} payload=${JSON.stringify(observedMessageCreatePayload)}`);
    }
    if (observedMessageCreatePayload?.recipient_type !== "parent") {
      throw new Error(`recipient_type attendu "parent", observé "${observedMessageCreatePayload?.recipient_type}"`);
    }

    await waitForLoadingGone(page, 10000);
    const msgVisible = await waitForSemanticText(page, syntheticMsgSubject, 10000);
    if (!msgVisible) throw new Error(`Message "${syntheticMsgSubject}" absent de l'interface après envoi`);
    await shot(page, "D2-messaging-sent");

    // Nettoyage STRICTEMENT via le bouton accessible "Supprimer <objet>" + confirmation
    observedMessageDeleteStatus = null;
    await clickSemantic(page, `Supprimer ${syntheticMsgSubject}`, { role: "button", exact: true, timeoutMs: 8000 });
    await page.waitForTimeout(400);
    if (!(await waitForSemanticText(page, "Confirmer la suppression", 5000))) {
      throw new Error("Confirmation de suppression du message absente");
    }
    await shot(page, "D3-messaging-delete-confirm");
    const delPromise = page.waitForResponse(
      (r) => r.url().includes("/api/data/messages/") && r.request().method() === "DELETE",
      { timeout: 10000 },
    ).catch(() => null);
    await clickSemantic(page, "Supprimer", { role: "button", exact: true, timeoutMs: 5000 });
    const delResp = await delPromise;
    const dStatus = delResp ? delResp.status() : observedMessageDeleteStatus;
    if (dStatus !== 200) throw new Error(`DELETE /api/data/messages/{id} attendu 200, reçu ${dStatus}`);
    await waitForLoadingGone(page, 10000);
    const msgStillThere = await waitForSemanticText(page, syntheticMsgSubject, 1500);
    if (msgStillThere) throw new Error(`Message "${syntheticMsgSubject}" toujours visible après suppression UI`);
    await shot(page, "D4-messaging-deleted");

    return `labels=[Élève,Parent,Enseignant] apiRecipientType="${observedMessageCreatePayload?.recipient_type}" createHTTP=${mStatus} deleteA11yBtn=true deleteHTTP=${dStatus} cleaned=true`;
  });

  // ── F. RESPONSIVE (1440x900, 768x1024, 390x844) ────────────────────────────
  await record("F1-RESPONSIVE", "F-Responsive", "Responsive 1440x900, 768x1024, 390x844 + drawer mobile + dialogue Classes mobile", async () => {
    await clickSidebarBySemantics(modules[0]); // Tableau de bord
    await waitForLoadingGone(page, 10000);

    const resultsVp = [];
    for (const vp of [
      { name: "desktop", w: 1440, h: 900, shotName: null },
      { name: "tablet", w: 768, h: 1024, shotName: "F1-dashboard-768x1024" },
      { name: "mobile", w: 390, h: 844, shotName: "F2-dashboard-390x844" },
    ]) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await page.waitForTimeout(800);
      const ov = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
      }));
      if (ov.sw > ov.cw + 2) throw new Error(`Débordement horizontal ${vp.name}: ${ov.sw}>${ov.cw}`);
      resultsVp.push(`${vp.name}:${ov.sw}/${ov.cw}`);
      if (vp.shotName) await shot(page, vp.shotName);
    }

    // Ouvre le menu tiroir mobile (tooltip standard Flutter: "Open navigation menu")
    let drawerOpened = false;
    try {
      await clickSemantic(page, "Open navigation menu", { timeoutMs: 5000 });
      await page.waitForTimeout(450);
      drawerOpened = await hasSemanticLabel(page, "Classes", { exact: true });
      await shot(page, "F3-drawer-mobile-390x844");
      if (drawerOpened) {
        await clickSemantic(page, "Classes", { exact: true, timeoutMs: 5000 });
        await waitForLoadingGone(page, 8000);
        await clickSemantic(page, "Ajouter", { role: "button", timeoutMs: 6000 });
        await waitForSemanticText(page, "Ajouter — Classes", 5000);
        await shot(page, "F4-classes-dialog-mobile-390x844");
        await clickSemantic(page, "Annuler", { role: "button", timeoutMs: 5000 });
      }
    } catch {
      drawerOpened = false;
    }

    // Restauration desktop 1440x900 pour la suite des permissions
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(600);
    return `overflow=none [${resultsVp.join(",")}] mobileDrawerOpened=${drawerOpened}`;
  });

  // ── E. PERMISSIONS UI RÉELLES PAR RÔLE ────────────────────────────────────
  await record("E1-ADMIN-AI-SETTINGS", "E-Permissions", "ADMIN : Paramètres IA absent du menu + accès direct /#/settings refusé", async () => {
    const inMenu = await hasSemanticLabel(page, "Paramètres IA", { exact: true });
    if (inMenu) throw new Error("Paramètres IA ne devrait pas être visible pour ADMIN");
    markExpectedNegative("GET", "/api/settings", 403);
    observedAdminSettingsStatus = null;
    await page.goto(`${APP_URL}#/settings`, { waitUntil: "networkidle", timeout: 30000 });
    await waitForFlutterAndEnableSemantics(page);
    const denied = await waitForSemanticText(page, "réservé au SUPER_ADMIN", 10000);
    if (!denied) throw new Error("Message d'accès réservé SUPER_ADMIN absent sur /#/settings");
    await shot(page, "E1-admin-settings-denied");
    await logoutViaUi(page);
    return `settingsInMenu=false uiDenied=true serverGETSettingsHTTP=${observedAdminSettingsStatus}`;
  });

  await record("E2-TEACHER-TIMETABLE", "E-Permissions", "TEACHER : raccourcis autorisés présents + Emploi du temps strictement lecture seule", async () => {
    await loginViaUi(page, "EDU-GSSE-PROF", creds["EDU-GSSE-PROF"], { expectSuccess: true });
    const hasSettings = await hasSemanticLabel(page, "Paramètres IA", { exact: true, maxX: 250 });
    const hasAudit = await hasSemanticLabel(page, "Audit", { exact: true, maxX: 250 });
    if (hasSettings || hasAudit) throw new Error(`Menus interdits visibles pour TEACHER: settings=${hasSettings}, audit=${hasAudit}`);
    const tStuQuick = await hasSemanticLabel(page, "Élèves", { exact: true, role: "button" });
    const tQrQuick = await hasSemanticLabel(page, "Pointage QR (HID)", { exact: true, role: "button" });
    if (!tStuQuick || !tQrQuick) throw new Error(`Raccourcis autorisés absents TEACHER: eleves=${tStuQuick}, qr=${tQrQuick}`);
    await clickSemantic(page, "Emploi du temps", { exact: true, maxX: 250, role: "button", timeoutMs: 8000 });
    await waitForLoadingGone(page, 10000);
    const hasAdd = await hasSemanticLabel(page, "Ajouter", { exact: true, role: "button" });
    const hasEdit = await hasSemanticLabel(page, "Modifier", { role: "button" });
    const hasDel = await hasSemanticLabel(page, "Supprimer", { role: "button" });
    await shot(page, "E2-teacher-timetable-readonly");
    if (hasAdd || hasEdit || hasDel) {
      throw new Error(`Boutons d'écriture visibles pour TEACHER: add=${hasAdd} edit=${hasEdit} del=${hasDel}`);
    }
    await logoutViaUi(page);
    return `readOnly=true add=false edit=false delete=false quickEleves=true quickQr=true settingsInMenu=false auditInMenu=false logoutZeroExtraCalls=true`;
  });

  await record("E3-PARENT-QR", "E-Permissions", "PARENT : Pointage QR et raccourcis Élèves/QR absents + accès direct /#/qr bloqué", async () => {
    await loginViaUi(page, "EDU-GSSE-PAR", creds["EDU-GSSE-PAR"], { expectSuccess: true });
    const qrInMenu = await hasSemanticLabel(page, "Pointage QR", { exact: true, maxX: 250 });
    const stuQuick = await hasSemanticLabel(page, "Élèves", { exact: true, role: "button" });
    const qrQuick = await hasSemanticLabel(page, "Pointage QR (HID)", { exact: true, role: "button" });
    if (qrInMenu || stuQuick || qrQuick) {
      throw new Error(`Accès interdits visibles PARENT: sidebarQR=${qrInMenu}, quickEleves=${stuQuick}, quickQR=${qrQuick}`);
    }
    markExpectedNegative("GET", "/api/qr/attendance/sessions", 403);
    observedParentQrStatus = null;
    await page.goto(`${APP_URL}#/qr`, { waitUntil: "networkidle", timeout: 30000 });
    await waitForFlutterAndEnableSemantics(page);
    await waitForLoadingGone(page, 10000);
    const dump = await getSemanticTextDump(page);
    const blocked = /403|refus|interdit|autoris|erreur|réessay|aucune session/i.test(dump);
    await shot(page, "E3-parent-qr-denied");
    if (observedParentQrStatus !== 403) {
      throw new Error(`GET /api/qr/attendance/sessions attendu 403 pour PARENT, reçu ${observedParentQrStatus}`);
    }
    await logoutViaUi(page);
    return `qrInMenu=false quickEleves=false quickQr=false serverQRSessionsHTTP=${observedParentQrStatus} uiBlockedText=${blocked} logoutZeroExtraCalls=true`;
  });

  await record("E4-STUDENT-CREATE", "E-Permissions", "STUDENT : Élèves/QR absents du menu ET d'Accès rapide + pas de bouton Ajouter sur /#/students", async () => {
    await loginViaUi(page, "EDU-GSSE-ELV", creds["EDU-GSSE-ELV"], { expectSuccess: true });
    const stuInSidebar = await hasSemanticLabel(page, "Élèves", { exact: true, maxX: 250 });
    const qrInSidebar = await hasSemanticLabel(page, "Pointage QR", { exact: true, maxX: 250 });
    const stuDashQuickBtn = await hasSemanticLabel(page, "Élèves", { exact: true, role: "button" });
    const qrDashQuickBtn = await hasSemanticLabel(page, "Pointage QR (HID)", { exact: true, role: "button" });
    const ttQuickBtn = await hasSemanticLabel(page, "Emploi du temps", { exact: true, role: "button" });
    const notesQuickBtn = await hasSemanticLabel(page, "Notes", { exact: true, role: "button" });
    if (stuInSidebar || qrInSidebar || stuDashQuickBtn || qrDashQuickBtn) {
      throw new Error(`Accès interdits visibles STUDENT: sideEleves=${stuInSidebar}, sideQr=${qrInSidebar}, quickEleves=${stuDashQuickBtn}, quickQr=${qrDashQuickBtn}`);
    }
    if (!ttQuickBtn || !notesQuickBtn) {
      throw new Error(`Raccourcis autorisés absents STUDENT: timetable=${ttQuickBtn}, notes=${notesQuickBtn}`);
    }
    markExpectedNegative("GET", "/api/data/students", 403);
    await page.goto(`${APP_URL}#/students`, { waitUntil: "networkidle", timeout: 30000 });
    await waitForFlutterAndEnableSemantics(page);
    await waitForLoadingGone(page, 10000);
    const hasAdd = await hasSemanticLabel(page, "Ajouter", { exact: true, role: "button" });
    await shot(page, "E4-student-create-denied");
    if (hasAdd) throw new Error("Bouton Ajouter visible pour STUDENT sur /#/students");
    await logoutViaUi(page);
    return `sidebarStudents=false sidebarQr=false quickEleves=false quickQr=false allowedQuickOk=true addButton=false logoutZeroExtraCalls=true`;
  });

  // Stop & save Playwright trace
  const tracePath = path.join(OUT_DIR, "trace.zip");
  await context.tracing.stop({ path: tracePath });
  await browser.close();

  // Analyse console brute
  const errorsOnly = consoleMessages.filter((c) => c.type === "error");
  const warningsOnly = consoleMessages.filter((c) => c.type === "warning");
  const categoryCounts = {};
  for (const e of errorsOnly) {
    categoryCounts[e.category] = (categoryCounts[e.category] || 0) + 1;
  }

  const report = {
    appUrl: APP_URL,
    timestamp: new Date().toISOString(),
    summary: {
      total: scenarios.length,
      pass: scenarios.filter((s) => s.status === "PASS").length,
      fail: scenarios.filter((s) => s.status === "FAIL").length,
      blocked: scenarios.filter((s) => s.status === "BLOCKED").length,
      notTested: scenarios.filter((s) => s.status === "NOT TESTED").length,
      pageErrors: pageErrors.length,
      consoleErrors: errorsOnly.length,
      consoleWarnings: warningsOnly.length,
      consoleCategories: categoryCounts,
      failedRequests: failedRequests.length,
      http5xx: apiEvents.filter((a) => a.status >= 500).length,
      observedApiCalls: apiEvents.length,
      screenshots: shotCount,
    },
    scenarios,
    consoleErrorsRaw: errorsOnly,
    consoleWarningsSample: warningsOnly.slice(0, 10),
    pageErrors,
    failedRequests,
    apiEvents,
    messageCreatePayloadObserved: observedMessageCreatePayload,
  };

  fs.writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, "console-errors.json"), JSON.stringify(errorsOnly, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, "network-events.json"), JSON.stringify(apiEvents, null, 2));

  console.log(`\n=== RÉSUMÉ UI UAT : ${report.summary.pass}/${report.summary.total} PASS, ${report.summary.fail} FAIL ===`);
  console.log(`CONSOLE_ERRORS=${errorsOnly.length} CATEGORIES=${JSON.stringify(categoryCounts)} PAGE_ERRORS=${pageErrors.length} HTTP_5XX=${report.summary.http5xx}`);

  if (report.summary.fail > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("FATAL UAT UI:", redact(err?.message || err));
  process.exit(1);
});
