import { PERMISSIONS, ROLES, roleRank } from "./rbac";
import type { TableName } from "./data";

/**
 * F-7 (pentest #2) — Matrice d'autorisation de la couche data générique.
 *
 * DENY BY DEFAULT :
 *  • une table inconnue est refusée (assertTable) ;
 *  • une opération non explicitement autorisée par la matrice est refusée ;
 *  • `write: null` = opération interdite via l'API générique (table gérée par
 *    une route dédiée, ex. students/teachers → /api/auth/users) ;
 *  • `read: null` = lecture autorisée à tout acteur authentifié (table publique
 *    ou pédagogique), LE scoping par rôle restant appliqué (scopeRowsForActor) ;
 *  • `ownerScoped` = les lignes portent un propriétaire : un acteur de rang
 *    < ADMIN ne peut lire/écrire que SES lignes.
 *
 * SUPER_ADMIN conserve l'accès global (rôle système).
 */

export type DataOp = "read" | "create" | "update" | "delete";

export interface TablePolicy {
  /** Permission requise pour LISTER (null = tout acteur authentifié). */
  read: string | null;
  /** Permission requise pour créer/modifier/supprimer (null = interdit). */
  write: string | null;
  /** Ligne liée à un propriétaire (OWNER_COLUMNS) → accès « own » possible. */
  ownerScoped?: boolean;
}

export const OWNER_COLUMNS: Partial<Record<TableName, string>> = {
  notifications: "user_id",
  ai_conversations: "user_id",
  ai_conversation_messages: "conversation_id", // résolu via ai_conversations.user_id
  ai_documents: "user_id",
  ai_support_plans: "user_id",
  messages: "recipient_id",
  parent_student_links: "parent_user_id",
};

export const TABLE_POLICY: Record<string, TablePolicy> = {
  // ---- Référentiel public (lecture : tout acteur authentifié) ----
  provinces: { read: null, write: PERMISSIONS.SYSTEM_MANAGE },
  establishments: { read: null, write: PERMISSIONS.SCHOOLS_MANAGE_OWN },
  subjects: { read: null, write: PERMISSIONS.SUBJECTS_MANAGE },
  classes: { read: null, write: PERMISSIONS.CLASSES_CREATE },
  events: { read: null, write: PERMISSIONS.ANNOUNCEMENTS_MANAGE },
  announcements: { read: null, write: PERMISSIONS.ANNOUNCEMENTS_MANAGE },
  assignments: { read: null, write: PERMISSIONS.ASSIGNMENTS_MANAGE },
  course_sessions: { read: null, write: PERMISSIONS.CLASSES_UPDATE },

  // ---- Données pédagogiques (lecture scopée, écriture TEACHER+) ----
  students: { read: null, write: null }, // gestion comptes → /api/auth/users
  teachers: { read: PERMISSIONS.USERS_READ, write: null },
  grades: { read: null, write: PERMISSIONS.GRADES_CREATE },
  attendance: { read: null, write: PERMISSIONS.ATTENDANCE_MANAGE },
  attendance_sessions: { read: null, write: PERMISSIONS.ATTENDANCE_MANAGE },
  attendance_qr_records: { read: null, write: PERMISSIONS.ATTENDANCE_MANAGE },
  digital_documents: { read: null, write: PERMISSIONS.DOCUMENTS_MANAGE },

  // ---- Données personnelles (owner-scoped) ----
  notifications: { read: PERMISSIONS.NOTIFICATIONS_READ, write: PERMISSIONS.NOTIFICATIONS_MANAGE, ownerScoped: true },
  messages: { read: PERMISSIONS.COMMUNICATION_USE, write: PERMISSIONS.COMMUNICATION_USE, ownerScoped: true },
  ai_conversations: { read: PERMISSIONS.AI_USE, write: PERMISSIONS.AI_USE, ownerScoped: true },
  ai_conversation_messages: { read: PERMISSIONS.AI_USE, write: PERMISSIONS.AI_USE, ownerScoped: true },
  ai_documents: { read: PERMISSIONS.AI_USE, write: PERMISSIONS.AI_USE, ownerScoped: true },
  ai_support_plans: { read: PERMISSIONS.AI_USE, write: PERMISSIONS.AI_USE, ownerScoped: true },
  parent_student_links: { read: PERMISSIONS.USERS_READ, write: PERMISSIONS.USERS_UPDATE, ownerScoped: true },

  // ---- Données financières / administratives ----
  payments: { read: null, write: PERMISSIONS.PAYMENTS_MANAGE },
  user_roles: { read: PERMISSIONS.USERS_READ, write: PERMISSIONS.USERS_MANAGE_ROLES },
  profiles: { read: PERMISSIONS.USERS_READ, write: PERMISSIONS.USERS_UPDATE },
  teacher_establishment_assignments: { read: PERMISSIONS.USERS_READ, write: PERMISSIONS.USERS_UPDATE },
  teacher_class_assignments: { read: PERMISSIONS.USERS_READ, write: PERMISSIONS.USERS_UPDATE },

  // ---- QR / présence ----
  qr_codes: { read: PERMISSIONS.TOOLS_USE, write: PERMISSIONS.TOOLS_MANAGE },
  qr_scan_history: { read: PERMISSIONS.TOOLS_USE, write: null },

  // ---- Système / automatisation / analytics (ADMIN+) ----
  automation_rules: { read: PERMISSIONS.AUTOMATION_READ, write: PERMISSIONS.AUTOMATION_MANAGE },
  automation_logs: { read: PERMISSIONS.AUTOMATION_READ, write: null },
  analytics_snapshots: { read: PERMISSIONS.ANALYTICS_VIEW_ALL, write: null },
  ai_access_logs: { read: PERMISSIONS.ANALYTICS_VIEW_ALL, write: null },
  ambassadors: { read: PERMISSIONS.AMBASSADOR_MANAGE, write: PERMISSIONS.AMBASSADOR_MANAGE },
  partners: { read: PERMISSIONS.PARTNER_MANAGE, write: PERMISSIONS.PARTNER_MANAGE },
  pilot_programs: { read: PERMISSIONS.PILOT_PROGRAM_MANAGE, write: PERMISSIONS.PILOT_PROGRAM_MANAGE },
};

/** Tables lisibles par tout acteur authentifié même hors scoping personnalisé. */
export const PUBLIC_FALLBACK_READ: ReadonlySet<string> = new Set([
  "provinces", "establishments", "subjects", "classes", "events",
  "announcements", "assignments", "course_sessions", "attendance_sessions",
]);

/**
 * Tables isolées par la colonne `school_id`.
 * Toute lecture/écriture d'un acteur non-SUPER_ADMIN est filtrée/forcée sur son `school_id`.
 */
export const SCHOOL_ID_TABLES: ReadonlySet<string> = new Set([
  "user_roles",
  "classes",
  "subjects",
  "teachers",
  "students",
  "grades",
  "attendance",
  "payments",
  "course_sessions",
  "announcements",
  "messages",
  "assignments",
  "events",
  "qr_codes",
  "digital_documents",
  "attendance_sessions",
  "attendance_qr_records",
  "qr_scan_history",
  "parent_student_links",
  "teacher_class_assignments",
  "notifications",
  "ai_conversations",
  "ai_support_plans",
  "ai_documents",
  "automation_rules",
  "automation_logs",
  "analytics_snapshots",
  "ai_access_logs",
]);

/** Tables isolées par la colonne `establishment_id`. */
export const ESTABLISHMENT_ID_TABLES: ReadonlySet<string> = new Set([
  "profiles",
  "teacher_establishment_assignments",
  "ambassadors",
  "partners",
  "pilot_programs",
]);

/**
 * Tables dont les lignes globales (`school_id IS NULL`, créées par SUPER_ADMIN)
 * restent visibles en lecture seule aux établissements (référentiel partagé /
 * annonces nationales), sans jamais autoriser leur modification par un ADMIN.
 */
export const SHARED_GLOBAL_READ_TABLES: ReadonlySet<string> = new Set([
  "subjects",
  "announcements",
  "events",
]);

/** Tables métier sur lesquelles un TEACHER est borné à ses classes affectées. */
export const TEACHER_CLASS_SCOPED_TABLES: ReadonlySet<string> = new Set([
  "classes",
  "students",
  "grades",
  "attendance",
  "assignments",
  "course_sessions",
  "digital_documents",
  "attendance_sessions",
  "attendance_qr_records",
  "parent_student_links",
]);

/** Permission requise pour une opération ; `null` = refusé. */
export function requiredPermission(table: TableName, op: DataOp): string | null {
  const p = TABLE_POLICY[table];
  if (!p) return null;
  if (op === "read") return p.read;
  return p.write;
}

/**
 * Vérifie l'accès en écriture à une LIGNE précise (anti-IDOR) :
 *  • SUPER_ADMIN / ADMIN (rank ≥ ADMIN) : autorisé si la permission et le tenant passent ;
 *  • sinon, si la table est owner-scoped : uniquement SES propres lignes ;
 *  • sinon : refus.
 */
export function canWriteRow(
  actorRole: string,
  rowOwnerId: unknown,
  actorUserId: string,
): boolean {
  if (roleRank(actorRole) >= roleRank(ROLES.ADMIN)) return true;
  return rowOwnerId != null && String(rowOwnerId) === String(actorUserId);
}

/** Colonne portant l'établissement sur une table (null = globale ou `id` pour `establishments`). */
export function tenantColumnFor(table: string): "id" | "school_id" | "establishment_id" | null {
  if (table === "establishments") return "id";
  if (SCHOOL_ID_TABLES.has(table)) return "school_id";
  if (ESTABLISHMENT_ID_TABLES.has(table)) return "establishment_id";
  return null;
}

