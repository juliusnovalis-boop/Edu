/**
 * Seed isolé Phase 3A — 2 établissements (A & B), tous les rôles, données métier isolées.
 * GARDE-FOU : refuse toute exécution hors base de test isolée (edugabon_test / demo).
 * Idempotent (onConflictDoNothing) et ne modifie jamais les comptes existants.
 */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { eq } from "drizzle-orm";

const dbUrl = process.env.DATABASE_URL ?? process.env.DATABASE_URL_DEMO ?? "";
const appEnv = (process.env.APP_ENV ?? "").toLowerCase();
if (!dbUrl || !dbUrl.includes("edugabon_test") || appEnv !== "demo") {
  console.error("[seed-phase3a] REFUS : exécuter uniquement sur edugabon_test avec APP_ENV=demo.");
  process.exit(2);
}

// Re-export env before importing db
process.env.DATABASE_URL = dbUrl;
process.env.DATABASE_URL_DEMO = dbUrl;

const PW_PATH = "/tmp/pg16-isolated/.test-pw";
const testPassword = fs.existsSync(PW_PATH)
  ? fs.readFileSync(PW_PATH, "utf8").trim()
  : crypto.randomBytes(12).toString("base64url");

async function main() {
  const { db } = await import(path.resolve("src/db/index.ts"));
  const s = await import(path.resolve("src/db/schema.ts"));
  const { hashPassword } = await import(path.resolve("src/lib/server/security/index.ts"));
  const now = new Date().toISOString();
  const pwHash = await hashPassword(testPassword);

  // 1) Provinces & Establishments (2 distinct schools)
  await db.insert(s.provinces).values({ id: "prov-p3a", name: "Estuaire", code: "G1", created_at: now }).onConflictDoNothing();
  await db.insert(s.establishments).values([
    { id: "est-p3a-a", name: "Lycée A Phase3A", code: "LPA-3A", province_id: "prov-p3a", city: "Libreville", type: "lycee", sector: "public", status: "active", school_year: "2026-2027", created_at: now },
    { id: "est-p3a-b", name: "Lycée B Phase3A", code: "LPB-3A", province_id: "prov-p3a", city: "Port-Gentil", type: "lycee", sector: "public", status: "active", school_year: "2026-2027", created_at: now },
  ]).onConflictDoNothing();

  // 2) Users of every role across both schools
  const users = [
    { id: "usr-p3a-sa", login_id: "P3A-SA", full_name: "Super Admin P3A", role: "SUPER_ADMIN", school_id: null },
    { id: "usr-p3a-adma", login_id: "P3A-ADMA", full_name: "Admin A P3A", role: "ADMIN", school_id: "est-p3a-a" },
    { id: "usr-p3a-admb", login_id: "P3A-ADMB", full_name: "Admin B P3A", role: "ADMIN", school_id: "est-p3a-b" },
    { id: "usr-p3a-tcha", login_id: "P3A-TCHA", full_name: "Prof A P3A", role: "TEACHER", school_id: "est-p3a-a" },
    { id: "usr-p3a-tchb", login_id: "P3A-TCHB", full_name: "Prof B P3A", role: "TEACHER", school_id: "est-p3a-b" },
    { id: "usr-p3a-stua1", login_id: "P3A-STUA1", full_name: "Eleve A1", role: "STUDENT", school_id: "est-p3a-a" },
    { id: "usr-p3a-stua2", login_id: "P3A-STUA2", full_name: "Eleve A2", role: "STUDENT", school_id: "est-p3a-a" },
    { id: "usr-p3a-stub1", login_id: "P3A-STUB1", full_name: "Eleve B1", role: "STUDENT", school_id: "est-p3a-b" },
    { id: "usr-p3a-para", login_id: "P3A-PARA", full_name: "Parent A P3A", role: "PARENT", school_id: "est-p3a-a" },
    { id: "usr-p3a-parb", login_id: "P3A-PARB", full_name: "Parent B P3A", role: "PARENT", school_id: "est-p3a-b" },
  ];
  for (const u of users) {
    await db.insert(s.appUsers).values({
      id: u.id,
      login_id: u.login_id,
      password_hash: pwHash,
      full_name: u.full_name,
      email: `${u.login_id.toLowerCase()}@test.local`,
      role: u.role,
      status: "ACTIVE",
      school_id: u.school_id,
      must_change_password: false,
      created_at: now,
      updated_at: now,
    }).onConflictDoNothing();
    // Ensure password matches current .test-pw if re-run
    await db.update(s.appUsers).set({ password_hash: pwHash, status: "ACTIVE", school_id: u.school_id }).where(eq(s.appUsers.id, u.id));
  }

  // 3) Academic years (one per school)
  await db.insert(s.academicYears).values([
    { id: "ay-p3a-a", name: "2026-2027 A", start_date: "2026-09-01", end_date: "2027-06-30", status: "ACTIVE", school_id: "est-p3a-a", created_at: now, updated_at: now },
    { id: "ay-p3a-b", name: "2026-2027 B", start_date: "2026-09-01", end_date: "2027-06-30", status: "ACTIVE", school_id: "est-p3a-b", created_at: now, updated_at: now },
  ]).onConflictDoNothing();

  // 4) Classes (A1, A2 in school A; B1 in school B)
  await db.insert(s.classes).values([
    { id: "cls-p3a-a1", name: "6e A1", level: "6e", school_year: "2026-2027", school_id: "est-p3a-a", capacity: 35, created_at: now },
    { id: "cls-p3a-a2", name: "6e A2", level: "6e", school_year: "2026-2027", school_id: "est-p3a-a", capacity: 35, created_at: now },
    { id: "cls-p3a-b1", name: "5e B1", level: "5e", school_year: "2026-2027", school_id: "est-p3a-b", capacity: 35, created_at: now },
  ]).onConflictDoNothing();

  // 5) Subjects
  await db.insert(s.subjects).values([
    { id: "sub-p3a-a", name: "Math A", code: "MAT-A", coefficient: "4", school_id: "est-p3a-a", created_at: now },
    { id: "sub-p3a-b", name: "Math B", code: "MAT-B", coefficient: "4", school_id: "est-p3a-b", created_at: now },
  ]).onConflictDoNothing();

  // 6) Teachers & Assignments (TEACHER_A only assigned to cls-p3a-a1, NOT cls-p3a-a2!)
  await db.insert(s.teachers).values([
    { id: "tch-p3a-a", first_name: "Prof", last_name: "Alpha", email: "prof.a@test.local", specialty: "Maths", user_id: "usr-p3a-tcha", school_id: "est-p3a-a", status: "actif", created_at: now },
    { id: "tch-p3a-b", first_name: "Prof", last_name: "Beta", email: "prof.b@test.local", specialty: "Maths", user_id: "usr-p3a-tchb", school_id: "est-p3a-b", status: "actif", created_at: now },
  ]).onConflictDoNothing();

  await db.insert(s.teacherClassAssignments).values([
    { id: "tca-p3a-a1", teacher_id: "tch-p3a-a", class_id: "cls-p3a-a1", subject_id: "sub-p3a-a", school_id: "est-p3a-a", school_year: "2026-2027", is_principal: true, created_at: now },
    { id: "tca-p3a-b1", teacher_id: "tch-p3a-b", class_id: "cls-p3a-b1", subject_id: "sub-p3a-b", school_id: "est-p3a-b", school_year: "2026-2027", is_principal: true, created_at: now },
  ]).onConflictDoNothing();

  // 7) Students
  await db.insert(s.students).values([
    { id: "stu-p3a-a1", first_name: "Alice", last_name: "Aun", matricule: "MAT-A1", class_id: "cls-p3a-a1", user_id: "usr-p3a-stua1", school_id: "est-p3a-a", school_year: "2026-2027", status: "actif", created_at: now },
    { id: "stu-p3a-a2", first_name: "Arthur", last_name: "Adeux", matricule: "MAT-A2", class_id: "cls-p3a-a2", user_id: "usr-p3a-stua2", school_id: "est-p3a-a", school_year: "2026-2027", status: "actif", created_at: now },
    { id: "stu-p3a-b1", first_name: "Bruno", last_name: "Bun", matricule: "MAT-B1", class_id: "cls-p3a-b1", user_id: "usr-p3a-stub1", school_id: "est-p3a-b", school_year: "2026-2027", status: "actif", created_at: now },
  ]).onConflictDoNothing();

  // 8) Parent-student links
  await db.insert(s.parentStudentLinks).values([
    { id: "psl-p3a-a", parent_user_id: "usr-p3a-para", student_id: "stu-p3a-a1", school_id: "est-p3a-a", relationship: "parent", created_at: now },
    { id: "psl-p3a-b", parent_user_id: "usr-p3a-parb", student_id: "stu-p3a-b1", school_id: "est-p3a-b", relationship: "parent", created_at: now },
  ]).onConflictDoNothing();

  // 9) Grades, Attendance, Payments
  await db.insert(s.grades).values([
    { id: "grd-p3a-a1", student_id: "stu-p3a-a1", class_id: "cls-p3a-a1", subject_id: "sub-p3a-a", teacher_id: "tch-p3a-a", school_id: "est-p3a-a", value: "15", max_value: "20", term: "T1", date: "2026-10-10", created_at: now },
    { id: "grd-p3a-a2", student_id: "stu-p3a-a2", class_id: "cls-p3a-a2", subject_id: "sub-p3a-a", teacher_id: null, school_id: "est-p3a-a", value: "11", max_value: "20", term: "T1", date: "2026-10-10", created_at: now },
    { id: "grd-p3a-b1", student_id: "stu-p3a-b1", class_id: "cls-p3a-b1", subject_id: "sub-p3a-b", teacher_id: "tch-p3a-b", school_id: "est-p3a-b", value: "18", max_value: "20", term: "T1", date: "2026-10-10", created_at: now },
  ]).onConflictDoNothing();

  await db.insert(s.attendance).values([
    { id: "att-p3a-a1", student_id: "stu-p3a-a1", class_id: "cls-p3a-a1", school_id: "est-p3a-a", date: "2026-10-10", status: "present", created_at: now },
    { id: "att-p3a-a2", student_id: "stu-p3a-a2", class_id: "cls-p3a-a2", school_id: "est-p3a-a", date: "2026-10-10", status: "absent", created_at: now },
    { id: "att-p3a-b1", student_id: "stu-p3a-b1", class_id: "cls-p3a-b1", school_id: "est-p3a-b", date: "2026-10-10", status: "retard", created_at: now },
  ]).onConflictDoNothing();

  await db.insert(s.payments).values([
    { id: "pay-p3a-a1", student_id: "stu-p3a-a1", school_id: "est-p3a-a", amount: "150000", method: "especes", status: "paye", date: "2026-10-01", created_at: now },
    { id: "pay-p3a-b1", student_id: "stu-p3a-b1", school_id: "est-p3a-b", amount: "200000", method: "especes", status: "paye", date: "2026-10-01", created_at: now },
  ]).onConflictDoNothing();

  // 10) Messages, Receipts, Notifications
  await db.insert(s.messages).values([
    { id: "msg-p3a-a1", sender_name: "Admin A P3A", recipient_id: "stu-p3a-a1", recipient_type: "student", subject: "Info A", body: "Message ecole A", status: "unread", date: "2026-10-12", school_id: "est-p3a-a", created_at: now },
    { id: "msg-p3a-b1", sender_name: "Admin B P3A", recipient_id: "stu-p3a-b1", recipient_type: "student", subject: "Info B", body: "Message ecole B", status: "unread", date: "2026-10-12", school_id: "est-p3a-b", created_at: now },
  ]).onConflictDoNothing();

  await db.insert(s.communicationReceipts).values([
    { id: "rec-p3a-a1", message_id: "msg-p3a-a1", user_id: "usr-p3a-stua1", school_id: "est-p3a-a", delivered_at: now, read_at: null },
    { id: "rec-p3a-b1", message_id: "msg-p3a-b1", user_id: "usr-p3a-stub1", school_id: "est-p3a-b", delivered_at: now, read_at: null },
  ]).onConflictDoNothing();

  await db.insert(s.notifications).values([
    { id: "ntf-p3a-a1", user_id: "usr-p3a-stua1", school_id: "est-p3a-a", category: "ADMINISTRATION", title: "Notif A", priority: "normal", read: false, created_at: now },
    { id: "ntf-p3a-b1", user_id: "usr-p3a-stub1", school_id: "est-p3a-b", category: "ADMINISTRATION", title: "Notif B", priority: "normal", read: false, created_at: now },
  ]).onConflictDoNothing();

  // 11) Document categories & templates
  await db.insert(s.documentCategories).values([
    { id: "cat-p3a-a", name: "Cat A", code: "CATA", school_id: "est-p3a-a", created_at: now },
    { id: "cat-p3a-b", name: "Cat B", code: "CATB", school_id: "est-p3a-b", created_at: now },
  ]).onConflictDoNothing();

  await db.insert(s.documentTemplates).values([
    { id: "tpl-p3a-a", kind: "BULLETIN", name: "Bulletin A", content: "Élève {{eleve.nom_complet}} {{bulletin.tableau}}", school_id: "est-p3a-a", version: 1, archived: false, confidential: false, is_default: false, created_at: now, updated_at: now },
    { id: "tpl-p3a-b", kind: "BULLETIN", name: "Bulletin B", content: "Élève {{eleve.nom_complet}} {{bulletin.tableau}}", school_id: "est-p3a-b", version: 1, archived: false, confidential: false, is_default: false, created_at: now, updated_at: now },
  ]).onConflictDoNothing();

  // 12) Audit logs (one per school)
  await db.insert(s.auditLogs).values([
    { id: "aud-p3a-a", actor_id: "usr-p3a-adma", actor_role: "ADMIN", action: "user.updated", target_id: "usr-p3a-stua1", school_id: "est-p3a-a", created_at: now },
    { id: "aud-p3a-b", actor_id: "usr-p3a-admb", actor_role: "ADMIN", action: "user.updated", target_id: "usr-p3a-stub1", school_id: "est-p3a-b", created_at: now },
  ]).onConflictDoNothing();

  // 13) Knowledge resources (school A, school B, GLOBAL)
  await db.insert(s.knowledgeResources).values([
    { id: "knw-p3a-a", title: "Livre A", resourceType: "book", sourceType: "LOCAL_LIBRARY", sourceName: "Biblio A", accessMode: "LOCAL_ONLY", rightsStatus: "INSTITUTION_LICENSE", scope: "ESTABLISHMENT", schoolId: "est-p3a-a", createdBy: "usr-p3a-adma", createdAt: now, updatedAt: now, status: "active" },
    { id: "knw-p3a-b", title: "Livre B", resourceType: "book", sourceType: "LOCAL_LIBRARY", sourceName: "Biblio B", accessMode: "LOCAL_ONLY", rightsStatus: "INSTITUTION_LICENSE", scope: "ESTABLISHMENT", schoolId: "est-p3a-b", createdBy: "usr-p3a-admb", createdAt: now, updatedAt: now, status: "active" },
    { id: "knw-p3a-g", title: "Livre Global", resourceType: "book", sourceType: "LOCAL_LIBRARY", sourceName: "National", accessMode: "OPEN_ACCESS", rightsStatus: "PUBLIC_DOMAIN", scope: "GLOBAL", schoolId: null, createdBy: "usr-p3a-sa", createdAt: now, updatedAt: now, status: "active" },
  ]).onConflictDoNothing();

  console.log("[seed-phase3a] OK — 2 établissements (est-p3a-a, est-p3a-b), 10 comptes, données métier isolées.");
  process.exit(0);
}

main().catch((e) => {
  console.error("[seed-phase3a] FAIL:", e);
  process.exit(1);
});
