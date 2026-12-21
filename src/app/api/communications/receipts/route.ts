import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, communicationReceipts, messages } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { resolveRecipientAliasesForActor } from "@/lib/server/data";
import { ROLES, roleRank } from "@/lib/server/rbac";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * ACCUSÉS DE RÉCEPTION — chaque destinataire possède SON état (message_id, user_id).
 *
 * POST { message_id }   → marque le message comme lu par l'acteur (sans écraser les autres)
 * GET  ?message_id=…    → états de lecture (expéditeur/ADMIN = tous ; destinataire = le sien)
 * GET  ?summary=1       → synthèse par message autorisé (delivered, read, last_read_at, my_read_at)
 */

async function actorName(userId: string): Promise<string> {
  try {
    const rows = await db.select({ full_name: appUsers.full_name }).from(appUsers).where(eq(appUsers.id, userId)).limit(1);
    return String(rows[0]?.full_name ?? "").trim();
  } catch {
    return "";
  }
}

async function resolveAccess(
  message: typeof messages.$inferSelect,
  actor: { userId: string; role: string; schoolId: string | null },
  cachedAliases?: Set<string>,
  cachedName?: string,
) {
  const aliases = cachedAliases ?? (await resolveRecipientAliasesForActor(actor));
  const rid = message.recipient_id != null ? String(message.recipient_id) : "";
  const isRecipient = Boolean(rid && aliases.has(rid));
  const isSuper = actor.role === ROLES.SUPER_ADMIN;
  const isAdmin = roleRank(actor.role) >= roleRank(ROLES.ADMIN);
  const sameSchool = isSuper || (Boolean(actor.schoolId) && Boolean(message.school_id) && message.school_id === actor.schoolId);
  const name = cachedName ?? (roleRank(actor.role) >= roleRank(ROLES.TEACHER) ? await actorName(actor.userId) : "");
  // Sécurité anti-usurpation + isolation multi-établissements :
  // un ADMIN ne peut voir que les messages de SON établissement (sauf SUPER_ADMIN).
  const isSender =
    isSuper ||
    (isAdmin && sameSchool) ||
    (roleRank(actor.role) >= roleRank(ROLES.TEACHER) &&
      sameSchool &&
      Boolean(name) &&
      Boolean(message.sender_name) &&
      String(message.sender_name).trim() === name);
  return { isRecipient, isSender, isAdmin };
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "communication.use");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const parsed = await safeParseJson<{ message_id?: string }>(req);
  if (!parsed.ok) return parsed.response;
  const messageId = String(parsed.data?.message_id ?? "").trim();
  if (!messageId) return NextResponse.json({ error: "Message requis." }, { status: 400 });

  try {
    const rows = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    const message = rows[0];
    if (!message) return NextResponse.json({ error: "Message introuvable." }, { status: 404 });

    const { isRecipient, isSender } = await resolveAccess(message, actor.actor);
    if (!isRecipient && !isSender) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

    const now = new Date().toISOString();
    // Un accusé strictement par couple (message_id, user_id) — ne jamais écraser d'autres messages.
    const mine = await db
      .select({ id: communicationReceipts.id, delivered_at: communicationReceipts.delivered_at })
      .from(communicationReceipts)
      .where(
        and(
          eq(communicationReceipts.message_id, messageId),
          eq(communicationReceipts.user_id, actor.actor.userId),
        ),
      )
      .limit(1);

    if (!mine.length) {
      await db.insert(communicationReceipts).values({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        message_id: messageId,
        user_id: actor.actor.userId,
        school_id: message.school_id ?? actor.actor.schoolId ?? null,
        delivered_at: now,
        read_at: now,
      });
    } else {
      await db
        .update(communicationReceipts)
        .set({
          delivered_at: mine[0].delivered_at ?? now,
          read_at: now,
        })
        .where(eq(communicationReceipts.id, mine[0].id));
    }

    // Synchronise le statut principal lorsque le destinataire lit son message.
    if (isRecipient && message.status !== "read") {
      await db.update(messages).set({ status: "read" }).where(eq(messages.id, messageId));
    }

    const allForMsg = await db
      .select({ id: communicationReceipts.id, read_at: communicationReceipts.read_at })
      .from(communicationReceipts)
      .where(eq(communicationReceipts.message_id, messageId));

    const readCount = allForMsg.filter((r) => Boolean(r.read_at)).length;
    return NextResponse.json({
      ok: true,
      total: allForMsg.length,
      delivered_count: allForMsg.length,
      read_count: readCount,
      read_at: now,
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function GET(req: NextRequest) {
  const actor = await requirePermission(req, "communication.use");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  try {
    const url = new URL(req.url);
    const summaryMode = url.searchParams.get("summary") === "1";

    if (summaryMode) {
      const isSuper = actor.actor.role === ROLES.SUPER_ADMIN;
      const isAdmin = roleRank(actor.actor.role) >= roleRank(ROLES.ADMIN);
      const allMessages =
        isAdmin && !isSuper
          ? actor.actor.schoolId
            ? await db.select().from(messages).where(eq(messages.school_id, actor.actor.schoolId)).limit(500)
            : []
          : await db.select().from(messages).limit(500);
      const aliases = await resolveRecipientAliasesForActor(actor.actor);
      const name = roleRank(actor.actor.role) >= roleRank(ROLES.TEACHER) ? await actorName(actor.actor.userId) : "";

      const allowedIds: string[] = [];
      const senderIds = new Set<string>();
      for (const m of allMessages) {
        const rid = m.recipient_id != null ? String(m.recipient_id) : "";
        const isRec = Boolean(rid && aliases.has(rid));
        const sameSchool = isSuper || (Boolean(actor.actor.schoolId) && Boolean(m.school_id) && m.school_id === actor.actor.schoolId);
        const isSnd =
          isSuper ||
          (isAdmin && sameSchool) ||
          (roleRank(actor.actor.role) >= roleRank(ROLES.TEACHER) &&
            sameSchool &&
            Boolean(name) &&
            Boolean(m.sender_name) &&
            String(m.sender_name).trim() === name);
        if (isRec || isSnd) {
          allowedIds.push(m.id);
          if (isSnd) senderIds.add(m.id);
        }
      }

      if (!allowedIds.length) {
        return NextResponse.json({ summary: {} });
      }

      const rows = await db
        .select()
        .from(communicationReceipts)
        .where(inArray(communicationReceipts.message_id, allowedIds));

      const summary: Record<
        string,
        { delivered: number; read: number; last_delivered_at: string | null; last_read_at: string | null; my_read_at: string | null }
      > = {};

      for (const r of rows) {
        const isMine = r.user_id === actor.actor.userId;
        // Un destinataire non-expéditeur ne voit jamais l'état des autres utilisateurs.
        if (!senderIds.has(r.message_id) && !isMine) continue;
        const entry =
          summary[r.message_id] ??
          (summary[r.message_id] = {
            delivered: 0,
            read: 0,
            last_delivered_at: null,
            last_read_at: null,
            my_read_at: null,
          });
        entry.delivered += 1;
        if (r.delivered_at && (!entry.last_delivered_at || r.delivered_at > entry.last_delivered_at)) {
          entry.last_delivered_at = r.delivered_at;
        }
        if (r.read_at) {
          entry.read += 1;
          if (!entry.last_read_at || r.read_at > entry.last_read_at) {
            entry.last_read_at = r.read_at;
          }
          if (isMine) entry.my_read_at = r.read_at;
        }
      }

      return NextResponse.json({ summary });
    }

    const messageId = url.searchParams.get("message_id");
    if (!messageId) return NextResponse.json({ error: "Message requis." }, { status: 400 });

    const rows = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    const message = rows[0];
    if (!message) return NextResponse.json({ error: "Message introuvable." }, { status: 404 });

    const { isRecipient, isSender } = await resolveAccess(message, actor.actor);
    if (!isRecipient && !isSender) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

    // Anti-fuite : un destinataire non-expéditeur ne consulte QUE son propre accusé.
    const receipts = isSender
      ? await db.select().from(communicationReceipts).where(eq(communicationReceipts.message_id, messageId))
      : await db
          .select()
          .from(communicationReceipts)
          .where(
            and(
              eq(communicationReceipts.message_id, messageId),
              eq(communicationReceipts.user_id, actor.actor.userId),
            ),
          );

    const userIds = [...new Set(receipts.map((r) => r.user_id).filter(Boolean))];
    const users = userIds.length
      ? await db
          .select({ id: appUsers.id, full_name: appUsers.full_name, role: appUsers.role })
          .from(appUsers)
          .where(inArray(appUsers.id, userIds))
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const enriched = receipts.map((r) => ({
      ...r,
      user_name: userMap.get(r.user_id)?.full_name ?? "Utilisateur",
      user_role: userMap.get(r.user_id)?.role ?? null,
    }));

    const readCount = enriched.filter((r) => Boolean(r.read_at)).length;
    return NextResponse.json({
      rows: enriched,
      is_sender: isSender,
      delivered_count: enriched.length,
      read_count: readCount,
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
