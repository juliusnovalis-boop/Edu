/**
 * TESTS D'ISOLATION DEMO / PRODUCTION — EduGabon (phase 1D.3)
 *
 * Exécution (base temporaire OBLIGATOIRE, jamais app_db) :
 *   TEST_DATABASE_URL=postgresql://…/edugabon_test npx tsx scripts/test-environment-isolation.ts
 *
 * Couvre :
 *   A. configuration (APP_ENV / DATABASE_URL / SESSION_SECRET, aucun repli)
 *   B. vérification de la cible (schéma, search_path, superuser)
 *   C. isolation des environnements (bindEnvironment / authorizeTokenEnvironment)
 *   D. isolation PostgreSQL réelle avec les rôles applicatifs
 *   E. tables de limitation : présence dans l'espace DEMO, absence en prod
 *   F. transitivité : un rôle applicatif ne peut pas lire app_db
 *
 * Aucune écriture dans app_db. Aucun compte créé.
 */
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import assert from "node:assert/strict";
import {
  ConfigError,
  EXPECTED_SCHEMA,
  loadConfig,
  resetConfigCache,
  verifyDatabaseTarget,
  type AppConfig,
} from "../src/lib/server/env-config";
import {
  authorizeTokenEnvironment,
  bindEnvironment,
  getActiveEnvironment,
} from "../src/lib/server/environment";

const TEST_URL = process.env.TEST_DATABASE_URL;
if (!TEST_URL) {
  console.error("TEST_DATABASE_URL requis (base temporaire dédiée — jamais app_db).");
  process.exit(2);
}
if (/\/app_db(\?|$)/.test(TEST_URL)) {
  console.error("REFUS : les tests d'écriture ne peuvent pas cibler app_db.");
  process.exit(2);
}

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    failures.push(`${name} — ${(error as Error).message}`);
    console.log(`  ✗ ${name} — ${(error as Error).message}`);
  }
}

function expectConfigError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof ConfigError, `ConfigError attendu, obtenu : ${error}`);
    assert.equal((error as ConfigError).code, code, `code attendu ${code}`);
    return;
  }
  throw new Error(`ConfigError ${code} attendu — aucune exception levée`);
}

const base = TEST_URL;
const withOpt = (url: string, schema: string): string =>
  `${url}${url.includes("?") ? "&" : "?"}options=-c%20search_path%3D${schema}`;

async function main(): Promise<void> {
  console.log("\n══ A. CONFIGURATION (aucun repli dangereux) ══");
  await check("APP_ENV absent → refus", () => expectConfigError(() => loadConfig({}), "APP_ENV_MISSING"));
  await check("APP_ENV invalide → refus", () =>
    expectConfigError(() => loadConfig({ APP_ENV: "staging", DATABASE_URL: base }), "APP_ENV_INVALID"),
  );
  await check("DATABASE_URL absent → refus", () =>
    expectConfigError(() => loadConfig({ APP_ENV: "demo" }), "DATABASE_URL_MISSING"),
  );
  await check("URL non PostgreSQL → refus", () =>
    expectConfigError(() => loadConfig({ APP_ENV: "demo", DATABASE_URL: "mysql://x" }), "DATABASE_URL_INVALID"),
  );
  await check("production sans SESSION_SECRET → refus", () =>
    expectConfigError(() => loadConfig({ APP_ENV: "production", DATABASE_URL: base }), "SESSION_SECRET_MISSING"),
  );
  await check("demo valide → schéma public", () => {
    const c = loadConfig({ APP_ENV: "demo", DATABASE_URL: base });
    assert.equal(c.expectedSchema, "public");
    assert.equal(EXPECTED_SCHEMA.demo, "public");
  });
  await check("production valide → schéma prod", () => {
    const c = loadConfig({ APP_ENV: "production", DATABASE_URL: base, SESSION_SECRET: "s" });
    assert.equal(c.expectedSchema, "prod");
  });

  console.log("\n══ B. VÉRIFICATION DE LA CIBLE RÉELLE ══");
  const demoCfg: AppConfig = loadConfig({ APP_ENV: "demo", DATABASE_URL: withOpt(base, "public") });
  const prodCfgWrong: AppConfig = loadConfig({
    APP_ENV: "production",
    DATABASE_URL: withOpt(base, "public"),
    SESSION_SECRET: "s",
  });

  await check("schéma incohérent (production → public) → refus", async () => {
    const pool = new Pool({ connectionString: prodCfgWrong.databaseUrl, max: 1 });
    try {
      const r = await verifyDatabaseTarget(prodCfgWrong, pool);
      assert.equal(r.ok, false);
      assert.ok(r.problems.some((p) => p.includes("schéma incohérent")));
    } finally {
      await pool.end().catch(() => undefined);
    }
  });

  await check("rôle superuser sans autorisation explicite → refus", async () => {
    const pool = new Pool({ connectionString: demoCfg.databaseUrl, max: 1 });
    try {
      const r = await verifyDatabaseTarget(demoCfg, pool);
      assert.equal(r.ok, false, "le superuser doit être refusé sans ALLOW_SUPERUSER_DB");
      assert.ok(r.problems.some((p) => p.includes("SUPERUSER")));
    } finally {
      await pool.end().catch(() => undefined);
    }
  });

  await check("schéma correct + transition explicite → accepté", async () => {
    const transitional: AppConfig = { ...demoCfg, allowSuperuserDb: true };
    const pool = new Pool({ connectionString: transitional.databaseUrl, max: 1 });
    try {
      const r = await verifyDatabaseTarget(transitional, pool);
      assert.equal(r.ok, true, r.problems.join(" | "));
      assert.equal(r.schema, "public");
    } finally {
      await pool.end().catch(() => undefined);
    }
  });

  console.log("\n══ C. SÉLECTION DE L'ENVIRONNEMENT (cookie / en-tête sans effet) ══");
  process.env.APP_ENV = "production";
  process.env.SESSION_SECRET = "s";
  process.env.DATABASE_URL = base;
  resetConfigCache();
  await check("getActiveEnvironment = configuration serveur (jamais la requête)", () => {
    assert.equal(getActiveEnvironment(), "production");
  });
  resetConfigCache();
  await check("bindEnvironment('demo') en production → ENV_MISMATCH", () => {
    try {
      bindEnvironment("demo");
    } catch (error) {
      assert.ok(error instanceof ConfigError);
      assert.equal((error as ConfigError).code, "ENV_MISMATCH");
      return;
    }
    throw new Error("bindEnvironment aurait dû refuser l'autre environnement");
  });
  await check("jeton d'un autre environnement → refus", () => {
    const req = { cookies: { get: () => undefined }, headers: { get: () => null }, url: "http://x/" } as never;
    assert.equal(authorizeTokenEnvironment(req, "demo"), null, "jeton demo refusé en production");
    assert.equal(authorizeTokenEnvironment(req, "production"), "production");
  });

  console.log("\n══ D. ISOLATION POSTGRESQL (rôles de la base temporaire) ══");
  const demoPool = new Pool({ connectionString: withOpt(base, "public").replace(/postgres:[^@]*@/, "edugabon_demo_app:tmp_demo_app_pwd@"), max: 1 });
  const prodPool = new Pool({ connectionString: withOpt(base, "prod").replace(/postgres:[^@]*@/, "edugabon_prod_app:tmp_prod_app_pwd@"), max: 1 });

  await check("DEMO ne lit pas le schéma prod", async () => {
    try {
      await demoPool.query("SELECT count(*) FROM prod.students");
    } catch (error) {
      assert.match((error as Error).message, /permission denied for schema prod/);
      return;
    }
    throw new Error("DEMO a pu lire prod");
  });
  await check("PRODUCTION ne lit pas le schéma public", async () => {
    try {
      await prodPool.query("SELECT count(*) FROM public.students");
    } catch (error) {
      assert.match((error as Error).message, /permission denied for schema public/);
      return;
    }
    throw new Error("PRODUCTION a pu lire public");
  });
  await check("DEMO ne modifie pas prod", async () => {
    try {
      await demoPool.query("INSERT INTO prod.app_users (id, login_id) VALUES ('x','x')");
    } catch (error) {
      assert.match((error as Error).message, /permission denied for schema prod/);
      return;
    }
    throw new Error("DEMO a pu écrire dans prod");
  });
  await check("PRODUCTION ne modifie pas public", async () => {
    try {
      await prodPool.query("UPDATE public.students SET last_name = 'x'");
    } catch (error) {
      assert.match((error as Error).message, /permission denied for schema public/);
      return;
    }
    throw new Error("PRODUCTION a pu modifier public");
  });
  await check("aucun CREATE pour les rôles applicatifs", async () => {
    for (const [label, pool, schema] of [
      ["demo", demoPool, "public"],
      ["prod", prodPool, "prod"],
    ] as const) {
      try {
        await pool.query(`CREATE TABLE ${schema}.__test_create (id int)`);
      } catch (error) {
        assert.match((error as Error).message, /permission denied|not allowed/i, `${label}: ${error}`);
        continue;
      }
      throw new Error(`${label} a pu CREATE TABLE`);
    }
  });
  await check("DML légitime autorisé dans son propre schéma", async () => {
    const r = await demoPool.query("SELECT count(*)::int AS n FROM public.students");
    assert.equal(typeof r.rows[0].n, "number");
    const p = await prodPool.query("SELECT count(*)::int AS n FROM prod.students");
    assert.equal(typeof p.rows[0].n, "number");
    assert.equal(p.rows[0].n, 0, "l'espace PRODUCTION doit être vide");
  });
  await check("un rôle applicatif ne lit PAS app_db (transitivité)", async () => {
    // Cible explicite : la base de PRODUCTION (app_db par défaut), indépendamment
    // du nom de la base de test utilisée. Surcharge possible via APP_DATABASE_URL.
    const target = new URL(process.env.APP_DATABASE_URL ?? base);
    if (!process.env.APP_DATABASE_URL) {
      target.pathname = "/app_db";
      target.search = "";
    }
    const appDbUrl = target.toString().replace(/postgres:[^@]*@/, "edugabon_demo_app:tmp_demo_app_pwd@");
    const direct = new Pool({ connectionString: appDbUrl, max: 1, connectionTimeoutMillis: 10_000 });
    try {
      await direct.query("SELECT count(*) FROM public.students");
      throw new Error("AUTORISÉE : lecture de app_db.public.students — isolation rompue");
    } catch (error) {
      const message = (error as Error).message;
      if (message.includes("AUTORISÉE")) throw error;
      assert.match(message, /permission denied for table|permission denied for schema|FATAL|password authentication|role .* does not exist/i, `message inattendu : ${message}`);
    } finally {
      await direct.end().catch(() => undefined);
    }
  });

  console.log("\n══ E. TABLES DE LIMITATION (migration explicite, aucun DDL) ══");
  await check("tables présentes dans l'espace DEMO", async () => {
    const r = await demoPool.query(
      "SELECT to_regclass('rate_limit_buckets') AS a, to_regclass('account_lock') AS b",
    );
    assert.ok(r.rows[0].a && r.rows[0].b, "tables absentes");
  });
  await check("tables présentes dans l'espace PRODUCTION (migration, pas le code)", async () => {
    const r = await prodPool.query(
      "SELECT to_regclass('rate_limit_buckets') AS a, to_regclass('account_lock') AS b",
    );
    assert.ok(r.rows[0].a && r.rows[0].b, "tables absentes de prod : 05_rate_limit_tables.sql non appliqué");
  });
  await check("aucun CREATE TABLE / CREATE SCHEMA dans le code (statique)", () => {
    for (const f of ["src/lib/server/security/rate-limit.ts", "src/db/index.ts"]) {
      const text = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
      assert.equal(/CREATE TABLE/i.test(text), false, `${f} contient encore un CREATE TABLE`);
      assert.equal(/CREATE SCHEMA/i.test(text), false, `${f} contient encore un CREATE SCHEMA`);
    }
  });

  await demoPool.end().catch(() => undefined);
  await prodPool.end().catch(() => undefined);

  console.log(`\nRÉSULTAT : ${passed} réussi(s), ${failed} échec(s)`);
  if (failures.length) {
    console.log("ÉCHECS :");
    failures.forEach((f) => console.log(`  - ${f}`));
  }
  process.exit(failed === 0 ? 0 : 1);
}

void main();
