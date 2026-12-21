import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appUsers } from "@/db/schema";
import { getSessionActor, createSession, revokeUserSessions, setSessionCookie } from "@/lib/server/auth";
import {
  hashPassword,
  verifyPassword,
  satisfiesPasswordPolicy,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  internalErrorResponse,
} from "@/lib/server/security";
import { getActiveEnvironment } from "@/lib/server/environment";
import { logAudit, AUDIT_ACTIONS } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

/**
 * PUT /api/auth/password { currentPassword, newPassword }
 *
 * Permet à tout utilisateur authentifié de modifier SON PROPRE mot de passe :
 *  - réauthentification obligatoire via `currentPassword` (scrypt / compat legacy SHA-256) ;
 *  - validation stricte de `newPassword` (8–128 caractères) ;
 *  - hachage scrypt + sel aléatoire ;
 *  - révocation des anciennes sessions et rotation d'une nouvelle session sécurisée ;
 *  - journalisation d'audit `PASSWORD_CHANGED` sans aucun secret.
 */
export async function PUT(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  try {
    const body = (await req.json().catch(() => ({}))) as {
      currentPassword?: string;
      newPassword?: string;
    };
    const current = String(body.currentPassword ?? "");
    const next = String(body.newPassword ?? "").trim();

    if (!current) {
      return NextResponse.json({ error: "Mot de passe actuel requis." }, { status: 400 });
    }
    if (!next || !satisfiesPasswordPolicy(next)) {
      return NextResponse.json(
        { error: `Le nouveau mot de passe doit contenir entre ${PASSWORD_MIN_LENGTH} et ${PASSWORD_MAX_LENGTH} caractères.` },
        { status: 400 },
      );
    }

    const rows = await db
      .select({ id: appUsers.id, password_hash: appUsers.password_hash })
      .from(appUsers)
      .where(eq(appUsers.id, actor.userId))
      .limit(1);
    const user = rows[0];
    const reauth = user ? await verifyPassword(current, user.password_hash) : { ok: false, needsRehash: false };
    if (!user || !reauth.ok) {
      return NextResponse.json({ error: "Mot de passe actuel incorrect." }, { status: 401 });
    }

    await db
      .update(appUsers)
      .set({
        password_hash: await hashPassword(next),
        must_change_password: false,
        updated_at: new Date().toISOString(),
      })
      .where(eq(appUsers.id, actor.userId));

    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: AUDIT_ACTIONS.PASSWORD_CHANGED,
      target_id: actor.userId,
      school_id: actor.schoolId ?? null,
    });

    const env = getActiveEnvironment();
    await revokeUserSessions(actor.userId, "password_change");
    const ns = await createSession({
      userId: actor.userId,
      role: actor.role,
      environment: env,
      userAgent: req.headers.get("user-agent"),
    });

    const res = NextResponse.json({
      ok: true,
      ...(env === "demo" ? { token: ns.token } : {}),
    });
    setSessionCookie(res, ns.token, ns.maxAge, req, env);
    return res;
  } catch (error) {
    return internalErrorResponse(error);
  }
}
