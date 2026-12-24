// EduGabon — Tests automatisés de sécurité DEMO (F-DEMO-01..F-DEMO-07).
// Exécution : npm run test:demo-security  →  node --test scripts/test-demo-security.mjs
//
// Couvre :
//   A) Garde-fous TypeScript purs (scripts/lib/demo-guard.ts)
//   B) Exécution réelle de scripts/init-demo-db.sh avec shims psql/npx/node jetables
//      (prouve les codes de sortie, messages REFUS SÉCURITÉ, et l'ABSENCE d'appel au seed)
//   C) Exécution réelle de scripts/seed-demo-complete.ts sur les scénarios interdits
//   D) Exécution réelle de scripts/reset-demo-db.sh (refus + --dry-run valide)
//   E) Contrats statiques docker-compose.demo.yml, scripts/sql/demo_*.sql & Dockerfile.backend

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  validateDemoDatabaseUrl,
  validateDemoDbName,
  validateDemoEnvironment,
  validateDemoSchema,
  validateDemoSearchPath,
} from "./lib/demo-guard.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");

/* ---------- Fabrique de shims jetables pour init-demo-db.sh ---------- */
function createMockBin({
  mockDb = "edugabon_demo",
  mockSchema = "public",
  mockSearchPath = "public",
  mockSuperuser = "false",
  mockTableExists = "t",
  failLiveCheck = false,
} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edugabon-demo-sec-"));
  const binDir = path.join(dir, "bin");
  const sentinel = path.join(dir, "seed-called.log");
  const drizzleLog = path.join(dir, "drizzle-called.log");
  const psqlLog = path.join(dir, "psql-called.log");
  fs.mkdirSync(binDir, { recursive: true });

  const psqlScript = `#!/usr/bin/env bash
echo "psql $*" >> "${psqlLog}"
if [[ "$*" == *"current_database()"* ]]; then
  if [[ "${failLiveCheck}" == "true" ]]; then
    echo "psql: connection refused" >&2
    exit 2
  fi
  echo "${mockDb}|${mockSchema}|${mockSearchPath}|${mockSuperuser}"
  exit 0
fi
if [[ "$*" == *"to_regclass('public.establishments')"* ]]; then
  echo "${mockTableExists}"
  exit 0
fi
if [[ "$*" == *"-f -"* ]]; then
  cat >/dev/null
  exit 0
fi
exit 0
`;
  const npxScript = `#!/usr/bin/env bash
if [[ "$*" == *"seed-demo-complete.ts"* ]]; then
  echo "SEED_CALLED NODE_ENV=\${NODE_ENV:-} APP_ENV=\${APP_ENV:-} ALLOW=\${ALLOW_DEMO_IN_CONTAINER:-}" >> "${sentinel}"
  exit 0
fi
if [[ "$*" == *"drizzle-kit"* ]]; then
  echo "DRIZZLE_CALLED $*" >> "${drizzleLog}"
  echo "-- mock schema sql"
  exit 0
fi
echo "NPX_CALLED $*" >> "${psqlLog}"
exit 0
`;
  const nodeWrapper = `#!/usr/bin/env bash
if [[ "$*" == *"check-migrations.mjs"* ]]; then
  exit 0
fi
exec "${process.execPath}" "$@"
`;

  for (const [name, content] of [
    ["psql", psqlScript],
    ["npx", npxScript],
    ["node", nodeWrapper],
  ]) {
    const file = path.join(binDir, name);
    fs.writeFileSync(file, content, { mode: 0o755 });
  }

  return {
    dir,
    binDir,
    sentinel,
    drizzleLog,
    psqlLog,
    cleanup() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function runInitDemo(envOverrides, mockOpts = {}) {
  const mock = createMockBin(mockOpts);
  try {
    const baseEnv = {
      PATH: `${mock.binDir}:${process.env.PATH ?? "/usr/bin:/bin"}`,
      HOME: mock.dir,
      ...envOverrides,
    };
    const res = spawnSync("bash", [path.join(ROOT, "scripts/init-demo-db.sh")], {
      cwd: ROOT,
      env: baseEnv,
      encoding: "utf8",
      timeout: 15_000,
    });
    return {
      status: res.status,
      stdout: res.stdout,
      stderr: res.stderr,
      seedCalled: fs.existsSync(mock.sentinel),
      seedLog: fs.existsSync(mock.sentinel) ? fs.readFileSync(mock.sentinel, "utf8") : "",
      drizzleCalled: fs.existsSync(mock.drizzleLog),
      psqlCalled: fs.existsSync(mock.psqlLog),
    };
  } finally {
    mock.cleanup();
  }
}

const VALID_URL = "postgresql://edugabon_demo_app:safe_pw_123456@127.0.0.1:5432/edugabon_demo";

/* ==================== A. Garde-fous TypeScript purs ==================== */

test("TS guard: environnement — APP_ENV, NODE_ENV, ALLOW_DEMO_IN_CONTAINER", () => {
  assert.equal(validateDemoEnvironment({}).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "production", ALLOW_DEMO_IN_CONTAINER: "true" }).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "test", ALLOW_DEMO_IN_CONTAINER: "true" }).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "demo" }).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "false" }).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "yes" }).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "demo", NODE_ENV: "production" }).ok, false);
  assert.equal(
    validateDemoEnvironment({ APP_ENV: "demo", NODE_ENV: "production", ALLOW_DEMO_IN_CONTAINER: "true" }).ok,
    false,
  );
  assert.equal(validateDemoEnvironment({ APP_ENV: "demo", DEMO_DB_SCHEMA: "prod", ALLOW_DEMO_IN_CONTAINER: "true" }).ok, false);
  assert.equal(validateDemoEnvironment({ APP_ENV: "demo", DEMO_DB_SCHEMA: "custom", ALLOW_DEMO_IN_CONTAINER: "true" }).ok, false);
  assert.equal(
    validateDemoEnvironment({ APP_ENV: "demo", NODE_ENV: "development", DEMO_DB_SCHEMA: "public", ALLOW_DEMO_IN_CONTAINER: "true" }).ok,
    true,
  );
});

test("TS guard: noms de base — refus indépendants de DEMO_SEED_ALLOWED_DB", () => {
  for (const bad of [
    "",
    "postgres",
    "app_db",
    "template0",
    "template1",
    "main",
    "edugabon_prod",
    "edugabon_prod_demo",
    "my_production_demo",
    "production",
    "edugabon_test",
    "school_main",
    "EduGabon_demo",
  ]) {
    const r = validateDemoDbName(bad, bad); // même auto-autorisée, doit être refusée !
    assert.equal(r.ok, false, `La base '${bad}' aurait dû être refusée même avec DEMO_SEED_ALLOWED_DB='${bad}'`);
  }

  assert.equal(validateDemoDbName("edugabon_demo").ok, true);
  assert.equal(validateDemoDbName("lycee_lbv_demo").ok, true);
  // Allowlist peut restreindre davantage (intersection)
  assert.equal(validateDemoDbName("lycee_lbv_demo", "edugabon_demo").ok, false);
  assert.equal(validateDemoDbName("edugabon_demo", "edugabon_demo").ok, true);
});

test("TS guard: schéma & search_path — uniquement public", () => {
  assert.equal(validateDemoSchema("public").ok, true);
  assert.equal(validateDemoSchema("prod").ok, false);
  assert.equal(validateDemoSchema("custom").ok, false);
  assert.equal(validateDemoSchema("demo").ok, false);
  assert.equal(validateDemoSchema("").ok, false);

  assert.equal(validateDemoSearchPath("public").ok, true);
  assert.equal(validateDemoSearchPath('"public"').ok, true);
  assert.equal(validateDemoSearchPath("public, prod").ok, false);
  assert.equal(validateDemoSearchPath("prod").ok, false);
  assert.equal(validateDemoSearchPath("custom, public").ok, false);
  assert.equal(validateDemoSearchPath("").ok, false);
});

test("TS guard: pré-validation URL PostgreSQL", () => {
  assert.equal(validateDemoDatabaseUrl("").ok, false);
  assert.equal(validateDemoDatabaseUrl("mysql://u:p@h/edugabon_demo").ok, false);
  assert.equal(validateDemoDatabaseUrl("postgresql://u:p@h/app_db", "app_db").ok, false);
  assert.equal(validateDemoDatabaseUrl("postgresql://u:p@h/postgres").ok, false);
  assert.equal(validateDemoDatabaseUrl("postgresql://u:p@h/edugabon_prod_demo").ok, false);
  assert.equal(validateDemoDatabaseUrl("postgresql://u:p@h/edugabon_demo?options=-c%20search_path%3Dprod").ok, false);
  assert.equal(validateDemoDatabaseUrl("postgresql://u:p@h/edugabon_demo?options=-c%20search_path%3Dpublic,custom").ok, false);
  assert.equal(validateDemoDatabaseUrl(`${VALID_URL}?options=-c%20search_path%3Dpublic`).ok, true);
});

/* ==================== B. Scénarios init-demo-db.sh (shell réel) ==================== */

const initCases = [
  { name: "APP_ENV absent → refus", env: { DATABASE_URL: VALID_URL, ALLOW_DEMO_IN_CONTAINER: "true" } },
  { name: "APP_ENV=production → refus", env: { APP_ENV: "production", DATABASE_URL: VALID_URL, ALLOW_DEMO_IN_CONTAINER: "true" } },
  { name: "APP_ENV=demo sans opt-in explicite → refus", env: { APP_ENV: "demo", DATABASE_URL: VALID_URL } },
  { name: "NODE_ENV=production sans autorisation DEMO → refus", env: { APP_ENV: "demo", NODE_ENV: "production", DATABASE_URL: VALID_URL } },
  { name: "NODE_ENV=production même avec ALLOW_DEMO_IN_CONTAINER=true → refus (pas de contournement)", env: { APP_ENV: "demo", NODE_ENV: "production", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: VALID_URL } },
  { name: "ALLOW_DEMO_IN_CONTAINER=false → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "false", DATABASE_URL: VALID_URL } },
  { name: "Base postgres → refus (même auto-autorisée)", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DEMO_SEED_ALLOWED_DB: "postgres", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/postgres" } },
  { name: "Base app_db → refus (même auto-autorisée)", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DEMO_SEED_ALLOWED_DB: "app_db", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/app_db" } },
  { name: "Base edugabon_prod → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DEMO_SEED_ALLOWED_DB: "edugabon_prod", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/edugabon_prod" } },
  { name: "Base edugabon_production_demo → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/edugabon_production_demo" } },
  { name: "Base edugabon_test → refus en APP_ENV=demo", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/edugabon_test" } },
  { name: "Schéma déclaré prod → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DEMO_DB_SCHEMA: "prod", DATABASE_URL: VALID_URL } },
  { name: "Schéma déclaré personnalisé → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DEMO_DB_SCHEMA: "custom_schema", DATABASE_URL: VALID_URL } },
  { name: "Schéma réel prod retourné par PostgreSQL → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: VALID_URL }, mock: { mockSchema: "prod", mockSearchPath: "prod" } },
  { name: "Schéma réel personnalisé retourné par PostgreSQL → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: VALID_URL }, mock: { mockSchema: "tenant_a", mockSearchPath: "tenant_a" } },
  { name: "search_path réel multiple (public, prod) → refus", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: VALID_URL }, mock: { mockSchema: "public", mockSearchPath: "public, prod" } },
  { name: "Échec du contrôle live PostgreSQL → refus fail-closed", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: VALID_URL }, mock: { failLiveCheck: true } },
];

for (const c of initCases) {
  test(`init-demo-db.sh: ${c.name}`, () => {
    const r = runInitDemo(c.env, c.mock);
    assert.notEqual(r.status, 0, `Attendu un refus (exit != 0), obtenu 0. stdout=${r.stdout}`);
    assert.match(r.stderr, /REFUS SÉCURITÉ/, `Message de refus explicite attendu, reçu: ${r.stderr}`);
    assert.equal(r.seedCalled, false, "Le seed ne doit JAMAIS être exécuté lors d'un refus !");
    assert.equal(r.drizzleCalled, false, "drizzle-kit ne doit JAMAIS être exécuté lors d'un refus !");
  });
}

test("init-demo-db.sh: mode bootstrap refuse DEMO_DB_APP_USER=postgres ou mots de passe identiques", () => {
  const sameUser = runInitDemo({
    APP_ENV: "demo",
    NODE_ENV: "development",
    ALLOW_DEMO_IN_CONTAINER: "true",
    DEMO_DB_HOST: "postgres",
    DEMO_DB_NAME: "edugabon_demo",
    DEMO_DB_BOOTSTRAP_USER: "postgres",
    DEMO_DB_BOOTSTRAP_PASSWORD: "pw_bootstrap_unique_1",
    DEMO_DB_MIGRATOR_PASSWORD: "pw_migrator_unique_2",
    DEMO_DB_APP_USER: "postgres",
    DEMO_DB_APP_PASSWORD: "pw_app_unique_3",
  });
  assert.notEqual(sameUser.status, 0);
  assert.match(sameUser.stderr, /REFUS SÉCURITÉ/);
  assert.equal(sameUser.seedCalled, false);

  const samePw = runInitDemo({
    APP_ENV: "demo",
    NODE_ENV: "development",
    ALLOW_DEMO_IN_CONTAINER: "true",
    DEMO_DB_HOST: "postgres",
    DEMO_DB_NAME: "edugabon_demo",
    DEMO_DB_BOOTSTRAP_USER: "postgres",
    DEMO_DB_BOOTSTRAP_PASSWORD: "pw_shared_value_1234",
    DEMO_DB_MIGRATOR_PASSWORD: "pw_migrator_unique_2",
    DEMO_DB_APP_USER: "edugabon_demo_app",
    DEMO_DB_APP_PASSWORD: "pw_shared_value_1234",
  });
  assert.notEqual(samePw.status, 0);
  assert.match(samePw.stderr, /REFUS SÉCURITÉ/);
  assert.equal(samePw.seedCalled, false);
});

test("init-demo-db.sh: configuration DEMO valide (base conforme + schéma public) → acceptée", () => {
  const r = runInitDemo(
    {
      APP_ENV: "demo",
      NODE_ENV: "development",
      ALLOW_DEMO_IN_CONTAINER: "true",
      DATABASE_URL: "postgresql://edugabon_demo_app:safe_pw_123456@127.0.0.1:5432/lycee_lbv_demo",
    },
    { mockDb: "lycee_lbv_demo", mockSchema: "public", mockSearchPath: "public", mockSuperuser: "false", mockTableExists: "f" },
  );
  assert.equal(r.status, 0, `Attendu exit 0, obtenu ${r.status}. stderr=${r.stderr}`);
  assert.equal(r.seedCalled, true);
  assert.match(r.seedLog, /NODE_ENV=development/);
  assert.equal(r.drizzleCalled, true);
});

/* ==================== C. Exécution directe seed-demo-complete.ts ==================== */

test("seed-demo-complete.ts: refuse toute combinaison interdite avant connexion DB", () => {
  const tsxBin = path.join(ROOT, "node_modules/.bin/tsx");
  const cases = [
    { label: "APP_ENV absent", env: { DATABASE_URL: VALID_URL, ALLOW_DEMO_IN_CONTAINER: "true" } },
    { label: "APP_ENV=production", env: { APP_ENV: "production", DATABASE_URL: VALID_URL, ALLOW_DEMO_IN_CONTAINER: "true" } },
    { label: "APP_ENV=demo sans opt-in", env: { APP_ENV: "demo", DATABASE_URL: VALID_URL } },
    { label: "NODE_ENV=production", env: { APP_ENV: "demo", NODE_ENV: "production", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: VALID_URL } },
    { label: "Base app_db auto-autorisée", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DEMO_SEED_ALLOWED_DB: "app_db", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/app_db" } },
    { label: "Base edugabon_prod_demo", env: { APP_ENV: "demo", ALLOW_DEMO_IN_CONTAINER: "true", DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/edugabon_prod_demo" } },
  ];
  for (const c of cases) {
    const res = spawnSync(tsxBin, [path.join(ROOT, "scripts/seed-demo-complete.ts")], {
      cwd: ROOT,
      env: { PATH: process.env.PATH, HOME: os.tmpdir(), ...c.env },
      encoding: "utf8",
      timeout: 15_000,
    });
    assert.notEqual(res.status, 0, `${c.label}: aurait dû échouer`);
    assert.match(res.stderr, /REFUS SÉCURITÉ/, `${c.label}: stderr=${res.stderr}`);
  }
});

/* ==================== D. Exécution réelle reset-demo-db.sh ==================== */

test("reset-demo-db.sh: refuse les appels dangereux et accepte --dry-run valide", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "edugabon-reset-sec-"));
  try {
    const goodEnv = path.join(tmp, ".env.demo.good");
    const prodEnv = path.join(tmp, ".env.demo.prod");
    const badDbEnv = path.join(tmp, ".env.demo.baddb");
    fs.writeFileSync(goodEnv, "APP_ENV=demo\nDEMO_DB_NAME=edugabon_demo\nDEMO_DB_SCHEMA=public\n");
    fs.writeFileSync(prodEnv, "APP_ENV=production\nDEMO_DB_NAME=edugabon_demo\n");
    fs.writeFileSync(badDbEnv, "APP_ENV=demo\nDEMO_DB_NAME=app_db\n");

    const script = path.join(ROOT, "scripts/reset-demo-db.sh");
    const run = (args, env) =>
      spawnSync("bash", [script, ...args], {
        cwd: ROOT,
        env: { PATH: process.env.PATH, HOME: tmp, ...env },
        encoding: "utf8",
        timeout: 10_000,
      });

    // Sans flag
    assert.notEqual(run([], { APP_ENV: "demo", DEMO_ENV_FILE: goodEnv }).status, 0);
    // APP_ENV absent ou production
    assert.notEqual(run(["--confirm-demo-reset", "--dry-run"], { DEMO_ENV_FILE: goodEnv }).status, 0);
    assert.notEqual(run(["--confirm-demo-reset", "--dry-run"], { APP_ENV: "production", DEMO_ENV_FILE: goodEnv }).status, 0);
    // Fichier absent
    assert.notEqual(run(["--confirm-demo-reset", "--dry-run"], { APP_ENV: "demo", DEMO_ENV_FILE: path.join(tmp, "missing") }).status, 0);
    // Fichier avec APP_ENV=production
    const rProd = run(["--confirm-demo-reset", "--dry-run"], { APP_ENV: "demo", DEMO_ENV_FILE: prodEnv });
    assert.notEqual(rProd.status, 0);
    assert.match(rProd.stderr, /REFUS SÉCURITÉ/);
    // Fichier avec DEMO_DB_NAME=app_db
    const rDb = run(["--confirm-demo-reset", "--dry-run"], { APP_ENV: "demo", DEMO_ENV_FILE: badDbEnv });
    assert.notEqual(rDb.status, 0);
    assert.match(rDb.stderr, /REFUS SÉCURITÉ/);
    // Valide en --dry-run (affiche base et volumes sans appeler docker)
    const rOk = run(["--confirm-demo-reset", "--dry-run"], { APP_ENV: "demo", DEMO_ENV_FILE: goodEnv });
    assert.equal(rOk.status, 0, rOk.stderr);
    assert.match(rOk.stdout, /edugabon_demo/);
    assert.match(rOk.stdout, /edugabon-demo_edugabon_demo_pgdata/);
    assert.match(rOk.stdout, /DRY-RUN/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

/* ==================== E. Contrats statiques Docker / SQL ==================== */

test("docker-compose.demo.yml: rôles séparés, zéro ALLOW_SUPERUSER_DB, volumes nommés DEMO", () => {
  const rawCompose = read("docker-compose.demo.yml");
  const compose = rawCompose
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
  assert.match(compose, /^name:\s*edugabon-demo\s*$/m, "Projet Compose explicite requis");
  assert.doesNotMatch(compose, /ALLOW_SUPERUSER_DB/, "ALLOW_SUPERUSER_DB interdit dans la pile DEMO");
  assert.doesNotMatch(compose, /DEMO_SEED_ALLOWED_DB:\s*\$\{DEMO_DB_NAME/, "Auto-autorisation de DEMO_DB_NAME interdite");
  assert.match(compose, /^\s+db-init:/m, "Service d'initialisation isolé db-init requis");
  assert.match(compose, /service_completed_successfully/, "backend doit attendre la réussite de db-init");
  assert.match(compose, /postgresql:\/\/edugabon_demo_app:/, "backend doit utiliser edugabon_demo_app");
  assert.match(compose, /npm run check:env:db/, "backend doit vérifier la cible PostgreSQL réelle au démarrage");
  assert.match(compose, /com\.edugabon\.env:\s*demo/, "Volumes labellisés DEMO requis");

  // Extraire le bloc `backend:` jusqu'à `gateway:` et vérifier l'absence de secrets bootstrap/migrator/opt-in
  const backendSection = compose.slice(compose.indexOf("  backend:"), compose.indexOf("  gateway:"));
  assert.doesNotMatch(backendSection, /DEMO_DB_BOOTSTRAP_/, "backend ne doit pas recevoir les credentials bootstrap");
  assert.doesNotMatch(backendSection, /DEMO_DB_MIGRATOR_/, "backend ne doit pas recevoir les credentials migrator");
  assert.doesNotMatch(backendSection, /ALLOW_DEMO_IN_CONTAINER/, "backend ne doit pas recevoir ALLOW_DEMO_IN_CONTAINER");
});

test("scripts/init-demo-db.sh: aucun contournement NODE_ENV=development ni défaut :-true", () => {
  const sh = read("scripts/init-demo-db.sh")
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
  assert.doesNotMatch(sh, /ALLOW_DEMO_IN_CONTAINER:-true/, "ALLOW_DEMO_IN_CONTAINER ne doit jamais valoir true par défaut");
  assert.doesNotMatch(sh, /NODE_ENV=development/, "init-demo-db.sh ne doit pas écraser NODE_ENV silencieusement");
  assert.doesNotMatch(sh, /drizzle\.prod\.config\.ts/, "init-demo-db.sh doit utiliser drizzle.config.demo.ts");
  assert.match(sh, /export PGOPTIONS="-c search_path=public"/, "PGOPTIONS doit verrouiller search_path=public");

  const dockerfile = read("Dockerfile.backend");
  assert.match(dockerfile, /COPY --from=builder \/app\/drizzle\.config\.demo\.ts \.\//, "Dockerfile.backend doit copier drizzle.config.demo.ts");
});

test("scripts/sql/demo_*.sql: séparation owner/migrator/app sans superuser ni mot de passe en dur", () => {
  const boot = read("scripts/sql/demo_bootstrap_roles.sql");
  const audit = read("scripts/sql/demo_grant_and_audit.sql");
  assert.match(boot, /CREATE ROLE edugabon_demo_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS/);
  assert.match(boot, /CREATE ROLE edugabon_demo_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS/);
  assert.match(boot, /CREATE ROLE edugabon_demo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS/);
  assert.match(boot, /REVOKE CREATE ON SCHEMA public FROM edugabon_demo_app/);
  assert.match(boot, /\\getenv demo_app_pw DEMO_DB_APP_PASSWORD/);
  assert.match(boot, /\\o \/dev\/null\nSELECT set_config\('edugabon\.demo_db'/);
  assert.match(boot, /GRANT USAGE ON SCHEMA public TO edugabon_demo_migrator/);
  assert.match(boot, /REVOKE CREATE ON SCHEMA public FROM edugabon_demo_migrator/);
  assert.match(audit, /has_schema_privilege\('edugabon_demo_app', 'public', 'CREATE'\)/);
  assert.match(audit, /v_app\.rolsuper/);
});
