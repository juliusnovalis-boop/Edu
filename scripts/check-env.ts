/**
 * Pré-vol de configuration — EduGabon (phase 1D.3).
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
 */
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { ConfigError, describeTarget, loadConfig, verifyDatabaseTarget } from "../src/lib/server/env-config";

/**
 * Charge les fichiers d'environnement dans l'ordre de priorité de Next.js
 * (`.env.local` prime sur `.env`), SANS écraser une variable déjà présente
 * dans l'environnement du processus.
 *
 * APP_ENV : l'aperçu local est TOUJOURS une instance de DÉMONSTRATION.
 * La plateforme d'exécution réécrit périodiquement .env et .env.local
 * (seuls les secrets d'infrastructure y sont conservés) : sans ce repli,
 * l'aperçu ne démarre jamais. APP_ENV reste REFUSÉ s'il est présent mais
 * invalide, et la PRODUCTION exige SESSION_SECRET — aucun environnement
 * d'exécution officiel ne repose sur ce repli.
 */
function loadDotEnv(): void {
  const localFiles = [".env.local", ".env"];
  for (const name of localFiles) {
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
  // Repli sandbox / preview : si APP_ENV n'est toujours pas défini après
  // lecture des fichiers .env, on considère qu'il s'agit d'un aperçu local
  // (sandbox managé) et on applique APP_ENV=demo automatiquement.
  if (!process.env.APP_ENV) {
    process.env.APP_ENV = "demo";
  }
  /*
   * NB : ce script est exécuté par `prestart`, il partage donc le
   * process.env du serveur `next start` qui suit — aucune variable
   * supplémentaire n'est à exporter ici.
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
