import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  attendance,
  attendanceQrRecords,
  attendanceSessions,
  qrCodes,
  qrScanHistory,
  students,
} from "@/db/schema";
import { getSessionActor } from "@/lib/server/auth";
import { getTeacherScope, newId } from "@/lib/server/data";
import { extractQrToken, getActiveSchoolYear } from "@/lib/server/qr";
import { ROLES, roleRank } from "@/lib/server/rbac";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * Phase 3B (B-03) — Enregistrement serveur sécurisé d'un scan de présence QR.
 *
 * Deux flux supportés :
 *   1) Élève (`STUDENT`) scanne le QR de séance (`session_token`) :
 *        l'identité `student_id` est RÉSOLUE CÔTÉ SERVEUR depuis `actor.userId`
 *        (tout `student_id` fourni par le client est ignoré).
 *   2) Personnel (`TEACHER` / `ADMIN` / `SUPER_ADMIN`) scanne la carte QR d'un
 *        élève (`student_token`) ou sélectionne un élève (`student_id`) dans
 *        une séance ouverte (`session_id` ou `session_token`).
 *
 * Garanties :
 *   • `PARENT` refusé (`403`).
 *   • Isolation `school_id` stricte (sauf `SUPER_ADMIN`).
 *   • Vérification classe, statut ouvert de la séance, révocation & année active du QR carte.
 *   • Anti-doublon applicatif + index unique SQL (`attendance_qr_records_session_student_uniq`).
 *   • Persistance transactionnelle dans `attendance_qr_records` + miroir `attendance`
 *     + journalisation `qr_scan_history` avec `school_id`.
 */
export async function POST(req: NextRequest) {
  const actor = await getSessionActor(req);
  if (!actor) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  // Les parents ne peuvent jamais pointer une présence.
  if (actor.role === ROLES.PARENT) {
    return NextResponse.json({ error: "Accès refusé : un parent ne peut pas pointer une présence." }, { status: 403 });
  }

  const parsed = await safeParseJson<{
    session_id?: string;
    session_token?: string;
    student_id?: string;
    student_token?: string;
  }>(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data ?? {};
  const isSuper = actor.role === ROLES.SUPER_ADMIN;
  const isStaff = roleRank(actor.role) >= roleRank(ROLES.TEACHER);
  const now = new Date().toISOString();

  const logHistory = async (token: string, result: string, schoolId: string | null) => {
    await db.insert(qrScanHistory).values({
      id: newId(),
      token,
      type: "attendance",
      result,
      school_id: schoolId,
      created_at: now,
    });
  };

  try {
    // 1) Résolution de la séance
    const sessionToken = body.session_token ? extractQrToken(body.session_token) : null;
    const sessionId = String(body.session_id ?? "").trim() || null;

    if (!sessionToken && !sessionId) {
      return NextResponse.json({ error: "Séance (session_id ou session_token) requise." }, { status: 400 });
    }

    const sessRows = sessionToken
      ? await db.select().from(attendanceSessions).where(eq(attendanceSessions.qr_token, sessionToken)).limit(1)
      : await db.select().from(attendanceSessions).where(eq(attendanceSessions.id, sessionId as string)).limit(1);
    const session = sessRows[0];

    if (!session) {
      await logHistory(sessionToken ?? sessionId ?? "inconnu", "Séance introuvable", actor.schoolId ?? null);
      return NextResponse.json({ error: "Séance introuvable." }, { status: 404 });
    }

    const scanToken = session.qr_token ?? session.id;

    // Isolation multi-établissements stricte sur la séance
    if (!isSuper && (!actor.schoolId || session.school_id !== actor.schoolId)) {
      await logHistory(scanToken, "Refusé : séance hors établissement", session.school_id ?? null);
      return NextResponse.json({ error: "Accès refusé : séance d'un autre établissement." }, { status: 403 });
    }

    // Périmètre enseignant : ne peut pointer que dans ses classes affectées
    if (actor.role === ROLES.TEACHER) {
      const scope = await getTeacherScope(actor.userId, actor.schoolId);
      if (!scope || !session.class_id || !scope.classIds.has(session.class_id)) {
        await logHistory(scanToken, "Refusé : classe non affectée", session.school_id ?? null);
        return NextResponse.json({ error: "Accès refusé : classe non affectée à cet enseignant." }, { status: 403 });
      }
    }

    // Séance doit être ouverte
    if (session.status !== "ouvert" || Boolean(session.closed_at)) {
      await logHistory(scanToken, "Refusé : séance fermée", session.school_id ?? null);
      return NextResponse.json({ error: "Cette séance est fermée." }, { status: 409 });
    }

    // 2) Résolution sécurisée de l'élève
    let targetStudent: typeof students.$inferSelect | null = null;

    if (!isStaff) {
      // STUDENT : l'identité vient EXCLUSIVEMENT du compte authentifié (anti-IDOR).
      const [own] = await db.select().from(students).where(eq(students.user_id, actor.userId)).limit(1);
      if (!own) {
        await logHistory(scanToken, "Refusé : profil élève introuvable", session.school_id ?? null);
        return NextResponse.json({ error: "Profil élève introuvable." }, { status: 403 });
      }
      targetStudent = own;
    } else if (body.student_token) {
      // Personnel scannant la carte QR opaque de l'élève
      const stuToken = extractQrToken(body.student_token);
      if (!stuToken) {
        await logHistory(scanToken, "Refusé : token carte invalide", session.school_id ?? null);
        return NextResponse.json({ error: "Token de carte élève invalide." }, { status: 400 });
      }
      const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.token, stuToken)).limit(1);
      if (!qr || qr.type !== "student" || !qr.linked_id) {
        await logHistory(stuToken, "Refusé : carte élève introuvable", session.school_id ?? null);
        return NextResponse.json({ error: "Carte élève introuvable." }, { status: 404 });
      }
      if (!isSuper && qr.school_id !== actor.schoolId) {
        await logHistory(stuToken, "Refusé : carte élève d'un autre établissement", qr.school_id ?? null);
        return NextResponse.json({ error: "Accès refusé : carte d'un autre établissement." }, { status: 403 });
      }
      if (qr.status === "revoked" || Boolean(qr.revoked_at)) {
        await logHistory(stuToken, "Refusé : carte élève révoquée", qr.school_id ?? null);
        return NextResponse.json({ error: "Cette carte élève a été révoquée." }, { status: 410 });
      }
      if (qr.expires_at) {
        const rawExp = String(qr.expires_at).trim();
        const expMs = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? Date.parse(`${rawExp}T23:59:59.999Z`) : Date.parse(rawExp);
        const expired = !Number.isNaN(expMs) ? expMs < Date.now() : rawExp < now;
        if (expired) {
          await logHistory(stuToken, "Refusé : carte élève expirée", qr.school_id ?? null);
          return NextResponse.json({ error: "Cette carte élève a expiré." }, { status: 410 });
        }
      }
      if (qr.school_id && qr.school_year) {
        const activeYear = await getActiveSchoolYear(qr.school_id);
        if (activeYear && qr.school_year !== activeYear) {
          await logHistory(stuToken, `Refusé : carte expirée (${qr.school_year})`, qr.school_id);
          return NextResponse.json({ error: "Carte expirée (année scolaire inactive)." }, { status: 410 });
        }
      }
      const [stu] = await db.select().from(students).where(eq(students.id, qr.linked_id)).limit(1);
      targetStudent = stu ?? null;
    } else if (body.student_id) {
      const [stu] = await db.select().from(students).where(eq(students.id, String(body.student_id))).limit(1);
      targetStudent = stu ?? null;
    }

    if (!targetStudent) {
      await logHistory(scanToken, "Refusé : élève introuvable", session.school_id ?? null);
      return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
    }

    // L'élève doit appartenir à l'établissement ET à la classe de la séance
    if (!session.school_id || targetStudent.school_id !== session.school_id) {
      await logHistory(scanToken, "Refusé : élève hors établissement de la séance", session.school_id ?? null);
      return NextResponse.json({ error: "Accès refusé : élève hors de l'établissement de la séance." }, { status: 403 });
    }
    if (session.class_id && targetStudent.class_id !== session.class_id) {
      await logHistory(scanToken, "Refusé : élève hors classe de la séance", session.school_id ?? null);
      return NextResponse.json({ error: "Cet élève n'appartient pas à la classe de cette séance." }, { status: 403 });
    }

    // 3) Anti-doublon applicatif
    const existing = await db
      .select({ id: attendanceQrRecords.id })
      .from(attendanceQrRecords)
      .where(and(eq(attendanceQrRecords.session_id, session.id), eq(attendanceQrRecords.student_id, targetStudent.id)))
      .limit(1);
    if (existing.length) {
      await logHistory(scanToken, `Doublon ignoré — ${targetStudent.last_name ?? ""} ${targetStudent.first_name ?? ""}`.trim(), session.school_id);
      return NextResponse.json(
        { ok: false, duplicate: true, error: "Présence déjà enregistrée pour cet élève sur cette séance." },
        { status: 409 },
      );
    }

    // 4) Persistance atomique : attendance_qr_records + miroir attendance + qr_scan_history
    const recordId = newId();
    const attendanceDate = session.date ?? now.slice(0, 10);
    const fullName = `${targetStudent.first_name ?? ""} ${targetStudent.last_name ?? ""}`.trim();

    const record = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(attendanceQrRecords)
        .values({
          id: recordId,
          session_id: session.id,
          student_id: targetStudent!.id,
          scanned_at: now,
          status: "present",
          school_id: session.school_id,
          created_at: now,
        })
        .returning();

      // Miroir dans la table principale `attendance` (sans doublon élève/date)
      const existingAtt = await tx
        .select({ id: attendance.id })
        .from(attendance)
        .where(and(eq(attendance.student_id, targetStudent!.id), eq(attendance.date, attendanceDate)))
        .limit(1);
      if (!existingAtt.length) {
        await tx.insert(attendance).values({
          id: newId(),
          student_id: targetStudent!.id,
          class_id: session.class_id,
          date: attendanceDate,
          status: "present",
          reason: "Pointage QR",
          school_id: session.school_id,
          created_at: now,
        });
      }

      await tx.insert(qrScanHistory).values({
        id: newId(),
        token: scanToken,
        type: "attendance",
        result: `Présent — ${fullName}`,
        school_id: session.school_id,
        created_at: now,
      });

      return inserted;
    });

    return NextResponse.json({
      ok: true,
      record,
      student: { id: targetStudent.id, name: fullName },
    }, { status: 201 });
  } catch (error) {
    // Capture éventuelle d'une collision concurrente sur l'index unique (23505)
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      return NextResponse.json(
        { ok: false, duplicate: true, error: "Présence déjà enregistrée pour cet élève sur cette séance." },
        { status: 409 },
      );
    }
    return internalErrorResponse(error);
  }
}
