/**
 * Pré-vol de configuration — EduGabon (phase 1D.5.2-D).
 *
 * Exécution AVANT le démarrage du serveur :
 *   node --experimental-strip-types scripts/check-env.ts
 *
 * Réutilise la source de vérité `src/lib/server/env-config.ts` (aucune
 * duplication de règles) : APP_ENV obligatoire et valide, DATABASE_URL
 * présent et de format PostgreSQL, SESSION_SECRET obligatoire en production.
 *
 * Option --db : vérifie aussi la cible PostgreSQL réelle
 * (current_database / current_user / current_schema / search_path,
 * absence de superuser) via verifyDatabaseTarget().
 *
 * Code de sortie : 0 = configuration valide, 2 = configuration invalide,
 * 3 = cible PostgreSQL incohérente.
 *
 * Phase 1D.5.2-D : suppression du repli implicite APP_ENV=demo.
 * APP_ENV doit être fourni explicitement :
 *   • via l'environnement du processus (injecté par start-arena-preview.mjs
 *     pour le Preview Arena, ou par la plateforme de déploiement) ;
 *   • ou via .env.local / .env (fichiers lus ici, sans écraser le process.env
 *     déjà défini, et sans jamais supposer une valeur par défaut).
 * Sans APP_ENV valide → exit(2). Pas de démarrage silencieux en mode demo.
 */
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { ConfigError, describeTarget, loadConfig, verifyDatabaseTarget } from "../src/lib/server/env-config";

/**
 * Charge les fichiers d'environnement dans l'ordre de priorité de Next.js
 * (`.env.local` prime sur `.env`), SANS écraser une variable déjà présente
 * dans l'environnement du processus (ce que `start-arena-preview.mjs` a déjà
 * posé dans le processus enfant, notamment APP_ENV=demo).
 */
function loadDotEnv(): void {
  const localFiles = [".env.local", ".env"];
  for (const name of localFiles) {
    try {
      const text = readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
      for (const line of text.split("\n")) {
        const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
        if (!m) continue;
        const raw = m[2].replace(/^[\"']|[\"']$/g, "");
        if (process.env[m[1]] === undefined) process.env[m[1]] = raw;
      }
    } catch {
      /* fichier absent : la configuration peut venir de l'environnement du déploiement */
    }
  }
  /*
   * NB : ce script est exécuté par `prestart`, il partage donc le
   * process.env du serveur `next start` qui suit.
   * APP_ENV doit être défini dans le process.env de l'appelant (.env.local,
   * injection par start-arena-preview.mjs, ou variable de déploiement).
   * AUCUN repli implicite sur « demo » : l'absence de APP_ENV est une erreur.
   */
}

async function main(): Promise<void> {
  loadDotEnv();
  const withDb = process.argv.includes("--db");

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`[check-env] ${error.code} : ${error.message}`);
      process.exit(2);
    }
    throw error;
  }

  console.log(`[check-env] OK · ${describeTarget(config)} · session_secret=${config.sessionSecret ? "renseigné" : "absent"}`);

  if (!withDb) return;

  const probe = new Pool({ connectionString: config.databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
  try {
    const report = await verifyDatabaseTarget(config, probe);
    if (!report.ok) {
      console.error(`[check-env] CIBLE INCOHÉRENTE : ${report.problems.join(" | ")}`);
      process.exit(3);
    }
    console.log(`[check-env] cible vérifiée · db=${report.database} user=${report.user} schema=${report.schema}`);
  } finally {
    await probe.end().catch(() => undefined);
  }
}

void main();
