/* ══════════════════════════════════════════════════════════════════
 *  CONFIGURATION CENTRALISÉE DES ENVIRONNEMENTS — EduGabon
 *
 *  UNE base PostgreSQL (app_db), DEUX espaces isolés :
 *    • APP_ENV=demo       → schéma `public`  (jeu de démonstration)
 *    • APP_ENV=production → schéma `prod`     (données scolaires réelles)
 *
 *  RÈGLES :
 *   1. APP_ENV est lu EXCLUSIVEMENT côté serveur (variable de déploiement).
 *   2. Seules deux valeurs sont acceptées : `demo` | `production`.
 *   3. Aucun repli : sans APP_ENV ou sans DATABASE_URL, la configuration
 *      est REFUSÉE (jamais de valeur par défaut vers production).
 *   4. Cookie `edusync_env`, en-tête `x-edusync-env` et chemin `/demo`
 *      n'ont AUCUN pouvoir sur la base : ils servent uniquement à la
 *      navigation et à l'affichage de l'interface (voir environment.ts).
 *   5. La cible réelle (base, rôle, schéma) est VÉRIFIÉE avant usage ;
 *      toute incohérence est fatale.
 *   6. Aucun secret n'est exposé au navigateur : ce module n'est importé
 *      que par des modules serveur (src/lib/server, src/db).
 *
 *  NB : aucune dépendance `pg` ici — ce module peut être importé par des
 *  modules serveur sans embarquer le driver dans un bundle client.
 * ══════════════════════════════════════════════════════════════════
 */

export type AppEnvironment = "demo" | "production";

/** Schéma attendu pour chaque environnement (source de vérité). */
export const EXPECTED_SCHEMA: Record<AppEnvironment, string> = {
  demo: "public",
  production: "prod",
};

export interface AppConfig {
  appEnv: AppEnvironment;
  /** URL PostgreSQL du déploiement — jamais propagée au client. */
  databaseUrl: string;
  /** Schéma que la connexion DOIT résoudre. */
  expectedSchema: string;
  /** Secret de signature des sessions (distinct par déploiement). */
  sessionSecret: string | null;
  /**
   * Mode transitoire — EXCLUSIVEMENT local / démonstration.
   *
   * Un déploiement APP_ENV=production REFUSE TOUJOURS un compte
   * PostgreSQL superuser, quelle que soit la valeur d'ALLOW_SUPERUSER_DB :
   * la variable est littéralement ignorée en production (voir loadConfig).
   *
   * Conditions d'utilisation du mode transitoire (développement local) :
   *   • APP_ENV=demo (jamais production) ;
   *   • ALLOW_SUPERUSER_DB=true posé explicitement dans le .env local ;
   *   • uniquement tant que les rôles edugabon_*_app ne sont pas créés
   *     (scripts/sql/01_roles.sql) — à SUPPRIMER dès la migration.
   *
   * Le futur environnement officiel ne contient PAS cette variable.
   */
  allowSuperuserDb: boolean;
}

/** Erreur de configuration : doit bloquer le démarrage / la première requête. */
export class ConfigError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "ConfigError";
    this.code = code;
  }
}

const ENV_VALUES: readonly string[] = ["demo", "production"];

/**
 * Charge et valide la configuration. **Pur** (testable sans base) :
 * aucune connexion, aucun effet de bord. Lève `ConfigError` en cas de
 * valeur absente, invalide ou dangereuse.
 *
 * Phase 1D.5.2-D : APP_ENV est OBLIGATOIRE et ne peut plus être deviné
 * implicitement. Le repli automatique sur « demo » a été supprimé pour
 * garantir que la commande `npm start` (production) ne démarre jamais
 * silencieusement en mode démonstration. L'environnement Arena injecte
 * APP_ENV=demo dans le processus enfant via `npm run preview:arena`
 * (scripts/start-arena-preview.mjs) — jamais par un fichier de config
 * chargé globalement.
 */
export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const raw = (env.APP_ENV ?? "").trim().toLowerCase();
  if (!raw) {
    throw new ConfigError(
      "APP_ENV_MISSING",
      "APP_ENV manquant. Valeurs acceptées : demo | production. " +
        "Pour le Preview Arena, utilisez `npm run preview:arena`.",
    );
  }
  if (!ENV_VALUES.includes(raw)) {
    throw new ConfigError(
      "APP_ENV_INVALID",
      `APP_ENV invalide : « ${raw} ». Valeurs acceptées : demo, production.`,
    );
  }
  const appEnv = raw as AppEnvironment;

  const databaseUrl = (env.DATABASE_URL ?? "").trim();
  if (!databaseUrl) {
    throw new ConfigError("DATABASE_URL_MISSING", "DATABASE_URL manquant ou vide.");
  }
  if (!/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new ConfigError(
      "DATABASE_URL_INVALID",
      "DATABASE_URL doit être une chaîne de connexion PostgreSQL (postgresql://…).",
    );
  }

  const sessionSecret = (env.SESSION_SECRET ?? "").trim() || null;
  if (appEnv === "production" && !sessionSecret) {
    throw new ConfigError(
      "SESSION_SECRET_MISSING",
      "SESSION_SECRET est obligatoire en production (aucun repli sur DATABASE_URL).",
    );
  }

  return {
    appEnv,
    databaseUrl,
    expectedSchema: EXPECTED_SCHEMA[appEnv],
    sessionSecret,
    // Le mode transitoire est IGNORE en production : un déploiement
    // officiel refuse toujours un compte superuser.
    allowSuperuserDb:
      appEnv === "demo" && String(env.ALLOW_SUPERUSER_DB ?? "").toLowerCase() === "true",
  };
}

let cached: AppConfig | null = null;

/** Configuration mise en cache (validée une seule fois par processus). */
export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}

/** Réinitialise le cache — réservé aux tests. */
export function resetConfigCache(): void {
  cached = null;
}

/** Minimal : ce dont la vérification a besoin (aucun import `pg`). */
export interface PgProbe {
  query<T = Record<string, unknown>>(text: string): Promise<{ rows: T[] }>;
  end(): Promise<void>;
}

/** Résultat de la vérification de la cible PostgreSQL réelle. */
export interface TargetReport {
  ok: boolean;
  database: string;
  user: string;
  schema: string;
  searchPath: string;
  isSuperuser: boolean;
  problems: string[];
}

/**
 * Vérifie que la connexion correspond bien à l'environnement configuré :
 * `current_database()`, `current_user`, `current_schema()`, `search_path`
 * et l'absence de privilège superuser. Toute incohérence → `ok:false`.
 */
export async function verifyDatabaseTarget(
  config: AppConfig,
  probe: PgProbe,
  env: Record<string, string | undefined> = process.env,
): Promise<TargetReport> {
  const envFlag = env.ALLOW_SUPERUSER_DB ?? "";
  const problems: string[] = [];
  let database = "";
  let user = "";
  let schema = "";
  let searchPath = "";
  let isSuperuser = false;

  try {
    const info = await probe.query<{
      database: string;
      user: string;
      schema: string | null;
      search_path: string;
      rolsuper: boolean | null;
    }>(
      `SELECT current_database() AS database,
              current_user      AS user,
              current_schema()  AS schema,
              current_setting('search_path') AS search_path,
              (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS rolsuper`,
    );
    const row = info.rows[0];
    database = row?.database ?? "";
    user = row?.user ?? "";
    schema = row?.schema ?? "";
    searchPath = row?.search_path ?? "";
    isSuperuser = Boolean(row?.rolsuper);

    if (!schema || schema !== config.expectedSchema) {
      problems.push(
        `schéma incohérent : « ${schema || "inconnu"} » au lieu de « ${config.expectedSchema} » (APP_ENV=${config.appEnv}).`,
      );
    }
    if (!searchPath.split(",").map((s) => s.trim()).includes(config.expectedSchema)) {
      problems.push(`search_path « ${searchPath} » ne contient pas le schéma attendu « ${config.expectedSchema} ».`);
    }
    if (isSuperuser && !config.allowSuperuserDb) {
      const transition = config.appEnv === "production" && String(envFlag).toLowerCase() === "true";
      problems.push(
        `l'application est connectée avec un rôle SUPERUSER (« ${user} ») — interdit` +
          (transition ? " (ALLOW_SUPERUSER_DB est ignoré en production)" : "") +
          `. Utilisez edugabon_demo_app / edugabon_prod_app (scripts/sql/01_roles.sql).`,
      );
    }
  } catch (error) {
    problems.push(`impossible de vérifier la cible PostgreSQL : ${(error as Error).message}`);
  }

  return { ok: problems.length === 0, database, user, schema, searchPath, isSuperuser, problems };
}

/** Masque toute information sensible d'une URL pour les journaux. */
export function describeTarget(config: Pick<AppConfig, "appEnv" | "databaseUrl" | "expectedSchema">): string {
  try {
    const u = new URL(config.databaseUrl);
    return `env=${config.appEnv} schema=${config.expectedSchema} db=${u.pathname.replace(/^\//, "")} host=${u.host}`;
  } catch {
    return `env=${config.appEnv} schema=${config.expectedSchema} db=<non analysable>`;
  }
}
