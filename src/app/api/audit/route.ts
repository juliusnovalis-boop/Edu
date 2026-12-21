import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { PERMISSIONS, ROLES } from "@/lib/server/rbac";
import {
  clientIp,
  internalErrorResponse,
  loginRateLimiter,
  SENSITIVE_ENDPOINT_LIMIT,
  ensureRateLimitSchema,
} from "@/lib/server/security";

export const dynamic = "force-dynamic";

/** GET /api/audit — journal d'audit (SUPER_ADMIN global ; ADMIN strictement son établissement). */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.AUDIT_READ);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  await ensureRateLimitSchema();
  const rl = await loginRateLimiter.checkEndpoint(clientIp(req), "audit:get", SENSITIVE_ENDPOINT_LIMIT);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  try {
    const isSuper = auth.actor.role === ROLES.SUPER_ADMIN;
    if (!isSuper && !auth.actor.schoolId) {
      return NextResponse.json([]);
    }
    const url = new URL(req.url);
    const rawLimit = url.searchParams.get("limit");
    let limit = 100;
    if (rawLimit !== null) {
      const trimmedLimit = rawLimit.trim();
      if (!/^\d+$/.test(trimmedLimit)) {
        return NextResponse.json(
          { error: "Paramètre limit invalide (entier entre 1 et 500 requis)." },
          { status: 400 },
        );
      }
      const parsedLimit = Number(trimmedLimit);
      if (!Number.isSafeInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 500) {
        return NextResponse.json(
          { error: "Paramètre limit invalide (entier entre 1 et 500 requis)." },
          { status: 400 },
        );
      }
      limit = parsedLimit;
    }
    const rows = isSuper
      ? await db.select().from(auditLogs).orderBy(desc(auditLogs.created_at)).limit(limit)
      : await db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.school_id, auth.actor.schoolId as string))
          .orderBy(desc(auditLogs.created_at))
          .limit(limit);

    return NextResponse.json(rows);
  } catch (error) {
    return internalErrorResponse(error);
  }
}
