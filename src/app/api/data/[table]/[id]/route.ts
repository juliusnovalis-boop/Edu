import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceSessions } from "@/db/schema";
import {
  assertTable,
  updateRow,
  deleteRow,
  getRowAccessInfo,
  getTeacherScope,
  resolveRecipientAliasesForActor,
  validateForeignKeyScope,
} from "@/lib/server/data";
import { updateCourseSessionAtomic } from "@/lib/server/timetable";
import { resolveDataEnvironment, requirePermission } from "@/lib/server/auth";
import {
  OWNER_COLUMNS,
  TEACHER_CLASS_SCOPED_TABLES,
  canWriteRow,
  requiredPermission,
  tenantColumnFor,
} from "@/lib/server/data-policy";
import { ROLES, roleRank } from "@/lib/server/rbac";

export const dynamic = "force-dynamic";

/**
 * F-7 (pentest #2) + Phase 3A (multi-établissements) :
 * Chaque PUT/DELETE exige :
 *   1) authentification + permission par table (matrice data-policy) ;
 *   2) isolation stricte par établissement (`school_id` / `establishment_id` / `id`) ;
 *   3) anti-IDOR par propriétaire pour les tables owner-scoped ;
 *   4) périmètre des classes affectées pour TEACHER sur les tables pédagogiques ;
 *   5) refus des tables gérées par des routes dédiées (students/teachers).
 */
async function authorizeRowAccess(
  req: NextRequest,
  table: string,
  id: string,
  op: "update" | "delete",
): Promise<
  | {
      ok: true;
      table: ReturnType<typeof assertTable>;
      actor: { userId: string; role: string; schoolId: string | null; permissions: string[] };
      schoolId: string | null;
      row: Record<string, unknown>;
    }
  | { ok: false; status: number; error: string }
> {
  const t = assertTable(table);
  if (table === "students" || table === "teachers") {
    return { ok: false, status: 403, error: "Fiches métier gérées via la Gestion des accès." };
  }
  const perm = requiredPermission(t, op);
  if (!perm) return { ok: false, status: 403, error: "Opération interdite sur cette table." };
  const auth = await requirePermission(req, perm);
  if ("error" in auth) {
    return { ok: false, status: auth.status ?? 401, error: auth.error ?? "Non authentifié" };
  }
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  // Seul SUPER_ADMIN peut supprimer un établissement.
  if (t === "establishments" && op === "delete" && !isSuper) {
    return { ok: false, status: 403, error: "Seul le Super Admin peut supprimer un établissement." };
  }

  const ownerCol = OWNER_COLUMNS[t];
  const { exists, ownerId, schoolId: rowSchoolId, row } = await getRowAccessInfo(t, id, ownerCol);
  if (!exists || !row) return { ok: false, status: 404, error: "Introuvable" };

  // Isolation multi-établissements stricte pour tout non-SUPER_ADMIN.
  const tenantCol = tenantColumnFor(t);
  if (!isSuper && tenantCol) {
    if (!actor.schoolId) {
      return { ok: false, status: 403, error: "Aucun établissement rattaché à votre compte." };
    }
    // Exception légitime : un destinataire (STUDENT/PARENT/TEACHER) peut marquer
    // son propre message comme lu même si un parent suit un enfant multi-écoles.
    const isOwnMessageUpdate = t === "messages" && op === "update" && roleRank(actor.role) < roleRank(ROLES.ADMIN);
    if (!isOwnMessageUpdate) {
      if (!rowSchoolId || String(rowSchoolId) !== String(actor.schoolId)) {
        return { ok: false, status: 403, error: "Accès refusé : ressource hors de votre établissement." };
      }
    }
  }

  // Anti-IDOR : vérifier la propriété pour les non-ADMIN sur tables owner-scoped.
  if (ownerCol) {
    if (t === "messages" && roleRank(actor.role) < roleRank(ROLES.ADMIN)) {
      const aliases = await resolveRecipientAliasesForActor(actor);
      const isRecipient = ownerId != null && aliases.has(String(ownerId));
      if (!isRecipient) {
        return { ok: false, status: 403, error: "Accès refusé" };
      }
      if (op === "delete") {
        return { ok: false, status: 403, error: "La suppression d'un message est réservée à la direction." };
      }
    } else if (!canWriteRow(actor.role, ownerId, actor.userId)) {
      return { ok: false, status: 403, error: "Accès refusé" };
    }
  }

  // Périmètre enseignant : ne peut modifier/supprimer que dans SES classes affectées.
  if (actor.role === ROLES.TEACHER && TEACHER_CLASS_SCOPED_TABLES.has(t)) {
    const scope = await getTeacherScope(actor.userId, actor.schoolId);
    if (!scope) return { ok: false, status: 403, error: "Profil enseignant introuvable." };
    let allowed = false;
    if (t === "classes") allowed = scope.classIds.has(String(row.id));
    else if (row.class_id && scope.classIds.has(String(row.class_id))) allowed = true;
    else if (row.student_id && scope.studentIds.has(String(row.student_id))) allowed = true;
    else if (t === "attendance_qr_records" && row.session_id) {
      const [sess] = await db
        .select({ class_id: attendanceSessions.class_id })
        .from(attendanceSessions)
        .where(eq(attendanceSessions.id, String(row.session_id)))
        .limit(1);
      allowed = Boolean(sess?.class_id && scope.classIds.has(String(sess.class_id)));
    }
    if (!allowed) {
      return { ok: false, status: 403, error: "Accès refusé : ressource hors de vos classes affectées." };
    }
  }

  return { ok: true, table: t, actor, schoolId: rowSchoolId, row };
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ table: string; id: string }> }) {
  const env = await resolveDataEnvironment(req);
  if (!env) return NextResponse.json({ error: "Session ou environnement requis." }, { status: 401 });
  const { table, id } = await params;
  try {
    const gate = await authorizeRowAccess(req, table, id, "update");
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
    const rawBody = ((await req.json()) ?? {}) as Record<string, unknown>;
    const isSuper = gate.actor.role === ROLES.SUPER_ADMIN;

    // Empêche le transfert d'une ligne vers un autre établissement par un non-SUPER_ADMIN.
    const tenantCol = tenantColumnFor(gate.table);
    if (!isSuper && tenantCol && tenantCol !== "id" && tenantCol in rawBody) {
      const requested = rawBody[tenantCol] ? String(rawBody[tenantCol]).trim() : null;
      if (requested && requested !== gate.actor.schoolId) {
        return NextResponse.json({ error: "Transfert inter-établissements non autorisé." }, { status: 403 });
      }
      delete rawBody[tenantCol];
    }

    // Pour les messages modifiés par un destinataire non-ADMIN : seul le statut de lecture est modifiable.
    const body =
      gate.table === "messages" && roleRank(gate.actor.role) < roleRank(ROLES.ADMIN)
        ? { status: rawBody.status === "read" ? "read" : "unread" }
        : rawBody;

    // Vérifie les FK éventuellement modifiées.
    if (body !== rawBody || Object.keys(body).length) {
      const fk = await validateForeignKeyScope(gate.table, body, gate.actor, gate.schoolId ?? gate.actor.schoolId);
      if (!fk.ok) return NextResponse.json({ error: fk.error }, { status: fk.status });
    }

    if (gate.table === "course_sessions") {
      const result = await updateCourseSessionAtomic(id, gate.row as Record<string, unknown>, body);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json(result.row);
    }

    const row = await updateRow(gate.table, id, body);
    if (!row) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    return NextResponse.json(row);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Table inconnue")) {
      return NextResponse.json({ error: "Table inconnue." }, { status: 400 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
    }
    console.error("[api/data/:id] PUT", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ table: string; id: string }> }) {
  const env = await resolveDataEnvironment(req);
  if (!env) return NextResponse.json({ error: "Session ou environnement requis." }, { status: 401 });
  const { table, id } = await params;
  try {
    const gate = await authorizeRowAccess(req, table, id, "delete");
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });
    const ok = await deleteRow(gate.table, id);
    if (!ok) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Table inconnue")) {
      return NextResponse.json({ error: "Table inconnue." }, { status: 400 });
    }
    console.error("[api/data/:id] DELETE", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
