import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, attendanceSessions, classes, teachers } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { getTeacherScope, newId } from "@/lib/server/data";
import { genQrToken, getActiveSchoolYear } from "@/lib/server/qr";
import { PERMISSIONS, ROLES } from "@/lib/server/rbac";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * Phase 3B (B-03) — Gestion serveur des séances de présence QR.
 *
 *  GET   /api/qr/attendance/sessions → liste des séances (isolée par school_id et classe pour TEACHER)
 *  POST  /api/qr/attendance/sessions → crée une séance avec jeton CSPRNG + vrai nom enseignant + année active
 *  PATCH /api/qr/attendance/sessions → ferme / clôture une séance (`status: "ferme"`)
 */

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.ATTENDANCE_MANAGE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  if (!isSuper && !actor.schoolId) {
    return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
  }

  try {
    let rows = isSuper
      ? await db.select().from(attendanceSessions).orderBy(desc(attendanceSessions.created_at)).limit(100)
      : await db
          .select()
          .from(attendanceSessions)
          .where(eq(attendanceSessions.school_id, actor.schoolId as string))
          .orderBy(desc(attendanceSessions.created_at))
          .limit(100);

    if (actor.role === ROLES.TEACHER) {
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope) return NextResponse.json([]);
      rows = rows.filter((r) => r.class_id && scope.classIds.has(String(r.class_id)));
    }

    return NextResponse.json(rows);
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.ATTENDANCE_MANAGE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  const parsed = await safeParseJson<{ class_id?: string; date?: string }>(req);
  if (!parsed.ok) return parsed.response;
  const classId = String(parsed.data?.class_id ?? "").trim();
  if (!classId) return NextResponse.json({ error: "Classe requise." }, { status: 400 });

  if (!isSuper && !actor.schoolId) {
    return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
  }

  try {
    const [cls] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
    if (!cls) return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
    if (!isSuper && cls.school_id !== actor.schoolId) {
      return NextResponse.json({ error: "Accès refusé : classe hors de votre établissement." }, { status: 403 });
    }
    if (actor.role === ROLES.TEACHER) {
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope || !scope.classIds.has(classId)) {
        return NextResponse.json({ error: "Accès refusé : classe non affectée à cet enseignant." }, { status: 403 });
      }
    }

    // Nom réel depuis la base (jamais de valeur « Direction » codée en dur).
    let realName = "";
    const [teacherRow] = await db
      .select({ first_name: teachers.first_name, last_name: teachers.last_name })
      .from(teachers)
      .where(eq(teachers.user_id, actor.userId))
      .limit(1);
    if (teacherRow) {
      realName = `${teacherRow.first_name ?? ""} ${teacherRow.last_name ?? ""}`.trim();
    }
    if (!realName) {
      const [userRow] = await db
        .select({ full_name: appUsers.full_name, login_id: appUsers.login_id })
        .from(appUsers)
        .where(eq(appUsers.id, actor.userId))
        .limit(1);
      realName = String(userRow?.full_name ?? "").trim() || String(userRow?.login_id ?? actor.userId);
    }

    const schoolId = cls.school_id ?? actor.schoolId ?? null;
    const schoolYear = await getActiveSchoolYear(schoolId);
    const now = new Date().toISOString();
    const dateInput = String(parsed.data?.date ?? "").trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : now.slice(0, 10);
    const token = genQrToken("att");

    const [session] = await db
      .insert(attendanceSessions)
      .values({
        id: newId(),
        class_id: classId,
        teacher_name: realName,
        date,
        qr_token: token,
        status: "ouvert",
        school_year: schoolYear,
        closed_at: null,
        created_by: actor.userId,
        school_id: schoolId,
        created_at: now,
      })
      .returning();

    return NextResponse.json(
      { ok: true, session, verify_path: `/api/verify-qr/${token}` },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.ATTENDANCE_MANAGE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  const parsed = await safeParseJson<{ id?: string; status?: string }>(req);
  if (!parsed.ok) return parsed.response;
  const id = String(parsed.data?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Identifiant de séance requis." }, { status: 400 });

  try {
    const [existing] = await db.select().from(attendanceSessions).where(eq(attendanceSessions.id, id)).limit(1);
    if (!existing) return NextResponse.json({ error: "Séance introuvable." }, { status: 404 });
    if (!isSuper && (!actor.schoolId || existing.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : séance hors de votre établissement." }, { status: 403 });
    }
    if (actor.role === ROLES.TEACHER) {
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope || !existing.class_id || !scope.classIds.has(existing.class_id)) {
        return NextResponse.json({ error: "Accès refusé : classe non affectée." }, { status: 403 });
      }
    }

    const nextStatus = parsed.data?.status === "ouvert" ? "ouvert" : "ferme";
    const closedAt = nextStatus === "ferme" ? new Date().toISOString() : null;
    const [updated] = await db
      .update(attendanceSessions)
      .set({ status: nextStatus, closed_at: closedAt })
      .where(eq(attendanceSessions.id, id))
      .returning();

    return NextResponse.json({ ok: true, session: updated });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
