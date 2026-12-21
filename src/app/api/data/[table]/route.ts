import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, parentStudentLinks, students, teachers } from "@/db/schema";
import { fanOutMessageToParents, fanOutNotificationToParents, recordMessageDeliveryReceipt } from "@/lib/server/parent-notify";
import { createCourseSessionAtomic } from "@/lib/server/timetable";
import {
  assertTable,
  buildActorSqlFilter,
  listRows,
  createRow,
  bulkInsert,
  scopeRowsForActor,
  attachAccountInfo,
  establishmentExists,
  getTeacherScope,
  validateForeignKeyScope,
} from "@/lib/server/data";
import { resolveDataEnvironment, getSessionActor, requirePermission } from "@/lib/server/auth";
import { requiredPermission, tenantColumnFor } from "@/lib/server/data-policy";
import { ROLES, roleRank } from "@/lib/server/rbac";

export const dynamic = "force-dynamic";

/**
 * F-22 (pentest #2) — Plafond dur de pagination. Toute valeur `limit` reçue
 * hors de [1, MAX_LIST_LIMIT] est ramenée dans cet intervalle : impossible de
 * demander l'extraction intégrale d'une table en une seule requête.
 */
const MAX_LIST_LIMIT = 500;

/**
 * Routes de données génériques (dashboard, élèves, enseignants, classes…).
 * F-7 (pentest #2) : matrice d'autorisation DENY BY DEFAULT (data-policy.ts)
 * Phase 3A (option B) : isolation multi-établissements stricte par `school_id`
 * appliquée à la requête SQL ET en post-filtrage par rôle.
 */

export async function GET(req: NextRequest, { params }: { params: Promise<{ table: string }> }) {
  const env = await resolveDataEnvironment(req);
  if (!env) return NextResponse.json({ error: "Session ou environnement requis." }, { status: 401 });
  const { table } = await params;
  try {
    const t = assertTable(table);
    const readPerm = requiredPermission(t, "read");
    if (readPerm) {
      const auth = await requirePermission(req, readPerm);
      if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const url = new URL(req.url);
    const order = url.searchParams.get("order") || "created_at";
    const ascending = url.searchParams.get("ascending") === "true";
    const rawLimit = Number(url.searchParams.get("limit") ?? MAX_LIST_LIMIT);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), MAX_LIST_LIMIT)
      : MAX_LIST_LIMIT;
    const rawOffsetParam = url.searchParams.get("offset");
    const rawPageParam = url.searchParams.get("page");
    let offset = 0;
    if (rawOffsetParam !== null) {
      const parsed = Number(rawOffsetParam);
      if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
        return NextResponse.json({ error: "Paramètre offset invalide." }, { status: 400 });
      }
      offset = parsed;
    } else if (rawPageParam !== null) {
      const page = Number(rawPageParam);
      if (!Number.isFinite(page) || page < 1 || !Number.isInteger(page)) {
        return NextResponse.json({ error: "Paramètre page invalide." }, { status: 400 });
      }
      offset = (page - 1) * limit;
    }

    const actor = await getSessionActor(req);
    if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

    // ANO-01 : filtrage SQL complet par rôle et établissement APPLIQUÉ AVANT ORDER/LIMIT/OFFSET.
    const requestedSchool = url.searchParams.get("school_id")?.trim() || null;
    const sqlFilter = await buildActorSqlFilter(t, actor, requestedSchool);
    if (sqlFilter.empty) {
      return NextResponse.json([], {
        headers: {
          "X-Pagination-Limit": String(limit),
          "X-Pagination-Offset": String(offset),
          "X-Pagination-Has-More": "false",
        },
      });
    }

    // Lit limit + 1 pour signaler de manière fiable la présence d'une page suivante.
    const fetched = await listRows(t, {
      order,
      ascending,
      limit: limit + 1,
      offset,
      extraWhere: sqlFilter.where,
    });
    const hasMore = fetched.length > limit;
    const pageRows = hasMore ? fetched.slice(0, limit) : fetched;
    // Défense en profondeur : double vérification du périmètre par rôle.
    let rows = await scopeRowsForActor(t, pageRows, actor);
    // Liaison réelle avec app_users (login_id / statut du compte) pour students & teachers.
    rows = await attachAccountInfo(t, rows);
    return NextResponse.json(rows, {
      headers: {
        "X-Pagination-Limit": String(limit),
        "X-Pagination-Offset": String(offset),
        "X-Pagination-Has-More": String(hasMore),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Table inconnue")) {
      return NextResponse.json({ error: "Table inconnue." }, { status: 400 });
    }
    console.error("[api/data] GET", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ table: string }> }) {
  const env = await resolveDataEnvironment(req);
  if (!env) return NextResponse.json({ error: "Session ou environnement requis." }, { status: 401 });
  const { table } = await params;
  try {
    const t = assertTable(table);
    const writePerm = requiredPermission(t, "create");
    if (!writePerm) return NextResponse.json({ error: "Opération interdite sur cette table." }, { status: 403 });
    const auth = await requirePermission(req, writePerm);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const actor = auth.actor;
    const isSuper = actor.role === ROLES.SUPER_ADMIN;

    // Création d'un nouvel établissement : strictement réservée au SUPER_ADMIN.
    if (t === "establishments" && !isSuper) {
      return NextResponse.json({ error: "Seul le Super Admin peut créer un établissement." }, { status: 403 });
    }

    const body = await req.json();
    const isBulk = Array.isArray(body) || (body && typeof body === "object" && "upsert" in body && Array.isArray(body.rows));
    if (!isBulk && (table === "students" || table === "teachers")) {
      return NextResponse.json(
        { error: "Création de fiches métier réservée aux routes dédiées (Gestion des accès)." },
        { status: 403 },
      );
    }

    const tenantCol = tenantColumnFor(t);
    const requiresTenant = Boolean(tenantCol && tenantCol !== "id");
    if (requiresTenant && !isSuper && !actor.schoolId) {
      return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
    }

    // Helper : impose le school_id/establishment_id côté serveur (jamais confié au client).
    const enforceTenant = async (item: Record<string, unknown>) => {
      const next: Record<string, unknown> = { ...item };
      if (!requiresTenant || !tenantCol) return { ok: true as const, data: next, targetSchoolId: actor.schoolId };
      const clientTenant = next[tenantCol] ? String(next[tenantCol]).trim() : null;
      if (!isSuper) {
        if (clientTenant && clientTenant !== actor.schoolId) {
          return { ok: false as const, status: 403, error: "Accès refusé : établissement non autorisé." };
        }
        next[tenantCol] = actor.schoolId;
        return { ok: true as const, data: next, targetSchoolId: actor.schoolId };
      }
      if (clientTenant && !(await establishmentExists(clientTenant))) {
        return { ok: false as const, status: 400, error: "Établissement cible introuvable." };
      }
      return { ok: true as const, data: next, targetSchoolId: clientTenant };
    };

    if (isBulk) {
      if (t === "messages") {
        return NextResponse.json(
          { error: "L'envoi groupé de messages est désactivé : utilisez l'envoi unitaire sécurisé." },
          { status: 403 },
        );
      }
      if (t === "course_sessions") {
        return NextResponse.json(
          { error: "L'ajout groupé de cours est désactivé : utilisez l'ajout unitaire avec détection de conflits." },
          { status: 400 },
        );
      }
      const rawRows = (Array.isArray(body) ? body : body.rows) as Record<string, unknown>[];
      if (!isSuper && (t === "students" || t === "teachers")) {
        return NextResponse.json({ error: "Import massif réservé aux routes dédiées." }, { status: 403 });
      }
      const prepared: Record<string, unknown>[] = [];
      for (const r of rawRows) {
        const enforced = await enforceTenant((r ?? {}) as Record<string, unknown>);
        if (!enforced.ok) return NextResponse.json({ error: enforced.error }, { status: enforced.status });
        const fk = await validateForeignKeyScope(t, enforced.data, actor, enforced.targetSchoolId);
        if (!fk.ok) return NextResponse.json({ error: fk.error }, { status: fk.status });
        prepared.push(enforced.data);
      }
      return NextResponse.json(await bulkInsert(t, prepared, !Array.isArray(body)), { status: 201 });
    }

    let payload: Record<string, unknown> = (body && typeof body === "object" ? { ...body } : {}) as Record<string, unknown>;
    const enforced = await enforceTenant(payload);
    if (!enforced.ok) return NextResponse.json({ error: enforced.error }, { status: enforced.status });
    payload = enforced.data;
    const targetSchoolId = enforced.targetSchoolId;

    // Validation des relations (empêche tout rattachement inter-établissements ou hors classes affectées).
    const fkCheck = await validateForeignKeyScope(t, payload, actor, targetSchoolId);
    if (!fkCheck.ok) return NextResponse.json({ error: fkCheck.error }, { status: fkCheck.status });

    if (t === "messages") {
      if (roleRank(actor.role) < roleRank(ROLES.TEACHER)) {
        return NextResponse.json(
          { error: "Envoi de messages réservé à l'équipe pédagogique et à la direction." },
          { status: 403 },
        );
      }
      // Vérifie que le type et le destinataire appartiennent strictement au périmètre autorisé.
      const ALLOWED_RECIPIENT_TYPES = new Set(["student", "teacher", "parent"]);
      const recipientId = String(payload.recipient_id ?? "").trim();
      const recipientType = String(payload.recipient_type ?? "").trim();
      if (!recipientId) {
        return NextResponse.json({ error: "Destinataire requis." }, { status: 400 });
      }
      if (!ALLOWED_RECIPIENT_TYPES.has(recipientType)) {
        return NextResponse.json(
          { error: "Type de destinataire invalide (student, teacher ou parent requis)." },
          { status: 400 },
        );
      }
      payload.recipient_id = recipientId;
      payload.recipient_type = recipientType;
      if (recipientType === "student") {
        const [stu] = await db
          .select({ id: students.id, school_id: students.school_id, class_id: students.class_id })
          .from(students)
          .where(eq(students.id, recipientId))
          .limit(1);
        if (!stu) return NextResponse.json({ error: "Élève destinataire introuvable." }, { status: 404 });
        if (!isSuper && (!actor.schoolId || stu.school_id !== actor.schoolId)) {
          return NextResponse.json({ error: "Accès refusé : destinataire hors de votre établissement." }, { status: 403 });
        }
        if (actor.role === ROLES.TEACHER) {
          const ts = await getTeacherScope(actor.userId, actor.schoolId);
          if (!ts || !stu.class_id || !ts.classIds.has(String(stu.class_id))) {
            return NextResponse.json({ error: "Accès refusé : élève hors de vos classes affectées." }, { status: 403 });
          }
        }
        if (isSuper && !payload.school_id && stu.school_id) payload.school_id = stu.school_id;
      } else if (recipientType === "teacher") {
        const [tch] = await db
          .select({ id: teachers.id, school_id: teachers.school_id })
          .from(teachers)
          .where(eq(teachers.id, recipientId))
          .limit(1);
        if (!tch) return NextResponse.json({ error: "Enseignant destinataire introuvable." }, { status: 404 });
        if (!isSuper && (!actor.schoolId || tch.school_id !== actor.schoolId)) {
          return NextResponse.json({ error: "Accès refusé : enseignant hors de votre établissement." }, { status: 403 });
        }
        if (isSuper && !payload.school_id && tch.school_id) payload.school_id = tch.school_id;
      } else {
        // recipientType === "parent"
        const [pu] = await db
          .select({ id: appUsers.id, school_id: appUsers.school_id, role: appUsers.role })
          .from(appUsers)
          .where(eq(appUsers.id, recipientId))
          .limit(1);
        if (!pu) return NextResponse.json({ error: "Parent destinataire introuvable." }, { status: 404 });
        if (!isSuper && pu.school_id && pu.school_id !== actor.schoolId) {
          return NextResponse.json({ error: "Accès refusé : parent hors de votre établissement." }, { status: 403 });
        }
        if (!isSuper && !pu.school_id) {
          const links = await db
            .select({ student_id: parentStudentLinks.student_id })
            .from(parentStudentLinks)
            .where(eq(parentStudentLinks.parent_user_id, recipientId));
          if (!links.length) {
            return NextResponse.json({ error: "Accès refusé : parent non rattaché à votre établissement." }, { status: 403 });
          }
          const linkedStu = await db
            .select({ school_id: students.school_id })
            .from(students)
            .where(eq(students.id, String(links[0].student_id)))
            .limit(1);
          if (!actor.schoolId || linkedStu[0]?.school_id !== actor.schoolId) {
            return NextResponse.json({ error: "Accès refusé : parent hors de votre établissement." }, { status: 403 });
          }
        }
        if (actor.role === ROLES.TEACHER) {
          const ts = await getTeacherScope(actor.userId, actor.schoolId);
          const links = await db
            .select({ student_id: parentStudentLinks.student_id })
            .from(parentStudentLinks)
            .where(eq(parentStudentLinks.parent_user_id, recipientId));
          const linkedToMyClass = ts && links.some((l) => ts.studentIds.has(String(l.student_id)));
          if (!linkedToMyClass) {
            return NextResponse.json({ error: "Accès refusé : parent sans élève dans vos classes affectées." }, { status: 403 });
          }
        }
      }

      // Identité de l'expéditeur TOUJOURS imposée côté serveur (anti-usurpation sender_name).
      const u = await db
        .select({ full_name: appUsers.full_name, login_id: appUsers.login_id })
        .from(appUsers)
        .where(eq(appUsers.id, actor.userId))
        .limit(1);
      const verifiedSender = String(u[0]?.full_name ?? "").trim() || String(u[0]?.login_id ?? "").trim() || "Direction";
      payload = { ...payload, sender_name: verifiedSender, status: "unread" };
    }

    if (t === "course_sessions") {
      const result = await createCourseSessionAtomic(payload);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json(result.row, { status: 201 });
    }

    const row = await createRow(t, payload);
    if (t === "notifications") await fanOutNotificationToParents(row as Record<string, unknown>);
    if (t === "messages") {
      await recordMessageDeliveryReceipt(row as Record<string, unknown>);
      await fanOutMessageToParents(row as Record<string, unknown>);
    }
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Table inconnue")) {
      return NextResponse.json({ error: "Table inconnue." }, { status: 400 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
    }
    console.error("[api/data] POST", error);
    return NextResponse.json({ error: "Erreur interne du serveur." }, { status: 500 });
  }
}
