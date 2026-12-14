import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, communicationReceipts, messages } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * ACCUSÉS DE RÉCEPTION — chaque destinataire possède SON état.
 *
 * POST { message_id }        → marque le message comme lu par l'acteur
 * GET  ?message_id=…         → états de lecture (expéditeur concerné
 *                              ou destinataire uniquement, anti-IDOR)
 */


async function actorName(userId: string): Promise<string> {
  try {
    const rows = await db.select({ full_name: appUsers.full_name }).from(appUsers).where(eq(appUsers.id, userId)).limit(1);
    return String(rows[0]?.full_name ?? "");
  } catch {
    return "";
  }
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "communication.use");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const parsed = await safeParseJson<{ message_id?: string }>(req);
  if (!parsed.ok) return parsed.response;
  const messageId = String(parsed.data?.message_id ?? "");
  if (!messageId) return NextResponse.json({ error: "Message requis." }, { status: 400 });

  try {
    const rows = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    const message = rows[0];
    if (!message) return NextResponse.json({ error: "Message introuvable." }, { status: 404 });

    const isRecipient = String(message.recipient_id ?? "") === actor.actor.userId;
    const isSender =
      (Boolean(message.sender_name) && String(message.sender_name) === (await actorName(actor.actor.userId))) ||
      actor.actor.role === "ADMIN" ||
      actor.actor.role === "SUPER_ADMIN"; // la direction est l'expéditeur des messages
    if (!isRecipient && !isSender) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

    const now = new Date().toISOString();
    const existing = await db
      .select({ id: communicationReceipts.id })
      .from(communicationReceipts)
      .where(eq(communicationReceipts.message_id, messageId))
      .limit(50);

    // Un accusé par (message, destinataire) : on ne crée que pour l'acteur.
    const mine = await db
      .select({ id: communicationReceipts.id })
      .from(communicationReceipts)
      .where(eq(communicationReceipts.user_id, actor.actor.userId));

    if (!mine.length) {
      await db.insert(communicationReceipts).values({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        message_id: messageId,
        user_id: actor.actor.userId,
        delivered_at: now,
        read_at: now,
      });
    } else {
      await db
        .update(communicationReceipts)
        .set({ read_at: now })
        .where(eq(communicationReceipts.user_id, actor.actor.userId));
    }

    return NextResponse.json({ ok: true, total: existing.length + 1 });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function GET(req: NextRequest) {
  const actor = await requirePermission(req, "communication.use");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  try {
    const messageId = new URL(req.url).searchParams.get("message_id");
    if (!messageId) return NextResponse.json({ error: "Message requis." }, { status: 400 });

    const rows = await db.select().from(messages).where(eq(messages.id, messageId)).limit(1);
    const message = rows[0];
    if (!message) return NextResponse.json({ error: "Message introuvable." }, { status: 404 });

    const isRecipient = String(message.recipient_id ?? "") === actor.actor.userId;
    const isSender =
      (Boolean(message.sender_name) && String(message.sender_name) === (await actorName(actor.actor.userId))) ||
      actor.actor.role === "ADMIN" ||
      actor.actor.role === "SUPER_ADMIN";
    if (!isRecipient && !isSender) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });

    const receipts = await db.select().from(communicationReceipts).where(eq(communicationReceipts.message_id, messageId));
    return NextResponse.json({ rows: receipts, is_sender: isSender });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
