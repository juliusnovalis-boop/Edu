import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/server/auth";
import { markAllRead } from "@/lib/server/notifications";
import { PERMISSIONS } from "@/lib/server/rbac";
import {
  clientIp,
  ensureRateLimitSchema,
  internalErrorResponse,
  loginRateLimiter,
  SENSITIVE_ENDPOINT_LIMIT,
} from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * MODULE 10 — POST /api/notifications/read-all
 * Marque toutes les notifications de l'acteur authentifié comme lues.
 */
export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, PERMISSIONS.NOTIFICATIONS_READ);
  if ("error" in actor) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  try {
    await ensureRateLimitSchema();
    const rl = await loginRateLimiter.checkEndpoint(
      clientIp(req),
      "notifications:read-all",
      SENSITIVE_ENDPOINT_LIMIT,
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de requêtes. Réessayez plus tard." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
      );
    }

    await markAllRead(actor.actor.userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
