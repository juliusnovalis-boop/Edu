import { sql } from "drizzle-orm";
import { pgTable, text, integer, numeric, boolean, index, uniqueIndex, unique } from "drizzle-orm/pg-core";

/**
 * Schéma EduGabon (portage depuis Supabase).
 * Les identifiants sont des chaînes libres (générées côté serveur).
 * Les horodatages sont stockés en ISO 8601 (texte) pour coller au modèle d'origine.
 */

export const provinces = pgTable("provinces", {
  id: text("id").primaryKey(),
  name: text("name"),
  code: text("code"),
  capital: text("capital"),
  created_at: text("created_at"),
});

export const establishments = pgTable("establishments", {
  id: text("id").primaryKey(),
  name: text("name"),
  code: text("code"),
  province_id: text("province_id"),
  city: text("city"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  type: text("type"),
  director_name: text("director_name"),
  school_year: text("school_year"),
  status: text("status"),
  created_at: text("created_at"),
});

export const profiles = pgTable("profiles", {
  id: text("id").primaryKey(),
  full_name: text("full_name"),
  email: text("email"),
  phone: text("phone"),
  establishment_id: text("establishment_id"),
});

export const userRoles = pgTable("user_roles", {
  id: text("id").primaryKey(),
  user_id: text("user_id"),
  role: text("role"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("user_roles_school_idx").on(table.school_id)]);

export const classes = pgTable("classes", {
  id: text("id").primaryKey(),
  name: text("name"),
  level: text("level"),
  school_year: text("school_year"),
  capacity: integer("capacity"),
  room: text("room"),
  main_teacher_id: text("main_teacher_id"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("classes_school_idx").on(table.school_id)]);

export const subjects = pgTable("subjects", {
  id: text("id").primaryKey(),
  name: text("name"),
  code: text("code"),
  coefficient: integer("coefficient"),
  level: text("level"),
  color: text("color"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("subjects_school_idx").on(table.school_id)]);

export const teachers = pgTable("teachers", {
  id: text("id").primaryKey(),
  first_name: text("first_name"),
  last_name: text("last_name"),
  gender: text("gender"),
  email: text("email"),
  phone: text("phone"),
  user_id: text("user_id"), // lien profil ↔ compte app_users (réforme : un compte TEACHER = au plus une fiche)
  subject_names: text("subject_names").array(),
  hire_date: text("hire_date"),
  status: text("status"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [
  index("teachers_school_idx").on(table.school_id),
  // NOTE : teachers_user_id_fk (FOREIGN KEY (user_id) REFERENCES app_users(id)) est géré
  // en SQL par drizzle/0000_unify_access.sql (scope current_schema()) car drizzle-kit 0.31.10
  // qualifie toute FK vers un pgTable en `REFERENCES "public"."app_users"("id")`, ce qui
  // casserait un push `prod` isolé (42P01) ou créerait une FK croisée prod -> public.
  // Vérifié strictement par schéma dans scripts/check-migrations.mjs --db.
]);

export const students = pgTable("students", {
  id: text("id").primaryKey(),
  first_name: text("first_name"),
  last_name: text("last_name"),
  gender: text("gender"),
  birth_date: text("birth_date"),
  matricule: text("matricule"),
  class_id: text("class_id"),
  user_id: text("user_id"), // lien profil ↔ compte app_users (réforme : un compte STUDENT = au plus une fiche)
  parent_name: text("parent_name"),
  parent_phone: text("parent_phone"),
  parent_email: text("parent_email"),
  address: text("address"),
  school_year: text("school_year"),
  status: text("status"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [
  index("students_school_idx").on(table.school_id),
  unique("students_user_id_unique").on(table.user_id),
  // NOTE : students_user_id_fk (FOREIGN KEY (user_id) REFERENCES app_users(id)) est géré
  // en SQL par drizzle/0000_unify_access.sql (scope current_schema()) — même limite
  // drizzle-kit 0.31.10 (REFERENCES "public"."app_users"). Vérifié par check-migrations.mjs --db.
]);

/* ====================================================================== *
 *  MODULE — ENSEIGNANTS : affectations multi-établissements / multi-classes
 *  Tables existantes en base (migration 0001). Source de vérité des
 *  affectations. Un enseignant peut être affecté à plusieurs établissements,
 *  plusieurs classes et plusieurs matières.
 * ====================================================================== */
export const teacherEstablishmentAssignments = pgTable(
  "teacher_establishment_assignments",
  {
    id: text("id").primaryKey(),
    teacher_id: text("teacher_id").notNull(),
    establishment_id: text("establishment_id").notNull(),
    status: text("status"),
    created_at: text("created_at"),
  },
  (table) => [
    uniqueIndex("teacher_establishment_assignments_unique").on(table.teacher_id, table.establishment_id),
  ],
);

export const teacherClassAssignments = pgTable(
  "teacher_class_assignments",
  {
    id: text("id").primaryKey(),
    teacher_id: text("teacher_id").notNull(),
    class_id: text("class_id").notNull(),
    subject_id: text("subject_id"),
    school_year: text("school_year"),
    status: text("status"),
    school_id: text("school_id"),
    created_at: text("created_at"),
  },
  // NOTE : teacher_class_assignments_unique (UNIQUE INDEX ... NULLS NOT DISTINCT, PG 15+)
  // reste géré en SQL par drizzle/0001 & 0004 (drizzle-orm 0.45.2 ne supporte pas
  // .nullsNotDistinct() sur uniqueIndex) et vérifié par scripts/check-migrations.mjs --db.
  (table) => [index("teacher_class_assignments_school_idx").on(table.school_id)],
);

export const grades = pgTable("grades", {
  id: text("id").primaryKey(),
  student_id: text("student_id"),
  subject_id: text("subject_id"),
  class_id: text("class_id"),
  type: text("type"),
  value: numeric("value"),
  max_value: numeric("max_value"),
  term: text("term"),
  school_year: text("school_year"),
  date: text("date"),
  appreciation: text("appreciation"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("grades_school_idx").on(table.school_id)]);

export const attendance = pgTable("attendance", {
  id: text("id").primaryKey(),
  student_id: text("student_id"),
  class_id: text("class_id"),
  date: text("date"),
  status: text("status"),
  reason: text("reason"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("attendance_school_idx").on(table.school_id)]);

export const payments = pgTable("payments", {
  id: text("id").primaryKey(),
  student_id: text("student_id"),
  amount: numeric("amount"),
  type: text("type"),
  method: text("method"),
  date: text("date"),
  month: text("month"),
  status: text("status"),
  reference: text("reference"),
  note: text("note"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("payments_school_idx").on(table.school_id)]);

export const courseSessions = pgTable("course_sessions", {
  id: text("id").primaryKey(),
  class_id: text("class_id"),
  subject_id: text("subject_id"),
  teacher_id: text("teacher_id"),
  day_of_week: integer("day_of_week"),
  start_time: text("start_time"),
  end_time: text("end_time"),
  room: text("room"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("course_sessions_school_idx").on(table.school_id)]);

export const announcements = pgTable("announcements", {
  id: text("id").primaryKey(),
  title: text("title"),
  body: text("body"),
  audience: text("audience"),
  author_name: text("author_name"),
  priority: text("priority"),
  date: text("date"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("announcements_school_idx").on(table.school_id)]);

export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  sender_name: text("sender_name"),
  recipient_id: text("recipient_id"),
  recipient_type: text("recipient_type"),
  subject: text("subject"),
  body: text("body"),
  status: text("status"),
  date: text("date"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("messages_school_idx").on(table.school_id)]);

export const assignments = pgTable("assignments", {
  id: text("id").primaryKey(),
  title: text("title"),
  subject_id: text("subject_id"),
  class_id: text("class_id"),
  description: text("description"),
  due_date: text("due_date"),
  max_score: numeric("max_score"),
  status: text("status"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("assignments_school_idx").on(table.school_id)]);

export const events = pgTable("events", {
  id: text("id").primaryKey(),
  title: text("title"),
  type: text("type"),
  start_date: text("start_date"),
  end_date: text("end_date"),
  description: text("description"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("events_school_idx").on(table.school_id)]);

export const qrCodes = pgTable("qr_codes", {
  id: text("id").primaryKey(),
  type: text("type"),
  token: text("token"),
  title: text("title"),
  payload: text("payload"),
  linked_id: text("linked_id"),
  status: text("status").default("active"),
  school_year: text("school_year"),
  revoked_at: text("revoked_at"),
  expires_at: text("expires_at"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [
  index("qr_codes_school_idx").on(table.school_id),
  index("qr_codes_linked_status_idx").on(table.school_id, table.type, table.linked_id, table.status),
  uniqueIndex("qr_codes_token_uniq").on(table.token).where(sql`${table.token} IS NOT NULL`),
]);

export const digitalDocuments = pgTable("digital_documents", {
  id: text("id").primaryKey(),
  title: text("title"),
  type: text("type"),
  student_id: text("student_id"),
  class_id: text("class_id"),
  data: text("data"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("digital_documents_school_idx").on(table.school_id)]);

export const attendanceSessions = pgTable("attendance_sessions", {
  id: text("id").primaryKey(),
  class_id: text("class_id"),
  teacher_name: text("teacher_name"),
  date: text("date"),
  qr_token: text("qr_token"),
  status: text("status"),
  school_year: text("school_year"),
  closed_at: text("closed_at"),
  created_by: text("created_by"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [
  index("attendance_sessions_school_idx").on(table.school_id),
  uniqueIndex("attendance_sessions_qr_token_uniq").on(table.qr_token).where(sql`${table.qr_token} IS NOT NULL`),
]);

export const attendanceQrRecords = pgTable("attendance_qr_records", {
  id: text("id").primaryKey(),
  session_id: text("session_id"),
  student_id: text("student_id"),
  scanned_at: text("scanned_at"),
  status: text("status"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [
  index("attendance_qr_records_school_idx").on(table.school_id),
  uniqueIndex("attendance_qr_records_session_student_uniq")
    .on(table.session_id, table.student_id)
    .where(sql`${table.session_id} IS NOT NULL AND ${table.student_id} IS NOT NULL`),
]);

export const qrScanHistory = pgTable("qr_scan_history", {
  id: text("id").primaryKey(),
  token: text("token"),
  type: text("type"),
  result: text("result"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("qr_scan_history_school_idx").on(table.school_id)]);

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value"),
  updated_at: text("updated_at"),
});

export const appUsers = pgTable("app_users", {
  id: text("id").primaryKey(),
  login_id: text("login_id"),
  password_hash: text("password_hash"),
  full_name: text("full_name"),
  email: text("email"),
  role: text("role"), // SUPER_ADMIN | ADMIN | TEACHER | STUDENT | PARENT … (+ alias legacy)
  status: text("status"), // ACTIVE | DEMO | SUSPENDED | PENDING (+ alias legacy)
  school_id: text("school_id"), // rattachement établissement (ADMIN/TEACHER/STUDENT/PARENT) ; null pour SUPER_ADMIN
  must_change_password: boolean("must_change_password").default(false), // première connexion → changement obligatoire
  last_login_at: text("last_login_at"), // horodatage de la dernière connexion (audit / affichage)
  created_at: text("created_at"),
  updated_at: text("updated_at"),
}, (table) => [index("app_users_school_idx").on(table.school_id)]);

/**
 * Années académiques — entité de premier niveau, une seule ACTIVE à la fois par établissement.
 * Les données métier (classes, élèves, notes…) restent rattachées à leur année via `school_year`.
 */
export const academicYears = pgTable("academic_years", {
  id: text("id").primaryKey(),
  name: text("name").notNull(), // ex. « 2026–2027 »
  start_date: text("start_date"),
  end_date: text("end_date"),
  status: text("status").notNull(), // ACTIVE | ARCHIVED | DRAFT
  school_id: text("school_id"),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
  created_by: text("created_by"),
}, (table) => [index("academic_years_school_idx").on(table.school_id)]);

/** Journal d'audit — toute action sensible (RBAC, comptes, établissements, système). */
export const auditLogs = pgTable("audit_logs", {
  id: text("id").primaryKey(),
  actor_id: text("actor_id"),
  actor_role: text("actor_role"),
  action: text("action"),
  target_id: text("target_id"),
  school_id: text("school_id"),
  result: text("result"), // "success" | "denied" | "error"
  metadata: text("metadata"), // JSON sérialisé (jamais de secrets)
  created_at: text("created_at"),
}, (table) => [index("audit_logs_school_idx").on(table.school_id)]);

/**
 * Sessions sécurisées serveur — chaque session est persistante et RÉVOCABLE.
 * Le jeton HMAC remis au client ne contient que { sid, uid, env, iat, exp } :
 * aucune donnée sensible (jamais de mot de passe, hash, rôle privilégié persistant).
 * Le rôle/statut sont ALWAYS re-vérifiés en base à chaque requête (autorité serveur).
 */
export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // session_id opaque (UUID)
  user_id: text("user_id").notNull(),
  environment: text("environment").notNull(), // "demo" | "production"
  issued_at: text("issued_at").notNull(),
  expires_at: text("expires_at").notNull(),
  status: text("status").notNull(), // "active" | "revoked"
  revoked_reason: text("revoked_reason"),
  user_agent: text("user_agent"), // empreinte du client (détection de vol)
  created_at: text("created_at"),
});

/* ====================================================================== *
 *  MODULE 8 — PORTAIL PARENT
 *  Lien explicite élève ↔ compte parent (un parent peut suivre plusieurs enfants).
 * ====================================================================== */

export const parentStudentLinks = pgTable("parent_student_links", {
  id: text("id").primaryKey(),
  parent_user_id: text("parent_user_id").notNull(),
  student_id: text("student_id").notNull(),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("parent_student_links_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 10 — CENTRE DE NOTIFICATIONS
 ====================================================================== */

export const notificationCategories = [
  "SCOLARITE",
  "ABSENCE",
  "NOTE",
  "DEVOIR",
  "MESSAGE",
  "ADMINISTRATION",
  "SYSTEME",
  "ALERT",
] as const;

export const notifications = pgTable("notifications", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull(), // destinataire
  category: text("category").notNull(), // SCOLARITE | ABSENCE | NOTE | DEVOIR | MESSAGE | ADMINISTRATION | SYSTEME | ALERT
  title: text("title"),
  body: text("body"),
  priority: text("priority"), // low | normal | high
  read: boolean("read").default(false),
  action_url: text("action_url"), // navigation client quand cliqué
  related_id: text("related_id"), // entité liée
  related_type: text("related_type"), // "grade" | "attendance" | "assignment" | ...
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("notifications_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 4 — ASSISTANT ENSEIGNANT (chat IA avec historique)
 *  MODULE 6 — ASSISTANT ADMINISTRATIF
 *  MODULE 7 — ASSISTANT PARENT
 ====================================================================== */

export const aiConversations = pgTable("ai_conversations", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull(),
  role: text("role").notNull(), // TEACHER | ADMIN | PARENT | STUDENT
  assistant_type: text("assistant_type").notNull(), // "teacher" | "admin" | "parent"
  model: text("model"),
  provider: text("provider"), // "gemini" | "huggingface" | "local"
  title: text("title"),
  school_id: text("school_id"),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
}, (table) => [index("ai_conversations_school_idx").on(table.school_id)]);

export const aiConversationMessages = pgTable("ai_conversation_messages", {
  id: text("id").primaryKey(),
  conversation_id: text("conversation_id").notNull(),
  role: text("role").notNull(), // "user" | "assistant"
  content: text("content"),
  created_at: text("created_at"),
});

/* ====================================================================== *
 *  MODULE 3 — PLAN DE SOUTIEN IA
 ====================================================================== */

export const aiSupportPlans = pgTable("ai_support_plans", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull(),
  class_id: text("class_id"),
  title: text("title"),
  content: text("content"), // JSON { objectives, subjects, groups, exercises, recommendations, calendar, tracking }
  status: text("status"), // "draft" | "validated" | "archived"
  school_id: text("school_id"),
  created_at: text("created_at"),
  updated_at: text("created_at"),
}, (table) => [index("ai_support_plans_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 5 — GÉNÉRATION DE DOCUMENTS
 ====================================================================== */

export const aiDocuments = pgTable("ai_documents", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull(),
  title: text("title"),
  type: text("type").notNull(), // "rapport" | "fiche_pedagogique" | "bilan" | "bulletin" | "synthese" | "communication_parent" | "compte_rendu" | "rapport_classe"
  content: text("content"),
  format: text("format"), // "md" | "pdf" | "docx"
  related_student_id: text("related_student_id"),
  related_class_id: text("related_class_id"),
  conversation_id: text("conversation_id"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("ai_documents_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 11 — AUTOMATISATION
 ====================================================================== */

export const automationRules = pgTable("automation_rules", {
  id: text("id").primaryKey(),
  name: text("name"),
  description: text("description"),
  trigger: text("trigger"), // "grade_created" | "attendance_recorded" | "assignment_published" | "document_generated"
  condition: text("condition"), // JSON
  action: text("action"), // "notify_parent" | "notify_student" | "notify_teacher" | "notify_admin"
  target_role: text("target_role"),
  enabled: boolean("enabled").default(true),
  created_by: text("created_by"),
  school_id: text("school_id"),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
}, (table) => [index("automation_rules_school_idx").on(table.school_id)]);

export const automationLogs = pgTable("automation_logs", {
  id: text("id").primaryKey(),
  rule_id: text("rule_id"),
  event_type: text("event_type"),
  result: text("result"), // "success" | "error" | "skipped"
  details: text("details"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("automation_logs_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 12 — ANALYTICS
 *  (Utilise les tables existantes + table d'historique pour les snapshots)
 ====================================================================== */

export const analyticsSnapshots = pgTable("analytics_snapshots", {
  id: text("id").primaryKey(),
  metric: text("metric"), // "average_grade" | "attendance_rate" | "revenue" | "enrollment" | ...
  period: text("period"), // "daily" | "weekly" | "monthly" | "term" | "year"
  value: numeric("value"),
  metadata: text("metadata"), // JSON : classe, matière, établissement
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("analytics_snapshots_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 14 — SYSTÈME D'AMBASSADEURS
 (structure extensible — prête pour l'ajout futur de récompenses)
 ====================================================================== */

export const ambassadors = pgTable("ambassadors", {
  id: text("id").primaryKey(),
  user_id: text("user_id"),
  establishment_id: text("establishment_id"),
  level: text("level"), // "bronze" | "silver" | "gold" | "platinum"
  status: text("status"), // "active" | "inactive" | "suspended"
  activation_date: text("activation_date"),
  stats: text("stats"), // JSON : { usage_count, features_used, ... }
  created_at: text("created_at"),
  updated_at: text("updated_at"),
});

/* ====================================================================== *
 *  MODULE 15 — ÉTABLISSEMENTS PARTENAIRES
 ====================================================================== */

export const partners = pgTable("partners", {
  id: text("id").primaryKey(),
  establishment_id: text("establishment_id"),
  status: text("status"), // "pending" | "active" | "suspended" | "refused"
  integration_date: text("integration_date"),
  public_info: text("public_info"), // JSON : { description, logo_url, website, ... }
  stats: text("stats"), // JSON
  consent_given: boolean("consent_given").default(false),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
});

/* ====================================================================== *
 *  MODULE 16 — PROGRAMME PILOTE
 ====================================================================== */

export const pilotPrograms = pgTable("pilot_programs", {
  id: text("id").primaryKey(),
  establishment_id: text("establishment_id"),
  status: text("status"), // "pilot" | "active" | "suspended" | "archived"
  start_date: text("start_date"),
  end_date: text("end_date"),
  config: text("config"), // JSON : modules activés, features, ...
  created_at: text("created_at"),
  updated_at: text("updated_at"),
});

/* ====================================================================== *
 *  MODULE 19 — SÉCURITÉ IA
 *  Journal des accès IA (audit trail des requêtes IA avec contrôle permissions)
 ====================================================================== */

export const aiAccessLogs = pgTable("ai_access_logs", {
  id: text("id").primaryKey(),
  user_id: text("user_id").notNull(),
  role: text("role").notNull(),
  school_id: text("school_id"),
  resource: text("resource"), // "grades" | "attendance" | "students" | "analysis" | "chat" | "documents"
  action: text("action"), // "analyze_class" | "chat" | "generate_document" | "generate_plan"
  permission: text("permission"), // permission vérifiée
  granted: boolean("granted").default(true),
  created_at: text("created_at"),
}, (table) => [index("ai_access_logs_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE 19 — QUOTAS IA PERSISTANTS (AIQuotaManager)
 *  Compteurs atomiques par période (minute / jour) — multi-tenant, DEMO/OFFICIEL safe.
 *  Clé logique unique : environment + school_id + user_id + role + period_type + period_key.
 *  SUPER_ADMIN peut avoir school_id = null.
 * ====================================================================== */

export const aiUsageCounters = pgTable("ai_usage_counters", {
  id: text("id").primaryKey(),
  environment: text("environment").notNull(), // "demo" | "production"
  school_id: text("school_id"), // null pour SUPER_ADMIN
  user_id: text("user_id").notNull(),
  role: text("role").notNull(), // SUPER_ADMIN | ADMIN | TEACHER | STUDENT | PARENT
  period_type: text("period_type").notNull(), // "minute" | "day"
  period_key: text("period_key").notNull(), // minute normalisée | YYYY-MM-DD
  count: integer("count").notNull().default(0),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
}, (table) => [
  // Clé logique unique : environment + school_id + user_id + role + period_type + period_key
  uniqueIndex("ai_usage_counters_key_idx").on(
    table.environment,
    table.school_id,
    table.user_id,
    table.role,
    table.period_type,
    table.period_key,
  ),
]);

/** Historique détaillé des appels IA (additif) — tokens NULL si indisponibles. */
export const aiUsageLogs = pgTable("ai_usage_logs", {
  id: text("id").primaryKey(),
  environment: text("environment").notNull(), // "demo" | "production"
  school_id: text("school_id"), // null pour SUPER_ADMIN
  user_id: text("user_id").notNull(),
  role: text("role").notNull(),
  provider: text("provider"), // "gemini" | "openrouter" | "huggingface" | "local"
  model: text("model"),
  task_type: text("task_type"), // "quick" | "standard" | "analysis" | "vision" | "json" | "audio"
  capability: text("capability"), // "chat" | "ocr" | "transcribe"
  input_tokens: integer("input_tokens"),
  output_tokens: integer("output_tokens"),
  total_tokens: integer("total_tokens"),
  status: text("status"), // "success" | "error" | "quota_exceeded"
  created_at: text("created_at"),
}, (table) => [
  index("ai_usage_logs_user_idx").on(table.environment, table.school_id, table.user_id, table.created_at),
  index("ai_usage_logs_school_idx").on(table.environment, table.school_id, table.created_at),
]);
/* ---------------------- EduGabon Knowledge ----------------------------- */

/** Ressources de la bibliothèque (établissement + références). Propriétés camelCase. */
export const knowledgeResources = pgTable(
  "knowledge_resources",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    authors: text("authors"),
    isbn: text("isbn"),
    publisher: text("publisher"),
    publicationYear: integer("publication_year"),
    edition: text("edition"),
    subject: text("subject"),
    level: text("level"),
    classLevel: text("class_level"),
    language: text("language"),
    country: text("country"),
    educationSystem: text("education_system"),
    curriculum: text("curriculum"),
    description: text("description"),
    coverUrl: text("cover_url"),
    resourceType: text("resource_type"),
    sourceType: text("source_type"),
    sourceName: text("source_name"),
    sourceUrl: text("source_url"),
    externalId: text("external_id"),
    accessMode: text("access_mode"),
    rightsStatus: text("rights_status"),
    license: text("license"),
    fileUrl: text("file_url"),
    scope: text("scope"),
    schoolId: text("school_id"),
    createdBy: text("created_by"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
    lastVerifiedAt: text("last_verified_at"),
    status: text("status"),
  },
  (table) => [
    index("knowledge_resources_school_idx").on(table.schoolId),
    index("knowledge_resources_subject_idx").on(table.subject),
    index("knowledge_resources_level_idx").on(table.level),
    index("knowledge_resources_rights_idx").on(table.rightsStatus),
    index("knowledge_resources_access_idx").on(table.accessMode),
    index("knowledge_resources_status_idx").on(table.status),
  ],
);

/** Historique de consultation Knowledge (ouverure, lecture, téléchargement, source externe). */
export const knowledgeHistory = pgTable(
  "knowledge_history",
  {
    id: text("id").primaryKey(),
    user_id: text("user_id").notNull(),
    resource_id: text("resource_id").notNull(),
    school_id: text("school_id"),
    action: text("action"),
    created_at: text("created_at"),
  },
  (table) => [index("knowledge_history_user_idx").on(table.user_id, table.created_at)],
);
/* ====================================================================== *
 *  SÉCURITÉ — RATE LIMITING / ANTI-BRUTE-FORCE (persistant, serverless-safe).
 *  Comme les fonctions serverless Vercel sont sans état, les compteurs ne
 *  peuvent PAS vivre en mémoire : ils sont stockés en base PostgreSQL (la
 *  couche persistante déjà en place), ce qui garantit un comptage global
 *  cohérent même en scale-out. Deux tables complémentaires :
 *
 *    • rate_limit_buckets — compteurs fenêtrés génériques (clé = bucket).
 *      Utilisés pour : tentatives de login / email, tentatives / IP,
 *      limites par endpoint sensible (settings, ai/chat, audit, ...).
 *    • account_lock — verrouillage PROGRESSIF (exponential backoff) d'un
 *      compte après échecs répétés (clé = login normalisé).
 *
 *  Aucune donnée sensible n'y est stockée (jamais de mot de passe ni hash).
 * ====================================================================== */

export const rateLimitBuckets = pgTable("rate_limit_buckets", {
  key: text("key").primaryKey(), // ex. "login-email:production:user@example.com"
  count: integer("count").notNull().default(0),
  window_started_at: text("window_started_at").notNull(),
  updated_at: text("updated_at").notNull(),
});

export const accountLocks = pgTable("account_lock", {
  key: text("key").primaryKey(), // ex. "lock:production:user@example.com"
  attempts: integer("attempts").notNull().default(0),
  locked_until: text("locked_until").notNull(),
  updated_at: text("updated_at").notNull(),
});

/* ====================================================================== *
 *  MODULE — CENTRE DE DOCUMENTS ADMINISTRATIFS (modèles de référence)
 *  Un établissement téléverse un bulletin, une convocation, une exclusion
 *  ou une carte d'élève : le fichier sert de RÉFÉRENCE pour produire les
 *  documents de l'école (et les modèles des autres établissements).
 * ====================================================================== */

export const documentTemplateKinds = [
  "BULLETIN",
  "CONVOCATION",
  "EXCLUSION",
  "CARTE_ELEVE",
  "AUTRE",
] as const;

export const documentTemplates = pgTable("document_templates", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(), // BULLETIN | CONVOCATION | EXCLUSION | CARTE_ELEVE | AUTRE
  category_id: text("category_id"), // catégorie personnalisée de l'établissement
  name: text("name").notNull(),
  description: text("description"),
  version: integer("version").default(1),
  archived: boolean("archived").default(false),
  confidential: boolean("confidential").default(false),
  file_name: text("file_name"),
  file_type: text("file_type"),
  file_data: text("file_data"), // contenu base64 (piece jointe de reference)
  content: text("content"), // texte de reference si pas de fichier
  is_default: boolean("is_default").default(false),
  school_id: text("school_id"),
  created_by: text("created_by"),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
}, (table) => [index("document_templates_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE — CATÉGORIES DOCUMENTAIRES PERSONNALISÉES + VERSIONNAGE
 * ====================================================================== */

export const documentCategories = pgTable("document_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code"),
  description: text("description"),
  school_id: text("school_id"),
  created_at: text("created_at"),
}, (table) => [index("document_categories_school_idx").on(table.school_id)]);

export const documentTemplateVersions = pgTable("document_template_versions", {
  id: text("id").primaryKey(),
  template_id: text("template_id").notNull(),
  version: integer("version").notNull(),
  name: text("name"),
  description: text("description"),
  file_name: text("file_name"),
  file_type: text("file_type"),
  file_data: text("file_data"),
  content: text("content"),
  note: text("note"),
  created_by: text("created_by"),
  created_at: text("created_at"),
});

/* ====================================================================== *
 *  MODULE — HISTORIQUE DES PROMOTIONS SCOLAIRES
 *  Une ligne par élève et par décision : admis, redoublant, transféré,
 *  sorti. L'annulation contrôlée horodate sans effacer la trace.
 * ====================================================================== */

export const PROMOTION_STATUSES = ["ADMIS", "REDOUBLANT", "TRANSFERE", "SORTI", "ANNULE"] as const;

export const studentPromotions = pgTable("student_promotions", {
  id: text("id").primaryKey(),
  student_id: text("student_id").notNull(),
  from_class_id: text("from_class_id"),
  to_class_id: text("to_class_id"),
  status: text("status").notNull(), // ADMIS | REDOUBLANT | TRANSFERE | SORTI | ANNULE
  school_year: text("school_year"),
  previous_school_year: text("previous_school_year"),
  note: text("note"),
  batch_id: text("batch_id"), // lot de promotion (aperçu → validation → annulation)
  school_id: text("school_id"),
  created_by: text("created_by"),
  created_at: text("created_at"),
  undone_at: text("undone_at"),
}, (table) => [index("student_promotions_school_idx").on(table.school_id)]);

/* ====================================================================== *
 *  MODULE — ACCUSÉS DE RÉCEPTION / LECTURE (par destinataire)
 *  Chaque destinataire possède SON propre état de lecture.
 * ====================================================================== */

export const communicationReceipts = pgTable("communication_receipts", {
  id: text("id").primaryKey(),
  message_id: text("message_id").notNull(),
  user_id: text("user_id").notNull(),
  school_id: text("school_id"),
  delivered_at: text("delivered_at"),
  read_at: text("read_at"),
}, (table) => [
  index("communication_receipts_school_idx").on(table.school_id),
  uniqueIndex("receipts_unique").on(table.message_id, table.user_id),
]);
