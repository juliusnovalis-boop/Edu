import { NextRequest, NextResponse } from "next/server";
import { eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, notifications, parentStudentLinks, students } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { createNotifications, type NotificationCategory, type NotificationPriority } from "@/lib/server/notifications";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * CRÉATION DE NOTIFICATIONS — communication interne (aucun service externe).
 *
 * POST { scope: "individual" | "class" | "parents" | "all",
 *        user_id?, class_id?, student_ids?,
 *        category, title, body?, priority?, action_url?,
 *        related_type?, related_id? }
 *
 * • individual → un destinataire ;
 * • class      → élèves de la classe + leurs parents ;
 * • parents    → parents des élèves sélectionnés (ou d'une classe) ;
 * • all        → tous les comptes actifs.
 *
 * Déduplication : un même (destinataire, titre, entité liée) n'est
 * jamais notifié deux fois — familles multi-enfants non doublonnées.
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

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "notifications.manage");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const parsed = await safeParseJson<Body>(req);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data ?? {};

  const title = String(d.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Titre requis." }, { status: 400 });

  try {
    const scope = d.scope ?? "individual";
    const recipients = new Set<string>();

    const parentsOf = async (studentIds: string[]) => {
      if (!studentIds.length) return [];
      const links = await db.select().from(parentStudentLinks).where(inArray(parentStudentLinks.student_id, studentIds));
      return [...new Set(links.map((l) => l.parent_user_id))];
    };

    const studentsOfClass = async (classId: string) => {
      const rows = await db.select({ id: students.id, user_id: students.user_id }).from(students).where(eq(students.class_id, classId));
      return rows;
    };

    if (scope === "individual") {
      if (!d.user_id) return NextResponse.json({ error: "Destinataire requis." }, { status: 400 });
      recipients.add(String(d.user_id));
    } else if (scope === "class") {
      if (!d.class_id) return NextResponse.json({ error: "Classe requise." }, { status: 400 });
      const rows = await studentsOfClass(String(d.class_id));
      rows.forEach((r) => r.user_id && recipients.add(String(r.user_id)));
      (await parentsOf(rows.map((r) => r.id))).forEach((p) => recipients.add(p));
    } else if (scope === "parents") {
      let ids = (d.student_ids ?? []).map(String);
      if (!ids.length && d.class_id) ids = (await studentsOfClass(String(d.class_id))).map((r) => r.id);
      if (!ids.length) return NextResponse.json({ error: "Élèves requis." }, { status: 400 });
      (await parentsOf(ids)).forEach((p) => recipients.add(p));
    } else if (scope === "all") {
      const users = await db.select({ id: appUsers.id }).from(appUsers).where(ne(appUsers.status, "SUSPENDED"));
      users.forEach((u) => recipients.add(u.id));
    }

    if (!recipients.size) return NextResponse.json({ error: "Aucun destinataire." }, { status: 400 });

    // Déduplication : même titre + même entité déjà notifiée à ce destinataire.
    const ids = [...recipients];
    const existing = await db
      .select({ user_id: notifications.user_id, title: notifications.title, related_id: notifications.related_id })
      .from(notifications)
      .where(inArray(notifications.user_id, ids));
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
      })),
    );

    return NextResponse.json({ ok: true, created: fresh.length, recipients: ids.length, deduplicated: fresh.length !== ids.length });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export const unusedNewId = newId;
