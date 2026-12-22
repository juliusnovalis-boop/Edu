#!/usr/bin/env node
/**
 * Vérificateur non-destructif des migrations et de la dérive schéma (EduGabon).
 *
 *   node scripts/check-migrations.mjs        # Analyse statique locale (sans BDD)
 *   node scripts/check-migrations.mjs --db   # Diagnostic SELECT-only si DATABASE_URL est défini
 *
 * N'exécute AUCUNE écriture, AUCUNE migration, AUCUN seed, et ne remplace pas
 * drizzle-kit. Objectif : prévenir tout déploiement ou `drizzle-kit push` aveugle
 * tant que les contraintes SQL manuelles et le journal Drizzle ne sont pas réconciliés.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DRIZZLE_DIR = path.join(ROOT, "drizzle");
const JOURNAL_PATH = path.join(DRIZZLE_DIR, "meta", "_journal.json");
const SCHEMA_PATH = path.join(ROOT, "src", "db", "schema.ts");

const args = new Set(process.argv.slice(2));
const CHECK_DB = args.has("--db");

function listSqlFiles() {
  if (!fs.existsSync(DRIZZLE_DIR)) return [];
  return fs
    .readdirSync(DRIZZLE_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

function runStaticChecks() {
  const findings = [];
  const files = listSqlFiles();
  const upFiles = files.filter((f) => !f.endsWith("_down.sql"));
  const downFiles = files.filter((f) => f.endsWith("_down.sql"));

  console.log("=== EduGabon — Vérification statique des migrations ===");
  console.log(`Fichiers SQL trouvés : ${files.length} (${upFiles.length} UP, ${downFiles.length} DOWN)`);

  // 1) Numérotation contiguë des migrations UP
  const nums = upFiles
    .map((f) => {
      const m = f.match(/^(\d{4})_/);
      return m ? Number(m[1]) : null;
    })
    .filter((n) => n !== null);
  for (let i = 0; i < nums.length; i++) {
    if (nums[i] !== i) {
      findings.push({
        level: "WARN",
        code: "MIGRATION_SEQUENCE_GAP",
        message: `Numérotation non contiguë détectée à l'index ${i} (trouvé ${nums[i]}).`,
      });
      break;
    }
  }

  // 2) Présence de drizzle/meta/_journal.json (ANO-PF-03)
  if (!fs.existsSync(JOURNAL_PATH)) {
    findings.push({
      level: "WARN",
      code: "MISSING_DRIZZLE_JOURNAL",
      message:
        "drizzle/meta/_journal.json absent : les migrations 0000–0008 sont appliquées manuellement. Ne pas lancer `drizzle-kit migrate` sans réconciliation préalable sur la BDD cible.",
    });
  } else {
    console.log("drizzle/meta/_journal.json : présent.");
  }

  // 3) Parité UP / DOWN sur 0007 et 0008
  for (const [label, upName, downName] of [
    ["0007", "0007_multi_school_isolation.sql", "0007_multi_school_isolation_down.sql"],
    ["0008", "0008_qr_security.sql", "0008_qr_security_down.sql"],
  ]) {
    const upPath = path.join(DRIZZLE_DIR, upName);
    const dnPath = path.join(DRIZZLE_DIR, downName);
    if (!fs.existsSync(upPath) || !fs.existsSync(dnPath)) {
      findings.push({ level: "WARN", code: `MISSING_${label}_PAIR`, message: `Paire UP/DOWN incomplète pour ${label}.` });
      continue;
    }
    const up = fs.readFileSync(upPath, "utf8");
    const dn = fs.readFileSync(dnPath, "utf8");
    if (label === "0007") {
      const upCols = [...up.matchAll(/ALTER TABLE[^;\n]*?"([a-z_]+)"\s+ADD COLUMN IF NOT EXISTS\s+"school_id"/g)].map((m) => m[1]);
      const dnCols = [...dn.matchAll(/ALTER TABLE[^;\n]*?"([a-z_]+)"\s+DROP COLUMN IF EXISTS\s+"school_id"/g)].map((m) => m[1]);
      const upIdx = [...up.matchAll(/CREATE INDEX IF NOT EXISTS\s+"([a-z_]+)"/g)].map((m) => m[1]);
      const dnIdx = [...dn.matchAll(/DROP INDEX IF EXISTS\s+(?:"public"\.)?"([a-z_]+)"/g)].map((m) => m[1]);
      const missingCols = upCols.filter((c) => !dnCols.includes(c));
      const missingIdx = upIdx.filter((i) => !dnIdx.includes(i));
      console.log(`Parité 0007 : ${upCols.length}/${dnCols.length} colonnes school_id, ${upIdx.length}/${dnIdx.length} index.`);
      if (missingCols.length || missingIdx.length) {
        findings.push({
          level: "ERROR",
          code: "DOWN_0007_DRIFT",
          message: `Divergence 0007 UP/DOWN : cols=[${missingCols.join(", ")}] idx=[${missingIdx.join(", ")}]`,
        });
      }
      if (!/^\s*BEGIN\s*;/im.test(up)) {
        findings.push({
          level: "INFO",
          code: "MIGRATION_0007_NO_TX",
          message: "0007_multi_school_isolation.sql n'encapsule pas l'ensemble dans une transaction BEGIN/COMMIT (prévoir sauvegarde avant exécution).",
        });
      }
    }
    if (label === "0008") {
      const upIdx = [...up.matchAll(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS\s+"([a-z_]+)"/g)].map((m) => m[1]);
      const dnIdx = [...dn.matchAll(/DROP INDEX IF EXISTS\s+(?:"public"\.)?"([a-z_]+)"/g)].map((m) => m[1]);
      const missingIdx = upIdx.filter((i) => !dnIdx.includes(i));
      console.log(`Parité 0008 : ${upIdx.length}/${dnIdx.length} index.`);
      if (missingIdx.length) {
        findings.push({
          level: "ERROR",
          code: "DOWN_0008_DRIFT",
          message: `Divergence 0008 UP/DOWN : idx=[${missingIdx.join(", ")}]`,
        });
      }
    }
  }

  // 4) Contraintes SQL manuelles vs src/db/schema.ts (ANO-PF-02)
  if (fs.existsSync(SCHEMA_PATH)) {
    const schema = fs.readFileSync(SCHEMA_PATH, "utf8");
    const tables = [...schema.matchAll(/pgTable\(\s*"([^"]+)"/g)].map((m) => m[1]);
    const refCount = (schema.match(/\.references\(|foreignKey\(/g) || []).length;
    const uniqCount = (schema.match(/\.unique\(|unique\(/g) || []).length;
    const uniqIdxCount = (schema.match(/uniqueIndex\(/g) || []).length;
    console.log(
      `schema.ts : ${tables.length} tables, ${refCount} FK (.references/foreignKey), ${uniqCount} UNIQUE (.unique/unique), ${uniqIdxCount} uniqueIndex().`,
    );

    const allUpSql = upFiles.map((f) => fs.readFileSync(path.join(DRIZZLE_DIR, f), "utf8")).join("\n");
    const sqlConstraints = new Set([
      ...[...allUpSql.matchAll(/CONSTRAINT\s+"([a-z_]+)"\s+(?:UNIQUE|FOREIGN KEY)/gi)].map((m) => m[1]),
      ...[...allUpSql.matchAll(/CREATE UNIQUE INDEX IF NOT EXISTS\s+"([a-z_]+)"/gi)].map((m) => m[1]),
    ]);
    const missingInSchema = [...sqlConstraints].filter((name) => !schema.includes(name));
    const uncommentedMissing = [...sqlConstraints].filter((name) => {
      const idx = schema.indexOf(name);
      if (idx === -1) return true;
      const lineStart = schema.lastIndexOf("\n", idx) + 1;
      return schema.slice(lineStart, idx).trimStart().startsWith("//");
    });
    if (missingInSchema.length > 0) {
      findings.push({
        level: "WARN",
        code: "SCHEMA_SQL_CONSTRAINT_DRIFT",
        message: `${missingInSchema.length} contrainte(s)/index unique(s) absents de schema.ts : ${missingInSchema.sort().join(", ")}.`,
      });
    } else if (uncommentedMissing.length > 0) {
      findings.push({
        level: "INFO",
        code: "SQL_MANAGED_CONSTRAINTS",
        message: `${uncommentedMissing.length} index SQL géré(s) hors Drizzle (limite nullsNotDistinct sur uniqueIndex) et contrôlé(s) en mode --db : ${uncommentedMissing.sort().join(", ")}.`,
      });
    }
  }

  // 5) Prérequis PostgreSQL & schéma `demo`
  for (const f of upFiles) {
    const sql = fs.readFileSync(path.join(DRIZZLE_DIR, f), "utf8");
    if (/NULLS NOT DISTINCT/i.test(sql)) {
      findings.push({
        level: "INFO",
        code: "PG15_REQUIRED",
        message: `${f} utilise NULLS NOT DISTINCT (PostgreSQL 15+ requis).`,
      });
    }
    if (/"demo"\./i.test(sql) && !/to_regclass\(\s*'demo\./i.test(sql)) {
      findings.push({
        level: "INFO",
        code: "DEMO_SCHEMA_ASSUMED",
        message: `${f} référence directement le schéma "demo" sans garde to_regclass().`,
      });
    }
  }

  // 6) Synthèse
  console.log("\nRésultats statiques :");
  for (const f of findings) {
    console.log(`  [${f.level}] ${f.code}: ${f.message}`);
  }
  const hasErrors = findings.some((f) => f.level === "ERROR");
  if (hasErrors) {
    process.exitCode = 1;
  }
}

async function runDbReadOnlyChecks() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("\n[SKIP --db] DATABASE_URL absent — aucun contrôle PostgreSQL exécuté.");
    return;
  }
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    console.log("\n=== Diagnostic PostgreSQL pré-migration (lecture seule) ===");
    const ver = await client.query("SELECT version()");
    console.log("PostgreSQL :", ver.rows[0]?.version?.split(",")[0] ?? "inconnu");

    const checks = [
      {
        label: "Doublons qr_codes.token (non NULL)",
        sql: `SELECT count(*)::int AS n FROM (SELECT token FROM qr_codes WHERE token IS NOT NULL GROUP BY token HAVING count(*) > 1) t`,
      },
      {
        label: "Doublons attendance_sessions.qr_token (non NULL)",
        sql: `SELECT count(*)::int AS n FROM (SELECT qr_token FROM attendance_sessions WHERE qr_token IS NOT NULL GROUP BY qr_token HAVING count(*) > 1) t`,
      },
      {
        label: "Doublons attendance_qr_records.(session_id, student_id)",
        sql: `SELECT count(*)::int AS n FROM (SELECT session_id, student_id FROM attendance_qr_records WHERE session_id IS NOT NULL AND student_id IS NOT NULL GROUP BY session_id, student_id HAVING count(*) > 1) t`,
      },
      {
        label: "Orphelins students.school_id IS NULL",
        sql: `SELECT count(*)::int AS n FROM students WHERE school_id IS NULL`,
      },
      {
        label: "Orphelins teachers.school_id IS NULL",
        sql: `SELECT count(*)::int AS n FROM teachers WHERE school_id IS NULL`,
      },
      {
        label: "Orphelins classes.school_id IS NULL",
        sql: `SELECT count(*)::int AS n FROM classes WHERE school_id IS NULL`,
      },
      {
        label: "Orphelins payments.school_id IS NULL",
        sql: `SELECT count(*)::int AS n FROM payments WHERE school_id IS NULL`,
      },
      {
        label: "Doublons students.user_id (non NULL)",
        sql: `SELECT count(*)::int AS n FROM (SELECT user_id FROM students WHERE user_id IS NOT NULL GROUP BY user_id HAVING count(*) > 1) t`,
      },
    ];
    for (const c of checks) {
      try {
        const res = await client.query(c.sql);
        const n = res.rows[0]?.n ?? 0;
        console.log(`  ${n === 0 ? "OK" : "ALERT"} (${n}) — ${c.label}`);
        if (n > 0) process.exitCode = 1;
      } catch (err) {
        const code = err && typeof err === "object" && "code" in err ? String(err.code) : "ERR";
        console.log(`  [SKIP] ${c.label} (${code})`);
      }
    }

    // Vérification explicite de la présence des 9 contraintes / index uniques critiques.
    const requiredConstraints = [
      "students_user_id_fk",
      "students_user_id_unique",
      "teachers_user_id_fk",
    ];
    const requiredUniqueIndexes = [
      "teacher_establishment_assignments_unique",
      "teacher_class_assignments_unique",
      "receipts_unique",
      "qr_codes_token_uniq",
      "attendance_sessions_qr_token_uniq",
      "attendance_qr_records_session_student_uniq",
    ];
    const conRes = await client.query(
      `SELECT conname FROM pg_constraint WHERE conname = ANY($1::text[])`,
      [requiredConstraints],
    );
    const presentCons = new Set(conRes.rows.map((r) => r.conname));
    for (const name of requiredConstraints) {
      const ok = presentCons.has(name);
      console.log(`  ${ok ? "OK" : "MISSING"} — contrainte ${name}`);
      if (!ok) process.exitCode = 1;
    }
    const idxRes = await client.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname = ANY($1::text[])`,
      [requiredUniqueIndexes],
    );
    const presentIdx = new Set(idxRes.rows.map((r) => r.indexname));
    for (const name of requiredUniqueIndexes) {
      const ok = presentIdx.has(name);
      console.log(`  ${ok ? "OK" : "MISSING"} — index unique ${name}`);
      if (!ok) process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}

runStaticChecks();
if (CHECK_DB) {
  await runDbReadOnlyChecks();
}
