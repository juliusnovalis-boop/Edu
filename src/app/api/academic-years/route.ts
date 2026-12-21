import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { academicYears } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { establishmentExists } from "@/lib/server/data";
import { PERMISSIONS, ROLES } from "@/lib/server/rbac";
import { logAudit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { internalErrorResponse } from "@/lib/server/security";

export const dynamic = "force-dynamic";

type TxOrDb = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Archiver uniquement les autres années actives DU MÊME établissement (ou globales si schoolId NULL). */
async function archiveOtherActive(keepId: string, schoolId: string | null, executor: TxOrDb = db) {
  const now = new Date().toISOString();
  const schoolCond = schoolId ? eq(academicYears.school_id, schoolId) : isNull(academicYears.school_id);
  await executor
    .update(academicYears)
    .set({ status: "ARCHIVED", updated_at: now })
    .where(and(eq(academicYears.status, "ACTIVE"), ne(academicYears.id, keepId), schoolCond));
}

function norm(input?: string): string | null {
  const v = String(input ?? "").trim();
  return v || null;
}

/** GET /api/academic-years — isolé par établissement (+ années globales NULL). */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.ACADEMIC_YEAR_READ);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  const rows = isSuper
    ? await db.select().from(academicYears).orderBy(academicYears.start_date)
    : actor.schoolId
      ? await db
          .select()
          .from(academicYears)
          .where(or(isNull(academicYears.school_id), eq(academicYears.school_id, actor.schoolId)))
          .orderBy(academicYears.start_date)
      : await db.select().from(academicYears).where(isNull(academicYears.school_id)).orderBy(academicYears.start_date);
  return NextResponse.json(rows);
}

/** POST /api/academic-years — crée une année dans l'établissement de l'acteur. */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.ACADEMIC_YEAR_MANAGE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  try {
    const { name, start_date, end_date, status, school_id } = (await req.json()) as {
      name?: string;
      start_date?: string;
      end_date?: string;
      status?: string;
      school_id?: string | null;
    };
    if (!String(name ?? "").trim()) {
      return NextResponse.json({ error: "Le nom de l'année est requis (ex. 2026–2027)." }, { status: 400 });
    }
    let targetSchoolId: string | null = null;
    if (isSuper) {
      const reqSchool = school_id ? String(school_id).trim() : null;
      if (reqSchool && !(await establishmentExists(reqSchool))) {
        return NextResponse.json({ error: "Établissement cible introuvable." }, { status: 400 });
      }
      targetSchoolId = reqSchool;
    } else {
      if (!actor.schoolId) {
        return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
      }
      if (school_id && String(school_id).trim() !== actor.schoolId) {
        return NextResponse.json({ error: "Accès refusé : établissement non autorisé." }, { status: 403 });
      }
      targetSchoolId = actor.schoolId;
    }

    const now = new Date().toISOString();
    const finalStatus = status === "ACTIVE" ? "ACTIVE" : status === "ARCHIVED" ? "ARCHIVED" : "DRAFT";
    const id = `ay-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(academicYears)
        .values({
          id,
          name: String(name).trim(),
          start_date: norm(start_date),
          end_date: norm(end_date),
          status: finalStatus,
          school_id: targetSchoolId,
          created_at: now,
          updated_at: now,
          created_by: actor.userId,
        })
        .returning();
      if (finalStatus === "ACTIVE") await archiveOtherActive(row.id, targetSchoolId, tx);
      return row;
    });
    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: finalStatus === "ACTIVE" ? AUDIT_ACTIONS.ACADEMIC_YEAR_ACTIVATED : AUDIT_ACTIONS.ACADEMIC_YEAR_CREATED,
      target_id: created.id,
      school_id: targetSchoolId,
      metadata: { name: created.name },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

/** PUT /api/academic-years — modifie / active / archive une année (strictement dans l'établissement). */
export async function PUT(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.ACADEMIC_YEAR_MANAGE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  try {
    const { id, name, start_date, end_date, status } = (await req.json()) as {
      id?: string;
      name?: string;
      start_date?: string;
      end_date?: string;
      status?: string;
    };
    if (!id) return NextResponse.json({ error: "Identifiant d'année requis." }, { status: 400 });

    const existing = await db.select().from(academicYears).where(eq(academicYears.id, id)).limit(1);
    if (!existing.length) return NextResponse.json({ error: "Année introuvable." }, { status: 404 });
    const prev = existing[0];

    if (!isSuper && (!actor.schoolId || prev.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : année hors de votre établissement." }, { status: 403 });
    }

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { updated_at: now };
    if (typeof name === "string" && name.trim()) patch.name = name.trim();
    if (start_date !== undefined) patch.start_date = norm(start_date);
    if (end_date !== undefined) patch.end_date = norm(end_date);
    const finalStatus = status === "ACTIVE" ? "ACTIVE" : status === "ARCHIVED" ? "ARCHIVED" : status === "DRAFT" ? "DRAFT" : undefined;
    if (finalStatus) patch.status = finalStatus;

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(academicYears).set(patch).where(eq(academicYears.id, id)).returning();
      if (finalStatus === "ACTIVE") await archiveOtherActive(row.id, prev.school_id ?? null, tx);
      return row;
    });

    const activated = finalStatus === "ACTIVE" && prev.status !== "ACTIVE";
    const archived = finalStatus === "ARCHIVED" && prev.status !== "ARCHIVED";
    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: activated
        ? AUDIT_ACTIONS.ACADEMIC_YEAR_ACTIVATED
        : archived
          ? AUDIT_ACTIONS.ACADEMIC_YEAR_ARCHIVED
          : AUDIT_ACTIONS.ACADEMIC_YEAR_UPDATED,
      target_id: updated.id,
      school_id: prev.school_id ?? null,
      metadata: { name: updated.name, from: prev.status, to: finalStatus ?? prev.status },
    });
    return NextResponse.json(updated);
  } catch (error) {
    return internalErrorResponse(error);
  }
}
