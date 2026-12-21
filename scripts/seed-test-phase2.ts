/**
 * SEED DE TEST ISOLÉ — Phase 2 (EduGabon)
 *
 * NE JAMAIS exécuter sur une base de production ni sur `app_db`.
 * Usage (uniquement après autorisation sur une base dédiée `edugabon_test`) :
 *   APP_ENV=demo \
 *   TEST_DATABASE_URL="postgresql://user:pass@127.0.0.1:5432/edugabon_test" \
 *   TEST_FIXTURE_PASSWORD="<mot_de_passe_test>" \
 *   npx tsx scripts/seed-test-phase2.ts
 *
 * Caractéristiques :
 *  - refuse APP_ENV=production ;
 *  - refuse toute base dont le nom ne contient pas « test » ;
 *  - refuse l'absence de TEST_DATABASE_URL ou TEST_FIXTURE_PASSWORD (aucun mot de passe codé en dur) ;
 *  - 100 % non destructif et idempotent (onConflictDoNothing, aucun DELETE/TRUNCATE).
 */

import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { hashPassword } from "../src/lib/server/security/password";

const TEST_DB_URL = (process.env.TEST_DATABASE_URL ?? "").trim();
const APP_ENV = (process.env.APP_ENV ?? "").trim().toLowerCase();
const FIXTURE_PASSWORD = process.env.TEST_FIXTURE_PASSWORD ?? "";

function abort(msg: string): never {
  console.error(`[seed-test-phase2] REFUSÉ : ${msg}`);
  process.exit(2);
}

async function main() {
  if (APP_ENV === "production") abort("APP_ENV=production est strictement interdit.");
  if (APP_ENV !== "demo") abort("Définissez explicitement APP_ENV=demo.");
  if (!TEST_DB_URL) abort("TEST_DATABASE_URL manquant (aucun repli sur DATABASE_URL).");
  if (!/^postgres(ql)?:\/\//i.test(TEST_DB_URL)) abort("TEST_DATABASE_URL doit être une URL PostgreSQL valide.");
  if (!FIXTURE_PASSWORD || FIXTURE_PASSWORD.length < 8) {
    abort("TEST_FIXTURE_PASSWORD requis (8 caractères minimum, jamais codé en dur).");
  }

  let dbNameFromUrl = "";
  try {
    dbNameFromUrl = new URL(TEST_DB_URL).pathname.replace(/^\//, "").toLowerCase();
  } catch {
    abort("URL TEST_DATABASE_URL invalide.");
  }
  if (!dbNameFromUrl.includes("test")) {
    abort(`La base « ${dbNameFromUrl || "(inconnue)"} » ne contient pas « test » dans son nom.`);
  }

  const pool = new Pool({
    connectionString: TEST_DB_URL,
    options: "-c search_path=public",
    max: 2,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const check = await pool.query<{ db: string; schema: string }>(
      "SELECT current_database() AS db, current_schema() AS schema",
    );
    const activeDb = String(check.rows[0]?.db ?? "").toLowerCase();
    const activeSchema = String(check.rows[0]?.schema ?? "").toLowerCase();
    if (!activeDb.includes("test")) {
      abort(`current_database() = « ${activeDb} » n'est pas une base de test.`);
    }
    if (activeSchema !== "public") {
      abort(`current_schema() = « ${activeSchema} » inattendu (attendu : public).`);
    }

    const db = drizzle(pool, { schema });
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const passwordHash = await hashPassword(FIXTURE_PASSWORD);

    // 1. Province & établissement
    await db
      .insert(schema.provinces)
      .values({ id: "test-g1", name: "Estuaire (Test)", code: "G1T", capital: "Libreville", created_at: now })
      .onConflictDoNothing();

    await db
      .insert(schema.establishments)
      .values({
        id: "test-est-1",
        name: "Collège Pilote Test EduGabon",
        code: "CPTE",
        province_id: "test-g1",
        city: "Libreville",
        address: "Quartier Batterie IV (Test)",
        phone: "+241 01 00 00 01",
        email: "contact-test@edugabon.local",
        type: "secondaire",
        director_name: "M. DIRECTEUR TEST",
        school_year: "2026-2027",
        status: "actif",
        created_at: now,
      })
      .onConflictDoNothing();

    // 2. Année scolaire active
    await db
      .insert(schema.academicYears)
      .values({
        id: "test-ay-active",
        name: "2026-2027",
        start_date: "2026-09-01",
        end_date: "2027-06-30",
        status: "ACTIVE",
        created_at: now,
        updated_at: now,
        created_by: "test-admin",
      })
      .onConflictDoNothing();

    // 3. Comptes utilisateurs (admin, enseignant, 2 élèves, 2 parents)
    const users = [
      { id: "test-admin", login_id: "TEST-ADM-01", email: "admin@test.edugabon.local", full_name: "Admin Test", role: "ADMIN" },
      { id: "test-teacher-u1", login_id: "TEST-ENS-01", email: "teacher@test.edugabon.local", full_name: "Prof Test", role: "TEACHER" },
      { id: "test-student-u1", login_id: "TEST-ELV-01", email: "student1@test.edugabon.local", full_name: "Élève Un TEST", role: "STUDENT" },
      { id: "test-student-u2", login_id: "TEST-ELV-02", email: "student2@test.edugabon.local", full_name: "Élève Deux TEST", role: "STUDENT" },
      { id: "test-parent-u1", login_id: "TEST-PAR-01", email: "parent1@test.edugabon.local", full_name: "Parent Un TEST", role: "PARENT" },
      { id: "test-parent-u2", login_id: "TEST-PAR-02", email: "parent2@test.edugabon.local", full_name: "Parent Deux TEST", role: "PARENT" },
    ];
    for (const u of users) {
      await db
        .insert(schema.appUsers)
        .values({
          id: u.id,
          login_id: u.login_id,
          password_hash: passwordHash,
          full_name: u.full_name,
          email: u.email,
          role: u.role,
          status: "ACTIVE",
          school_id: "test-est-1",
          must_change_password: false,
          created_at: now,
          updated_at: now,
        })
        .onConflictDoNothing();
    }

    // 4. Classes & Matières
    await db
      .insert(schema.classes)
      .values([
        { id: "test-cls-6a", name: "6e A", level: "6e", school_year: "2026-2027", capacity: 35, room: "B1", created_at: now },
        { id: "test-cls-5b", name: "5e B", level: "5e", school_year: "2026-2027", capacity: 35, room: "B2", created_at: now },
      ])
      .onConflictDoNothing();

    await db
      .insert(schema.subjects)
      .values([
        { id: "test-subj-math", name: "Mathématiques", code: "MATH", coefficient: 4, level: "Collège", color: "#12355B", created_at: now },
        { id: "test-subj-fr", name: "Français", code: "FR", coefficient: 3, level: "Collège", color: "#0E8F6E", created_at: now },
        { id: "test-subj-svt", name: "SVT", code: "SVT", coefficient: 2, level: "Collège", color: "#F4C542", created_at: now },
      ])
      .onConflictDoNothing();

    // 5. Enseignant + affectation uniquement sur 6e A (pour tester l'anti-IDOR vers 5e B)
    await db
      .insert(schema.teachers)
      .values({
        id: "test-teacher-1",
        first_name: "Prof",
        last_name: "Test",
        gender: "M",
        email: "teacher@test.edugabon.local",
        user_id: "test-teacher-u1",
        subject_names: ["Mathématiques"],
        status: "actif",
        created_at: now,
      })
      .onConflictDoNothing();

    await db
      .insert(schema.teacherEstablishmentAssignments)
      .values({ id: "test-tea-1", teacher_id: "test-teacher-1", establishment_id: "test-est-1", status: "ACTIVE", created_at: now })
      .onConflictDoNothing();

    await db
      .insert(schema.teacherClassAssignments)
      .values({
        id: "test-tca-1",
        teacher_id: "test-teacher-1",
        class_id: "test-cls-6a",
        subject_id: "test-subj-math",
        school_year: "2026-2027",
        status: "ACTIVE",
        created_at: now,
      })
      .onConflictDoNothing();

    // 6. Élèves & liaisons parents
    await db
      .insert(schema.students)
      .values([
        {
          id: "test-student-1",
          first_name: "Élève Un",
          last_name: "TEST",
          gender: "F",
          birth_date: "2014-05-12",
          matricule: "MAT-TEST-001",
          class_id: "test-cls-6a",
          user_id: "test-student-u1",
          parent_name: "Parent Un TEST",
          parent_phone: "+241 06 11 11 11",
          school_year: "2026-2027",
          status: "actif",
          created_at: now,
        },
        {
          id: "test-student-2",
          first_name: "Élève Deux",
          last_name: "TEST",
          gender: "M",
          birth_date: "2013-08-22",
          matricule: "MAT-TEST-002",
          class_id: "test-cls-5b",
          user_id: "test-student-u2",
          parent_name: "Parent Deux TEST",
          parent_phone: "+241 06 22 22 22",
          school_year: "2026-2027",
          status: "actif",
          created_at: now,
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(schema.parentStudentLinks)
      .values([
        { id: "test-psl-1", parent_user_id: "test-parent-u1", student_id: "test-student-1", created_at: now },
        { id: "test-psl-2", parent_user_id: "test-parent-u2", student_id: "test-student-2", created_at: now },
      ])
      .onConflictDoNothing();

    // 7. Notes déterministes (T1) pour élève 1 :
    //    Math (coef 4) = 16 -> 64 ; Français (coef 3) = 14 -> 42 ; SVT (coef 2) = 12 -> 24
    //    Total points = 130 ; Total coef = 9 ; Moyenne générale = 14.44 / 20 (Bien, 1er / 1)
    await db
      .insert(schema.grades)
      .values([
        { id: "test-gr-1", student_id: "test-student-1", subject_id: "test-subj-math", class_id: "test-cls-6a", type: "devoir", value: "16", max_value: "20", term: "T1", school_year: "2026-2027", date: today, appreciation: "Excellent travail", created_at: now },
        { id: "test-gr-2", student_id: "test-student-1", subject_id: "test-subj-fr", class_id: "test-cls-6a", type: "devoir", value: "14", max_value: "20", term: "T1", school_year: "2026-2027", date: today, appreciation: "Bonne maîtrise", created_at: now },
        { id: "test-gr-3", student_id: "test-student-1", subject_id: "test-subj-svt", class_id: "test-cls-6a", type: "devoir", value: "12", max_value: "20", term: "T1", school_year: "2026-2027", date: today, appreciation: "Ensemble satisfaisant", created_at: now },
        { id: "test-gr-4", student_id: "test-student-2", subject_id: "test-subj-math", class_id: "test-cls-5b", type: "devoir", value: "10", max_value: "20", term: "T1", school_year: "2026-2027", date: today, appreciation: "Peut mieux faire", created_at: now },
      ])
      .onConflictDoNothing();

    // 8. Absences & retards (élève 1 : 2 absences, 1 retard)
    await db
      .insert(schema.attendance)
      .values([
        { id: "test-att-1", student_id: "test-student-1", class_id: "test-cls-6a", date: today, status: "absent", reason: "Maladie", created_at: now },
        { id: "test-att-2", student_id: "test-student-1", class_id: "test-cls-6a", date: today, status: "absent", reason: "Motif familial", created_at: now },
        { id: "test-att-3", student_id: "test-student-1", class_id: "test-cls-6a", date: today, status: "retard", reason: "Transport", created_at: now },
      ])
      .onConflictDoNothing();

    // 9. Modèles personnalisés (1 BULLETIN + 1 confidentiel pour tester le 403)
    await db
      .insert(schema.documentTemplates)
      .values([
        {
          id: "test-tpl-bulletin-1",
          kind: "BULLETIN",
          name: "Bulletin Pilote Personnalisé (Test)",
          description: "Modèle de test avec variables dynamiques complètes.",
          version: 1,
          archived: false,
          confidential: false,
          is_default: true,
          school_id: "test-est-1",
          created_by: "test-admin",
          content:
            "Établissement : {{etablissement.nom}} ({{annee_scolaire}})\n" +
            "Élève : {{eleve.nom_complet}} — Classe : {{classe.nom}}\n" +
            "Moyenne générale : {{bulletin.moyenne_generale}} | Rang : {{bulletin.rang_complet}}\n" +
            "Assiduité : {{bulletin.absences}} abs. / {{bulletin.retards}} ret.\n" +
            "{{bulletin.tableau}}",
          created_at: now,
          updated_at: now,
        },
        {
          id: "test-tpl-conf-1",
          kind: "DISCIPLINAIRE",
          name: "Note Disciplinaire Confidentielle (Test)",
          description: "Modèle réservé à documents.manage.",
          version: 1,
          archived: false,
          confidential: true,
          is_default: false,
          school_id: "test-est-1",
          created_by: "test-admin",
          content: "Document confidentiel réservé à la direction.",
          created_at: now,
          updated_at: now,
        },
      ])
      .onConflictDoNothing();

    // 10. Communication & notification initiales
    await db
      .insert(schema.notifications)
      .values({
        id: "test-notif-init-1",
        user_id: "test-student-u1",
        category: "ADMINISTRATION",
        title: "Notification initiale élève 1",
        body: "Visible uniquement par élève 1 (et répliquée lors de l'envoi API).",
        priority: "normal",
        read: false,
        created_at: now,
      })
      .onConflictDoNothing();

    // Vérification rapide non destructive
    const summary = await db.execute(
      sql`SELECT
        (SELECT count(*)::int FROM establishments WHERE id LIKE 'test-%') AS establishments,
        (SELECT count(*)::int FROM academic_years WHERE id LIKE 'test-%') AS academic_years,
        (SELECT count(*)::int FROM app_users WHERE id LIKE 'test-%') AS users,
        (SELECT count(*)::int FROM students WHERE id LIKE 'test-%') AS students,
        (SELECT count(*)::int FROM grades WHERE id LIKE 'test-%') AS grades,
        (SELECT count(*)::int FROM attendance WHERE id LIKE 'test-%') AS attendance,
        (SELECT count(*)::int FROM document_templates WHERE id LIKE 'test-%') AS templates`,
    );
    console.log("[seed-test-phase2] OK — Données de test présentes :", summary.rows[0]);
  } finally {
    await pool.end().catch(() => undefined);
  }
}

void main();
