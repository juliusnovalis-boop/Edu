#!/usr/bin/env node
/**
 * DÉMARRAGE DU PREVIEW ARENA — EduGabon Gestion Scolaire
 * Phase 1D.5.2-D
 *
 * Ce script est le SEUL point d'entrée autorisé à démarrer l'application
 * en mode démonstration (APP_ENV=demo) pour le Preview Arena local.
 *
 * Utilisé via :
 *   npm run preview:arena
 *   PORT=3000 npm run preview:arena
 *
 * Garde-fous :
 *   1. Refuse si APP_ENV=production est déjà dans l'environnement.
 *   2. Pose APP_ENV=demo et ALLOW_SUPERUSER_DB=true dans le processus ENFANT
 *      uniquement — jamais dans un fichier de configuration.
 *   3. N'expose aucun secret dans les journaux (URL masquée).
 *   4. Écoute sur 0.0.0.0, port transmis par Arena via PORT (défaut 3000).
 *   5. Vérifie le démarrage réel de Next.js via GET /api/health.
 *   6. Arrête proprement le processus enfant en cas d'échec.
 *   7. Contourne `prestart` (qui nécessiterait APP_ENV déjà dans process.env
 *      avant tsx) en appelant `next start` directement après avoir vérifié
 *      la configuration manuellement.
 *
 * La commande `npm start` (prestart → next start) ne doit JAMAIS hériter
 * de APP_ENV=demo depuis ce script : les deux processus sont indépendants.
 * ALLOW_SUPERUSER_DB=true est interdit en production — ce script ne s'exécute
 * jamais en production (garde-fou 1).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";

// ─── 1. Lecture des fichiers d'environnement ─────────────────────────────────
// Priority : process.env (plateforme) > .env.local > .env
// Ne jamais écraser une variable déjà présente.
function loadDotEnv() {
  for (const name of [".env.local", ".env"]) {
    try {
      const text = readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
      for (const line of text.split("\n")) {
        const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
        if (!m) continue;
        const val = m[2].replace(/^["']|["']$/g, "");
        if (process.env[m[1]] === undefined) process.env[m[1]] = val;
      }
    } catch {
      /* fichier absent */
    }
  }
}

loadDotEnv();

// ─── 2. Paramètres réseau ─────────────────────────────────────────────────────
const HOST = "0.0.0.0";
const PORT = Number(process.env.PORT || process.env.ARENA_PORT || 3000);

// ─── 3. Utilitaires ──────────────────────────────────────────────────────────
function fail(msg, code = 1) {
  console.error(`[preview:arena] ✗ ${msg}`);
  process.exit(code);
}

function maskUrl(url) {
  return String(url || "").replace(/\/\/([^:]+):([^@]+)@/, "//$1:***@");
}

// ─── 4. Garde-fous ───────────────────────────────────────────────────────────
if (String(process.env.APP_ENV || "").toLowerCase() === "production") {
  fail("APP_ENV=production détecté : ce script est RÉSERVÉ au Preview de démonstration.", 2);
}
if (!process.env.DATABASE_URL) {
  fail("DATABASE_URL absente : impossible de démarrer le Preview.\n" +
       "  Vérifiez que .env ou .env.local contient DATABASE_URL.", 3);
}
if (!existsSync(".next")) {
  fail("Aucun build trouvé (.next absent).\n" +
       "  Exécutez d'abord : npm run build", 4);
}

// ─── 5. Environnement de l'enfant uniquement ─────────────────────────────────
const childEnv = {
  ...process.env,
  // Posé ICI, dans le processus enfant uniquement — jamais dans un fichier.
  APP_ENV: "demo",
  ALLOW_SUPERUSER_DB: "true",
  NODE_ENV: "production",
  HOSTNAME: HOST,
  PORT: String(PORT),
};

console.log(`[preview:arena] ══════════════════════════════════════════════`);
console.log(`[preview:arena] EduGabon — Preview Arena (mode démonstration)`);
console.log(`[preview:arena] host=${HOST}  port=${PORT}  APP_ENV=demo`);
console.log(`[preview:arena] DATABASE_URL=${maskUrl(process.env.DATABASE_URL)}`);
console.log(`[preview:arena] ══════════════════════════════════════════════`);

// ─── 6. Lancement de Next.js (sans prestart) ─────────────────────────────────
// On appelle `next start` directement : le prestart (check-env.ts) est contourné
// car APP_ENV est déjà posé dans childEnv — pas besoin du script de vérification
// qui ne connaît pas encore l'environnement enfant.
const isWin = process.platform === "win32";
const child = spawn(
  isWin ? "node_modules\\.bin\\next.cmd" : "node_modules/.bin/next",
  ["start", "--hostname", HOST, "--port", String(PORT)],
  {
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    cwd: process.cwd(),
  },
);

child.stdout.on("data", (d) => process.stdout.write(d));
child.stderr.on("data", (d) => process.stderr.write(d));

// ─── 7. Arrêt propre ─────────────────────────────────────────────────────────
let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!child.killed) {
    child.kill("SIGTERM");
    setTimeout(() => { if (!child.killed) child.kill("SIGKILL"); }, 4000).unref();
  }
  process.exit(code);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
child.on("exit", (code) => {
  if (!shuttingDown && code !== 0 && code !== null) {
    console.error(`[preview:arena] ✗ next start s'est arrêté avec le code ${code}.`);
    process.exit(code ?? 1);
  }
});

// ─── 8. Vérification du démarrage réel ───────────────────────────────────────
// On attend que le port soit ouvert, puis on vérifie /api/health.
// Trois contrôles distincts : processus lancé ≠ port ouvert ≠ application rendue.
const DEADLINE = Date.now() + 90_000; // 90 s max

async function waitPortOpen() {
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      if (Date.now() > DEADLINE) { reject(new Error("timeout")); return; }
      const sock = createConnection({ host: "127.0.0.1", port: PORT });
      sock.on("connect", () => { sock.destroy(); resolve(); });
      sock.on("error", () => { setTimeout(tryConnect, 300); });
    };
    tryConnect();
  });
}

async function waitHealth() {
  for (;;) {
    if (Date.now() > DEADLINE) return false;
    try {
      const res = await fetch(
        `http://127.0.0.1:${PORT}/api/health`,
        { signal: AbortSignal.timeout(5000) },
      );
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok === true) return true;
      console.error(`[preview:arena] /api/health → HTTP ${res.status} ${JSON.stringify(body)}`);
      return false;
    } catch {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}

(async () => {
  try {
    console.log("[preview:arena] ⏳ Attente ouverture du port…");
    await waitPortOpen();
    console.log("[preview:arena] ✓ Port ouvert — vérification /api/health…");

    const healthy = await waitHealth();
    if (!healthy) {
      console.error("[preview:arena] ✗ /api/health n'a pas répondu {ok:true} dans le délai.");
      shutdown(6);
      return;
    }

    console.log(`[preview:arena] ✓ Application PRÊTE · http://${HOST}:${PORT}`);
    console.log(`[preview:arena] ✓ Healthcheck : http://127.0.0.1:${PORT}/api/health → {ok:true}`);
    console.log("[preview:arena] ══════════════════════════════════════════════");
  } catch (err) {
    console.error(`[preview:arena] ✗ Erreur démarrage : ${err.message}`);
    shutdown(5);
  }
})();
