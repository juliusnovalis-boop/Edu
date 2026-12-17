#!/usr/bin/env node
/**
 * DÉMARRAGE DU PREVIEW ARENA — EduGabon Gestion Scolaire
 *
 * Réservé au panneau Preview local d'Arena.ai. Ce script est le SEUL
 * endroit où la variable APP_ENV=demo est définie pour un processus
 * serveur : elle est posée dans l'environnement de l'ENFANT uniquement
 * et n'est jamais écrite dans .env, .env.local ni .env.production.
 *
 *   npm run preview:arena          (PORT/HOST fournis par Arena)
 *   PORT=3100 npm run preview:arena
 *
 * Garde-fous :
 *   • refuse de s'exécuter si APP_ENV=production est déjà présent ;
 *   • n'affiche aucun secret (URL de base masquée dans les journaux) ;
 *   • utilise DATABASE_URL déjà présente dans l'environnement (jamais
 *     reécrite dans un fichier) ;
 *   • écoute sur 0.0.0.0 et sur le port transmis par Arena ;
 *   • vérifie le démarrage réel de Next.js par un appel HTTP ;
 *   • arrête proprement le processus enfant en cas d'échec.
 *
 * La commande officielle `npm start` n'hérite d'aucune configuration
 * DEMO : elle exige une configuration explicite (fail-fast).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

/**
 * Charge `.env.local` puis `.env` SANS écraser une variable déjà présente
 * dans l'environnement et SANS jamais afficher de valeur : les secrets
 * restent dans le processus enfant et ne sont pas journalisés.
 * (Next.js charge ces fichiers au build ; ce script doit les connaître
 * AVANT de lancer `next start` afin de valider la configuration.)
 */
function loadDotEnv() {
  for (const name of [".env.local", ".env"]) {
    try {
      const text = readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
      for (const line of text.split("\n")) {
        const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
        if (!m) continue;
        const raw = m[2].replace(/^["']|["']$/g, "");
        if (process.env[m[1]] === undefined) process.env[m[1]] = raw;
      }
    } catch {
      /* fichier absent : la configuration peut venir de l'environnement du déploiement */
    }
  }
}

loadDotEnv();

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || process.env.ARENA_PORT || 3000);

function fail(message, code = 1) {
  console.error(`[preview:arena] ${message}`);
  process.exit(code);
}

// 1) Garde-fou : ce script ne sert qu'à la démonstration locale.
if (String(process.env.APP_ENV || "").toLowerCase() === "production") {
  fail("APP_ENV=production détecté : ce script est réservé au Preview de démonstration.", 2);
}
if (!process.env.DATABASE_URL) {
  fail("DATABASE_URL absente : impossible de démarrer le Preview.", 3);
}
if (!existsSync(".next")) {
  fail("Aucun build trouvé (.next absent) : exécutez d'abord `npm run build`.", 4);
}

// 2) Environnement de l'ENFANT uniquement — aucun fichier de configuration touché.
const childEnv = {
  ...process.env,
  APP_ENV: "demo",
  ALLOW_SUPERUSER_DB: process.env.ALLOW_SUPERUSER_DB ?? "true",
  NODE_ENV: "production",
  HOSTNAME: HOST,
  PORT: String(PORT),
};

const maskedUrl = String(process.env.DATABASE_URL).replace(/\/\/([^:]+):([^@]+)@/, "//$1:***@");
console.log(`[preview:arena] démarrage · APP_ENV=demo · host=${HOST} · port=${PORT}`);
console.log(`[preview:arena] base (masquée) = ${maskedUrl}`);

// 3) Lancement de Next.js
const child = spawn(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["next", "start", "--hostname", HOST, "--port", String(PORT)],
  { env: childEnv, stdio: ["ignore", "pipe", "pipe"] },
);

let output = "";
child.stdout.on("data", (d) => { output += d; process.stdout.write(d); });
child.stderr.on("data", (d) => { output += d; process.stderr.write(d); });

// 4) Arrêt propre
function shutdown(code) {
  if (!child.killed) child.kill("SIGTERM");
  setTimeout(() => { if (!child.killed) child.kill("SIGKILL"); }, 3000).unref();
  process.exit(code);
}
process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
child.on("exit", (code) => {
  if (code !== 0 && code !== null) {
    console.error(`[preview:arena] next start s'est arrêté (code ${code}).`);
    process.exit(code);
  }
});

// 5) Vérification du démarrage RÉEL (pas seulement « Ready in … »)
const deadline = Date.now() + 60_000;
async function waitForServer() {
  for (;;) {
    if (Date.now() > deadline) {
      console.error("[preview:arena] échec : le serveur n'a pas répondu en 60 s.");
      shutdown(5);
      return;
    }
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(4000) });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok === true) {
        console.log(`[preview:arena] PRÊT · http://${HOST}:${PORT} · health=200 (application joignable)`);
        return;
      }
      console.error(`[preview:arena] health=${res.status} body=${JSON.stringify(body)} — l'API ne répond pas correctement.`);
      shutdown(6);
      return;
    } catch {
      /* le serveur n'est pas encore prêt : on recommence */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

void waitForServer();
