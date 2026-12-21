import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { classes, qrCodes, students } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { getTeacherScope, newId } from "@/lib/server/data";
import { genQrToken, getActiveSchoolYear } from "@/lib/server/qr";
import { PERMISSIONS, ROLES } from "@/lib/server/rbac";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * Phase 3B (B-04) — Émission, réutilisation idempotente, révocation et régénération
 * de jetons QR opaques persistés côté serveur (aucune PII brute dans le QR).
 *
 *  GET    /api/qr/codes               → liste des QR de l'établissement (scopée TEACHER/ADMIN/SUPER_ADMIN)
 *  POST   /api/qr/codes               → émet/réutilise/régénère un jeton (ou un lot `student_ids` / `class_id`)
 *  POST   /api/qr/codes { action: "revoke", id } → révoque un jeton
 *  DELETE /api/qr/codes?id=...        → révoque un jeton
 */

const ALLOWED_TYPES = new Set(["student", "class", "bulletin", "document", "wifi"]);

type IssueBody = {
  action?: "issue" | "revoke" | "batch_students";
  id?: string;
  type?: string;
  linked_id?: string | null;
  student_ids?: string[];
  class_id?: string;
  title?: string;
  regenerate?: boolean;
};

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.TOOLS_USE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  if (!isSuper && !actor.schoolId) {
    return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
  }

  try {
    const url = new URL(req.url);
    const typeFilter = url.searchParams.get("type")?.trim() || null;
    const includeRevoked = url.searchParams.get("include_revoked") === "true";

    const conds = [];
    if (!isSuper) conds.push(eq(qrCodes.school_id, actor.schoolId as string));
    if (typeFilter && ALLOWED_TYPES.has(typeFilter)) conds.push(eq(qrCodes.type, typeFilter));
    if (!includeRevoked) conds.push(eq(qrCodes.status, "active"));

    let rows = await db
      .select({
        id: qrCodes.id,
        type: qrCodes.type,
        token: qrCodes.token,
        title: qrCodes.title,
        linked_id: qrCodes.linked_id,
        status: qrCodes.status,
        school_year: qrCodes.school_year,
        revoked_at: qrCodes.revoked_at,
        school_id: qrCodes.school_id,
        created_at: qrCodes.created_at,
      })
      .from(qrCodes)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(qrCodes.created_at))
      .limit(500);

    if (actor.role === ROLES.TEACHER) {
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope) return NextResponse.json([]);
      rows = rows.filter((r) => {
        if (r.type === "student" && r.linked_id) return scope.studentIds.has(String(r.linked_id));
        if (r.type === "class" && r.linked_id) return scope.classIds.has(String(r.linked_id));
        return true;
      });
    }

    return NextResponse.json(rows);
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.TOOLS_USE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const actor = auth.actor;
  const isSuper = actor.role === ROLES.SUPER_ADMIN;

  const parsed = await safeParseJson<IssueBody>(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data ?? {};
  const action = body.action ?? "issue";

  if (!isSuper && !actor.schoolId) {
    return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
  }

  try {
    const now = new Date().toISOString();

    /* ── RÉVOCATION ── */
    if (action === "revoke") {
      const id = String(body.id ?? "").trim();
      if (!id) return NextResponse.json({ error: "Identifiant de QR requis." }, { status: 400 });
      return revokeTokenById(id, actor, now);
    }

    /* ── ÉMISSION EN LOT POUR CARTES ÉLÈVES D'UNE CLASSE ── */
    if (action === "batch_students" || (body.class_id && body.type === "student")) {
      const classId = String(body.class_id ?? "").trim();
      if (!classId) return NextResponse.json({ error: "Classe requise." }, { status: 400 });

      const [cls] = await db.select().from(classes).where(eq(classes.id, classId)).limit(1);
      if (!cls) return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
      if (!isSuper && cls.school_id !== actor.schoolId) {
        return NextResponse.json({ error: "Accès refusé : classe hors de votre établissement." }, { status: 403 });
      }
      if (actor.role === ROLES.TEACHER) {
        const scope = await getTeacherScope(actor.userId, actor.schoolId);
        if (!scope || !scope.classIds.has(classId)) {
          return NextResponse.json({ error: "Accès refusé : classe non affectée." }, { status: 403 });
        }
      }

      const schoolId = cls.school_id ?? actor.schoolId ?? null;
      const activeYear = await getActiveSchoolYear(schoolId);
      const classStudents = await db
        .select({
          id: students.id,
          first_name: students.first_name,
          last_name: students.last_name,
          school_id: students.school_id,
        })
        .from(students)
        .where(eq(students.class_id, classId));

      const filteredStudents = isSuper
        ? classStudents
        : classStudents.filter((s) => s.school_id === actor.schoolId);

      if (!filteredStudents.length) {
        return NextResponse.json({ tokens: {}, school_year: activeYear });
      }

      const ids = filteredStudents.map((s) => s.id);
      const existing = await db
        .select()
        .from(qrCodes)
        .where(and(eq(qrCodes.type, "student"), eq(qrCodes.status, "active"), inArray(qrCodes.linked_id, ids)));

      const byStudent = new Map<string, typeof qrCodes.$inferSelect>();
      for (const e of existing) {
        if (!e.linked_id) continue;
        if (schoolId && e.school_id !== schoolId) continue;
        if (activeYear && e.school_year && e.school_year !== activeYear) continue;
        byStudent.set(e.linked_id, e);
      }

      const tokens: Record<string, { id: string; token: string; school_year: string | null; verify_path: string }> = {};

      for (const st of filteredStudents) {
        const current = byStudent.get(st.id);
        if (current && !body.regenerate && current.token) {
          tokens[st.id] = {
            id: current.id,
            token: current.token,
            school_year: current.school_year ?? activeYear,
            verify_path: `/api/verify-qr/${current.token}`,
          };
          continue;
        }
        if (current && body.regenerate) {
          await db
            .update(qrCodes)
            .set({ status: "revoked", revoked_at: now })
            .where(eq(qrCodes.id, current.id));
        }
        const token = genQrToken("stu");
        const id = newId();
        const title = `Carte élève — ${`${st.first_name ?? ""} ${st.last_name ?? ""}`.trim()}`;
        await db.insert(qrCodes).values({
          id,
          type: "student",
          token,
          title,
          payload: null, // Aucune PII brute stockée ou encodée dans le QR
          linked_id: st.id,
          status: "active",
          school_year: activeYear,
          revoked_at: null,
          expires_at: null,
          school_id: schoolId,
          created_at: now,
        });
        tokens[st.id] = {
          id,
          token,
          school_year: activeYear,
          verify_path: `/api/verify-qr/${token}`,
        };
      }

      return NextResponse.json({ ok: true, school_year: activeYear, tokens });
    }

    /* ── ÉMISSION UNITAIRE ── */
    const type = String(body.type ?? "document").trim();
    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: "Type de QR invalide." }, { status: 400 });
    }

    let targetSchoolId: string | null = isSuper ? null : actor.schoolId;
    const linkedId = body.linked_id ? String(body.linked_id).trim() : null;
    let derivedTitle = String(body.title ?? "").trim();

    if (type === "student") {
      if (!linkedId) return NextResponse.json({ error: "Élève requis." }, { status: 400 });
      const [stu] = await db.select().from(students).where(eq(students.id, linkedId)).limit(1);
      if (!stu) return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
      if (!isSuper && stu.school_id !== actor.schoolId) {
        return NextResponse.json({ error: "Accès refusé : élève hors de votre établissement." }, { status: 403 });
      }
      if (actor.role === ROLES.TEACHER) {
        const scope = await getTeacherScope(actor.userId, actor.schoolId);
        if (!scope || !scope.studentIds.has(stu.id)) {
          return NextResponse.json({ error: "Accès refusé : élève hors de vos classes affectées." }, { status: 403 });
        }
      }
      targetSchoolId = stu.school_id ?? actor.schoolId ?? null;
      if (!derivedTitle) derivedTitle = `Carte élève — ${`${stu.first_name ?? ""} ${stu.last_name ?? ""}`.trim()}`;
    } else if (type === "class") {
      if (!linkedId) return NextResponse.json({ error: "Classe requise." }, { status: 400 });
      const [cls] = await db.select().from(classes).where(eq(classes.id, linkedId)).limit(1);
      if (!cls) return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
      if (!isSuper && cls.school_id !== actor.schoolId) {
        return NextResponse.json({ error: "Accès refusé : classe hors de votre établissement." }, { status: 403 });
      }
      if (actor.role === ROLES.TEACHER) {
        const scope = await getTeacherScope(actor.userId, actor.schoolId);
        if (!scope || !scope.classIds.has(cls.id)) {
          return NextResponse.json({ error: "Accès refusé : classe non affectée." }, { status: 403 });
        }
      }
      targetSchoolId = cls.school_id ?? actor.schoolId ?? null;
      if (!derivedTitle) derivedTitle = `Classe — ${cls.name ?? ""}`;
    } else if (!derivedTitle) {
      derivedTitle = `${type} — ${now.slice(0, 10)}`;
    }

    const activeYear = await getActiveSchoolYear(targetSchoolId);

    // Réutilisation idempotente pour un élève ou une classe sauf `regenerate: true`
    if (linkedId && (type === "student" || type === "class")) {
      const existingRows = await db
        .select()
        .from(qrCodes)
        .where(and(eq(qrCodes.type, type), eq(qrCodes.linked_id, linkedId), eq(qrCodes.status, "active")))
        .limit(5);
      const matching = existingRows.find(
        (r) => (!targetSchoolId || r.school_id === targetSchoolId) && (!activeYear || !r.school_year || r.school_year === activeYear),
      );
      if (matching && !body.regenerate && matching.token) {
        return NextResponse.json({
          ok: true,
          reused: true,
          row: matching,
          verify_path: `/api/verify-qr/${matching.token}`,
        });
      }
      if (matching && body.regenerate) {
        await db
          .update(qrCodes)
          .set({ status: "revoked", revoked_at: now })
          .where(eq(qrCodes.id, matching.id));
      }
    }

    const prefix = type === "student" ? "stu" : type === "class" ? "cls" : "qr";
    const token = genQrToken(prefix);
    const [created] = await db
      .insert(qrCodes)
      .values({
        id: newId(),
        type,
        token,
        title: derivedTitle,
        payload: null, // Jamais de PII brute
        linked_id: linkedId,
        status: "active",
        school_year: activeYear,
        revoked_at: null,
        expires_at: null,
        school_id: targetSchoolId,
        created_at: now,
      })
      .returning();

    return NextResponse.json(
      { ok: true, reused: false, row: created, verify_path: `/api/verify-qr/${token}` },
      { status: 201 },
    );
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requirePermission(req, PERMISSIONS.TOOLS_USE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const id = new URL(req.url).searchParams.get("id")?.trim() ?? "";
  if (!id) return NextResponse.json({ error: "Identifiant de QR requis." }, { status: 400 });
  return revokeTokenById(id, auth.actor, new Date().toISOString());
}

async function revokeTokenById(
  id: string,
  actor: { userId: string; role: string; schoolId: string | null },
  now: string,
) {
  const [existing] = await db.select().from(qrCodes).where(eq(qrCodes.id, id)).limit(1);
  if (!existing) return NextResponse.json({ error: "QR introuvable." }, { status: 404 });

  const isSuper = actor.role === ROLES.SUPER_ADMIN;
  if (!isSuper && (!actor.schoolId || existing.school_id !== actor.schoolId)) {
    return NextResponse.json({ error: "Accès refusé : QR hors de votre établissement." }, { status: 403 });
  }
  if (actor.role === ROLES.TEACHER) {
    const scope = await getTeacherScope(actor.userId, actor.schoolId);
    if (existing.type === "student" && existing.linked_id && (!scope || !scope.studentIds.has(existing.linked_id))) {
      return NextResponse.json({ error: "Accès refusé : élève hors de vos classes affectées." }, { status: 403 });
    }
    if (existing.type === "class" && existing.linked_id && (!scope || !scope.classIds.has(existing.linked_id))) {
      return NextResponse.json({ error: "Accès refusé : classe non affectée." }, { status: 403 });
    }
  }

  const [updated] = await db
    .update(qrCodes)
    .set({ status: "revoked", revoked_at: now })
    .where(eq(qrCodes.id, id))
    .returning();

  return NextResponse.json({ ok: true, row: updated });
}
