import { sql, eq, inArray, and, or, isNull, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  OWNER_COLUMNS,
  SHARED_GLOBAL_READ_TABLES,
  requiredPermission,
  tenantColumnFor,
} from "./data-policy";
import { ROLES, roleRank } from "./rbac";
import {
  provinces,
  establishments,
  profiles,
  userRoles,
  classes,
  subjects,
  teachers,
  students,
  appUsers,
  grades,
  attendance,
  payments,
  courseSessions,
  announcements,
  messages,
  assignments,
  events,
  qrCodes,
  digitalDocuments,
  attendanceSessions,
  attendanceQrRecords,
  qrScanHistory,
    parentStudentLinks,
  teacherEstablishmentAssignments,
  teacherClassAssignments,
  notifications,
  aiConversations,
  aiConversationMessages,
  aiSupportPlans,
  aiDocuments,
  automationRules,
  automationLogs,
  analyticsSnapshots,
  ambassadors,
  partners,
  pilotPrograms,
  aiAccessLogs,
} from "@/db/schema";

/**
 * Couche d'accès aux données — API générique de type « table »
 * (liste / création / édition / suppression) au-dessus de Drizzle + PostgreSQL.
 */

export type TableName = keyof typeof REGISTRY;

export const TABLES: Record<string, string[]> = {
  provinces: ["id", "name", "code", "capital", "created_at"],
  establishments: ["id", "name", "code", "province_id", "city", "address", "phone", "email", "type", "director_name", "school_year", "status", "created_at"],
  profiles: ["id", "full_name", "email", "phone", "establishment_id"],
  user_roles: ["id", "user_id", "role", "school_id", "created_at"],
  classes: ["id", "name", "level", "school_year", "capacity", "room", "main_teacher_id", "school_id", "created_at"],
  subjects: ["id", "name", "code", "coefficient", "level", "color", "school_id", "created_at"],
  teachers: ["id", "first_name", "last_name", "gender", "email", "phone", "user_id", "subject_names", "hire_date", "status", "school_id", "created_at"],
  students: ["id", "first_name", "last_name", "gender", "birth_date", "matricule", "class_id", "user_id", "parent_name", "parent_phone", "parent_email", "address", "school_year", "status", "school_id", "created_at"],
  grades: ["id", "student_id", "subject_id", "class_id", "type", "value", "max_value", "term", "school_year", "date", "appreciation", "school_id", "created_at"],
  attendance: ["id", "student_id", "class_id", "date", "status", "reason", "school_id", "created_at"],
  payments: ["id", "student_id", "amount", "type", "method", "date", "month", "status", "reference", "note", "school_id", "created_at"],
  course_sessions: ["id", "class_id", "subject_id", "teacher_id", "day_of_week", "start_time", "end_time", "room", "school_id", "created_at"],
  announcements: ["id", "title", "body", "audience", "author_name", "priority", "date", "school_id", "created_at"],
  messages: ["id", "sender_name", "recipient_id", "recipient_type", "subject", "body", "status", "date", "school_id", "created_at"],
  assignments: ["id", "title", "subject_id", "class_id", "description", "due_date", "max_score", "status", "school_id", "created_at"],
  events: ["id", "title", "type", "start_date", "end_date", "description", "school_id", "created_at"],
  qr_codes: ["id", "type", "token", "title", "payload", "linked_id", "status", "school_year", "revoked_at", "expires_at", "school_id", "created_at"],
  digital_documents: ["id", "title", "type", "student_id", "class_id", "data", "school_id", "created_at"],
  attendance_sessions: ["id", "class_id", "teacher_name", "date", "qr_token", "status", "school_year", "closed_at", "created_by", "school_id", "created_at"],
  attendance_qr_records: ["id", "session_id", "student_id", "scanned_at", "status", "school_id", "created_at"],
  qr_scan_history: ["id", "token", "type", "result", "school_id", "created_at"],
  parent_student_links: ["id", "parent_user_id", "student_id", "school_id", "created_at"],
  teacher_establishment_assignments: ["id", "teacher_id", "establishment_id", "status", "created_at"],
  teacher_class_assignments: ["id", "teacher_id", "class_id", "subject_id", "school_year", "status", "school_id", "created_at"],
  notifications: ["id", "user_id", "category", "title", "body", "priority", "read", "action_url", "related_id", "related_type", "school_id", "created_at"],
  ai_conversations: ["id", "user_id", "role", "assistant_type", "model", "provider", "title", "school_id", "created_at", "updated_at"],
  ai_conversation_messages: ["id", "conversation_id", "role", "content", "created_at"],
  ai_support_plans: ["id", "user_id", "class_id", "title", "content", "status", "school_id", "created_at", "updated_at"],
  ai_documents: ["id", "user_id", "title", "type", "content", "format", "related_student_id", "related_class_id", "conversation_id", "school_id", "created_at"],
  automation_rules: ["id", "name", "description", "trigger", "condition", "action", "target_role", "enabled", "created_by", "school_id", "created_at", "updated_at"],
  automation_logs: ["id", "rule_id", "event_type", "result", "details", "school_id", "created_at"],
  analytics_snapshots: ["id", "metric", "period", "value", "metadata", "school_id", "created_at"],
  ambassadors: ["id", "user_id", "establishment_id", "level", "status", "activation_date", "stats", "created_at", "updated_at"],
  partners: ["id", "establishment_id", "status", "integration_date", "public_info", "stats", "consent_given", "created_at", "updated_at"],
  pilot_programs: ["id", "establishment_id", "status", "start_date", "end_date", "config", "created_at", "updated_at"],
  ai_access_logs: ["id", "user_id", "role", "school_id", "resource", "action", "permission", "granted", "created_at"],
};

const NUMERIC: Record<string, string[]> = {
  classes: ["capacity"],
  subjects: ["coefficient"],
  grades: ["value", "max_value"],
  payments: ["amount"],
  course_sessions: ["day_of_week"],
  assignments: ["max_score"],
  analytics_snapshots: ["value"],
};

const ARRAY: Record<string, string[]> = {
  teachers: ["subject_names"],
};

const REGISTRY = {
  provinces,
  establishments,
  profiles,
  user_roles: userRoles,
  classes,
  subjects,
  teachers,
  students,
  appUsers,
  grades,
  attendance,
  payments,
  course_sessions: courseSessions,
  announcements,
  messages,
  assignments,
  events,
  qr_codes: qrCodes,
  digital_documents: digitalDocuments,
  attendance_sessions: attendanceSessions,
  attendance_qr_records: attendanceQrRecords,
  qr_scan_history: qrScanHistory,
    parent_student_links: parentStudentLinks,
  teacher_establishment_assignments: teacherEstablishmentAssignments,
  teacher_class_assignments: teacherClassAssignments,
  notifications,
  ai_conversations: aiConversations,
  ai_conversation_messages: aiConversationMessages,
  ai_support_plans: aiSupportPlans,
  ai_documents: aiDocuments,
  automation_rules: automationRules,
  automation_logs: automationLogs,
  analytics_snapshots: analyticsSnapshots,
  ambassadors,
  partners,
  pilot_programs: pilotPrograms,
  ai_access_logs: aiAccessLogs,
};

export function isTableName(value: string): value is TableName {
  return Object.prototype.hasOwnProperty.call(TABLES, value);
}

export function assertTable(value: string): TableName {
  if (!isTableName(value)) throw new Error(`Table inconnue : ${value}`);
  return value;
}

export function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function cleanValues(table: string, values: Record<string, unknown> | null | undefined) {
  const allowed = new Set(TABLES[table]);
  const numCols = NUMERIC[table] ?? [];
  const arrCols = ARRAY[table] ?? [];
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(values ?? {})) {
    if (!allowed.has(key)) continue;
    let v = values![key];
    if (v === "") v = null;
    if (arrCols.includes(key)) {
      if (v == null) v = null;
      else if (Array.isArray(v)) v = (v as unknown[]).map(String);
      else v = String(v).split(",").map((s) => s.trim()).filter(Boolean);
    } else if (numCols.includes(key) && v !== null && v !== undefined) {
      v = Number(v);
      if (Number.isNaN(v as number)) v = null;
    }
    out[key] = v;
  }
  // L'identifiant et la date de création sont gérés côté serveur.
  delete out.id;
  delete out.created_at;
  return out;
}

function coerceOnRead(table: string, rows: Record<string, unknown>[]) {
  const numCols = NUMERIC[table] ?? [];
  if (!numCols.length) return rows;
  return rows.map((row) => {
    const out = { ...row };
    for (const c of numCols) {
      if (out[c] !== null && out[c] !== undefined) out[c] = Number(out[c]);
    }
    return out;
  });
}

type Options = {
  order?: string;
  ascending?: boolean;
  limit?: number;
  offset?: number;
  /** Filtre SQL multi-établissements optionnel (défense en profondeur). */
  schoolId?: string | null;
  includeGlobal?: boolean;
  /** Filtre SQL de périmètre par rôle appliqué AVANT ORDER/LIMIT/OFFSET (ANO-01). */
  extraWhere?: SQL;
};

export async function listRows(table: TableName, options: Options = {}) {
  const { order = "created_at", ascending = false, limit = 2000, offset = 0, schoolId, includeGlobal = false, extraWhere } = options;
  const t = REGISTRY[table];
  const allowed = TABLES[table];
  const orderCol = allowed.includes(order) ? order : "created_at";
  const dir = ascending ? "ASC" : "DESC";
  const nulls = ascending ? "FIRST" : "LAST";
  // F-22 : plafond dur interne (l'API est en plus bornée à MAX_LIST_LIMIT).
  const safeLimit = Math.min(Math.max(Number.isFinite(Number(limit)) ? Math.trunc(Number(limit)) : 2000, 1), LIST_HARD_CAP);
  const safeOffset = Math.max(Number.isFinite(Number(offset)) ? Math.trunc(Number(offset)) : 0, 0);
  const tenantCol = tenantColumnFor(table);
  const schoolWhere =
    schoolId && tenantCol
      ? includeGlobal && tenantCol === "school_id"
        ? sql`(${sql.raw(`"${tenantCol}"`)} = ${schoolId} OR ${sql.raw(`"${tenantCol}"`)} IS NULL)`
        : sql`${sql.raw(`"${tenantCol}"`)} = ${schoolId}`
      : undefined;
  const whereClause = schoolWhere && extraWhere ? and(schoolWhere, extraWhere) : (schoolWhere ?? extraWhere);
  // Tri stable avec départage déterministe sur `id` pour garantir une pagination reproductible.
  const orderExpr =
    orderCol !== "id" && allowed.includes("id")
      ? sql.raw(`"${orderCol}" ${dir} NULLS ${nulls}, "id" ASC`)
      : sql.raw(`"${orderCol}" ${dir} NULLS ${nulls}`);
  const query = db.select().from(t as never);
  const rows = (await (whereClause ? query.where(whereClause) : query)
    .orderBy(orderExpr)
    .limit(safeLimit)
    .offset(safeOffset)) as unknown as Record<string, unknown>[];
  return coerceOnRead(table, rows);
}

/**
 * ANO-01 — Construit le filtre SQL strict d'accès par rôle (SUPER_ADMIN, ADMIN,
 * TEACHER, PARENT, STUDENT) afin que PostgreSQL filtre les lignes AVANT le LIMIT/OFFSET.
 * Retourne `{ empty: true }` lorsqu'aucune ligne n'est autorisée (deny by default).
 * `scopeRowsForActor` reste appliqué en défense en profondeur après la requête.
 */
export async function buildActorSqlFilter(
  table: TableName,
  actor: { role: string; userId: string; schoolId?: string | null } | null,
  requestedSchoolId?: string | null,
): Promise<{ empty: true } | { empty: false; where?: SQL }> {
  if (!actor) return { empty: true };

  const tenantCol = tenantColumnFor(table);
  const colEqOrGlobal = (col: string, schoolIds: string[], allowGlobal: boolean): SQL | undefined => {
    const uniq = [...new Set(schoolIds.filter(Boolean))];
    if (!uniq.length) {
      return allowGlobal ? sql`${sql.raw(`"${col}"`)} IS NULL` : undefined;
    }
    const listExpr = sql.join(uniq.map((s) => sql`${s}`), sql`, `);
    return allowGlobal
      ? sql`(${sql.raw(`"${col}"`)} IN (${listExpr}) OR ${sql.raw(`"${col}"`)} IS NULL)`
      : sql`${sql.raw(`"${col}"`)} IN (${listExpr})`;
  };
  const inStrings = (col: string, values: string[]): SQL => {
    const listExpr = sql.join(values.map((v) => sql`${v}`), sql`, `);
    return sql`${sql.raw(`"${col}"`)} IN (${listExpr})`;
  };

  // 1) SUPER_ADMIN : accès global (filtre optionnel ?school_id=... si fourni).
  if (actor.role === ROLES.SUPER_ADMIN) {
    if (requestedSchoolId && tenantCol) {
      return { empty: false, where: sql`${sql.raw(`"${tenantCol}"`)} = ${requestedSchoolId}` };
    }
    return { empty: false };
  }

  // 2) ADMIN : isolation stricte sur son school_id (+ référentiels globaux partagés).
  if (roleRank(actor.role) >= roleRank(ROLES.ADMIN)) {
    if (!actor.schoolId) return { empty: true };
    if (table === "ai_conversation_messages") {
      const owned = (await db
        .select({ id: aiConversations.id })
        .from(aiConversations as never)
        .where(eq(aiConversations.school_id, actor.schoolId))) as unknown as { id: string }[];
      if (!owned.length) return { empty: true };
      return { empty: false, where: inStrings("conversation_id", owned.map((c) => String(c.id))) };
    }
    if (!tenantCol) return { empty: false };
    const allowGlobal = tenantCol === "school_id" && SHARED_GLOBAL_READ_TABLES.has(table);
    return { empty: false, where: colEqOrGlobal(tenantCol, [actor.schoolId], allowGlobal) };
  }

  // 3) Tables owner-scoped (prioritaire pour TEACHER / PARENT / STUDENT).
  const ownerCol = OWNER_COLUMNS[table];
  if (ownerCol) {
    if (ownerCol === "conversation_id") {
      const owned = (await db
        .select({ id: aiConversations.id })
        .from(aiConversations as never)
        .where(eq(aiConversations.user_id, actor.userId))) as unknown as { id: string }[];
      if (!owned.length) return { empty: true };
      return { empty: false, where: inStrings("conversation_id", owned.map((c) => String(c.id))) };
    }
    if (table === "messages") {
      const aliases = [...(await resolveRecipientAliasesForActor(actor))];
      const parts: SQL[] = [];
      if (aliases.length) parts.push(inStrings("recipient_id", aliases));
      if (actor.role === ROLES.TEACHER) {
        const u = (await db
          .select({ full_name: appUsers.full_name })
          .from(appUsers as never)
          .where(eq(appUsers.id, actor.userId))
          .limit(1)) as unknown as { full_name: string | null }[];
        const teacherName = String(u[0]?.full_name ?? "").trim();
        if (teacherName) {
          parts.push(
            actor.schoolId
              ? (and(
                  sql`"sender_name" = ${teacherName}`,
                  sql`("school_id" = ${actor.schoolId} OR "school_id" IS NULL)`,
                ) as SQL)
              : sql`"sender_name" = ${teacherName}`,
          );
        }
      }
      if (!parts.length) return { empty: true };
      return { empty: false, where: parts.length === 1 ? parts[0] : (or(...parts) as SQL) };
    }
    if (table === "parent_student_links" && actor.role === ROLES.TEACHER) {
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope || !scope.studentIds.size) return { empty: true };
      return { empty: false, where: inStrings("student_id", [...scope.studentIds]) };
    }
    return { empty: false, where: sql`${sql.raw(`"${ownerCol}"`)} = ${actor.userId}` };
  }

  const publicRead = requiredPermission(table, "read") === null;

  // 4) TEACHER : strictement borné à ses établissements et classes affectées.
  if (actor.role === ROLES.TEACHER) {
    if (table === "payments") return { empty: true };
    if (table === "provinces") return { empty: false };
    const scope = await getTeacherScope(actor.userId, actor.schoolId);
    if (!scope) return { empty: true };
    const estIds = [...scope.establishmentIds];
    const classIds = [...scope.classIds];
    const stuIds = [...scope.studentIds];
    const schoolCond = (allowGlobal = false): SQL | undefined => {
      if (!tenantCol) return undefined;
      return colEqOrGlobal(tenantCol, estIds, allowGlobal);
    };
    const combine = (cond: SQL | undefined, allowGlobal = false): { empty: true } | { empty: false; where?: SQL } => {
      const sc = schoolCond(allowGlobal);
      if (tenantCol && !estIds.length && !allowGlobal) return { empty: true };
      if (cond && sc) return { empty: false, where: and(cond, sc) };
      return { empty: false, where: cond ?? sc };
    };

    if (table === "establishments") {
      return estIds.length ? { empty: false, where: inStrings("id", estIds) } : { empty: true };
    }
    if (table === "teachers") {
      return { empty: false, where: sql`"user_id" = ${actor.userId}` };
    }
    if (table === "teacher_establishment_assignments" || table === "teacher_class_assignments") {
      return { empty: false, where: sql`"teacher_id" = ${scope.teacherId}` };
    }
    if (table === "classes") {
      return classIds.length ? combine(inStrings("id", classIds)) : { empty: true };
    }
    if (table === "students") {
      return classIds.length ? combine(inStrings("class_id", classIds)) : { empty: true };
    }
    if (table === "grades" || table === "attendance" || table === "digital_documents") {
      const parts: SQL[] = [];
      if (classIds.length) parts.push(inStrings("class_id", classIds));
      if (stuIds.length) parts.push(inStrings("student_id", stuIds));
      return parts.length ? combine(parts.length === 1 ? parts[0] : (or(...parts) as SQL)) : { empty: true };
    }
    if (table === "assignments" || table === "attendance_sessions") {
      return classIds.length ? combine(inStrings("class_id", classIds)) : { empty: true };
    }
    if (table === "course_sessions") {
      const parts: SQL[] = [sql`"teacher_id" = ${scope.teacherId}`];
      if (classIds.length) parts.push(inStrings("class_id", classIds));
      return combine(or(...parts) as SQL);
    }
    if (table === "attendance_qr_records") {
      const ownSessions = classIds.length
        ? ((await db
            .select({ id: attendanceSessions.id })
            .from(attendanceSessions as never)
            .where(inArray(attendanceSessions.class_id, classIds))) as unknown as { id: string }[])
        : [];
      const sessIds = ownSessions.map((s) => String(s.id));
      const parts: SQL[] = [];
      if (sessIds.length) parts.push(inStrings("session_id", sessIds));
      if (stuIds.length) parts.push(inStrings("student_id", stuIds));
      return parts.length ? combine(parts.length === 1 ? parts[0] : (or(...parts) as SQL)) : { empty: true };
    }
    if (table === "subjects" || table === "announcements" || table === "events") {
      return combine(undefined, true);
    }
    if (table === "qr_codes" || table === "qr_scan_history") {
      return combine(undefined, false);
    }
    return { empty: true };
  }

  // 5) PARENT : strictement ses enfants liés (multi-écoles autorisé).
  if (actor.role === ROLES.PARENT) {
    if (table === "provinces") return { empty: false };
    const links = (await db
      .select({ student_id: parentStudentLinks.student_id })
      .from(parentStudentLinks as never)
      .where(eq(parentStudentLinks.parent_user_id, actor.userId))) as unknown as { student_id: string }[];
    const ids = [...new Set(links.map((l) => String(l.student_id)).filter(Boolean))];
    const kids = ids.length
      ? ((await db
          .select({ id: students.id, class_id: students.class_id, school_id: students.school_id })
          .from(students as never)
          .where(inArray(students.id, ids))) as unknown as { id: string; class_id: string | null; school_id: string | null }[])
      : [];
    const kidClassIds = [...new Set(kids.map((k) => k.class_id).filter(Boolean).map(String))];
    const kidSchoolIds = [...new Set(kids.map((k) => k.school_id).filter(Boolean).map(String))];
    if (actor.schoolId && !kidSchoolIds.includes(String(actor.schoolId))) kidSchoolIds.push(String(actor.schoolId));

    if (table === "students") return ids.length ? { empty: false, where: inStrings("id", ids) } : { empty: true };
    if (["grades", "attendance", "payments", "digital_documents", "attendance_qr_records"].includes(table)) {
      return ids.length ? { empty: false, where: inStrings("student_id", ids) } : { empty: true };
    }
    if (table === "establishments") {
      return kidSchoolIds.length ? { empty: false, where: inStrings("id", kidSchoolIds) } : { empty: true };
    }
    if (table === "classes") {
      return kidClassIds.length ? { empty: false, where: inStrings("id", kidClassIds) } : { empty: true };
    }
    if (table === "assignments" || table === "course_sessions" || table === "attendance_sessions") {
      return kidClassIds.length ? { empty: false, where: inStrings("class_id", kidClassIds) } : { empty: true };
    }
    if (table === "subjects" || table === "announcements" || table === "events") {
      return { empty: false, where: colEqOrGlobal("school_id", kidSchoolIds, true) };
    }
    if (!publicRead || !actor.schoolId) return { empty: true };
    if (!tenantCol) return { empty: false };
    return { empty: false, where: colEqOrGlobal(tenantCol, [actor.schoolId], SHARED_GLOBAL_READ_TABLES.has(table)) };
  }

  // 6) STUDENT : strictement sa fiche, ses données et sa classe dans son établissement.
  if (actor.role === ROLES.STUDENT) {
    if (table === "provinces") return { empty: false };
    const meRows = (await db
      .select({ id: students.id, class_id: students.class_id, school_id: students.school_id })
      .from(students as never)
      .where(eq(students.user_id, actor.userId))
      .limit(1)) as unknown as { id: string; class_id: string | null; school_id: string | null }[];
    const me = meRows[0];
    const mySchoolId = me?.school_id ?? actor.schoolId ?? null;

    if (table === "students") return { empty: false, where: sql`"user_id" = ${actor.userId}` };
    if (["grades", "attendance", "payments", "digital_documents", "attendance_qr_records"].includes(table)) {
      return me ? { empty: false, where: sql`"student_id" = ${me.id}` } : { empty: true };
    }
    if (table === "establishments") {
      return mySchoolId ? { empty: false, where: sql`"id" = ${mySchoolId}` } : { empty: true };
    }
    if (table === "classes") {
      return me?.class_id ? { empty: false, where: sql`"id" = ${me.class_id}` } : { empty: true };
    }
    if (table === "assignments" || table === "course_sessions" || table === "attendance_sessions") {
      return me?.class_id ? { empty: false, where: sql`"class_id" = ${me.class_id}` } : { empty: true };
    }
    if (table === "subjects" || table === "announcements" || table === "events") {
      return { empty: false, where: colEqOrGlobal("school_id", mySchoolId ? [mySchoolId] : [], true) };
    }
    if (!publicRead || !mySchoolId) return { empty: true };
    if (!tenantCol) return { empty: false };
    return { empty: false, where: colEqOrGlobal(tenantCol, [mySchoolId], SHARED_GLOBAL_READ_TABLES.has(table)) };
  }

  return { empty: true };
}

/**
 * F-22 (pentest #2) — Plafond dur de lecture, appliqué au niveau du moteur de
 * données (en complément du plafond d'API). Aucun appelant, même interne, ne
 * peut demander l'extraction illimitée d'une table.
 */
const LIST_HARD_CAP = 5000;

/**
 * Résout tous les identifiants de destinataire appartenant à un acteur.
 * - Toujours son `app_users.id`.
 * - STUDENT : ajoute sa fiche `students.id` (car `messages.recipient_id` stocke
 *   `students.id` pour les envois vers un élève).
 * - TEACHER : ajoute sa fiche `teachers.id` (idem pour les enseignants).
 * - PARENT  : strictement son `app_users.id` (jamais celui d'une autre famille).
 */
export async function resolveRecipientAliasesForActor(actor: {
  role: string;
  userId: string;
}): Promise<Set<string>> {
  const aliases = new Set<string>([String(actor.userId)]);
  if (actor.role === ROLES.STUDENT) {
    const me = (await db
      .select({ id: students.id })
      .from(students as never)
      .where(eq(students.user_id, actor.userId))
      .limit(1)) as unknown as { id: string }[];
    if (me.length && me[0].id) aliases.add(String(me[0].id));
  } else if (actor.role === ROLES.TEACHER) {
    const prof = (await db
      .select({ id: teachers.id })
      .from(teachers as never)
      .where(eq(teachers.user_id, actor.userId))
      .limit(1)) as unknown as { id: string }[];
    if (prof.length && prof[0].id) aliases.add(String(prof[0].id));
  }
  return aliases;
}

export interface TeacherScope {
  teacherId: string;
  schoolId: string | null;
  establishmentIds: Set<string>;
  classIds: Set<string>;
  studentIds: Set<string>;
}

/** Résout le périmètre réel d'un enseignant (affectations classes + établissements). */
export async function getTeacherScope(userId: string, actorSchoolId?: string | null): Promise<TeacherScope | null> {
  const profRows = (await db
    .select({ id: teachers.id, school_id: teachers.school_id })
    .from(teachers as never)
    .where(eq(teachers.user_id, userId))
    .limit(1)) as unknown as { id: string; school_id: string | null }[];
  if (!profRows.length) return null;
  const prof = profRows[0];

  const [estRows, classRows] = await Promise.all([
    db
      .select({ establishment_id: teacherEstablishmentAssignments.establishment_id })
      .from(teacherEstablishmentAssignments as never)
      .where(eq(teacherEstablishmentAssignments.teacher_id, prof.id)) as unknown as Promise<{ establishment_id: string }[]>,
    db
      .select({ class_id: teacherClassAssignments.class_id })
      .from(teacherClassAssignments as never)
      .where(eq(teacherClassAssignments.teacher_id, prof.id)) as unknown as Promise<{ class_id: string }[]>,
  ]);

  const establishmentIds = new Set<string>();
  if (actorSchoolId) establishmentIds.add(String(actorSchoolId));
  if (prof.school_id) establishmentIds.add(String(prof.school_id));
  for (const e of estRows) if (e.establishment_id) establishmentIds.add(String(e.establishment_id));

  const classIds = new Set(classRows.map((c) => String(c.class_id)).filter(Boolean));
  let studentIds = new Set<string>();
  if (classIds.size) {
    const stuRows = (await db
      .select({ id: students.id })
      .from(students as never)
      .where(inArray(students.class_id, [...classIds]))) as unknown as { id: string }[];
    studentIds = new Set(stuRows.map((s) => String(s.id)));
  }

  return {
    teacherId: prof.id,
    schoolId: prof.school_id ?? actorSchoolId ?? null,
    establishmentIds,
    classIds,
    studentIds,
  };
}

/** Vérifie qu'un établissement existe en base. */
export async function establishmentExists(schoolId: string): Promise<boolean> {
  if (!schoolId) return false;
  const rows = (await db
    .select({ id: establishments.id })
    .from(establishments as never)
    .where(eq(establishments.id, schoolId))
    .limit(1)) as unknown as { id: string }[];
  return rows.length > 0;
}

/** Vérifie qu'une ligne appartient au périmètre `schoolId` (multi-établissements). */
function rowMatchesSchool(
  table: TableName,
  row: Record<string, unknown>,
  schoolId: string | null | undefined,
  allowGlobal: boolean,
): boolean {
  const col = tenantColumnFor(table);
  if (!col) return true; // table de référence globale (ex. provinces)
  if (!schoolId) return false; // deny by default si aucun établissement rattaché
  const value = row[col];
  if (value == null || value === "") {
    return allowGlobal && SHARED_GLOBAL_READ_TABLES.has(table);
  }
  return String(value) === String(schoolId);
}

/**
 * Périmètre de lecture par rôle ET par établissement (Phase 3A — option B).
 * - SUPER_ADMIN : accès global autorisé.
 * - ADMIN       : STRICTEMENT limité à son établissement (`school_id`),
 *                 plus les référentiels globaux partagés (`school_id IS NULL`)
 *                 sur `subjects`, `announcements`, `events`.
 * - TEACHER     : uniquement ses affectations (`teacher_class_assignments` et
 *                 `teacher_establishment_assignments`). JAMAIS `payments` (B-01),
 *                 JAMAIS les classes/élèves/notes/présences/documents d'autrui.
 * - PARENT      : uniquement SES enfants (`parent_student_links`), quel que soit
 *                 l'établissement de l'enfant (parent multi-écoles autorisé).
 * - STUDENT     : uniquement sa propre fiche et ses propres données dans son école.
 *
 * F-7 (pentest #2) — ordre de décision STRICT et DENY BY DEFAULT :
 *   0. aucun acteur           → aucune ligne ;
 *   1. SUPER_ADMIN            → règles RBAC/matrice seules ;
 *   2. ADMIN                  → isolation stricte par `school_id` ;
 *   3. table owner-scoped     → uniquement SES lignes (propriété de ligne) ;
 *   4. TEACHER/PARENT/STUDENT → périmètre explicite ci-dessous ;
 *   5. toute autre combinaison→ refus (tableau vide).
 */
export async function scopeRowsForActor(
  table: TableName,
  rows: Record<string, unknown>[],
  actor: { role: string; userId: string; schoolId?: string | null } | null,
): Promise<Record<string, unknown>[]> {
  // F-7 : aucun acteur identifié → AUCUNE donnée (deny by default).
  if (!actor) return [];

  // 1) SUPER_ADMIN : accès global (RBAC et matrice par table font foi).
  if (actor.role === ROLES.SUPER_ADMIN) return rows;

  // 2) ADMIN : isolation STRICTEMENT bornée à son établissement (`school_id`).
  if (roleRank(actor.role) >= roleRank(ROLES.ADMIN)) {
    if (!actor.schoolId) return [];
    const tenantCol = tenantColumnFor(table);
    if (!tenantCol) {
      // ai_conversation_messages : filtrer via conversations parentes de l'école.
      if (table === "ai_conversation_messages") {
        const owned = (await db
          .select({ id: aiConversations.id })
          .from(aiConversations as never)
          .where(eq(aiConversations.school_id, actor.schoolId))) as unknown as { id: string }[];
        const ids = new Set(owned.map((c) => String(c.id)));
        return rows.filter((r) => ids.has(String(r.conversation_id)));
      }
      return rows; // provinces
    }
    return rows.filter((r) => rowMatchesSchool(table, r, actor.schoolId, true));
  }

  // 3) PROPRIÉTÉ DE LIGNE — prioritaire pour TEACHER / PARENT / STUDENT.
  const ownerCol = OWNER_COLUMNS[table];
  if (ownerCol) {
    if (ownerCol === "conversation_id") {
      // ai_conversation_messages : la propriété est celle de la conversation.
      const owned = (await db
        .select({ id: aiConversations.id })
        .from(aiConversations as never)
        .where(eq(aiConversations.user_id, actor.userId))) as unknown as { id: string }[];
      const ownedIds = new Set(owned.map((c) => String(c.id)));
      return rows.filter((r) => ownedIds.has(String(r.conversation_id)));
    }
    if (table === "messages") {
      const aliases = await resolveRecipientAliasesForActor(actor);
      let teacherName = "";
      if (actor.role === ROLES.TEACHER) {
        const u = (await db
          .select({ full_name: appUsers.full_name })
          .from(appUsers as never)
          .where(eq(appUsers.id, actor.userId))
          .limit(1)) as unknown as { full_name: string | null }[];
        teacherName = String(u[0]?.full_name ?? "").trim();
      }
      return rows.filter((r) => {
        const rid = r.recipient_id != null ? String(r.recipient_id) : "";
        if (rid && aliases.has(rid)) return true;
        if (actor.role === ROLES.TEACHER && teacherName && String(r.sender_name ?? "").trim() === teacherName) {
          if (actor.schoolId && r.school_id && String(r.school_id) !== String(actor.schoolId)) return false;
          return true;
        }
        return false;
      });
    }
    if (table === "parent_student_links" && actor.role === ROLES.TEACHER) {
      // Un enseignant ne voit que les liens parent-élève de SES élèves affectés.
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope || !scope.studentIds.size) return [];
      return rows.filter((r) => scope.studentIds.has(String(r.student_id)));
    }
    return rows.filter((r) => r[ownerCol] != null && String(r[ownerCol]) === String(actor.userId));
  }

  /**
   * F-7 — REPLI EXPLICITE ET BORNÉ.
   * Vérification de référence : seules les tables `read: null` sont éligibles
   * à un accès de lecture général, et TOUJOURS filtrées par établissement.
   */
  const publicRead = requiredPermission(table, "read") === null;

  if (actor.role === ROLES.TEACHER) {
    // B-01 (P0) : un enseignant ne peut JAMAIS consulter les paiements.
    if (table === "payments") return [];
    if (table === "provinces") return rows;

    const scope = await getTeacherScope(actor.userId, actor.schoolId);
    if (!scope) return [];

    const inTeacherSchool = (r: Record<string, unknown>, allowGlobal = false) => {
      const col = tenantColumnFor(table);
      if (!col) return true;
      const val = r[col];
      if (val == null || val === "") return allowGlobal && SHARED_GLOBAL_READ_TABLES.has(table);
      return scope.establishmentIds.has(String(val));
    };

    if (table === "establishments") {
      return rows.filter((r) => scope.establishmentIds.has(String(r.id)));
    }
    if (table === "teachers") {
      return rows.filter((r) => String(r.user_id ?? "") === String(actor.userId));
    }
    if (table === "teacher_establishment_assignments") {
      return rows.filter((r) => String(r.teacher_id) === scope.teacherId);
    }
    if (table === "teacher_class_assignments") {
      return rows.filter((r) => String(r.teacher_id) === scope.teacherId);
    }
    if (table === "classes") {
      return rows.filter((r) => scope.classIds.has(String(r.id)) && inTeacherSchool(r));
    }
    if (table === "students") {
      return rows.filter((r) => scope.classIds.has(String(r.class_id)) && inTeacherSchool(r));
    }
    if (table === "grades" || table === "attendance" || table === "digital_documents") {
      return rows.filter(
        (r) =>
          (scope.classIds.has(String(r.class_id)) || scope.studentIds.has(String(r.student_id))) &&
          inTeacherSchool(r),
      );
    }
    if (table === "assignments" || table === "attendance_sessions") {
      return rows.filter((r) => scope.classIds.has(String(r.class_id)) && inTeacherSchool(r));
    }
    if (table === "course_sessions") {
      return rows.filter(
        (r) =>
          (scope.classIds.has(String(r.class_id)) || String(r.teacher_id) === scope.teacherId) &&
          inTeacherSchool(r),
      );
    }
    if (table === "attendance_qr_records") {
      const ownSessions = scope.classIds.size
        ? ((await db
            .select({ id: attendanceSessions.id })
            .from(attendanceSessions as never)
            .where(inArray(attendanceSessions.class_id, [...scope.classIds]))) as unknown as { id: string }[])
        : [];
      const ownSessionIds = new Set(ownSessions.map((s) => String(s.id)));
      return rows.filter(
        (r) =>
          (ownSessionIds.has(String(r.session_id)) || scope.studentIds.has(String(r.student_id))) &&
          inTeacherSchool(r),
      );
    }
    if (table === "subjects" || table === "announcements" || table === "events") {
      return rows.filter((r) => inTeacherSchool(r, true));
    }
    if (table === "qr_codes" || table === "qr_scan_history") {
      return rows.filter((r) => inTeacherSchool(r));
    }
    // Tout autre table (automation, analytics, audit, profiles, user_roles...) : refus.
    return [];
  }

  if (actor.role === ROLES.PARENT) {
    if (table === "provinces") return rows;
    const links = (await db
      .select({ student_id: parentStudentLinks.student_id })
      .from(parentStudentLinks as never)
      .where(eq(parentStudentLinks.parent_user_id, actor.userId))) as unknown as { student_id: string }[];
    const ids = new Set(links.map((l) => String(l.student_id)));
    const kids = ids.size
      ? ((await db
          .select({ id: students.id, class_id: students.class_id, school_id: students.school_id })
          .from(students as never)
          .where(inArray(students.id, [...ids]))) as unknown as { id: string; class_id: string | null; school_id: string | null }[])
      : [];
    const kidClassIds = new Set(kids.map((k) => k.class_id).filter(Boolean).map(String));
    const kidSchoolIds = new Set(kids.map((k) => k.school_id).filter(Boolean).map(String));
    if (actor.schoolId) kidSchoolIds.add(String(actor.schoolId));

    if (table === "students") return rows.filter((r) => ids.has(String(r.id)));
    if (["grades", "attendance", "payments", "digital_documents", "attendance_qr_records"].includes(table)) {
      return rows.filter((r) => ids.has(String(r.student_id)));
    }
    if (table === "establishments") return rows.filter((r) => kidSchoolIds.has(String(r.id)));
    if (table === "classes") return rows.filter((r) => kidClassIds.has(String(r.id)));
    if (table === "assignments" || table === "course_sessions" || table === "attendance_sessions") {
      return rows.filter((r) => kidClassIds.has(String(r.class_id)));
    }
    if (table === "subjects" || table === "announcements" || table === "events") {
      return rows.filter((r) => {
        const s = r.school_id;
        return s == null || s === "" || kidSchoolIds.has(String(s));
      });
    }
    return publicRead ? rows.filter((r) => rowMatchesSchool(table, r, actor.schoolId, true)) : [];
  }

  if (actor.role === ROLES.STUDENT) {
    if (table === "provinces") return rows;
    const meRows = (await db
      .select({ id: students.id, class_id: students.class_id, school_id: students.school_id })
      .from(students as never)
      .where(eq(students.user_id, actor.userId))
      .limit(1)) as unknown as { id: string; class_id: string | null; school_id: string | null }[];
    const me = meRows[0];
    const mySchoolId = me?.school_id ?? actor.schoolId ?? null;
    if (table === "students") return rows.filter((r) => r.user_id === actor.userId);
    const ownDataTables = ["grades", "attendance", "payments", "digital_documents", "attendance_qr_records"];
    if (ownDataTables.includes(table)) {
      if (!me) return [];
      return rows.filter((r) => String(r.student_id) === me.id);
    }
    if (table === "establishments") {
      return mySchoolId ? rows.filter((r) => String(r.id) === mySchoolId) : [];
    }
    if (table === "classes") {
      return me?.class_id ? rows.filter((r) => String(r.id) === me.class_id) : [];
    }
    if (table === "assignments" || table === "course_sessions" || table === "attendance_sessions") {
      return me?.class_id ? rows.filter((r) => String(r.class_id) === me.class_id) : [];
    }
    if (table === "subjects" || table === "announcements" || table === "events") {
      return rows.filter((r) => rowMatchesSchool(table, r, mySchoolId, true));
    }
    // Refus par défaut pour toute autre table.
    return publicRead ? rows.filter((r) => rowMatchesSchool(table, r, mySchoolId, true)) : [];
  }

  // Rôle non reconnu → aucune donnée (deny by default).
  return [];
}

/**
 * Enrichit les fiches métier (students / teachers) avec les données du compte
 * app_users associé : login_id, statut du compte, email.
 * La liaison est la relation réelle user_id -> app_users.id (jamais le nom).
 * Si user_id est NULL, la fiche est laissée inchangée (pas de compte inventé).
 */
export async function attachAccountInfo(
  table: TableName,
  rows: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  if (table !== "students" && table !== "teachers") return rows;
  const ids = rows
    .map((r) => r.user_id)
    .filter((v): v is string => !!v && typeof v === "string");
  if (!ids.length) return rows;
  const uniq = [...new Set(ids)];
  const accts = (await db
    .select({
      id: appUsers.id,
      login_id: appUsers.login_id,
      status: appUsers.status,
      email: appUsers.email,
    })
    .from(appUsers)
    .where(sql`${appUsers.id} IN (${sql.join(uniq.map((u) => sql`${u}`), sql`, `)})`)) as unknown as {
    id: string; login_id: string | null; status: string | null; email: string | null;
  }[];
  const byId = new Map(accts.map((a) => [a.id, a]));
  return rows.map((r) => {
    if (!r.user_id) return r;
    const a = byId.get(String(r.user_id));
    if (!a) return { ...r, account_exists: false, login_id: null, account_status: null };
    return { ...r, account_exists: true, login_id: a.login_id, account_status: a.status, account_email: a.email };
  });
}

export async function createRow(table: TableName, values: Record<string, unknown>) {
  const t = REGISTRY[table];
  const payload = { ...cleanValues(table, values), id: newId(), created_at: new Date().toISOString() };
  const rows = (await db.insert(t as never).values(payload as never).returning()) as unknown as Record<string, unknown>[];
  return coerceOnRead(table, rows)[0];
}

export async function bulkInsert(table: TableName, rowsInput: Record<string, unknown>[], upsert = false) {
  const t = REGISTRY[table];
  const now = new Date().toISOString();
  const payload = (rowsInput ?? []).map((r) => ({
    ...cleanValues(table, r),
    id: typeof r.id === "string" && r.id ? r.id : newId(),
    created_at: now,
  }));
  if (payload.length === 0) return { inserted: 0 };
  const query = db.insert(t as never).values(payload as never);
  if (upsert) {
    const setCols = Object.keys(payload[0]).filter((k) => k !== "id");
    (query as never as { onConflictDoUpdate: (cfg: unknown) => unknown }).onConflictDoUpdate({
      target: (t as never as { id: unknown }).id,
      set: Object.fromEntries(setCols.map((k) => [k, sql.raw(`EXCLUDED."${k}"`)])),
    });
  }
  const returning = (await query.returning({ id: sql`1` })) as unknown[];
  return { inserted: returning.length };
}

export async function updateRow(table: TableName, id: string, values: Record<string, unknown>) {
  const t = REGISTRY[table];
  const payload = cleanValues(table, values);
  const rows = (await db
    .update(t as never)
    .set(payload as never)
    .where(sql`"id" = ${id}`)
    .returning()) as unknown as Record<string, unknown>[];
  if (!rows.length) return null;
  return coerceOnRead(table, rows)[0];
}

export async function deleteRow(table: TableName, id: string) {
  const t = REGISTRY[table];
  const rows = (await db
    .delete(t as never)
    .where(sql`"id" = ${id}`)
    .returning({ id: sql`1` })) as unknown[];
  return rows.length > 0;
}

/**
 * F-7 (pentest #2) + Phase 3A — Charge une ligne complète pour contrôle
 * anti-IDOR ET isolation multi-établissements (`school_id` / `establishment_id`).
 */
export async function getRowAccessInfo(
  table: TableName,
  id: string,
  ownerColumn: string | undefined,
): Promise<{ exists: boolean; ownerId: unknown; schoolId: string | null; row: Record<string, unknown> | null }> {
  const t = REGISTRY[table];
  const rows = (await db
    .select()
    .from(t as never)
    .where(sql`"id" = ${id}`)
    .limit(1)) as unknown as Record<string, unknown>[];
  const row = rows[0];
  if (!row) return { exists: false, ownerId: null, schoolId: null, row: null };

  let ownerId: unknown = ownerColumn ? row[ownerColumn] : null;
  let schoolId: string | null = null;
  const tCol = tenantColumnFor(table);
  if (tCol && row[tCol] != null && String(row[tCol]) !== "") {
    schoolId = String(row[tCol]);
  }
  if (ownerColumn === "conversation_id") {
    const conv = (await db
      .select()
      .from(REGISTRY.ai_conversations as never)
      .where(sql`"id" = ${String(ownerId ?? "")}`)
      .limit(1)) as unknown as Record<string, unknown>[];
    ownerId = conv[0]?.user_id ?? null;
    if (conv[0]?.school_id) schoolId = String(conv[0].school_id);
  }
  return { exists: true, ownerId, schoolId, row };
}

export async function getRowOwnerId(
  table: TableName,
  id: string,
  ownerColumn: string | undefined,
): Promise<{ exists: boolean; ownerId: unknown }> {
  const info = await getRowAccessInfo(table, id, ownerColumn);
  return { exists: info.exists, ownerId: info.ownerId };
}

/**
 * Vérifie que les clés étrangères référencées par une écriture appartiennent
 * bien à l'établissement cible (et aux classes affectées pour un TEACHER).
 * Retourne `{ ok: true }` ou `{ ok: false, status: 403 | 404, error: string }`.
 */
export async function validateForeignKeyScope(
  table: TableName,
  payload: Record<string, unknown>,
  actor: { role: string; userId: string; schoolId: string | null },
  targetSchoolId: string | null,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const isSuper = actor.role === ROLES.SUPER_ADMIN;
  const isTeacher = actor.role === ROLES.TEACHER;
  const teacherScope = isTeacher ? await getTeacherScope(actor.userId, actor.schoolId) : null;
  if (isTeacher && !teacherScope) {
    return { ok: false, status: 403, error: "Profil enseignant introuvable." };
  }

  const checkSchoolMatch = (entityLabel: string, entitySchoolId: string | null | undefined) => {
    if (isSuper) {
      if (targetSchoolId && entitySchoolId && String(entitySchoolId) !== String(targetSchoolId)) {
        return { ok: false as const, status: 400, error: `${entityLabel} appartient à un autre établissement.` };
      }
      return { ok: true as const };
    }
    if (!targetSchoolId || !entitySchoolId || String(entitySchoolId) !== String(targetSchoolId)) {
      return { ok: false as const, status: 403, error: `Accès refusé : ${entityLabel} hors de votre établissement.` };
    }
    return { ok: true as const };
  };

  if (payload.class_id) {
    const cid = String(payload.class_id);
    const [cls] = (await db
      .select({ id: classes.id, school_id: classes.school_id })
      .from(classes as never)
      .where(eq(classes.id, cid))
      .limit(1)) as unknown as { id: string; school_id: string | null }[];
    if (!cls) return { ok: false, status: 404, error: "Classe introuvable." };
    const chk = checkSchoolMatch("La classe", cls.school_id);
    if (!chk.ok) return chk;
    if (isTeacher && !teacherScope!.classIds.has(cid)) {
      return { ok: false, status: 403, error: "Accès refusé : classe non affectée à cet enseignant." };
    }
  }

  if (payload.student_id) {
    const sid = String(payload.student_id);
    const [stu] = (await db
      .select({ id: students.id, school_id: students.school_id, class_id: students.class_id })
      .from(students as never)
      .where(eq(students.id, sid))
      .limit(1)) as unknown as { id: string; school_id: string | null; class_id: string | null }[];
    if (!stu) return { ok: false, status: 404, error: "Élève introuvable." };
    const chk = checkSchoolMatch("L'élève", stu.school_id);
    if (!chk.ok) return chk;
    if (isTeacher && (!stu.class_id || !teacherScope!.classIds.has(String(stu.class_id)))) {
      return { ok: false, status: 403, error: "Accès refusé : élève hors de vos classes affectées." };
    }
  }

  if (payload.teacher_id) {
    const tid = String(payload.teacher_id);
    const [tch] = (await db
      .select({ id: teachers.id, school_id: teachers.school_id })
      .from(teachers as never)
      .where(eq(teachers.id, tid))
      .limit(1)) as unknown as { id: string; school_id: string | null }[];
    if (!tch) return { ok: false, status: 404, error: "Enseignant introuvable." };
    // Un enseignant peut aussi être affecté à cet établissement via teacher_establishment_assignments.
    if (!isSuper && targetSchoolId && tch.school_id !== targetSchoolId) {
      const assigned = (await db
        .select({ id: teacherEstablishmentAssignments.id })
        .from(teacherEstablishmentAssignments as never)
        .where(
          sql`${teacherEstablishmentAssignments.teacher_id} = ${tid} AND ${teacherEstablishmentAssignments.establishment_id} = ${targetSchoolId}`,
        )
        .limit(1)) as unknown as { id: string }[];
      if (!assigned.length) {
        return { ok: false, status: 403, error: "Accès refusé : enseignant hors de votre établissement." };
      }
    }
  }

  if (payload.subject_id) {
    const subId = String(payload.subject_id);
    const [sub] = (await db
      .select({ id: subjects.id, school_id: subjects.school_id })
      .from(subjects as never)
      .where(eq(subjects.id, subId))
      .limit(1)) as unknown as { id: string; school_id: string | null }[];
    if (!sub) return { ok: false, status: 404, error: "Matière introuvable." };
    // Les matières globales (school_id NULL) restent utilisables en lecture/référence.
    if (sub.school_id && !isSuper && (!targetSchoolId || sub.school_id !== targetSchoolId)) {
      return { ok: false, status: 403, error: "Accès refusé : matière d'un autre établissement." };
    }
  }

  if (payload.session_id && table === "attendance_qr_records") {
    const sessId = String(payload.session_id);
    const [sess] = (await db
      .select({ id: attendanceSessions.id, school_id: attendanceSessions.school_id, class_id: attendanceSessions.class_id })
      .from(attendanceSessions as never)
      .where(eq(attendanceSessions.id, sessId))
      .limit(1)) as unknown as { id: string; school_id: string | null; class_id: string | null }[];
    if (!sess) return { ok: false, status: 404, error: "Session de présence introuvable." };
    const chk = checkSchoolMatch("La session de présence", sess.school_id);
    if (!chk.ok) return chk;
    if (isTeacher && (!sess.class_id || !teacherScope!.classIds.has(String(sess.class_id)))) {
      return { ok: false, status: 403, error: "Accès refusé : session hors de vos classes affectées." };
    }
  }

  if (payload.parent_user_id && table === "parent_student_links") {
    const puid = String(payload.parent_user_id);
    const [pu] = (await db
      .select({ id: appUsers.id, school_id: appUsers.school_id, role: appUsers.role })
      .from(appUsers as never)
      .where(eq(appUsers.id, puid))
      .limit(1)) as unknown as { id: string; school_id: string | null; role: string | null }[];
    if (!pu) return { ok: false, status: 404, error: "Compte parent introuvable." };
    // Un parent multi-écoles peut exister, mais un ADMIN ne peut lier qu'un élève de SON école (déjà vérifié ci-dessus)
    // et un compte parent appartenant à son établissement (ou déjà rattaché par SUPER_ADMIN).
    if (!isSuper && pu.school_id && targetSchoolId && pu.school_id !== targetSchoolId) {
      return { ok: false, status: 403, error: "Accès refusé : compte parent rattaché à un autre établissement." };
    }
  }

  if (payload.establishment_id && !isSuper) {
    if (!targetSchoolId || String(payload.establishment_id) !== String(targetSchoolId)) {
      return { ok: false, status: 403, error: "Accès refusé : établissement non autorisé." };
    }
  }

  if (payload.user_id && ["notifications", "user_roles", "ai_conversations", "ai_documents", "ai_support_plans", "ambassadors"].includes(table) && !isSuper) {
    const uid = String(payload.user_id);
    const [u] = (await db
      .select({ id: appUsers.id, school_id: appUsers.school_id })
      .from(appUsers as never)
      .where(eq(appUsers.id, uid))
      .limit(1)) as unknown as { id: string; school_id: string | null }[];
    if (!u) return { ok: false, status: 404, error: "Utilisateur introuvable." };
    if (!targetSchoolId || u.school_id !== targetSchoolId) {
      return { ok: false, status: 403, error: "Accès refusé : utilisateur hors de votre établissement." };
    }
  }

  return { ok: true };
}

export async function countRows(table: TableName) {
  const t = REGISTRY[table];
  const rows = (await db.select({ c: sql`count(*)::int` }).from(t as never)) as unknown as { c: number }[];
  return rows[0]?.c ?? 0;
}

export async function wipeTable(table: TableName) {
  const t = REGISTRY[table];
  await db.delete(t as never);
}
