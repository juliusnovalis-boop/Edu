import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, classes, students } from "@/db/schema";
import { getSessionActor, createStudentFiche } from "@/lib/server/auth";
import { logAudit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { PERMISSIONS, ROLES, can, normalizeRole } from "@/lib/server/rbac";

export const dynamic = "force-dynamic";

/**
 * Routes dédiées du Répertoire des élèves.
 *
 * Règle métier ABSOLUE : la Gestion des accès est la source de l'identité d'un
 * élève (compte STUDENT). Le Répertoire ne crée JAMAIS de fiche orpheline.
 *   GET   → comptes STUDENT de l'établissement SANS fiche (CAS A) + fiches
 *           orphelines historiques (réconciliation, jamais supprimées).
 *   POST  → créer une fiche métier LIÉE à un compte STUDENT existant (CAS A).
 *   PATCH → lier une fiche orpheline historique à un compte STUDENT (réconciliation).
 *
 * Multi-tenant : autorité = ACTEUR SERVEUR (schoolId du contexte), jamais un
 * schoolId fourni par le client.
 */

type DirectoryAccount = {
  id: string;
  login_id: string;
  full_name: string;
  email: string | null;
  school_id: string | null;
};

export async function GET(req: NextRequest) {
  const auth = await requireDirectoryAuth(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;

  try {
    const isSuper = normalizeRole(actor.role) === ROLES.SUPER_ADMIN;
    const schoolFilter = isSuper ? undefined : eq(appUsers.school_id, actor.schoolId ?? "__none__");

    // 1) Comptes STUDENT de l'établissement SANS fiche (CAS A).
    const unlinkedRows = await db
      .select({
        id: appUsers.id,
        login_id: appUsers.login_id,
        full_name: appUsers.full_name,
        email: appUsers.email,
        school_id: appUsers.school_id,
      })
      .from(appUsers)
      .leftJoin(students, eq(appUsers.id, students.user_id))
      .where(and(eq(appUsers.role, ROLES.STUDENT), isNull(students.user_id), ...(schoolFilter ? [schoolFilter] : [])));

    // 2) Fiches orphelines historiques (user_id null) → « À réconcilier » (isolées par établissement).
    const orphanRows = isSuper
      ? await db.select().from(students).where(isNull(students.user_id))
      : actor.schoolId
        ? await db.select().from(students).where(and(isNull(students.user_id), eq(students.school_id, actor.schoolId)))
        : [];

    const unlinked: DirectoryAccount[] = unlinkedRows.map((a) => ({
      id: a.id,
      login_id: a.login_id ?? "",
      full_name: a.full_name ?? "",
      email: a.email ?? null,
      school_id: a.school_id ?? null,
    }));

    return NextResponse.json({ unlinked, orphanFiches: orphanRows });
  } catch (error) {
    console.error("[api/students/directory] GET", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/** CAS A — créer une fiche métier liée à un compte STUDENT existant (jamais orpheline). */
export async function POST(req: NextRequest) {
  const auth = await requireDirectoryAuth(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const body = (await req.json()) as {
      accountId?: string;
      first_name?: string;
      last_name?: string;
      gender?: string;
      birth_date?: string;
      matricule?: string;
      class_id?: string;
      school_year?: string;
      status?: string;
    };
    const accountId = String(body.accountId ?? "").trim();
    if (!accountId) return NextResponse.json({ error: "Compte STUDENT requis." }, { status: 400 });

    const accounts = await db
      .select({ id: appUsers.id, role: appUsers.role, school_id: appUsers.school_id })
      .from(appUsers)
      .where(eq(appUsers.id, accountId))
      .limit(1);
    const account = accounts[0];
    if (!account || normalizeRole(account.role) !== ROLES.STUDENT) {
      return NextResponse.json({ error: "Compte STUDENT introuvable." }, { status: 404 });
    }
    const isSuper = normalizeRole(auth.actor.role) === ROLES.SUPER_ADMIN;
    if (!isSuper && account.school_id !== auth.actor.schoolId) {
      return NextResponse.json({ error: "Accès refusé : hors établissement." }, { status: 403 });
    }

    const targetSchoolId = account.school_id ?? auth.actor.schoolId ?? null;
    const requestedClassId = body.class_id ? String(body.class_id).trim() : null;
    if (requestedClassId) {
      const [cls] = await db
        .select({ id: classes.id, school_id: classes.school_id })
        .from(classes)
        .where(eq(classes.id, requestedClassId))
        .limit(1);
      if (!cls) {
        return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
      }
      if (!isSuper) {
        if (!targetSchoolId || !cls.school_id || cls.school_id !== targetSchoolId) {
          return NextResponse.json(
            { error: "Accès refusé : classe hors de votre établissement." },
            { status: 403 },
          );
        }
      } else if (targetSchoolId && cls.school_id && cls.school_id !== targetSchoolId) {
        return NextResponse.json(
          { error: "La classe appartient à un autre établissement." },
          { status: 400 },
        );
      }
    }

    // Un seul compte → une seule fiche (user_id UNIQUE), vérifié et inséré en transaction.
    const result = await db.transaction(async (tx) => {
      const existing = await tx.select({ id: students.id }).from(students).where(eq(students.user_id, accountId)).limit(1);
      if (existing.length) {
        return { conflict: true as const };
      }
      const created = await createStudentFiche(tx, {
        user_id: accountId,
        school_id: targetSchoolId,
        first_name: body.first_name ? String(body.first_name).trim() : "",
        last_name: body.last_name ? String(body.last_name).trim() : "",
        gender: body.gender ? String(body.gender).trim() : null,
        birth_date: body.birth_date ? String(body.birth_date).trim() : null,
        matricule: body.matricule ? String(body.matricule).trim() : null,
        class_id: requestedClassId,
        school_year: body.school_year ? String(body.school_year).trim() : null,
        status: body.status ? String(body.status).trim() : "actif",
      });
      return { conflict: false as const, created };
    });
    if (result.conflict) {
      return NextResponse.json({ error: "Ce compte dispose déjà d'une fiche élève." }, { status: 409 });
    }
    return NextResponse.json(result.created, { status: 201 });
  } catch (error) {
    console.error("[api/students/directory] POST", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/** Réconciliation — lier une fiche orpheline historique à un compte STUDENT (jamais supprimée). */
export async function PATCH(req: NextRequest) {
  const auth = await requireDirectoryAuth(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const body = (await req.json()) as { studentId?: string; accountId?: string };
    const studentId = String(body.studentId ?? "").trim();
    const accountId = String(body.accountId ?? "").trim();
    if (!studentId || !accountId) {
      return NextResponse.json({ error: "Fiche et compte STUDENT requis." }, { status: 400 });
    }

    // La fiche doit être orpheline (user_id null) pour être réconciliable.
    const fiches = await db
      .select({ id: students.id, user_id: students.user_id, school_id: students.school_id })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);
    const fiche = fiches[0];
    if (!fiche) return NextResponse.json({ error: "Fiche introuvable." }, { status: 404 });
    if (fiche.user_id) {
      return NextResponse.json({ error: "Cette fiche est déjà liée à un compte." }, { status: 409 });
    }

    const accounts = await db
      .select({ id: appUsers.id, role: appUsers.role, school_id: appUsers.school_id })
      .from(appUsers)
      .where(eq(appUsers.id, accountId))
      .limit(1);
    const account = accounts[0];
    if (!account || normalizeRole(account.role) !== ROLES.STUDENT) {
      return NextResponse.json({ error: "Compte STUDENT introuvable." }, { status: 404 });
    }
    const isSuper = normalizeRole(auth.actor.role) === ROLES.SUPER_ADMIN;
    if (!isSuper && account.school_id !== auth.actor.schoolId) {
      return NextResponse.json({ error: "Accès refusé : hors établissement." }, { status: 403 });
    }
    if (!isSuper && fiche.school_id && fiche.school_id !== auth.actor.schoolId) {
      return NextResponse.json({ error: "Accès refusé : fiche hors de votre établissement." }, { status: 403 });
    }

    const alreadyLinked = await db.select({ id: students.id }).from(students).where(eq(students.user_id, accountId)).limit(1);
    if (alreadyLinked.length) {
      return NextResponse.json({ error: "Ce compte dispose déjà d'une fiche élève." }, { status: 409 });
    }

    const [updated] = await db
      .update(students)
      .set({ user_id: accountId, school_id: fiche.school_id ?? account.school_id ?? auth.actor.schoolId ?? null })
      .where(eq(students.id, studentId))
      .returning();
    return NextResponse.json(updated);
  } catch (error) {
    console.error("[api/students/directory] PATCH", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/**
 * ANO-03 — Mise à jour d'une fiche élève via la route dédiée (permissions + isolation école + class_id).
 * Ne modifie jamais `school_id` ni `user_id` silencieusement.
 */
export async function PUT(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!can(actor.role, PERMISSIONS.USERS_UPDATE)) {
    return NextResponse.json({ error: "Accès refusé : modification de fiche élève réservée à l'administration." }, { status: 403 });
  }
  const isSuper = normalizeRole(actor.role) === ROLES.SUPER_ADMIN;

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const id = String(body.id ?? "").trim();
    if (!id) return NextResponse.json({ error: "Identifiant de fiche élève requis." }, { status: 400 });

    const [current] = await db.select().from(students).where(eq(students.id, id)).limit(1);
    if (!current) return NextResponse.json({ error: "Fiche élève introuvable." }, { status: 404 });

    if (!isSuper && (!actor.schoolId || current.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : élève hors de votre établissement." }, { status: 403 });
    }
    if (body.school_id !== undefined && String(body.school_id ?? "") !== String(current.school_id ?? "")) {
      return NextResponse.json(
        { error: "Modification de l'établissement interdite depuis le répertoire des élèves." },
        { status: 403 },
      );
    }

    const ALLOWED_STATUS = new Set(["actif", "suspendu", "transfere", "diplome"]);
    const patch: Record<string, unknown> = {};
    const strField = (key: string) => {
      if (!(key in body)) return;
      const v = body[key];
      patch[key] = v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
    };
    strField("first_name");
    strField("last_name");
    strField("gender");
    strField("birth_date");
    strField("matricule");
    strField("parent_name");
    strField("parent_phone");
    strField("parent_email");
    strField("address");
    strField("school_year");

    if ("status" in body) {
      const nextStatus = String(body.status ?? "").trim();
      if (!ALLOWED_STATUS.has(nextStatus)) {
        return NextResponse.json({ error: "Statut élève invalide." }, { status: 400 });
      }
      patch.status = nextStatus;
    }

    if ("class_id" in body) {
      const rawClassId = body.class_id ? String(body.class_id).trim() : null;
      if (rawClassId) {
        const [cls] = await db
          .select({ id: classes.id, school_id: classes.school_id })
          .from(classes)
          .where(eq(classes.id, rawClassId))
          .limit(1);
        if (!cls) return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
        if (!isSuper) {
          if (!current.school_id || !cls.school_id || cls.school_id !== current.school_id) {
            return NextResponse.json({ error: "Accès refusé : classe hors de votre établissement." }, { status: 403 });
          }
        } else if (current.school_id && cls.school_id && cls.school_id !== current.school_id) {
          return NextResponse.json({ error: "La classe appartient à un autre établissement." }, { status: 400 });
        }
      }
      patch.class_id = rawClassId;
    }

    if (!Object.keys(patch).length) {
      return NextResponse.json({ error: "Aucune modification fournie." }, { status: 400 });
    }

    const [updated] = await db.update(students).set(patch).where(eq(students.id, id)).returning();
    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: AUDIT_ACTIONS.USER_UPDATED,
      target_id: id,
      school_id: updated.school_id ?? null,
      metadata: { entity: "student", fields: Object.keys(patch) },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("[api/students/directory] PUT", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/**
 * ANO-03 — Désactivation logique d'une fiche élève (préserve les notes, présences,
 * paiements et liens parent-enfant — aucune suppression physique destructive).
 */
export async function DELETE(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!can(actor.role, PERMISSIONS.USERS_DELETE)) {
    return NextResponse.json({ error: "Accès refusé : désactivation réservée à l'administration." }, { status: 403 });
  }
  const isSuper = normalizeRole(actor.role) === ROLES.SUPER_ADMIN;

  try {
    const body = (await req.json().catch(() => ({}))) as { id?: string };
    const id = String(body.id ?? new URL(req.url).searchParams.get("id") ?? "").trim();
    if (!id) return NextResponse.json({ error: "Identifiant de fiche élève requis." }, { status: 400 });

    const [current] = await db
      .select({ id: students.id, school_id: students.school_id, status: students.status })
      .from(students)
      .where(eq(students.id, id))
      .limit(1);
    if (!current) return NextResponse.json({ error: "Fiche élève introuvable." }, { status: 404 });
    if (!isSuper && (!actor.schoolId || current.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : élève hors de votre établissement." }, { status: 403 });
    }

    const [updated] = await db
      .update(students)
      .set({ status: "suspendu" })
      .where(eq(students.id, id))
      .returning();

    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: AUDIT_ACTIONS.USER_SUSPENDED,
      target_id: id,
      school_id: current.school_id ?? null,
      metadata: { entity: "student", previous_status: current.status, logical_delete: true },
    });
    return NextResponse.json({ ok: true, id, status: updated.status, archived: true });
  } catch (error) {
    console.error("[api/students/directory] DELETE", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

/**
 * createStudentFiche est centralisé dans src/lib/server/auth.ts (réutilisé par la
 * création atomique depuis /api/auth/users et par ce répertoire).
 */
async function requireDirectoryAuth(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return { error: "Non authentifié", status: 401 } as const;
  const role = normalizeRole(actor.role);
  // Répertoire géré par le personnel (SUPER_ADMIN / ADMIN / TEACHER) : on s'appuie
  // sur users.create (déjà attribué à ces rôles), cohérent avec la Gestion des accès.
  if (!can(role, PERMISSIONS.USERS_CREATE)) {
    return { error: "Accès refusé", status: 403 } as const;
  }
  return { actor } as const;
}
