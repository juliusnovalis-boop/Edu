import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, classes, notifications, parentStudentLinks, students } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { getTeacherScope } from "@/lib/server/data";
import { createNotifications, type NotificationCategory, type NotificationPriority } from "@/lib/server/notifications";
import { ROLES } from "@/lib/server/rbac";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * CRÉATION DE NOTIFICATIONS — communication interne isolée par établissement.
 */

type Body = {
  scope?: "individual" | "class" | "parents" | "all";
  user_id?: string;
  class_id?: string;
  student_ids?: string[];
  category?: string;
  title?: string;
  body?: string;
  priority?: string;
  action_url?: string;
  related_type?: string;
  related_id?: string;
};

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "notifications.manage");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const parsed = await safeParseJson<Body>(req);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data ?? {};

  const title = String(d.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Titre requis." }, { status: 400 });

  const isSuper = actor.actor.role === ROLES.SUPER_ADMIN;
  const isTeacher = actor.actor.role === ROLES.TEACHER;
  const actorSchoolId = actor.actor.schoolId;

  if (!isSuper && !actorSchoolId) {
    return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
  }

  try {
    const scope = d.scope ?? "individual";
    const recipients = new Set<string>();
    const teacherScope = isTeacher ? await getTeacherScope(actor.actor.userId, actorSchoolId) : null;

    if (isTeacher && !teacherScope) {
      return NextResponse.json({ error: "Profil enseignant introuvable." }, { status: 403 });
    }

    const parentsOf = async (studentIds: string[]) => {
      if (!studentIds.length) return [];
      const links = await db.select().from(parentStudentLinks).where(inArray(parentStudentLinks.student_id, studentIds));
      return [...new Set(links.map((l) => l.parent_user_id))];
    };

    const studentsOfClass = async (classId: string) => {
      const [cls] = await db.select({ id: classes.id, school_id: classes.school_id }).from(classes).where(eq(classes.id, classId)).limit(1);
      if (!cls) return { ok: false as const, status: 404, error: "Classe introuvable." };
      if (!isSuper && cls.school_id !== actorSchoolId) {
        return { ok: false as const, status: 403, error: "Accès refusé : classe hors de votre établissement." };
      }
      if (isTeacher && !teacherScope!.classIds.has(classId)) {
        return { ok: false as const, status: 403, error: "Accès refusé : classe non affectée à cet enseignant." };
      }
      const rows = await db
        .select({ id: students.id, user_id: students.user_id })
        .from(students)
        .where(eq(students.class_id, classId));
      return { ok: true as const, rows };
    };

    if (scope === "individual") {
      if (!d.user_id) return NextResponse.json({ error: "Destinataire requis." }, { status: 400 });
      const targetUserId = String(d.user_id);
      const [targetUser] = await db
        .select({ id: appUsers.id, school_id: appUsers.school_id })
        .from(appUsers)
        .where(eq(appUsers.id, targetUserId))
        .limit(1);
      if (!targetUser) return NextResponse.json({ error: "Destinataire introuvable." }, { status: 404 });
      if (!isSuper && targetUser.school_id !== actorSchoolId) {
        return NextResponse.json({ error: "Accès refusé : destinataire hors de votre établissement." }, { status: 403 });
      }
      if (isTeacher) {
        const stuRow = await db.select({ id: students.id }).from(students).where(eq(students.user_id, targetUserId)).limit(1);
        const parentLinks = await db.select({ student_id: parentStudentLinks.student_id }).from(parentStudentLinks).where(eq(parentStudentLinks.parent_user_id, targetUserId));
        const isMyStudent = stuRow.length > 0 && teacherScope!.studentIds.has(String(stuRow[0].id));
        const isMyParent = parentLinks.some((l) => teacherScope!.studentIds.has(String(l.student_id)));
        if (!isMyStudent && !isMyParent && targetUserId !== actor.actor.userId) {
          return NextResponse.json({ error: "Accès refusé : destinataire hors de vos classes affectées." }, { status: 403 });
        }
      }
      recipients.add(targetUserId);
      const studentRow = await db.select({ id: students.id }).from(students).where(eq(students.user_id, targetUserId)).limit(1);
      if (studentRow.length) {
        (await parentsOf([studentRow[0].id])).forEach((p) => recipients.add(p));
      }
    } else if (scope === "class") {
      if (!d.class_id) return NextResponse.json({ error: "Classe requise." }, { status: 400 });
      const res = await studentsOfClass(String(d.class_id));
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      res.rows.forEach((r) => r.user_id && recipients.add(String(r.user_id)));
      (await parentsOf(res.rows.map((r) => r.id))).forEach((p) => recipients.add(p));
    } else if (scope === "parents") {
      let ids = (d.student_ids ?? []).map(String);
      if (!ids.length && d.class_id) {
        const res = await studentsOfClass(String(d.class_id));
        if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
        ids = res.rows.map((r) => r.id);
      }
      if (!ids.length) return NextResponse.json({ error: "Élèves requis." }, { status: 400 });
      const stuRows = await db
        .select({ id: students.id, school_id: students.school_id, class_id: students.class_id })
        .from(students)
        .where(inArray(students.id, ids));
      for (const s of stuRows) {
        if (!isSuper && s.school_id !== actorSchoolId) {
          return NextResponse.json({ error: "Accès refusé : élève hors de votre établissement." }, { status: 403 });
        }
        if (isTeacher && (!s.class_id || !teacherScope!.classIds.has(String(s.class_id)))) {
          return NextResponse.json({ error: "Accès refusé : élève hors de vos classes affectées." }, { status: 403 });
        }
      }
      (await parentsOf(stuRows.map((s) => s.id))).forEach((p) => recipients.add(p));
    } else if (scope === "all") {
      if (isTeacher) {
        return NextResponse.json({ error: "Diffusion globale réservée à la direction." }, { status: 403 });
      }
      const users = isSuper
        ? await db.select({ id: appUsers.id }).from(appUsers).where(ne(appUsers.status, "SUSPENDED"))
        : await db
            .select({ id: appUsers.id })
            .from(appUsers)
            .where(and(ne(appUsers.status, "SUSPENDED"), eq(appUsers.school_id, actorSchoolId as string)));
      users.forEach((u) => recipients.add(u.id));
    }

    if (!recipients.size) return NextResponse.json({ error: "Aucun destinataire." }, { status: 400 });

    const ids = [...recipients];
    const existing = await db
      .select({ user_id: notifications.user_id, title: notifications.title, related_id: notifications.related_id })
      .from(notifications)
      .where(and(inArray(notifications.user_id, ids), eq(notifications.title, title)));
    const seen = new Set(existing.map((n) => `${n.user_id}|${n.title}|${n.related_id ?? ""}`));
    const fresh = ids.filter((id) => !seen.has(`${id}|${title}|${d.related_id ?? ""}`));

    if (!fresh.length) {
      return NextResponse.json({ ok: true, created: 0, recipients: ids.length, deduplicated: true });
    }

    await createNotifications(
      fresh.map((userId) => ({
        userId,
        category: (d.category as NotificationCategory) ?? "ADMINISTRATION",
        title,
        body: d.body || undefined,
        priority: (d.priority as NotificationPriority) ?? "normal",
        actionUrl: d.action_url || undefined,
        relatedId: d.related_id || undefined,
        relatedType: d.related_type || undefined,
        schoolId: isSuper ? null : actorSchoolId,
      })),
    );

    return NextResponse.json({ ok: true, created: fresh.length, recipients: ids.length, deduplicated: fresh.length !== ids.length });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
