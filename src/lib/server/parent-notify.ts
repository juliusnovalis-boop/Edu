import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { messages, notifications, parentStudentLinks, students } from "@/db/schema";
import { createNotifications, type NotificationCategory, type NotificationPriority } from "./notifications";

/* ══════════════════════════════════════════════════════════════════
 *  RÉPLICATION PARENT — « tout ce qui concerne un élève arrive aussi
 *  sur le compte parent relié ».
 *
 *  Aucun envoi externe (pas de Gmail) : tout passe par le centre de
 *  notifications et la messagerie INTERNE de l'application, afin que
 *  le suivi des parents reste transparent, horodaté et consultable
 *  dans l'app.
 * ══════════════════════════════════════════════════════════════════
 */

type Row = Record<string, unknown>;

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Comptes parents reliés à une fiche élève. */
export async function parentUserIdsFor(studentId: string | null | undefined): Promise<string[]> {
  if (!studentId) return [];
  const links = await db.select().from(parentStudentLinks).where(eq(parentStudentLinks.student_id, studentId));
  return [...new Set(links.map((l) => l.parent_user_id).filter(Boolean))];
}

/** Comptes parents reliés à l'élève propriétaire d'un compte utilisateur. */
export async function parentUserIdsForUser(userId: string | null | undefined): Promise<string[]> {
  if (!userId) return [];
  const rows = await db.select({ id: students.id }).from(students).where(eq(students.user_id, userId)).limit(1);
  if (!rows.length) return [];
  return parentUserIdsFor(rows[0].id);
}

async function notify(userIds: string[], input: {
  category: NotificationCategory;
  title: string;
  body?: string;
  priority?: NotificationPriority;
  actionUrl?: string;
  relatedId?: string;
  relatedType?: string;
}): Promise<void> {
  if (!userIds.length) return;
  await createNotifications(userIds.map((userId) => ({ userId, ...input })));
}

/** Copie une notification d'administration vers les parents de l'élève visé. */
export async function fanOutNotificationToParents(row: Row): Promise<string[]> {
  try {
    const relatedType = String(row.related_type ?? "");
    const studentId = relatedType === "student" ? String(row.related_id ?? "") : null;
    const parents = studentId ? await parentUserIdsFor(studentId) : await parentUserIdsForUser(String(row.user_id ?? ""));
    const targets = parents.filter((p) => p !== String(row.user_id ?? ""));
    if (!targets.length) return [];

    const title = String(row.title ?? "Notification");
    await notify(targets, {
      category: (row.category as NotificationCategory) ?? "ADMINISTRATION",
      title: `Élève · ${title}`,
      body: row.body ? String(row.body) : undefined,
      priority: (row.priority as NotificationPriority) ?? "normal",
      actionUrl: row.action_url ? String(row.action_url) : undefined,
      relatedId: row.related_id ? String(row.related_id) : undefined,
      relatedType: relatedType || undefined,
    });
    return targets;
  } catch {
    return [];
  }
}

/** Copie un message d'administration vers les parents (+ notification interne). */
export async function fanOutMessageToParents(row: Row): Promise<string[]> {
  try {
    if (String(row.recipient_type ?? "") !== "student") return [];
    const parents = await parentUserIdsFor(String(row.recipient_id ?? ""));
    if (!parents.length) return [];

    const now = new Date().toISOString();
    const subject = `[Parent] ${String(row.subject ?? "Message de l'établissement")}`;
    await db.insert(messages).values(
      parents.map((parentId) => ({
        id: newId(),
        sender_name: row.sender_name ? String(row.sender_name) : "Direction",
        recipient_id: parentId,
        recipient_type: "parent",
        subject,
        body: row.body ? String(row.body) : null,
        status: "unread",
        date: row.date ? String(row.date) : now.slice(0, 10),
        created_at: now,
      })),
    );

    await notify(parents, {
      category: "MESSAGE",
      title: subject,
      body: row.body ? String(row.body) : undefined,
      priority: "normal",
      actionUrl: "/communication",
      relatedId: row.id ? String(row.id) : undefined,
      relatedType: "message",
    });
    return parents;
  } catch {
    return [];
  }
}

/** Notifications de masse déjà destinées à plusieurs utilisateurs : recopie parents. */
export async function fanOutExistingNotification(notificationId: string): Promise<string[]> {
  try {
    const rows = await db.select().from(notifications).where(eq(notifications.id, notificationId)).limit(1);
    if (!rows.length) return [];
    return fanOutNotificationToParents(rows[0] as Row);
  } catch {
    return [];
  }
}

export async function parentIdsForStudents(studentIds: string[]): Promise<string[]> {
  if (!studentIds.length) return [];
  const links = await db.select().from(parentStudentLinks).where(inArray(parentStudentLinks.student_id, studentIds));
  return [...new Set(links.map((l) => l.parent_user_id).filter(Boolean))];
}
