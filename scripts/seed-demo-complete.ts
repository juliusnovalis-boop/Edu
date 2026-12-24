/**
 * EduGabon — Peuplement idempotent COMPLET de l'établissement de démonstration
 * `est-demo-lbv` (« Groupe Scolaire Saint-Exupéry — Libreville (Démo) »).
 *
 * GARDE-FOUS ABSOLUS :
 *  - Exige strictement APP_ENV=demo, NODE_ENV != production et ALLOW_DEMO_IN_CONTAINER=true.
 *  - Valide le nom de base indépendamment de DEMO_SEED_ALLOWED_DB (suffixe `_demo`,
 *    refus postgres/app_db, noms contenant prod/production, et bases `_test`).
 *  - Exige strictement le schéma `public` et search_path = `public` sur la connexion réelle.
 *  - ZÉRO UPDATE, ZÉRO DELETE : uniquement `INSERT ... ON CONFLICT DO NOTHING`.
 *  - NE CRÉE JAMAIS de compte `SUPER_ADMIN`.
 *  - NE TOUCHE JAMAIS aux établissements existants (`test-est-1`, `est-p3a-a`, `est-p3a-b`)
 *    ni aux comptes existants.
 *  - Tous les nouveaux comptes ont `status = 'DEMO'` (utilisables uniquement sous APP_ENV=demo)
 *    et des mots de passe fournis par variables d'environnement locales (`DEMO_*_PASSWORD`)
 *    ou générés par CSPRNG et enregistrés dans `DEMO_SEED_PW_OUTPUT`
 *    (défaut : `.local/demo-credentials.json`, ignoré par Git, mode 0600).
 *  - 100 % idempotent : une 2e exécution crée 0 doublon et conserve les mots de passe existants.
 *
 * Usage :
 *   APP_ENV=demo ALLOW_DEMO_IN_CONTAINER=true DATABASE_URL="postgres://USER:PASSWORD@127.0.0.1:5432/edugabon_demo" npx tsx scripts/seed-demo-complete.ts
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { hashPassword } from "../src/lib/server/security/password";
import {
  validateDemoDatabaseUrl,
  validateDemoDbName,
  validateDemoEnvironment,
  validateDemoSchema,
  validateDemoSearchPath,
} from "./lib/demo-guard";

const { Client } = pg;

const SCHOOL_ID = "est-demo-lbv";
const ACTIVE_YEAR = "2026-2027";
const PREV_YEAR = "2025-2026";
const DEFAULT_PW_FILE = path.resolve(process.cwd(), ".local", "demo-credentials.json");
const PW_FILE = process.env.DEMO_SEED_PW_OUTPUT
  ? path.resolve(process.env.DEMO_SEED_PW_OUTPUT)
  : DEFAULT_PW_FILE;
const NARROW_ALLOWLIST = process.env.DEMO_SEED_ALLOWED_DB;
const NOW = "2026-12-20T12:00:00.000Z";

function genPassword(prefix: string): string {
  const rnd = crypto.randomBytes(10).toString("base64url").slice(0, 12);
  return `${prefix}-${rnd}!9`;
}

function genOpaqueToken(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(24).toString("base64url")}`;
}

function envPasswordForLogin(loginId: string): string | undefined {
  if (loginId === "EDU-GSSE-ADM" && process.env.DEMO_ADMIN_PASSWORD) {
    return process.env.DEMO_ADMIN_PASSWORD;
  }
  if ((loginId === "EDU-GSSE-PROF" || loginId.startsWith("EDU-GSSE-P")) && process.env.DEMO_TEACHER_PASSWORD) {
    return process.env.DEMO_TEACHER_PASSWORD;
  }
  if (loginId === "EDU-GSSE-PAR" && process.env.DEMO_PARENT_PASSWORD) {
    return process.env.DEMO_PARENT_PASSWORD;
  }
  if (loginId === "EDU-GSSE-ELV" && process.env.DEMO_STUDENT_PASSWORD) {
    return process.env.DEMO_STUDENT_PASSWORD;
  }
  return undefined;
}

function loadOrCreatePasswords(loginIds: string[]): Record<string, string> {
  let store: Record<string, string> = {};
  if (fs.existsSync(PW_FILE)) {
    try {
      store = JSON.parse(fs.readFileSync(PW_FILE, "utf8")) as Record<string, string>;
    } catch {
      store = {};
    }
  }
  for (const id of loginIds) {
    const fromEnv = envPasswordForLogin(id);
    if (fromEnv) {
      store[id] = fromEnv;
    } else if (!store[id]) {
      store[id] = genPassword("Demo");
    }
  }
  fs.mkdirSync(path.dirname(PW_FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(PW_FILE, JSON.stringify(store, null, 2), { mode: 0o600 });
  return store;
}

function appreciationFor(note: number): string {
  if (note >= 17) return "Excellent travail, continuez ainsi.";
  if (note >= 14.5) return "Très bon niveau, élève sérieux.";
  if (note >= 12) return "Ensemble satisfaisant, peut encore progresser.";
  if (note >= 10) return "Résultats corrects mais efforts réguliers attendus.";
  return "Travail insuffisant, accompagnement recommandé.";
}

async function main() {
  const envCheck = validateDemoEnvironment(process.env);
  if (!envCheck.ok) {
    throw new Error(`REFUS SÉCURITÉ : ${envCheck.reason}`);
  }

  const dbUrl = process.env.DATABASE_URL ?? "";
  const urlCheck = validateDemoDatabaseUrl(dbUrl, NARROW_ALLOWLIST);
  if (!urlCheck.ok) {
    throw new Error(`REFUS SÉCURITÉ : ${urlCheck.reason}`);
  }

  const client = new Client({
    connectionString: dbUrl,
    options: "-c search_path=public",
  });
  await client.connect();

  // ── 0. Garde-fou absolu : base DEMO conforme, schéma & search_path === public ─
  let currentDb = "";
  let currentSchema = "";
  let currentSearchPath = "";
  try {
    const dbCheck = await client.query<{
      db: string;
      schema: string | null;
      search_path: string;
    }>(
      "SELECT current_database() AS db, current_schema() AS schema, current_setting('search_path') AS search_path",
    );
    currentDb = dbCheck.rows[0]?.db ?? "";
    currentSchema = dbCheck.rows[0]?.schema ?? "";
    currentSearchPath = dbCheck.rows[0]?.search_path ?? "";
  } catch (err) {
    await client.end().catch(() => undefined);
    throw new Error(
      `REFUS SÉCURITÉ : impossible de vérifier la cible PostgreSQL (${(err as Error).message}).`,
    );
  }

  const schemaCheck = validateDemoSchema(currentSchema);
  if (!schemaCheck.ok) {
    await client.end().catch(() => undefined);
    throw new Error(`REFUS SÉCURITÉ : ${schemaCheck.reason}`);
  }
  const spCheck = validateDemoSearchPath(currentSearchPath);
  if (!spCheck.ok) {
    await client.end().catch(() => undefined);
    throw new Error(`REFUS SÉCURITÉ : ${spCheck.reason}`);
  }
  const liveDbCheck = validateDemoDbName(currentDb, NARROW_ALLOWLIST);
  if (!liveDbCheck.ok) {
    await client.end().catch(() => undefined);
    throw new Error(`REFUS SÉCURITÉ : ${liveDbCheck.reason}`);
  }

  // Snapshot AVANT des 3 établissements existants (vérifié inchangé à la fin)
  const PROTECTED = ["test-est-1", "est-p3a-a", "est-p3a-b"];
  const snapTables = [
    "establishments", "academic_years", "classes", "subjects", "teachers",
    "teacher_class_assignments", "students", "parent_student_links", "app_users",
    "grades", "attendance", "payments", "messages", "notifications", "qr_codes",
    "document_templates", "document_categories", "digital_documents",
  ];
  const beforeSnap: Record<string, number> = {};
  for (const t of snapTables) {
    const col = t === "establishments" ? "id" : "school_id";
    const r = await client.query<{ c: number }>(`SELECT count(*)::int AS c FROM "${t}" WHERE "${col}" = ANY($1)`, [PROTECTED]);
    beforeSnap[t] = r.rows[0].c;
  }

  // ── Définition des entités synthétiques de `est-demo-lbv` ──────────────────
  const adminDef = {
    userId: "demo-usr-adm",
    loginId: "EDU-GSSE-ADM",
    fullName: "M. Henri Ondo-Biyoghé",
    email: "direction@gsse.demo.edugabon.local",
    role: "ADMIN",
  };

  const teacherDefs = [
    { id: "demo-tch-1", userId: "demo-usr-tch1", loginId: "EDU-GSSE-PROF", first: "Jean-Paul", last: "Mba", gender: "M", subjects: ["Mathématiques", "Informatique"], email: "jp.mba@gsse.demo.edugabon.local" },
    { id: "demo-tch-2", userId: "demo-usr-tch2", loginId: "EDU-GSSE-P2", first: "Claire", last: "Ntoutoume", gender: "F", subjects: ["Français", "Anglais"], email: "c.ntoutoume@gsse.demo.edugabon.local" },
    { id: "demo-tch-3", userId: "demo-usr-tch3", loginId: "EDU-GSSE-P3", first: "Patrick", last: "Obame", gender: "M", subjects: ["SVT", "Physique-Chimie"], email: "p.obame@gsse.demo.edugabon.local" },
    { id: "demo-tch-4", userId: "demo-usr-tch4", loginId: "EDU-GSSE-P4", first: "Sylvie", last: "Ndong", gender: "F", subjects: ["Français", "Mathématiques", "EPS"], email: "s.ndong@gsse.demo.edugabon.local" },
    { id: "demo-tch-5", userId: "demo-usr-tch5", loginId: "EDU-GSSE-P5", first: "Laurent", last: "Ekomo", gender: "M", subjects: ["Français", "Mathématiques", "Histoire-Géographie"], email: "l.ekomo@gsse.demo.edugabon.local" },
    { id: "demo-tch-6", userId: "demo-usr-tch6", loginId: "EDU-GSSE-P6", first: "Mireille", last: "Bouanga", gender: "F", subjects: ["Histoire-Géographie", "Philosophie"], email: "m.bouanga@gsse.demo.edugabon.local" },
  ];

  const classDefs = [
    { id: "demo-cls-cm1a", name: "CM1 A", level: "Primaire", capacity: 32, room: "P-101", mainTeacherId: "demo-tch-4" },
    { id: "demo-cls-cm2a", name: "CM2 A", level: "Primaire", capacity: 32, room: "P-102", mainTeacherId: "demo-tch-5" },
    { id: "demo-cls-6ea", name: "6e A", level: "Collège", capacity: 35, room: "C-201", mainTeacherId: "demo-tch-1" },
    { id: "demo-cls-4eb", name: "4e B", level: "Collège", capacity: 35, room: "C-204", mainTeacherId: "demo-tch-2" },
    { id: "demo-cls-2ndes", name: "2nde S", level: "Lycée", capacity: 36, room: "L-301", mainTeacherId: "demo-tch-3" },
    { id: "demo-cls-tled", name: "Terminale D", level: "Lycée", capacity: 34, room: "L-305", mainTeacherId: "demo-tch-6" },
  ];

  const subjectDefs = [
    { id: "demo-sub-math", name: "Mathématiques", code: "MATH", coef: 4, level: "Tous", color: "#12355B" },
    { id: "demo-sub-fr", name: "Français", code: "FR", coef: 4, level: "Tous", color: "#0E8F6E" },
    { id: "demo-sub-hg", name: "Histoire-Géographie", code: "HG", coef: 2, level: "Tous", color: "#B8860B" },
    { id: "demo-sub-svt", name: "SVT", code: "SVT", coef: 3, level: "Collège/Lycée", color: "#2E7D32" },
    { id: "demo-sub-pc", name: "Physique-Chimie", code: "PC", coef: 3, level: "Collège/Lycée", color: "#1565C0" },
    { id: "demo-sub-ang", name: "Anglais", code: "ANG", coef: 2, level: "Collège/Lycée", color: "#6A1B9A" },
    { id: "demo-sub-philo", name: "Philosophie", code: "PHILO", coef: 3, level: "Lycée", color: "#4E342E" },
    { id: "demo-sub-eps", name: "EPS", code: "EPS", coef: 1, level: "Tous", color: "#D84315" },
    { id: "demo-sub-info", name: "Informatique", code: "INFO", coef: 2, level: "Collège/Lycée", color: "#00695C" },
  ];

  // Affectations enseignants → classes → matières
  const tcaDefs = [
    // Primaire CM1 A / CM2 A
    { id: "demo-tca-1", teacherId: "demo-tch-4", classId: "demo-cls-cm1a", subjectId: "demo-sub-fr" },
    { id: "demo-tca-2", teacherId: "demo-tch-4", classId: "demo-cls-cm1a", subjectId: "demo-sub-math" },
    { id: "demo-tca-3", teacherId: "demo-tch-4", classId: "demo-cls-cm1a", subjectId: "demo-sub-eps" },
    { id: "demo-tca-4", teacherId: "demo-tch-5", classId: "demo-cls-cm2a", subjectId: "demo-sub-fr" },
    { id: "demo-tca-5", teacherId: "demo-tch-5", classId: "demo-cls-cm2a", subjectId: "demo-sub-math" },
    { id: "demo-tca-6", teacherId: "demo-tch-5", classId: "demo-cls-cm2a", subjectId: "demo-sub-hg" },
    // Collège 6e A / 4e B
    { id: "demo-tca-7", teacherId: "demo-tch-1", classId: "demo-cls-6ea", subjectId: "demo-sub-math" },
    { id: "demo-tca-8", teacherId: "demo-tch-1", classId: "demo-cls-6ea", subjectId: "demo-sub-info" },
    { id: "demo-tca-9", teacherId: "demo-tch-2", classId: "demo-cls-6ea", subjectId: "demo-sub-fr" },
    { id: "demo-tca-10", teacherId: "demo-tch-3", classId: "demo-cls-6ea", subjectId: "demo-sub-svt" },
    { id: "demo-tca-11", teacherId: "demo-tch-6", classId: "demo-cls-6ea", subjectId: "demo-sub-hg" },
    { id: "demo-tca-12", teacherId: "demo-tch-1", classId: "demo-cls-4eb", subjectId: "demo-sub-math" },
    { id: "demo-tca-13", teacherId: "demo-tch-2", classId: "demo-cls-4eb", subjectId: "demo-sub-fr" },
    { id: "demo-tca-14", teacherId: "demo-tch-2", classId: "demo-cls-4eb", subjectId: "demo-sub-ang" },
    { id: "demo-tca-15", teacherId: "demo-tch-3", classId: "demo-cls-4eb", subjectId: "demo-sub-pc" },
    // Lycée 2nde S / Terminale D
    { id: "demo-tca-16", teacherId: "demo-tch-1", classId: "demo-cls-2ndes", subjectId: "demo-sub-math" },
    { id: "demo-tca-17", teacherId: "demo-tch-3", classId: "demo-cls-2ndes", subjectId: "demo-sub-pc" },
    { id: "demo-tca-18", teacherId: "demo-tch-3", classId: "demo-cls-2ndes", subjectId: "demo-sub-svt" },
    { id: "demo-tca-19", teacherId: "demo-tch-2", classId: "demo-cls-2ndes", subjectId: "demo-sub-fr" },
    { id: "demo-tca-20", teacherId: "demo-tch-1", classId: "demo-cls-tled", subjectId: "demo-sub-math" },
    { id: "demo-tca-21", teacherId: "demo-tch-3", classId: "demo-cls-tled", subjectId: "demo-sub-svt" },
    { id: "demo-tca-22", teacherId: "demo-tch-3", classId: "demo-cls-tled", subjectId: "demo-sub-pc" },
    { id: "demo-tca-23", teacherId: "demo-tch-6", classId: "demo-cls-tled", subjectId: "demo-sub-philo" },
  ];

  // 9 Parents (identités fictives)
  const parentDefs = [
    { userId: "demo-usr-par1", loginId: "EDU-GSSE-PAR", name: "Mme Bernadette Mba", phone: "+241 06 00 10 01", email: "b.mba@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par2", loginId: "EDU-GSSE-F02", name: "M. Thierry Ella", phone: "+241 06 00 10 02", email: "t.ella@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par3", loginId: "EDU-GSSE-F03", name: "Mme Sandrine Ovono", phone: "+241 06 00 10 03", email: "s.ovono@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par4", loginId: "EDU-GSSE-F04", name: "M. Roger Biyoghe", phone: "+241 06 00 10 04", email: "r.biyoghe@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par5", loginId: "EDU-GSSE-F05", name: "Mme Nathalie Essono", phone: "+241 06 00 10 05", email: "n.essono@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par6", loginId: "EDU-GSSE-F06", name: "M. Christian Engonga", phone: "+241 06 00 10 06", email: "c.engonga@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par7", loginId: "EDU-GSSE-F07", name: "Mme Lydie Obiang", phone: "+241 06 00 10 07", email: "l.obiang@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par8", loginId: "EDU-GSSE-F08", name: "M. Alain Mve", phone: "+241 06 00 10 08", email: "a.mve@gsse.demo.edugabon.local" },
    { userId: "demo-usr-par9", loginId: "EDU-GSSE-F09", name: "Mme Josiane Tchicaya", phone: "+241 06 00 10 09", email: "j.tchicaya@gsse.demo.edugabon.local" },
  ];

  // 18 Élèves (3 par classe) — fratrie principale : Amina Mba (6e A) & David Mba (CM1 A) → Mme Bernadette Mba
  const studentDefs = [
    // CM1 A
    { id: "demo-stu-01", userId: "demo-usr-e01", loginId: "EDU-GSSE-E01", first: "Chloé", last: "Ella", gender: "F", dob: "2017-03-14", mat: "GSSE-26-001", classId: "demo-cls-cm1a", parIdx: 1 },
    { id: "demo-stu-02", userId: "demo-usr-e02", loginId: "EDU-GSSE-E02", first: "David", last: "Mba", gender: "M", dob: "2017-07-08", mat: "GSSE-26-002", classId: "demo-cls-cm1a", parIdx: 0 },
    { id: "demo-stu-03", userId: "demo-usr-e03", loginId: "EDU-GSSE-E03", first: "Grâce", last: "Ovono", gender: "F", dob: "2016-11-22", mat: "GSSE-26-003", classId: "demo-cls-cm1a", parIdx: 2 },
    // CM2 A
    { id: "demo-stu-04", userId: "demo-usr-e04", loginId: "EDU-GSSE-E04", first: "Kevin", last: "Biyoghe", gender: "M", dob: "2016-02-19", mat: "GSSE-26-004", classId: "demo-cls-cm2a", parIdx: 3 },
    { id: "demo-stu-05", userId: "demo-usr-e05", loginId: "EDU-GSSE-E05", first: "Nadia", last: "Essono", gender: "F", dob: "2015-09-30", mat: "GSSE-26-005", classId: "demo-cls-cm2a", parIdx: 4 },
    { id: "demo-stu-06", userId: "demo-usr-e06", loginId: "EDU-GSSE-E06", first: "Junior", last: "Ella", gender: "M", dob: "2015-12-05", mat: "GSSE-26-006", classId: "demo-cls-cm2a", parIdx: 1 },
    // 6e A (élève vitrine : Amina Mba)
    { id: "demo-stu-07", userId: "demo-usr-e07", loginId: "EDU-GSSE-ELV", first: "Amina", last: "Mba", gender: "F", dob: "2014-05-12", mat: "GSSE-26-007", classId: "demo-cls-6ea", parIdx: 0 },
    { id: "demo-stu-08", userId: "demo-usr-e08", loginId: "EDU-GSSE-E08", first: "Lucas", last: "Ovono", gender: "M", dob: "2014-08-21", mat: "GSSE-26-008", classId: "demo-cls-6ea", parIdx: 2 },
    { id: "demo-stu-09", userId: "demo-usr-e09", loginId: "EDU-GSSE-E09", first: "Sarah", last: "Biyoghe", gender: "F", dob: "2015-01-17", mat: "GSSE-26-009", classId: "demo-cls-6ea", parIdx: 3 },
    // 4e B
    { id: "demo-stu-10", userId: "demo-usr-e10", loginId: "EDU-GSSE-E10", first: "Yvan", last: "Engonga", gender: "M", dob: "2012-04-03", mat: "GSSE-26-010", classId: "demo-cls-4eb", parIdx: 5 },
    { id: "demo-stu-11", userId: "demo-usr-e11", loginId: "EDU-GSSE-E11", first: "Ornella", last: "Essono", gender: "F", dob: "2012-10-11", mat: "GSSE-26-011", classId: "demo-cls-4eb", parIdx: 4 },
    { id: "demo-stu-12", userId: "demo-usr-e12", loginId: "EDU-GSSE-E12", first: "Samuel", last: "Engonga", gender: "M", dob: "2013-02-27", mat: "GSSE-26-012", classId: "demo-cls-4eb", parIdx: 5 },
    // 2nde S
    { id: "demo-stu-13", userId: "demo-usr-e13", loginId: "EDU-GSSE-E13", first: "Priscilla", last: "Obiang", gender: "F", dob: "2010-06-15", mat: "GSSE-26-013", classId: "demo-cls-2ndes", parIdx: 6 },
    { id: "demo-stu-14", userId: "demo-usr-e14", loginId: "EDU-GSSE-E14", first: "Daniel", last: "Mve", gender: "M", dob: "2010-11-04", mat: "GSSE-26-014", classId: "demo-cls-2ndes", parIdx: 7 },
    { id: "demo-stu-15", userId: "demo-usr-e15", loginId: "EDU-GSSE-E15", first: "Fabienne", last: "Tchicaya", gender: "F", dob: "2011-01-29", mat: "GSSE-26-015", classId: "demo-cls-2ndes", parIdx: 8 },
    // Terminale D
    { id: "demo-stu-16", userId: "demo-usr-e16", loginId: "EDU-GSSE-E16", first: "Franck", last: "Mve", gender: "M", dob: "2008-03-09", mat: "GSSE-26-016", classId: "demo-cls-tled", parIdx: 7 },
    { id: "demo-stu-17", userId: "demo-usr-e17", loginId: "EDU-GSSE-E17", first: "Mireille", last: "Obiang", gender: "F", dob: "2008-09-18", mat: "GSSE-26-017", classId: "demo-cls-tled", parIdx: 6 },
    { id: "demo-stu-18", userId: "demo-usr-e18", loginId: "EDU-GSSE-E18", first: "Boris", last: "Tchicaya", gender: "M", dob: "2009-01-12", mat: "GSSE-26-018", classId: "demo-cls-tled", parIdx: 8 },
  ];

  // Collecte de tous les identifiants à pourvoir en mot de passe CSPRNG
  const allLoginIds = [
    adminDef.loginId,
    ...teacherDefs.map((t) => t.loginId),
    ...parentDefs.map((p) => p.loginId),
    ...studentDefs.map((s) => s.loginId),
  ];
  const passwords = loadOrCreatePasswords(allLoginIds);

  const hashCache: Record<string, string> = {};
  for (const loginId of allLoginIds) {
    hashCache[loginId] = await hashPassword(passwords[loginId]);
  }

  await client.query("BEGIN");
  try {
    // 1. Établissement (exclu toute modification d'autres établissements)
    await client.query(
      `INSERT INTO establishments (id, name, code, province_id, city, address, phone, email, type, director_name, school_year, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        SCHOOL_ID,
        "Groupe Scolaire Saint-Exupéry — Libreville (Démo)",
        "GSSE-LBV",
        "prov-p3a",
        "Libreville",
        "Boulevard Triomphal, Quartier Louis",
        "+241 01 74 00 00",
        "contact@gsse.demo.edugabon.local",
        "complexe",
        "M. Henri Ondo-Biyoghé",
        ACTIVE_YEAR,
        "actif",
        NOW,
      ],
    );

    // 2. Années scolaires (2025-2026 clôturée + 2026-2027 active)
    await client.query(
      `INSERT INTO academic_years (id, name, start_date, end_date, status, created_at, updated_at, created_by, school_id)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
      ["demo-ay-2025-2026", PREV_YEAR, "2025-09-01", "2026-06-30", "CLOSED", NOW, adminDef.userId, SCHOOL_ID],
    );
    await client.query(
      `INSERT INTO academic_years (id, name, start_date, end_date, status, created_at, updated_at, created_by, school_id)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
      ["demo-ay-2026-2027", ACTIVE_YEAR, "2026-09-01", "2027-06-30", "ACTIVE", NOW, adminDef.userId, SCHOOL_ID],
    );

    // 3. Utilisateurs ADMIN, TEACHER, PARENT, STUDENT (status = DEMO)
    await client.query(
      `INSERT INTO app_users (id, login_id, password_hash, full_name, email, role, status, school_id, must_change_password, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,'DEMO',$7,false,$8,$8) ON CONFLICT (id) DO NOTHING`,
      [adminDef.userId, adminDef.loginId, hashCache[adminDef.loginId], adminDef.fullName, adminDef.email, adminDef.role, SCHOOL_ID, NOW],
    );

    for (const t of teacherDefs) {
      await client.query(
        `INSERT INTO app_users (id, login_id, password_hash, full_name, email, role, status, school_id, must_change_password, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,'TEACHER','DEMO',$6,false,$7,$7) ON CONFLICT (id) DO NOTHING`,
        [t.userId, t.loginId, hashCache[t.loginId], `${t.first} ${t.last}`, t.email, SCHOOL_ID, NOW],
      );
      await client.query(
        `INSERT INTO teachers (id, first_name, last_name, gender, email, phone, user_id, subject_names, hire_date, status, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'actif',$10,$11) ON CONFLICT (id) DO NOTHING`,
        [t.id, t.first, t.last, t.gender, t.email, "+241 06 00 20 00", t.userId, t.subjects, "2021-09-01", NOW, SCHOOL_ID],
      );
      await client.query(
        `INSERT INTO teacher_establishment_assignments (id, teacher_id, establishment_id, status, created_at)
         VALUES ($1,$2,$3,'ACTIVE',$4) ON CONFLICT (id) DO NOTHING`,
        [`demo-tea-${t.id}`, t.id, SCHOOL_ID, NOW],
      );
    }

    for (const p of parentDefs) {
      await client.query(
        `INSERT INTO app_users (id, login_id, password_hash, full_name, email, role, status, school_id, must_change_password, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,'PARENT','DEMO',$6,false,$7,$7) ON CONFLICT (id) DO NOTHING`,
        [p.userId, p.loginId, hashCache[p.loginId], p.name, p.email, SCHOOL_ID, NOW],
      );
    }

    // 4. Matières
    for (const sub of subjectDefs) {
      await client.query(
        `INSERT INTO subjects (id, name, code, coefficient, level, color, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [sub.id, sub.name, sub.code, sub.coef, sub.level, sub.color, NOW, SCHOOL_ID],
      );
    }

    // 5. Classes (avec professeur principal réel)
    for (const cls of classDefs) {
      await client.query(
        `INSERT INTO classes (id, name, level, school_year, capacity, room, main_teacher_id, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [cls.id, cls.name, cls.level, ACTIVE_YEAR, cls.capacity, cls.room, cls.mainTeacherId, NOW, SCHOOL_ID],
      );
    }

    // 6. Affectations enseignants / classes / matières
    for (const a of tcaDefs) {
      await client.query(
        `INSERT INTO teacher_class_assignments (id, teacher_id, class_id, subject_id, school_year, status, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,'ACTIVE',$6,$7) ON CONFLICT (id) DO NOTHING`,
        [a.id, a.teacherId, a.classId, a.subjectId, ACTIVE_YEAR, NOW, SCHOOL_ID],
      );
    }

    // 7. Élèves + comptes STUDENT + liens parents/élèves
    for (const s of studentDefs) {
      const parent = parentDefs[s.parIdx];
      await client.query(
        `INSERT INTO app_users (id, login_id, password_hash, full_name, email, role, status, school_id, must_change_password, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,'STUDENT','DEMO',$6,false,$7,$7) ON CONFLICT (id) DO NOTHING`,
        [s.userId, s.loginId, hashCache[s.loginId], `${s.first} ${s.last}`, `${s.loginId.toLowerCase()}@gsse.demo.edugabon.local`, SCHOOL_ID, NOW],
      );
      await client.query(
        `INSERT INTO students (id, first_name, last_name, gender, birth_date, matricule, class_id, user_id, parent_name, parent_phone, parent_email, address, school_year, status, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'actif',$14,$15) ON CONFLICT (id) DO NOTHING`,
        [s.id, s.first, s.last, s.gender, s.dob, s.mat, s.classId, s.userId, parent.name, parent.phone, parent.email, "Libreville — Quartier Louis", ACTIVE_YEAR, NOW, SCHOOL_ID],
      );
      await client.query(
        `INSERT INTO parent_student_links (id, parent_user_id, student_id, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
        [`demo-psl-${s.id}`, parent.userId, s.id, NOW, SCHOOL_ID],
      );
    }

    // 8. Notes (T1 + devoir T2) calculables et réalistes
    const subjectById = new Map(subjectDefs.map((s) => [s.id, s]));
    const classById = new Map(classDefs.map((c) => [c.id, c]));
    const subjectsByClass = new Map<string, string[]>();
    for (const a of tcaDefs) {
      const list = subjectsByClass.get(a.classId) ?? [];
      if (!list.includes(a.subjectId)) list.push(a.subjectId);
      subjectsByClass.set(a.classId, list);
    }

    let gIdx = 0;
    const studentTermAvg = new Map<string, { avg: number; details: Array<{ subject: string; coef: number; avg: number }> }>();
    for (let si = 0; si < studentDefs.length; si++) {
      const s = studentDefs[si];
      const subIds = subjectsByClass.get(s.classId) ?? [];
      const base = 10.5 + ((si * 7) % 8) * 0.9; // étalement réaliste 10.5 .. 16.8
      let weightedSum = 0;
      let totalCoef = 0;
      const details: Array<{ subject: string; coef: number; avg: number }> = [];

      for (let mi = 0; mi < subIds.length; mi++) {
        const sub = subjectById.get(subIds[mi])!;
        const offset = ((si + mi * 3) % 5) - 2;
        const dev = Math.max(6, Math.min(19.5, Math.round((base + offset * 0.7) * 2) / 2));
        const comp = Math.max(6.5, Math.min(19.5, Math.round((base + offset * 0.4 + 0.5) * 2) / 2));
        const subAvg = Math.round(((dev + comp) / 2) * 100) / 100;
        weightedSum += subAvg * sub.coef;
        totalCoef += sub.coef;
        details.push({ subject: sub.name, coef: sub.coef, avg: subAvg });

        gIdx += 1;
        await client.query(
          `INSERT INTO grades (id, student_id, subject_id, class_id, type, value, max_value, term, school_year, date, appreciation, created_at, school_id)
           VALUES ($1,$2,$3,$4,'devoir',$5,20,'T1',$6,'2026-10-16',$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
          [`demo-gr-${gIdx}`, s.id, sub.id, s.classId, dev, ACTIVE_YEAR, appreciationFor(dev), NOW, SCHOOL_ID],
        );
        gIdx += 1;
        await client.query(
          `INSERT INTO grades (id, student_id, subject_id, class_id, type, value, max_value, term, school_year, date, appreciation, created_at, school_id)
           VALUES ($1,$2,$3,$4,'composition',$5,20,'T1',$6,'2026-11-27',$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
          [`demo-gr-${gIdx}`, s.id, sub.id, s.classId, comp, ACTIVE_YEAR, appreciationFor(comp), NOW, SCHOOL_ID],
        );
      }

      // 1re évaluation T2 sur la matière principale
      if (subIds.length > 0) {
        const mainSub = subjectById.get(subIds[0])!;
        const t2Note = Math.max(7, Math.min(19, Math.round((base + 0.5) * 2) / 2));
        gIdx += 1;
        await client.query(
          `INSERT INTO grades (id, student_id, subject_id, class_id, type, value, max_value, term, school_year, date, appreciation, created_at, school_id)
           VALUES ($1,$2,$3,$4,'devoir',$5,20,'T2',$6,'2026-12-14',$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
          [`demo-gr-${gIdx}`, s.id, mainSub.id, s.classId, t2Note, ACTIVE_YEAR, appreciationFor(t2Note), NOW, SCHOOL_ID],
        );
      }

      studentTermAvg.set(s.id, {
        avg: totalCoef ? Math.round((weightedSum / totalCoef) * 100) / 100 : 0,
        details,
      });
    }

    // 9. Présences / absences / retards (42 lignes + pointages QR)
    const attRows: Array<[string, string, string, string, string, string | null]> = [
      ["demo-att-01", "demo-stu-07", "demo-cls-6ea", "2026-12-08", "present", null],
      ["demo-att-02", "demo-stu-07", "demo-cls-6ea", "2026-12-09", "retard", "Trafic Boulevard Triomphal"],
      ["demo-att-03", "demo-stu-07", "demo-cls-6ea", "2026-12-10", "present", null],
      ["demo-att-04", "demo-stu-07", "demo-cls-6ea", "2026-12-11", "absent", "Consultation médicale"],
      ["demo-att-05", "demo-stu-07", "demo-cls-6ea", "2026-12-15", "present", null],
      ["demo-att-06", "demo-stu-08", "demo-cls-6ea", "2026-12-08", "present", null],
      ["demo-att-07", "demo-stu-08", "demo-cls-6ea", "2026-12-09", "absent", "Motif familial"],
      ["demo-att-08", "demo-stu-08", "demo-cls-6ea", "2026-12-10", "excuse", "Justificatif parental reçu"],
      ["demo-att-09", "demo-stu-09", "demo-cls-6ea", "2026-12-08", "present", null],
      ["demo-att-10", "demo-stu-09", "demo-cls-6ea", "2026-12-11", "retard", "Bus scolaire retardé"],
      ["demo-att-11", "demo-stu-01", "demo-cls-cm1a", "2026-12-09", "present", null],
      ["demo-att-12", "demo-stu-02", "demo-cls-cm1a", "2026-12-09", "absent", "Fièvre (justifié)"],
      ["demo-att-13", "demo-stu-02", "demo-cls-cm1a", "2026-12-10", "present", null],
      ["demo-att-14", "demo-stu-03", "demo-cls-cm1a", "2026-12-09", "present", null],
      ["demo-att-15", "demo-stu-04", "demo-cls-cm2a", "2026-12-10", "present", null],
      ["demo-att-16", "demo-stu-05", "demo-cls-cm2a", "2026-12-10", "retard", "Pluie matinale"],
      ["demo-att-17", "demo-stu-06", "demo-cls-cm2a", "2026-12-10", "present", null],
      ["demo-att-18", "demo-stu-10", "demo-cls-4eb", "2026-12-11", "present", null],
      ["demo-att-19", "demo-stu-11", "demo-cls-4eb", "2026-12-11", "absent", "Non justifiée"],
      ["demo-att-20", "demo-stu-12", "demo-cls-4eb", "2026-12-11", "present", null],
      ["demo-att-21", "demo-stu-13", "demo-cls-2ndes", "2026-12-12", "present", null],
      ["demo-att-22", "demo-stu-14", "demo-cls-2ndes", "2026-12-12", "absent", "Rendez-vous administratif"],
      ["demo-att-23", "demo-stu-15", "demo-cls-2ndes", "2026-12-12", "present", null],
      ["demo-att-24", "demo-stu-16", "demo-cls-tled", "2026-12-12", "present", null],
      ["demo-att-25", "demo-stu-17", "demo-cls-tled", "2026-12-12", "retard", "Transport en commun"],
      ["demo-att-26", "demo-stu-18", "demo-cls-tled", "2026-12-12", "present", null],
      // Miroirs de pointage QR (séances demo-sess-1 et demo-sess-2)
      ["demo-att-27", "demo-stu-07", "demo-cls-6ea", "2026-12-18", "present", "Pointage QR"],
      ["demo-att-28", "demo-stu-08", "demo-cls-6ea", "2026-12-18", "present", "Pointage QR"],
      ["demo-att-29", "demo-stu-10", "demo-cls-4eb", "2026-12-17", "present", "Pointage QR"],
      ["demo-att-30", "demo-stu-11", "demo-cls-4eb", "2026-12-17", "present", "Pointage QR"],
      ["demo-att-31", "demo-stu-12", "demo-cls-4eb", "2026-12-17", "present", "Pointage QR"],
    ];
    for (const [id, stuId, clsId, date, status, reason] of attRows) {
      await client.query(
        `INSERT INTO attendance (id, student_id, class_id, date, status, reason, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [id, stuId, clsId, date, status, reason, NOW, SCHOOL_ID],
      );
    }

    // 10. QR Codes élèves opaques (18 actifs + 1 révoqué année précédente) + séances QR
    for (const s of studentDefs) {
      await client.query(
        `INSERT INTO qr_codes (id, type, token, title, payload, linked_id, created_at, school_id, status, school_year, revoked_at, expires_at)
         VALUES ($1,'student',$2,$3,null,$4,$5,$6,'active',$7,null,null) ON CONFLICT (id) DO NOTHING`,
        [`demo-qr-${s.id}`, genOpaqueToken("stu"), `Carte élève — ${s.first} ${s.last}`, s.id, NOW, SCHOOL_ID, ACTIVE_YEAR],
      );
    }
    await client.query(
      `INSERT INTO qr_codes (id, type, token, title, payload, linked_id, created_at, school_id, status, school_year, revoked_at, expires_at)
       VALUES ($1,'student',$2,$3,null,$4,$5,$6,'revoked',$7,$8,null) ON CONFLICT (id) DO NOTHING`,
      ["demo-qr-revoked-01", genOpaqueToken("stu"), "Ancienne carte 2025-2026 — Amina Mba (Révoquée)", "demo-stu-07", "2025-09-10T08:00:00.000Z", SCHOOL_ID, PREV_YEAR, "2026-09-01T08:00:00.000Z"],
    );

    // 2 séances QR : 1 ouverte (6e A pour test caméra immédiat!) + 1 fermée (4e B historique)
    await client.query(
      `INSERT INTO attendance_sessions (id, class_id, teacher_name, date, qr_token, status, created_at, school_id, school_year, closed_at, created_by)
       VALUES ($1,'demo-cls-6ea','Jean-Paul Mba','2026-12-20',$2,'ouvert',$3,$4,$5,null,'demo-usr-tch1') ON CONFLICT (id) DO NOTHING`,
      ["demo-sess-6ea-open", genOpaqueToken("att"), NOW, SCHOOL_ID, ACTIVE_YEAR],
    );
    await client.query(
      `INSERT INTO attendance_sessions (id, class_id, teacher_name, date, qr_token, status, created_at, school_id, school_year, closed_at, created_by)
       VALUES ($1,'demo-cls-4eb','Jean-Paul Mba','2026-12-17',$2,'ferme','2026-12-17T08:00:00.000Z',$3,$4,'2026-12-17T09:05:00.000Z','demo-usr-tch1') ON CONFLICT (id) DO NOTHING`,
      ["demo-sess-4eb-closed", genOpaqueToken("att"), SCHOOL_ID, ACTIVE_YEAR],
    );

    const qrRecords: Array<[string, string, string, string]> = [
      ["demo-qrr-1", "demo-sess-6ea-open", "demo-stu-07", "2026-12-20T08:04:12.000Z"],
      ["demo-qrr-2", "demo-sess-6ea-open", "demo-stu-08", "2026-12-20T08:05:30.000Z"],
      ["demo-qrr-3", "demo-sess-4eb-closed", "demo-stu-10", "2026-12-17T08:03:11.000Z"],
      ["demo-qrr-4", "demo-sess-4eb-closed", "demo-stu-11", "2026-12-17T08:04:02.000Z"],
      ["demo-qrr-5", "demo-sess-4eb-closed", "demo-stu-12", "2026-12-17T08:06:44.000Z"],
    ];
    for (const [id, sessId, stuId, ts] of qrRecords) {
      await client.query(
        `INSERT INTO attendance_qr_records (id, session_id, student_id, scanned_at, status, created_at, school_id)
         VALUES ($1,$2,$3,$4,'present',$4,$5) ON CONFLICT (id) DO NOTHING`,
        [id, sessId, stuId, ts, SCHOOL_ID],
      );
    }

    const scanHistory: Array<[string, string, string, string]> = [
      ["demo-qrsh-1", "stu-demo-hist-1", "attendance", "Présence enregistrée — Amina Mba (6e A)"],
      ["demo-qrsh-2", "stu-demo-hist-2", "attendance", "Présence enregistrée — Lucas Ovono (6e A)"],
      ["demo-qrsh-3", "stu-demo-hist-3", "student", "Vérification carte valide — Sarah Biyoghe (6e A)"],
      ["demo-qrsh-4", "stu-demo-hist-4", "student", "Refusé : carte révoquée (année 2025-2026)"],
    ];
    for (const [id, tok, type, res] of scanHistory) {
      await client.query(
        `INSERT INTO qr_scan_history (id, token, type, result, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [id, tok, type, res, NOW, SCHOOL_ID],
      );
    }

    // 11. Paiements & reçus (24 lignes réalistes en FCFA)
    const payRows: Array<[string, string, number, string, string, string, string, string, string, string]> = [
      ["demo-pay-01", "demo-stu-01", 150000, "inscription", "mobile_money", "2026-09-05", "Septembre", "paye", "REC-GSSE-26-001", "Airtel Money — Inscription CM1 A"],
      ["demo-pay-02", "demo-stu-02", 150000, "inscription", "virement", "2026-09-06", "Septembre", "paye", "REC-GSSE-26-002", "Virement BGFI Bank"],
      ["demo-pay-03", "demo-stu-02", 120000, "scolarite", "mobile_money", "2026-10-10", "Octobre", "paye", "REC-GSSE-26-003", "Moov Money — Tranche 1"],
      ["demo-pay-04", "demo-stu-03", 120000, "scolarite", "especes", "2026-10-12", "Octobre", "partiel", "REC-GSSE-26-004", "Acompte versé, solde 60 000 FCFA"],
      ["demo-pay-05", "demo-stu-04", 180000, "scolarite", "cheque", "2026-10-14", "Octobre", "paye", "REC-GSSE-26-005", "Chèque UGB"],
      ["demo-pay-06", "demo-stu-05", 45000, "cantine", "mobile_money", "2026-11-02", "Novembre", "paye", "REC-GSSE-26-006", "Cantine scolaire novembre"],
      ["demo-pay-07", "demo-stu-06", 35000, "transport", "especes", "2026-11-03", "Novembre", "paye", "REC-GSSE-26-007", "Bus scolaire Zone Louis"],
      ["demo-pay-08", "demo-stu-07", 200000, "inscription", "virement", "2026-09-04", "Septembre", "paye", "REC-GSSE-26-008", "Inscription 6e A — Amina Mba"],
      ["demo-pay-09", "demo-stu-07", 180000, "scolarite", "mobile_money", "2026-10-08", "Octobre", "paye", "REC-GSSE-26-009", "Trimestre 1 réglé (Airtel Money)"],
      ["demo-pay-10", "demo-stu-07", 180000, "scolarite", "virement", "2026-12-05", "Décembre", "en_attente", "REC-GSSE-26-010", "Trimestre 2 à régler avant le 15/01"],
      ["demo-pay-11", "demo-stu-08", 180000, "scolarite", "especes", "2026-10-15", "Octobre", "partiel", "REC-GSSE-26-011", "Versement 100 000 / 180 000 FCFA"],
      ["demo-pay-12", "demo-stu-09", 40000, "fournitures", "especes", "2026-09-12", "Septembre", "paye", "REC-GSSE-26-012", "Kit manuels 6e"],
      ["demo-pay-13", "demo-stu-10", 200000, "scolarite", "virement", "2026-10-10", "Octobre", "paye", "REC-GSSE-26-013", "Trimestre 1 4e B"],
      ["demo-pay-14", "demo-stu-11", 200000, "scolarite", "mobile_money", "2026-10-18", "Octobre", "partiel", "REC-GSSE-26-014", "Solde attendu 50 000 FCFA"],
      ["demo-pay-15", "demo-stu-12", 45000, "cantine", "mobile_money", "2026-11-05", "Novembre", "paye", "REC-GSSE-26-015", "Cantine novembre"],
      ["demo-pay-16", "demo-stu-13", 250000, "scolarite", "virement", "2026-10-07", "Octobre", "paye", "REC-GSSE-26-016", "Trimestre 1 2nde S"],
      ["demo-pay-17", "demo-stu-14", 250000, "scolarite", "cheque", "2026-10-20", "Octobre", "en_attente", "REC-GSSE-26-017", "Chèque en cours d'encaissement"],
      ["demo-pay-18", "demo-stu-15", 35000, "transport", "especes", "2026-11-06", "Novembre", "paye", "REC-GSSE-26-018", "Transport novembre"],
      ["demo-pay-19", "demo-stu-16", 280000, "scolarite", "virement", "2026-10-05", "Octobre", "paye", "REC-GSSE-26-019", "Trimestre 1 Terminale D"],
      ["demo-pay-20", "demo-stu-17", 280000, "scolarite", "mobile_money", "2026-10-11", "Octobre", "paye", "REC-GSSE-26-020", "Trimestre 1 Terminale D"],
      ["demo-pay-21", "demo-stu-18", 280000, "scolarite", "especes", "2026-10-25", "Octobre", "partiel", "REC-GSSE-26-021", "Reste 80 000 FCFA"],
      ["demo-pay-22", "demo-stu-16", 60000, "fournitures", "especes", "2026-09-18", "Septembre", "paye", "REC-GSSE-26-022", "Frais préparation Baccalauréat D"],
      ["demo-pay-23", "demo-stu-13", 250000, "scolarite", "virement", "2026-12-08", "Décembre", "en_attente", "REC-GSSE-26-023", "Trimestre 2 à venir"],
      ["demo-pay-24", "demo-stu-04", 180000, "scolarite", "mobile_money", "2026-12-10", "Décembre", "en_attente", "REC-GSSE-26-024", "Trimestre 2 à venir"],
    ];
    for (const [id, stuId, amount, type, method, date, month, status, ref, note] of payRows) {
      await client.query(
        `INSERT INTO payments (id, student_id, amount, type, method, date, month, status, reference, note, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
        [id, stuId, amount, type, method, date, month, status, ref, note, NOW, SCHOOL_ID],
      );
    }

    // 12. Catégories & Modèles de documents
    const docCats: Array<[string, string, string, string]> = [
      ["demo-dcat-ped", "Pédagogie", "PED", "Bulletins trimestriels et relevés de notes"],
      ["demo-dcat-sco", "Scolarité", "SCO", "Certificats de scolarité et attestations"],
      ["demo-dcat-fin", "Finance", "FIN", "Reçus officiels et échéanciers"],
      ["demo-dcat-vie", "Vie scolaire", "VIE", "Convocations et notes disciplinaires"],
    ];
    for (const [id, name, code, desc] of docCats) {
      await client.query(
        `INSERT INTO document_categories (id, name, code, description, school_id, created_at)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [id, name, code, desc, SCHOOL_ID, NOW],
      );
    }

    const docTemplates: Array<[string, string, string, string, string, boolean, string]> = [
      ["demo-tpl-bulletin", "BULLETIN", "demo-dcat-ped", "Bulletin Trimestriel GSSE", "Modèle officiel avec moyennes pondérées et rang", true, "GROUPE SCOLAIRE SAINT-EXUPÉRY — LIBREVILLE\nBULLETIN TRIMESTRIEL — {{ANNEE}}\nÉlève : {{ELEVE}} | Classe : {{CLASSE}}\nMoyenne générale : {{MOYENNE}}/20"],
      ["demo-tpl-certificat", "CERTIFICAT", "demo-dcat-sco", "Certificat de Scolarité", "Atteste l'inscription régulière pour l'année active", true, "Je soussigné, Directeur du GSSE Libreville, certifie que {{ELEVE}} est inscrit(e) en classe de {{CLASSE}} pour l'année {{ANNEE}}."],
      ["demo-tpl-attestation", "ATTESTATION", "demo-dcat-sco", "Attestation d'Inscription", "Justificatif administratif et familial", false, "Attestation délivrée à {{ELEVE}}, classe {{CLASSE}}, matricule {{MATRICULE}}."],
      ["demo-tpl-convocation", "CONVOCATION", "demo-dcat-vie", "Convocation des Parents", "Rendez-vous pédagogique avec le professeur principal", false, "Madame/Monsieur {{PARENT}}, vous êtes invité(e) à rencontrer l'équipe pédagogique concernant {{ELEVE}}."],
      ["demo-tpl-carte", "CARTE_ELEVE", "demo-dcat-sco", "Carte Élève 85×54mm", "Carte officielle avec QR Code opaque vérifiable", true, "GSSE LIBREVILLE — Carte scolaire {{ANNEE}} — Vérification QR sécurisée."],
    ];
    for (const [id, kind, catId, name, desc, isDef, content] of docTemplates) {
      await client.query(
        `INSERT INTO document_templates (id, kind, category_id, name, description, version, archived, confidential, content, is_default, school_id, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,1,false,false,$6,$7,$8,$9,$10,$10) ON CONFLICT (id) DO NOTHING`,
        [id, kind, catId, name, desc, content, isDef, SCHOOL_ID, adminDef.userId, NOW],
      );
    }

    // 13. Documents numériques & Bulletins (données réellement calculées depuis `grades`)
    const bulletinStudents = ["demo-stu-01", "demo-stu-04", "demo-stu-07", "demo-stu-10", "demo-stu-13", "demo-stu-16"];
    for (const stuId of bulletinStudents) {
      const s = studentDefs.find((x) => x.id === stuId)!;
      const cls = classById.get(s.classId)!;
      const stats = studentTermAvg.get(stuId)!;
      const payload = JSON.stringify({
        school: "Groupe Scolaire Saint-Exupéry — Libreville",
        term: "T1",
        school_year: ACTIVE_YEAR,
        class_name: cls.name,
        student_name: `${s.first} ${s.last}`,
        average: stats.avg,
        appreciation: appreciationFor(stats.avg),
        subjects: stats.details,
      });
      await client.query(
        `INSERT INTO digital_documents (id, title, type, student_id, class_id, data, created_at, school_id)
         VALUES ($1,$2,'bulletin',$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [`demo-doc-bul-${s.id}`, `Bulletin T1 — ${s.first} ${s.last} (${cls.name})`, s.id, s.classId, payload, NOW, SCHOOL_ID],
      );
    }

    const otherDocs: Array<[string, string, string, string, string, string]> = [
      ["demo-doc-cert-01", "Certificat de scolarité — Amina Mba", "certificat", "demo-stu-07", "demo-cls-6ea", "Certificat officiel 2026-2027"],
      ["demo-doc-cert-02", "Certificat de scolarité — David Mba", "certificat", "demo-stu-02", "demo-cls-cm1a", "Certificat officiel 2026-2027"],
      ["demo-doc-cert-03", "Certificat de scolarité — Priscilla Obiang", "certificat", "demo-stu-13", "demo-cls-2ndes", "Certificat officiel 2026-2027"],
      ["demo-doc-cert-04", "Certificat de scolarité — Franck Mve", "certificat", "demo-stu-16", "demo-cls-tled", "Certificat officiel 2026-2027"],
      ["demo-doc-att-01", "Attestation d'inscription — Chloé Ella", "attestation", "demo-stu-01", "demo-cls-cm1a", "Inscription confirmée CM1 A"],
      ["demo-doc-att-02", "Attestation d'inscription — Yvan Engonga", "attestation", "demo-stu-10", "demo-cls-4eb", "Inscription confirmée 4e B"],
      ["demo-doc-rec-01", "Reçu REC-GSSE-26-008 — Amina Mba", "recu", "demo-stu-07", "demo-cls-6ea", JSON.stringify({ reference: "REC-GSSE-26-008", amount: 200000, status: "paye" })],
      ["demo-doc-rec-02", "Reçu REC-GSSE-26-009 — Amina Mba", "recu", "demo-stu-07", "demo-cls-6ea", JSON.stringify({ reference: "REC-GSSE-26-009", amount: 180000, status: "paye" })],
      ["demo-doc-rec-03", "Reçu REC-GSSE-26-002 — David Mba", "recu", "demo-stu-02", "demo-cls-cm1a", JSON.stringify({ reference: "REC-GSSE-26-002", amount: 150000, status: "paye" })],
      ["demo-doc-rec-04", "Reçu REC-GSSE-26-019 — Franck Mve", "recu", "demo-stu-16", "demo-cls-tled", JSON.stringify({ reference: "REC-GSSE-26-019", amount: 280000, status: "paye" })],
    ];
    for (const [id, title, type, stuId, clsId, data] of otherDocs) {
      await client.query(
        `INSERT INTO digital_documents (id, title, type, student_id, class_id, data, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [id, title, type, stuId, clsId, data, NOW, SCHOOL_ID],
      );
    }

    // 14. Promotions scolaires (historique 2025-2026 → 2026-2027)
    const promos: Array<[string, string, string | null, string, string]> = [
      ["demo-prm-1", "demo-stu-04", "demo-cls-cm1a", "demo-cls-cm2a", "Passage CM1 A → CM2 A (Admis)"],
      ["demo-prm-2", "demo-stu-05", "demo-cls-cm1a", "demo-cls-cm2a", "Passage CM1 A → CM2 A (Félicitations)"],
      ["demo-prm-3", "demo-stu-07", "demo-cls-cm2a", "demo-cls-6ea", "Entrée au Collège : CM2 A → 6e A (CEP obtenu)"],
      ["demo-prm-4", "demo-stu-08", "demo-cls-cm2a", "demo-cls-6ea", "Entrée au Collège : CM2 A → 6e A"],
      ["demo-prm-5", "demo-stu-13", "demo-cls-4eb", "demo-cls-2ndes", "Passage au Lycée scientifique (BEPC obtenu)"],
      ["demo-prm-6", "demo-stu-16", "demo-cls-2ndes", "demo-cls-tled", "Admission en Terminale D"],
    ];
    for (const [id, stuId, fromCls, toCls, note] of promos) {
      await client.query(
        `INSERT INTO student_promotions (id, student_id, from_class_id, to_class_id, status, school_year, previous_school_year, note, batch_id, created_by, created_at, undone_at, school_id)
         VALUES ($1,$2,$3,$4,'ADMIS',$5,$6,$7,'demo-batch-2026',$8,$9,null,$10) ON CONFLICT (id) DO NOTHING`,
        [id, stuId, fromCls, toCls, ACTIVE_YEAR, PREV_YEAR, note, adminDef.userId, NOW, SCHOOL_ID],
      );
    }

    // 15. Messages + accusés de lecture + Notifications
    const msgDefs: Array<[string, string, string, string, string, string, string, string]> = [
      ["demo-msg-1", "M. Henri Ondo-Biyoghé", "demo-usr-par1", "parent", "Bienvenue — Rentrée scolaire 2026-2027", "Chère Mme Mba, nous confirmons la scolarisation de Amina (6e A) et David (CM1 A) pour 2026-2027.", "envoye", "2026-09-07"],
      ["demo-msg-2", "Jean-Paul Mba", "demo-stu-07", "student", "Félicitations devoir de Mathématiques", "Bravo Amina pour ta très bonne maîtrise des fractions au devoir du 16 octobre.", "envoye", "2026-10-20"],
      ["demo-msg-3", "Jean-Paul Mba", "demo-usr-par1", "parent", "[Parent] Suivi pédagogique — Amina Mba", "Amina obtient de très bons résultats en Mathématiques ce trimestre.", "envoye", "2026-10-20"],
      ["demo-msg-4", "M. Henri Ondo-Biyoghé", "demo-usr-tch1", "teacher", "Réunion conseil de classe 6e A", "Merci de préparer la synthèse des moyennes avant le conseil prévu vendredi à 15h.", "envoye", "2026-12-10"],
      ["demo-msg-5", "Mme Bernadette Mba", "demo-usr-adm", "admin", "Justificatif absence David Mba", "Bonjour Monsieur le Directeur, David était fiévreux le 9 décembre.", "envoye", "2026-12-10"],
      ["demo-msg-6", "M. Henri Ondo-Biyoghé", "demo-usr-par1", "parent", "Rappel échéance Trimestre 2", "L'échéance de scolarité du 2e trimestre (180 000 FCFA) est attendue avant le 15 janvier 2027.", "envoye", "2026-12-12"],
      ["demo-msg-7", "Claire Ntoutoume", "demo-stu-10", "student", "Rédaction de Français à rendre", "Pense à déposer la version finale de ta rédaction avant vendredi 17h.", "envoye", "2026-12-14"],
      ["demo-msg-8", "Patrick Obame", "demo-stu-16", "student", "Travaux pratiques SVT — Terminale D", "Révise le schéma de la mitose pour l'évaluation de la semaine prochaine.", "envoye", "2026-12-16"],
    ];
    for (const [id, sender, recId, recType, subj, body, status, date] of msgDefs) {
      await client.query(
        `INSERT INTO messages (id, sender_name, recipient_id, recipient_type, subject, body, status, date, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [id, sender, recId, recType, subj, body, status, date, `${date}T09:00:00.000Z`, SCHOOL_ID],
      );
    }

    const receipts: Array<[string, string, string, string | null]> = [
      ["demo-rcpt-1", "demo-msg-1", "demo-usr-par1", "2026-09-07T10:15:00.000Z"],
      ["demo-rcpt-2", "demo-msg-2", "demo-usr-e07", "2026-10-20T14:20:00.000Z"],
      ["demo-rcpt-3", "demo-msg-3", "demo-usr-par1", "2026-10-20T16:05:00.000Z"],
      ["demo-rcpt-4", "demo-msg-4", "demo-usr-tch1", "2026-12-10T09:40:00.000Z"],
      ["demo-rcpt-5", "demo-msg-5", "demo-usr-adm", "2026-12-10T11:30:00.000Z"],
      ["demo-rcpt-6", "demo-msg-6", "demo-usr-par1", null],
      ["demo-rcpt-7", "demo-msg-7", "demo-usr-e10", null],
      ["demo-rcpt-8", "demo-msg-8", "demo-usr-e16", "2026-12-16T18:00:00.000Z"],
    ];
    for (const [id, msgId, usrId, readAt] of receipts) {
      await client.query(
        `INSERT INTO communication_receipts (id, message_id, user_id, delivered_at, read_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [id, msgId, usrId, NOW, readAt, SCHOOL_ID],
      );
    }

    const notifs: Array<[string, string, string, string, string, string, boolean, string]> = [
      ["demo-ntf-01", "demo-usr-adm", "payment", "Paiement confirmé", "REC-GSSE-26-009 (180 000 FCFA) — Amina Mba", "normal", true, "/payments"],
      ["demo-ntf-02", "demo-usr-adm", "payment", "Échéances en attente", "4 règlements Trimestre 2 en attente de validation", "high", false, "/payments"],
      ["demo-ntf-03", "demo-usr-adm", "message", "Nouveau message parent", "Mme Bernadette Mba a transmis un justificatif d'absence", "normal", false, "/communication"],
      ["demo-ntf-04", "demo-usr-adm", "attendance", "Séance QR ouverte", "6e A — Pointage QR actif (2 élèves enregistrés)", "normal", false, "/qr-attendance"],
      ["demo-ntf-05", "demo-usr-tch1", "event", "Conseil de classe 6e A", "Préparez les appréciations avant vendredi 15h", "high", false, "/calendar"],
      ["demo-ntf-06", "demo-usr-tch1", "grade", "Notes T2 ouvertes", "La saisie du 2e trimestre est ouverte pour vos classes", "normal", true, "/grades"],
      ["demo-ntf-07", "demo-usr-tch1", "attendance", "Pointage QR actif", "La séance 6e A du 20/12 est prête pour le scan caméra", "normal", false, "/qr-attendance"],
      ["demo-ntf-08", "demo-usr-e07", "grade", "Nouvelle note publiée", "Mathématiques (T2) : devoir corrigé disponible", "normal", false, "/grades"],
      ["demo-ntf-09", "demo-usr-e07", "document", "Bulletin T1 disponible", "Votre bulletin du 1er trimestre est consultable", "high", false, "/documents"],
      ["demo-ntf-10", "demo-usr-e07", "message", "Message du professeur", "M. Jean-Paul Mba vous a envoyé un message", "normal", true, "/communication"],
      ["demo-ntf-11", "demo-usr-par1", "document", "Bulletin T1 — Amina Mba", "Le bulletin trimestriel de 6e A est disponible", "high", false, "/documents"],
      ["demo-ntf-12", "demo-usr-par1", "payment", "Rappel Trimestre 2", "180 000 FCFA à régler avant le 15/01/2027", "high", false, "/payments"],
      ["demo-ntf-13", "demo-usr-par1", "attendance", "Absence enregistrée", "David Mba (CM1 A) — absent le 09/12 (justifié)", "normal", true, "/attendance"],
      ["demo-ntf-14", "demo-usr-par1", "message", "Copie parentale reçue", "Suivi pédagogique d'Amina Mba en Mathématiques", "normal", false, "/communication"],
    ];
    for (const [id, usrId, cat, title, body, prio, read, url] of notifs) {
      await client.query(
        `INSERT INTO notifications (id, user_id, category, title, body, priority, read, action_url, related_id, related_type, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,null,null,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [id, usrId, cat, title, body, prio, read, url, NOW, SCHOOL_ID],
      );
    }

    // 16. Annonces, Événements, Devoirs, Emploi du temps, Ressources, Automatisation
    const announcements: Array<[string, string, string, string, string, string, string]> = [
      ["demo-ann-1", "Remise des bulletins du 1er trimestre", "Les bulletins T1 sont disponibles et seront commentés lors de la réunion parents-professeurs du samedi 19 décembre.", "all", "Direction GSSE", "importante", "2026-12-12"],
      ["demo-ann-2", "Calendrier des examens blancs BEPC & Bac", "Les épreuves blanches de 3e/4e et Terminale D débuteront le 18 janvier 2027.", "students", "Direction des Études", "importante", "2026-12-15"],
      ["demo-ann-3", "Pointage QR par carte élève", "Merci de rappeler aux élèves d'apporter leur carte scolaire 85×54mm chaque matin.", "parents", "Vie scolaire", "normale", "2026-12-16"],
      ["demo-ann-4", "Ouverture de la saisie T2", "Les enseignants peuvent saisir les premiers devoirs du 2e trimestre jusqu'au 31 janvier.", "teachers", "Direction GSSE", "normale", "2026-12-17"],
    ];
    for (const [id, title, body, aud, author, prio, date] of announcements) {
      await client.query(
        `INSERT INTO announcements (id, title, body, audience, author_name, priority, date, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [id, title, body, aud, author, prio, date, NOW, SCHOOL_ID],
      );
    }

    const events: Array<[string, string, string, string, string, string]> = [
      ["demo-evt-1", "Réunion Parents-Professeurs T1", "reunion", "2026-12-19", "2026-12-19", "Remise commentée des bulletins trimestriels dans chaque salle de classe."],
      ["demo-evt-2", "Congés de fin d'année", "conges", "2026-12-23", "2027-01-03", "Fermeture de l'établissement et reprise le lundi 4 janvier 2027."],
      ["demo-evt-3", "Examens blancs (Collège & Lycée)", "examen", "2027-01-18", "2027-01-22", "Épreuves de préparation BEPC et Baccalauréat D."],
      ["demo-evt-4", "Sortie pédagogique — Arboretum Raponda Walker", "sortie", "2027-02-12", "2027-02-12", "Sortie SVT pour les classes de 6e A et 2nde S."],
      ["demo-evt-5", "Fête nationale du Gabon", "ferie", "2027-08-17", "2027-08-17", "Jour férié national."],
      ["demo-evt-6", "Journée Portes Ouvertes GSSE", "event", "2027-03-20", "2027-03-20", "Présentation des clubs scientifiques et numériques."],
    ];
    for (const [id, title, type, sd, ed, desc] of events) {
      await client.query(
        `INSERT INTO events (id, title, type, start_date, end_date, description, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        [id, title, type, sd, ed, desc, NOW, SCHOOL_ID],
      );
    }

    const assignments: Array<[string, string, string, string, string, string, number, string]> = [
      ["demo-asg-1", "Exercices sur les fractions", "demo-sub-math", "demo-cls-6ea", "Résoudre les exercices 1 à 5 page 42.", "2027-01-08", 20, "ouvert"],
      ["demo-asg-2", "Fiche d'algorithmique de base", "demo-sub-info", "demo-cls-6ea", "Écrire un algorithme simple de moyenne.", "2027-01-12", 20, "ouvert"],
      ["demo-asg-3", "Rédaction : portrait d'un héros gabonais", "demo-sub-fr", "demo-cls-4eb", "Texte structuré de 30 lignes minimum.", "2027-01-10", 20, "ouvert"],
      ["demo-asg-4", "Étude de fonctions affines", "demo-sub-math", "demo-cls-2ndes", "Devoir maison n°3 à rendre sur copie double.", "2027-01-14", 20, "ouvert"],
      ["demo-asg-5", "Annales SVT — Génétique", "demo-sub-svt", "demo-cls-tled", "Sujet Bac D 2024 à traiter entièrement.", "2027-01-15", 20, "ouvert"],
      ["demo-asg-6", "Dictée préparée", "demo-sub-fr", "demo-cls-cm2a", "Revoir les mots invariables de la liste 6.", "2026-12-18", 10, "ferme"],
    ];
    for (const [id, title, subId, clsId, desc, due, maxScore, status] of assignments) {
      await client.query(
        `INSERT INTO assignments (id, title, subject_id, class_id, description, due_date, max_score, status, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [id, title, subId, clsId, desc, due, maxScore, status, NOW, SCHOOL_ID],
      );
    }

    const schedule: Array<[string, string, string, string, number, string, string, string]> = [
      ["demo-cs-01", "demo-cls-6ea", "demo-sub-math", "demo-tch-1", 1, "08:00", "09:30", "C-201"],
      ["demo-cs-02", "demo-cls-6ea", "demo-sub-fr", "demo-tch-2", 1, "10:00", "11:30", "C-201"],
      ["demo-cs-03", "demo-cls-6ea", "demo-sub-svt", "demo-tch-3", 2, "08:00", "09:30", "Labo 1"],
      ["demo-cs-04", "demo-cls-6ea", "demo-sub-hg", "demo-tch-6", 3, "08:00", "09:30", "C-201"],
      ["demo-cs-05", "demo-cls-6ea", "demo-sub-info", "demo-tch-1", 4, "14:00", "15:30", "Salle Info"],
      ["demo-cs-06", "demo-cls-6ea", "demo-sub-math", "demo-tch-1", 5, "09:00", "10:00", "C-201"],
      ["demo-cs-07", "demo-cls-cm1a", "demo-sub-fr", "demo-tch-4", 1, "08:00", "10:00", "P-101"],
      ["demo-cs-08", "demo-cls-cm1a", "demo-sub-math", "demo-tch-4", 2, "08:00", "10:00", "P-101"],
      ["demo-cs-09", "demo-cls-cm1a", "demo-sub-eps", "demo-tch-4", 4, "08:00", "09:00", "Terrain"],
      ["demo-cs-10", "demo-cls-cm2a", "demo-sub-math", "demo-tch-5", 1, "08:00", "10:00", "P-102"],
      ["demo-cs-11", "demo-cls-cm2a", "demo-sub-fr", "demo-tch-5", 3, "08:00", "10:00", "P-102"],
      ["demo-cs-12", "demo-cls-4eb", "demo-sub-math", "demo-tch-1", 2, "10:00", "11:30", "C-204"],
      ["demo-cs-13", "demo-cls-4eb", "demo-sub-pc", "demo-tch-3", 3, "10:00", "12:00", "Labo 2"],
      ["demo-cs-14", "demo-cls-4eb", "demo-sub-ang", "demo-tch-2", 5, "10:00", "11:30", "C-204"],
      ["demo-cs-15", "demo-cls-2ndes", "demo-sub-math", "demo-tch-1", 1, "14:00", "16:00", "L-301"],
      ["demo-cs-16", "demo-cls-2ndes", "demo-sub-pc", "demo-tch-3", 4, "08:00", "10:00", "Labo 2"],
      ["demo-cs-17", "demo-cls-tled", "demo-sub-math", "demo-tch-1", 3, "14:00", "16:00", "L-305"],
      ["demo-cs-18", "demo-cls-tled", "demo-sub-svt", "demo-tch-3", 5, "08:00", "10:00", "Labo 1"],
      ["demo-cs-19", "demo-cls-tled", "demo-sub-philo", "demo-tch-6", 6, "08:00", "10:00", "L-305"],
    ];
    for (const [id, clsId, subId, tchId, dow, st, et, room] of schedule) {
      await client.query(
        `INSERT INTO course_sessions (id, class_id, subject_id, teacher_id, day_of_week, start_time, end_time, room, created_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [id, clsId, subId, tchId, dow, st, et, room, NOW, SCHOOL_ID],
      );
    }

    const books: Array<[string, string, string, string, string, string]> = [
      ["demo-knw-1", "Mathématiques Collège — 6e (Programme Gabon)", "Mathématiques", "Collège", "6e", "OPEN_LICENSE"],
      ["demo-knw-2", "Sciences de la Vie et de la Terre — Terminale D", "SVT", "Lycée", "Terminale", "INSTITUTION_LICENSE"],
      ["demo-knw-3", "Anthologie francophone d'Afrique Centrale", "Français", "Lycée", "2nde", "PUBLIC_DOMAIN"],
      ["demo-knw-4", "Histoire & Géographie du Gabon", "Histoire-Géographie", "Primaire", "CM2", "AUTHORIZED"],
      ["demo-knw-5", "Initiation à l'Algorithmique", "Informatique", "Collège", "6e", "OPEN_LICENSE"],
    ];
    for (const [id, title, subject, level, classLevel, rights] of books) {
      await client.query(
        `INSERT INTO knowledge_resources (id, title, subject, level, class_level, language, country, education_system, curriculum, resource_type, source_type, access_mode, rights_status, scope, school_id, created_by, created_at, updated_at, status)
         VALUES ($1,$2,$3,$4,$5,'fr','GA','Gabon','Programme officiel MEN','textbook','INTERNAL','ONLINE',$6,'ESTABLISHMENT',$7,$8,$9,$9,'active') ON CONFLICT (id) DO NOTHING`,
        [id, title, subject, level, classLevel, rights, SCHOOL_ID, adminDef.userId, NOW],
      );
    }

    const rules: Array<[string, string, string, string, string, string]> = [
      ["demo-aut-1", "Alerte 3 absences consécutives", "Notifie la direction et le parent après 3 absences non justifiées", "attendance_absent", "count >= 3", "notify_parent_admin"],
      ["demo-aut-2", "Suivi note inférieure à 10", "Propose un plan de remédiation IA lorsqu'une note est < 10/20", "grade_created", "value < 10", "notify_teacher_parent"],
      ["demo-aut-3", "Rappel échéance scolarité", "Envoie un rappel doux 7 jours avant la date limite de paiement", "payment_pending", "days_before <= 7", "notify_parent"],
      ["demo-aut-4", "Confirmation pointage QR", "Confirme la présence enregistrée par scan carte élève", "qr_attendance_recorded", "status == present", "notify_parent"],
    ];
    for (const [id, name, desc, trigger, cond, action] of rules) {
      await client.query(
        `INSERT INTO automation_rules (id, name, description, trigger, condition, action, target_role, enabled, created_by, created_at, updated_at, school_id)
         VALUES ($1,$2,$3,$4,$5,$6,'PARENT',true,$7,$8,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [id, name, desc, trigger, cond, action, adminDef.userId, NOW, SCHOOL_ID],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }

  // ── Vérification APRÈS : 0 changement sur test-est-1, est-p3a-a, est-p3a-b ─
  const diffs: string[] = [];
  for (const t of snapTables) {
    const col = t === "establishments" ? "id" : "school_id";
    const r = await client.query<{ c: number }>(`SELECT count(*)::int AS c FROM "${t}" WHERE "${col}" = ANY($1)`, [PROTECTED]);
    if (r.rows[0].c !== beforeSnap[t]) {
      diffs.push(`${t}: before=${beforeSnap[t]} after=${r.rows[0].c}`);
    }
  }
  if (diffs.length) {
    throw new Error(`VIOLATION D'ISOLATION sur établissements protégés : ${diffs.join(", ")}`);
  }

  // Comptage final pour `est-demo-lbv`
  const summaryTables = [
    "establishments", "academic_years", "classes", "subjects", "teachers",
    "teacher_establishment_assignments", "teacher_class_assignments",
    "students", "parent_student_links", "app_users",
    "grades", "attendance", "attendance_sessions", "attendance_qr_records",
    "qr_codes", "qr_scan_history", "payments", "document_categories",
    "document_templates", "digital_documents", "student_promotions",
    "messages", "communication_receipts", "notifications", "announcements",
    "events", "assignments", "course_sessions", "knowledge_resources",
    "automation_rules",
  ];
  console.log(`\n=== PEUPLEMENT ${SCHOOL_ID} TERMINÉ (0 modification sur les 3 établissements protégés) ===`);
  const report: Array<{ table: string; count: number }> = [];
  for (const t of summaryTables) {
    const col = t === "establishments" ? "id" : t === "teacher_establishment_assignments" ? "establishment_id" : "school_id";
    const r = await client.query<{ c: number }>(`SELECT count(*)::int AS c FROM "${t}" WHERE "${col}" = $1`, [SCHOOL_ID]);
    report.push({ table: t, count: r.rows[0].c });
  }
  console.table(report);

  console.log(`\n=== COMPTES DÉMO PRINCIPAUX (aucun SUPER_ADMIN créé ; mots de passe écrits localement dans ${PW_FILE}, mode 0600) ===`);
  for (const id of ["EDU-GSSE-ADM", "EDU-GSSE-PROF", "EDU-GSSE-ELV", "EDU-GSSE-PAR"]) {
    console.log(`  ${id}`);
  }

  await client.end();
}

main().catch((err) => {
  console.error("[seed-demo-complete] ERREUR:", err);
  process.exit(1);
});
