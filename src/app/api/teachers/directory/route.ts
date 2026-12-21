import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { teachers } from "@/db/schema";
import { getSessionActor } from "@/lib/server/auth";
import { logAudit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { PERMISSIONS, ROLES, can, normalizeRole } from "@/lib/server/rbac";

export const dynamic = "force-dynamic";

/**
 * ANO-03 — Route dédiée du répertoire des enseignants (mise à jour & désactivation logique).
 *  • PUT    → met à jour une fiche enseignant (isolation école stricte, sans déplacer school_id/user_id).
 *  • DELETE → désactivation logique (`status: "inactif"`), préservant affectations et emplois du temps.
 * L'API générique `/api/data/teachers/[id]` reste strictement verrouillée (403).
 */
export async function PUT(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!can(actor.role, PERMISSIONS.USERS_UPDATE)) {
    return NextResponse.json(
      { error: "Accès refusé : modification de fiche enseignant réservée à l'administration." },
      { status: 403 },
    );
  }
  const isSuper = normalizeRole(actor.role) === ROLES.SUPER_ADMIN;

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = String(body.id ?? "").trim();
    if (!id) return NextResponse.json({ error: "Identifiant de fiche enseignant requis." }, { status: 400 });

    const [current] = await db.select().from(teachers).where(eq(teachers.id, id)).limit(1);
    if (!current) return NextResponse.json({ error: "Fiche enseignant introuvable." }, { status: 404 });

    if (!isSuper && (!actor.schoolId || current.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : enseignant hors de votre établissement." }, { status: 403 });
    }
    if (body.school_id !== undefined && String(body.school_id ?? "") !== String(current.school_id ?? "")) {
      return NextResponse.json(
        { error: "Modification de l'établissement interdite depuis le répertoire des enseignants." },
        { status: 403 },
      );
    }

    const ALLOWED_STATUS = new Set(["actif", "conge", "inactif"]);
    const patch: Record<string, unknown> = {};
    const strField = (key: string) => {
      if (!(key in body)) return;
      const v = body[key];
      patch[key] = v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
    };
    strField("first_name");
    strField("last_name");
    strField("gender");
    strField("email");
    strField("phone");
    strField("hire_date");

    if ("subject_names" in body) {
      const raw = body.subject_names;
      if (raw === null || raw === undefined || raw === "") {
        patch.subject_names = [];
      } else if (Array.isArray(raw)) {
        patch.subject_names = raw.map((x) => String(x).trim()).filter(Boolean);
      } else {
        patch.subject_names = String(raw).split(",").map((x) => x.trim()).filter(Boolean);
      }
    }

    if ("status" in body) {
      const nextStatus = String(body.status ?? "").trim();
      if (!ALLOWED_STATUS.has(nextStatus)) {
        return NextResponse.json({ error: "Statut enseignant invalide." }, { status: 400 });
      }
      patch.status = nextStatus;
    }

    if (!Object.keys(patch).length) {
      return NextResponse.json({ error: "Aucune modification fournie." }, { status: 400 });
    }

    const [updated] = await db.update(teachers).set(patch).where(eq(teachers.id, id)).returning();
    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: AUDIT_ACTIONS.USER_UPDATED,
      target_id: id,
      school_id: updated.school_id ?? null,
      metadata: { entity: "teacher", fields: Object.keys(patch) },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("[api/teachers/directory] PUT", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!can(actor.role, PERMISSIONS.USERS_DELETE)) {
    return NextResponse.json(
      { error: "Accès refusé : désactivation réservée à l'administration." },
      { status: 403 },
    );
  }
  const isSuper = normalizeRole(actor.role) === ROLES.SUPER_ADMIN;

  try {
    const body = (await req.json().catch(() => ({}))) as { id?: string };
    const id = String(body.id ?? new URL(req.url).searchParams.get("id") ?? "").trim();
    if (!id) return NextResponse.json({ error: "Identifiant de fiche enseignant requis." }, { status: 400 });

    const [current] = await db
      .select({ id: teachers.id, school_id: teachers.school_id, status: teachers.status })
      .from(teachers)
      .where(eq(teachers.id, id))
      .limit(1);
    if (!current) return NextResponse.json({ error: "Fiche enseignant introuvable." }, { status: 404 });
    if (!isSuper && (!actor.schoolId || current.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : enseignant hors de votre établissement." }, { status: 403 });
    }

    const [updated] = await db
      .update(teachers)
      .set({ status: "inactif" })
      .where(eq(teachers.id, id))
      .returning();

    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: AUDIT_ACTIONS.USER_SUSPENDED,
      target_id: id,
      school_id: current.school_id ?? null,
      metadata: { entity: "teacher", previous_status: current.status, logical_delete: true },
    });
    return NextResponse.json({ ok: true, id, status: updated.status, archived: true });
  } catch (error) {
    console.error("[api/teachers/directory] DELETE", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
