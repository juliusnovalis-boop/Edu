import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, establishments, students, teachers, parentStudentLinks } from "@/db/schema";
import {
  requirePermission,
  genLoginId,
  genPassword,
  newUserId,
  createStudentFiche,
  createTeacherFiche,
  revokeUserSessions,
} from "@/lib/server/auth";
import { establishmentExists } from "@/lib/server/data";
import { acquireAccountLock } from "@/lib/server/account-lock";
import { hashPassword } from "@/lib/server/security";
import { PERMISSIONS, ROLES, CREATABLE_ROLES, normalizeRole, normalizeStatus, roleRank } from "@/lib/server/rbac";
import { logAudit, AUDIT_ACTIONS } from "@/lib/server/audit";

export const dynamic = "force-dynamic";

/** Scinde « Prénom NOM » → { first_name, last_name } (le prénom = le 1er mot). */
function splitFullName(fullName: string): { first_name: string; last_name: string } {
  const trimmed = String(fullName).trim();
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { first_name: trimmed, last_name: "" };
  return { first_name: parts[0], last_name: parts.slice(1).join(" ") };
}

type PublicUser = {
  id: string;
  login_id: string;
  full_name: string;
  email: string | null;
  role: string;
  status: string;
  school_id: string | null;
  school_name: string | null;
  created_at: string | null;
  last_login_at: string | null;
};

function publicRow(u: typeof appUsers.$inferSelect, schoolName?: string | null): PublicUser {
  return {
    id: u.id,
    login_id: u.login_id ?? "",
    full_name: u.full_name ?? "",
    email: u.email ?? null,
    role: normalizeRole(u.role),
    status: normalizeStatus(u.status),
    school_id: u.school_id ?? null,
    school_name: schoolName ?? null,
    created_at: u.created_at ?? null,
    last_login_at: u.last_login_at ?? null,
  };
}

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.USERS_READ);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;

  // La liste des comptes est réservée à ADMIN (son établissement) et SUPER_ADMIN (global).
  if (roleRank(actor.role) < roleRank(ROLES.ADMIN)) {
    return NextResponse.json({ error: "Accès refusé : gestion des comptes réservée à l'administration." }, { status: 403 });
  }
  const isSuper = actor.role === ROLES.SUPER_ADMIN;
  if (!isSuper && !actor.schoolId) {
    return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
  }

  const cols = {
    id: appUsers.id,
    login_id: appUsers.login_id,
    full_name: appUsers.full_name,
    email: appUsers.email,
    role: appUsers.role,
    status: appUsers.status,
    school_id: appUsers.school_id,
    last_login_at: appUsers.last_login_at,
    created_at: appUsers.created_at,
    school_name: establishments.name,
  };
  const base = () =>
    db.select(cols).from(appUsers).leftJoin(establishments, eq(appUsers.school_id, establishments.id));

  const requestedSchool = new URL(req.url).searchParams.get("school_id")?.trim() || null;
  if (!isSuper && requestedSchool && requestedSchool !== actor.schoolId) {
    return NextResponse.json({ error: "Accès refusé : hors établissement." }, { status: 403 });
  }

  const rows = isSuper
    ? requestedSchool
      ? await base().where(eq(appUsers.school_id, requestedSchool)).orderBy(appUsers.created_at)
      : await base().orderBy(appUsers.created_at)
    : await base().where(eq(appUsers.school_id, actor.schoolId as string)).orderBy(appUsers.created_at);

  return NextResponse.json(
    rows.map((r) => ({
      id: r.id,
      login_id: r.login_id ?? "",
      full_name: r.full_name ?? "",
      email: r.email ?? null,
      role: normalizeRole(r.role),
      status: normalizeStatus(r.status),
      school_id: r.school_id ?? null,
      school_name: r.school_name ?? null,
      created_at: r.created_at ?? null,
      last_login_at: r.last_login_at ?? null,
    })),
  );
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.USERS_CREATE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;

  try {
    const { full_name, role, email, school_id } = (await req.json()) as {
      full_name?: string;
      role?: string;
      email?: string;
      school_id?: string | null;
    };

    if (!role || !String(role).trim()) {
      return NextResponse.json({ error: "Rôle requis pour la création de compte." }, { status: 400 });
    }

    // Refuse les rôles inconnus plutôt que de les rabattre silencieusement vers STUDENT.
    const rawRole = String(role).trim().toUpperCase();
    const KNOWN_INPUT_ROLES = new Set<string>([
      "SUPER_ADMIN", "ADMIN", "TEACHER", "STUDENT", "PARENT",
      "ENSEIGNANT", "ELEVE", "DIRECTEUR", "SUPERADMIN",
    ]);
    if (!KNOWN_INPUT_ROLES.has(rawRole)) {
      return NextResponse.json({ error: "Rôle invalide." }, { status: 400 });
    }

    // Politique Décision 2 (anti-escalade stricte) :
    //  • SUPER_ADMIN -> ADMIN, TEACHER, STUDENT, PARENT
    //  • ADMIN       -> TEACHER, STUDENT, PARENT (dans son établissement uniquement)
    //  • TEACHER / STUDENT / PARENT -> aucun
    const finalRole = normalizeRole(role);
    const assignable = CREATABLE_ROLES[normalizeRole(actor.role)];
    if (!assignable.includes(finalRole)) {
      return NextResponse.json(
        { error: `Votre rôle (${actor.role}) ne permet pas de créer des comptes ${finalRole}.` },
        { status: 403 },
      );
    }

    if (!String(full_name ?? "").trim()) {
      return NextResponse.json({ error: "Nom complet requis." }, { status: 400 });
    }

    const isSuper = actor.role === ROLES.SUPER_ADMIN;
    const requestedSchoolId = school_id ? String(school_id).trim() : null;
    let targetSchoolId: string | null = null;

    if (!isSuper) {
      if (!actor.schoolId) {
        return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
      }
      if (requestedSchoolId && requestedSchoolId !== actor.schoolId) {
        return NextResponse.json({ error: "Accès refusé : impossible de créer un compte dans un autre établissement." }, { status: 403 });
      }
      targetSchoolId = actor.schoolId;
    } else {
      // ANO-05 / ANO-17 : tout compte rattaché à un rôle d'établissement (ADMIN, TEACHER,
      // STUDENT, PARENT) exige un établissement cible explicite et existant.
      if (!requestedSchoolId) {
        return NextResponse.json(
          {
            error:
              finalRole === ROLES.ADMIN
                ? "Un établissement valide est obligatoire pour créer un administrateur."
                : "Un établissement valide est obligatoire pour créer ce compte.",
          },
          { status: 400 },
        );
      }
      if (!(await establishmentExists(requestedSchoolId))) {
        return NextResponse.json({ error: "Établissement cible introuvable." }, { status: 400 });
      }
      targetSchoolId = requestedSchoolId;
    }

    // login_id unique
    let loginId = genLoginId();
    for (let i = 0; i < 5; i++) {
      const existing = await db.select({ id: appUsers.id }).from(appUsers).where(eq(appUsers.login_id, loginId)).limit(1);
      if (!existing.length) break;
      loginId = genLoginId();
    }

    const password = genPassword();
    const now = new Date().toISOString();
    const userId = newUserId();
    const row = {
      id: userId,
      login_id: loginId,
      password_hash: await hashPassword(password),
      full_name: String(full_name).trim(),
      email: email ? String(email).trim().toLowerCase() : null,
      role: finalRole,
      status: "ACTIVE",
      school_id: targetSchoolId,
      must_change_password: false,
      created_at: now,
      updated_at: now,
    };

    await db.transaction(async (tx) => {
      await acquireAccountLock(tx);
      let guardedLogin = loginId;
      for (let i = 0; i < 5; i += 1) {
        const dup = await tx
          .select({ id: appUsers.id })
          .from(appUsers)
          .where(eq(appUsers.login_id, guardedLogin))
          .limit(1);
        if (!dup.length) break;
        guardedLogin = genLoginId();
      }
      if (guardedLogin !== loginId) {
        loginId = guardedLogin;
        row.login_id = guardedLogin;
      }

      await tx.insert(appUsers).values(row);

      if (finalRole === ROLES.STUDENT) {
        const nm = splitFullName(String(full_name));
        await createStudentFiche(tx, {
          first_name: nm.first_name,
          last_name: nm.last_name,
          parent_email: row.email,
          user_id: userId,
          school_id: targetSchoolId,
          school_year: "",
          created_at: now,
        });
      } else if (finalRole === ROLES.TEACHER) {
        const nm = splitFullName(String(full_name));
        await createTeacherFiche(tx, {
          first_name: nm.first_name,
          last_name: nm.last_name,
          email: row.email,
          user_id: userId,
          school_id: targetSchoolId,
          created_at: now,
        });
      }
    });

    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: finalRole === ROLES.ADMIN ? AUDIT_ACTIONS.ADMIN_CREATED : AUDIT_ACTIONS.USER_CREATED,
      target_id: userId,
      school_id: targetSchoolId,
      metadata: { role: finalRole, login_id: loginId, school_id: targetSchoolId },
    });
    if (finalRole === ROLES.STUDENT) {
      await logAudit({
        actor_id: actor.userId,
        actor_role: actor.role,
        action: AUDIT_ACTIONS.STUDENT_PROFILE_CREATED,
        target_id: userId,
        school_id: targetSchoolId,
        metadata: { login_id: loginId },
      });
    } else if (finalRole === ROLES.TEACHER) {
      await logAudit({
        actor_id: actor.userId,
        actor_role: actor.role,
        action: AUDIT_ACTIONS.TEACHER_PROFILE_CREATED,
        target_id: userId,
        school_id: targetSchoolId,
        metadata: { login_id: loginId },
      });
    }

    const created: typeof appUsers.$inferSelect = {
      ...row,
      must_change_password: false,
      last_login_at: null,
    } as typeof appUsers.$inferSelect;
    return NextResponse.json({ user: publicRow(created), credentials: { id: loginId, password } }, { status: 201 });
  } catch (error) {
    console.error("[api/auth/users] POST", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.USERS_UPDATE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;

  try {
    const { id, full_name, role, status, regenerate, school_id } = (await req.json()) as {
      id?: string;
      full_name?: string;
      role?: string;
      status?: string;
      regenerate?: boolean;
      email?: string;
      school_id?: string | null;
    };
    if (!id) return NextResponse.json({ error: "Identifiant de compte requis." }, { status: 400 });

    const currentRows = await db.select().from(appUsers).where(eq(appUsers.id, id)).limit(1);
    const current = currentRows[0];
    if (!current) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

    const isSuper = actor.role === ROLES.SUPER_ADMIN;

    // Scoping : un admin ne modifie que les comptes de son établissement.
    if (!isSuper && (!actor.schoolId || current.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : hors établissement." }, { status: 403 });
    }
    // Anti-escalade : un ADMIN ne peut jamais se modifier lui-même ni toucher un ADMIN/SUPER_ADMIN.
    if (!isSuper && (id === actor.userId || roleRank(current.role) >= roleRank(actor.role))) {
      return NextResponse.json({ error: "Accès refusé : privilèges insuffisants." }, { status: 403 });
    }

    const roleChanged = Boolean(role && normalizeRole(role) !== normalizeRole(current.role));
    if (roleChanged && !isSuper) {
      return NextResponse.json({ error: "Seul le Super Admin peut changer les rôles." }, { status: 403 });
    }
    if (role && roleRank(role) > roleRank(actor.role)) {
      return NextResponse.json({ error: "Impossible d'attribuer un rôle supérieur au vôtre." }, { status: 403 });
    }
    if (!isSuper && school_id !== undefined && String(school_id ?? "") !== String(actor.schoolId ?? "")) {
      return NextResponse.json({ error: "Seul le Super Admin peut changer l'établissement d'un compte." }, { status: 403 });
    }

    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof full_name === "string" && full_name.trim()) update.full_name = full_name.trim();
    if (role) update.role = normalizeRole(role);
    if (status) update.status = normalizeStatus(status);
    const effectiveRole = role ? normalizeRole(role) : normalizeRole(current.role);
    let nextSchoolId: string | null = current.school_id ?? null;
    let schoolChanged = false;
    if (isSuper && school_id !== undefined) {
      const nextSchool = school_id ? String(school_id).trim() : null;
      if (nextSchool && !(await establishmentExists(nextSchool))) {
        return NextResponse.json({ error: "Établissement cible introuvable." }, { status: 400 });
      }
      nextSchoolId = nextSchool;
      schoolChanged = nextSchool !== (current.school_id ?? null);
      update.school_id = nextSchool;
    }

    // ANO-05 : un ADMIN ne peut jamais être rattaché à aucun établissement.
    if (effectiveRole === ROLES.ADMIN && !nextSchoolId) {
      return NextResponse.json(
        { error: "Un établissement valide est obligatoire pour un compte administrateur." },
        { status: 400 },
      );
    }

    let newPassword: string | null = null;
    if (regenerate) {
      newPassword = genPassword();
      update.password_hash = await hashPassword(newPassword);
    }

    let updated: typeof appUsers.$inferSelect;
    if (schoolChanged) {
      // ANO-17 : refuser tout changement de school_id qui créerait une incohérence
      // avec les fiches élèves/enseignants ou les liens parent-enfant existants.
      // Aucun déplacement silencieux n'est effectué.
      const txResult = await db.transaction(async (tx) => {
        const linkedStudents = await tx
          .select({ id: students.id, school_id: students.school_id })
          .from(students)
          .where(eq(students.user_id, id));
        const mismatchedStudent = linkedStudents.find((s) => (s.school_id ?? null) !== nextSchoolId);
        if (mismatchedStudent) {
          return {
            conflict:
              "Changement d'établissement refusé : une fiche élève associée appartient à un autre établissement. Transférez ou détachez d'abord la fiche élève.",
          };
        }

        const linkedTeachers = await tx
          .select({ id: teachers.id, school_id: teachers.school_id })
          .from(teachers)
          .where(eq(teachers.user_id, id));
        const mismatchedTeacher = linkedTeachers.find((t) => (t.school_id ?? null) !== nextSchoolId);
        if (mismatchedTeacher) {
          return {
            conflict:
              "Changement d'établissement refusé : une fiche enseignant associée appartient à un autre établissement. Transférez ou détachez d'abord la fiche enseignant.",
          };
        }

        const linkedChildren = await tx
          .select({ id: parentStudentLinks.id, school_id: parentStudentLinks.school_id })
          .from(parentStudentLinks)
          .where(eq(parentStudentLinks.parent_user_id, id));
        const mismatchedLink = linkedChildren.find((l) => l.school_id && l.school_id !== nextSchoolId);
        if (mismatchedLink) {
          return {
            conflict:
              "Changement d'établissement refusé : des liens parent-enfant existants sont rattachés à un autre établissement. Vérifiez d'abord les rattachements.",
          };
        }

        const [row] = await tx.update(appUsers).set(update).where(eq(appUsers.id, id)).returning();
        return { row };
      });
      if ("conflict" in txResult && txResult.conflict) {
        return NextResponse.json({ error: txResult.conflict }, { status: 409 });
      }
      updated = txResult.row as typeof appUsers.$inferSelect;
    } else {
      const [row] = await db.update(appUsers).set(update).where(eq(appUsers.id, id)).returning();
      updated = row;
    }

    if (status === "SUSPENDED" || roleChanged || regenerate || schoolChanged) {
      await revokeUserSessions(
        id,
        status === "SUSPENDED"
          ? "suspended"
          : roleChanged
            ? "role_changed"
            : schoolChanged
              ? "school_changed"
              : "password_reset",
      );
    }

    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: roleChanged ? AUDIT_ACTIONS.ROLE_CHANGED : status === "SUSPENDED" ? AUDIT_ACTIONS.USER_SUSPENDED : AUDIT_ACTIONS.USER_UPDATED,
      target_id: id,
      school_id: updated.school_id ?? null,
      metadata: { role: role ?? null, status: status ?? null, regenerated: Boolean(regenerate) },
    });
    if (regenerate) {
      await logAudit({
        actor_id: actor.userId,
        actor_role: actor.role,
        action: AUDIT_ACTIONS.PASSWORD_RESET,
        target_id: id,
        school_id: updated.school_id ?? null,
        metadata: { target_user_id: id, reason: "admin reset (perte/compromission)" },
      });
    }
    if (roleChanged) {
      await logAudit({
        actor_id: actor.userId,
        actor_role: actor.role,
        action: AUDIT_ACTIONS.SUPER_ADMIN_ACTION,
        target_id: id,
        school_id: updated.school_id ?? null,
        metadata: { detail: "role change", from: current.role, to: normalizeRole(role) },
      });
    }

    return NextResponse.json({
      user: publicRow(updated),
      credentials: newPassword ? { id: updated.login_id, password: newPassword } : null,
    });
  } catch (error) {
    console.error("[api/auth/users] PUT", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.USERS_DELETE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;

  try {
    const { id } = (await req.json()) as { id?: string };
    if (!id) return NextResponse.json({ error: "Identifiant de compte requis." }, { status: 400 });

    const currentRows = await db
      .select({ role: appUsers.role, school_id: appUsers.school_id })
      .from(appUsers)
      .where(eq(appUsers.id, id))
      .limit(1);
    const current = currentRows[0];
    if (!current) return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });

    const isSuper = actor.role === ROLES.SUPER_ADMIN;
    if (!isSuper && (!actor.schoolId || current.school_id !== actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : hors établissement." }, { status: 403 });
    }
    if (!isSuper && (id === actor.userId || roleRank(current.role) >= roleRank(actor.role))) {
      return NextResponse.json({ error: "Accès refusé : privilèges insuffisants." }, { status: 403 });
    }

    await revokeUserSessions(id, "account_deleted");
    await db.delete(appUsers).where(eq(appUsers.id, id));
    await logAudit({
      actor_id: actor.userId,
      actor_role: actor.role,
      action: AUDIT_ACTIONS.USER_DELETED,
      target_id: id,
      school_id: current.school_id ?? null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/auth/users] DELETE", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
