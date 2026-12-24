/**
 * EduGabon — Garde-fous centralisés et indépendants pour l'environnement DEMO.
 *
 * Source de vérité TypeScript (alignée sur scripts/lib/demo-guard.sh) :
 *   - Fail-closed par défaut : aucune variable absente n'autorise un seed.
 *   - Validation du nom de base DÉCOUPLÉE de DEMO_DB_NAME / DEMO_SEED_ALLOWED_DB :
 *     une mauvaise configuration ne peut jamais s'auto-autoriser.
 *   - Schéma strictement verrouillé sur `public` (jamais `prod` ni schéma personnalisé).
 *   - `DEMO` et `TEST` ne sont jamais mélangés (`*_test` refusé sous APP_ENV=demo).
 *   - Aucun contournement silencieux de `NODE_ENV=production`.
 */

export const DEMO_DB_NAME_PATTERN = /^[a-z][a-z0-9_]*_demo$/;
export const DEMO_REQUIRED_SCHEMA = "public";
export const DEMO_RESERVED_DB_NAMES = new Set([
  "postgres",
  "template0",
  "template1",
  "app_db",
  "defaultdb",
  "neondb",
  "main",
]);

export interface DemoGuardResult {
  ok: boolean;
  code?: string;
  reason?: string;
}

function fail(code: string, reason: string): DemoGuardResult {
  return { ok: false, code, reason };
}

/**
 * Valide les variables d'environnement requises pour initialiser ou peupler une base DEMO.
 * - `APP_ENV` doit valoir exactement `demo`.
 * - `NODE_ENV` ne doit jamais valoir `production` (pas de contournement silencieux).
 * - `ALLOW_DEMO_IN_CONTAINER` doit valoir explicitement `true` (refus par défaut).
 */
export function validateDemoEnvironment(
  env: Record<string, string | undefined>,
): DemoGuardResult {
  const appEnv = env.APP_ENV ?? "";
  if (appEnv !== "demo") {
    return fail(
      "APP_ENV_INVALID",
      `APP_ENV doit valoir exactement 'demo' (reçu : '${appEnv}').`,
    );
  }

  const nodeEnv = env.NODE_ENV ?? "";
  if (nodeEnv === "production") {
    return fail(
      "NODE_ENV_PRODUCTION",
      "NODE_ENV=production interdit pour l'initialisation ou le seed DEMO (aucun contournement silencieux).",
    );
  }

  const optIn = env.ALLOW_DEMO_IN_CONTAINER ?? "false";
  if (optIn !== "true") {
    return fail(
      "OPT_IN_REQUIRED",
      `ALLOW_DEMO_IN_CONTAINER doit valoir explicitement 'true' (défaut fail-closed : 'false', reçu : '${optIn}').`,
    );
  }

  const requestedSchema = env.DEMO_DB_SCHEMA ?? env.DB_SCHEMA;
  if (requestedSchema !== undefined && requestedSchema !== "") {
    const schemaCheck = validateDemoSchema(requestedSchema);
    if (!schemaCheck.ok) return schemaCheck;
  }

  return { ok: true };
}

/**
 * Valide le nom d'une base PostgreSQL DEMO de manière INDÉPENDANTE de toute
 * variable d'auto-autorisation.
 *
 * Règles cumulatives (non surchargeables) :
 *  1. Non vide, minuscules/chiffres/underscore uniquement, suffixe `_demo`.
 *  2. Jamais un nom réservé (`postgres`, `app_db`, `template0`, `template1`, etc.).
 *  3. Jamais un nom contenant `prod` ou `production` (insensible à la casse).
 *  4. Jamais une base de test (`*_test` refusé sous APP_ENV=demo).
 *  5. Si `narrowAllowlist` (DEMO_SEED_ALLOWED_DB) est fournie, elle peut
 *     UNIQUEMENT restreindre davantage (intersection), jamais élargir.
 */
export function validateDemoDbName(
  dbName: string,
  narrowAllowlist?: string,
): DemoGuardResult {
  const name = dbName.trim();
  if (!name) {
    return fail("DB_NAME_EMPTY", "Nom de base DEMO vide ou absent.");
  }

  const lower = name.toLowerCase();
  if (DEMO_RESERVED_DB_NAMES.has(lower)) {
    return fail(
      "DB_NAME_RESERVED",
      `Base réservée '${name}' formellement interdite pour l'environnement DEMO.`,
    );
  }

  if (lower.includes("prod") || lower.includes("production")) {
    return fail(
      "DB_NAME_PROD",
      `Base '${name}' refusée : contient 'prod'/'production' (interdit en DEMO).`,
    );
  }

  if (lower.endsWith("_test") || lower === "test") {
    return fail(
      "DB_NAME_TEST_MISMATCH",
      `Base de test '${name}' refusée sous APP_ENV=demo (ne pas mélanger demo et test).`,
    );
  }

  if (!DEMO_DB_NAME_PATTERN.test(name)) {
    return fail(
      "DB_NAME_PATTERN",
      `Base '${name}' non conforme : format requis '^[a-z][a-z0-9_]*_demo$' (ex. edugabon_demo).`,
    );
  }

  if (narrowAllowlist !== undefined && narrowAllowlist.trim() !== "") {
    const allowed = narrowAllowlist
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (!allowed.includes(name)) {
      return fail(
        "DB_NAME_NOT_IN_ALLOWLIST",
        `Base '${name}' absente de la restriction explicite DEMO_SEED_ALLOWED_DB (${allowed.join(",")}).`,
      );
    }
  }

  return { ok: true };
}

/**
 * Valide le nom de schéma effectif pour DEMO : uniquement `public`.
 */
export function validateDemoSchema(schema: string): DemoGuardResult {
  const trimmed = schema.trim();
  if (!trimmed) {
    return fail("SCHEMA_EMPTY", "Schéma PostgreSQL effectif vide ou indéterminé.");
  }
  if (trimmed !== DEMO_REQUIRED_SCHEMA) {
    return fail(
      "SCHEMA_INVALID",
      `Schéma '${trimmed}' refusé : seul le schéma '${DEMO_REQUIRED_SCHEMA}' est autorisé pour DEMO.`,
    );
  }
  return { ok: true };
}

/**
 * Valide le search_path effectif PostgreSQL : la première entrée (et toute entrée
 * non vide) ne doit référencer que `public` (jamais `prod` ni schéma personnalisé).
 */
export function validateDemoSearchPath(searchPath: string): DemoGuardResult {
  const parts = searchPath
    .split(",")
    .map((p) => p.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  if (parts.length === 0) {
    return fail("SEARCH_PATH_EMPTY", "search_path PostgreSQL vide.");
  }
  if (parts.length !== 1 || parts[0] !== DEMO_REQUIRED_SCHEMA) {
    return fail(
      "SEARCH_PATH_INVALID",
      `search_path '${searchPath}' refusé : attendu strictement '${DEMO_REQUIRED_SCHEMA}'.`,
    );
  }
  return { ok: true };
}

/**
 * Extrait et pré-valide le nom de base et l'option search_path d'une URL PostgreSQL
 * AVANT même d'ouvrir une connexion réseau.
 */
export function validateDemoDatabaseUrl(
  databaseUrl: string,
  narrowAllowlist?: string,
): DemoGuardResult {
  if (!databaseUrl || !databaseUrl.trim()) {
    return fail("DATABASE_URL_MISSING", "DATABASE_URL manquante.");
  }
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return fail("DATABASE_URL_INVALID", "DATABASE_URL invalide (analyse URL impossible).");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    return fail("DATABASE_URL_INVALID", `Protocole non PostgreSQL refusé : '${parsed.protocol}'.`);
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  const dbCheck = validateDemoDbName(dbName, narrowAllowlist);
  if (!dbCheck.ok) return dbCheck;

  const opts = parsed.searchParams.get("options") ?? "";
  if (opts) {
    const match = opts.match(/search_path\s*=\s*([^,\s]+)/i);
    if (match && match[1].replace(/^"|"$/g, "") !== DEMO_REQUIRED_SCHEMA) {
      return fail(
        "DATABASE_URL_SCHEMA_INVALID",
        `DATABASE_URL force un search_path non autorisé ('${opts}'). Attendu : '${DEMO_REQUIRED_SCHEMA}'.`,
      );
    }
    if (/search_path\s*=.*,/i.test(opts)) {
      return fail(
        "DATABASE_URL_SCHEMA_INVALID",
        `DATABASE_URL force un search_path multiple non autorisé ('${opts}'). Attendu : '${DEMO_REQUIRED_SCHEMA}'.`,
      );
    }
  }

  return { ok: true };
}
