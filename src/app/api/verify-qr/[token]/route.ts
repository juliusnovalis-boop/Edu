import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attendanceSessions, classes, establishments, qrCodes, qrScanHistory, students } from "@/db/schema";
import { getSessionActor } from "@/lib/server/auth";
import { newId } from "@/lib/server/data";
import { bindRequestEnvironment } from "@/lib/server/environment";
import { QR_TOKEN_RE, getActiveSchoolYear } from "@/lib/server/qr";
import { ROLES } from "@/lib/server/rbac";
import {
  clientIp,
  ensureRateLimitSchema,
  internalErrorResponse,
  loginRateLimiter,
  SENSITIVE_ENDPOINT_LIMIT,
  type WindowResult,
} from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * F-20 / F-23 + Phase 3B (B-03 / B-04) — Vérification serveur de jeton QR opaque.
 *
 *   • Rate limiting persistant FAIL-CLOSED (503 / 429).
 *   • Validation stricte de la forme du jeton AVANT toute requête SQL.
 *   • Supporte `qr_codes` (cartes élèves, classes, documents, bulletins) ET
 *     `attendance_sessions` (QR de séance de présence).
 *   • Vérifie : existence, révocation, expiration, année scolaire active,
 *     isolation inter-établissements si la requête est authentifiée.
 *   • Réponse minimale (aucune donnée personnelle sensible exposée) et
 *     `Cache-Control: no-store`.
 *   • Enregistre chaque vérification dans `qr_scan_history` avec `school_id`.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    let rl: WindowResult;
    try {
      await ensureRateLimitSchema();
      rl = await loginRateLimiter.checkEndpoint(clientIp(req), "verify-qr", SENSITIVE_ENDPOINT_LIMIT);
    } catch (limiterError) {
      console.error("[verify-qr] limiteur indisponible:", limiterError);
      return NextResponse.json(
        { error: "Service temporairement indisponible. Réessayez dans quelques instants." },
        { status: 503, headers: { "Retry-After": "5" } },
      );
    }
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de requêtes. Réessayez plus tard." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
      );
    }

    bindRequestEnvironment(req);
    const { token: rawToken } = await params;
    const token = String(rawToken ?? "").trim();
    if (!QR_TOKEN_RE.test(token)) {
      return NextResponse.json(
        { valid: false, status: "invalid", result: "Token invalide" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Acteur optionnel (l'endpoint reste scannable publiquement sur une carte imprimée).
    // S'il est authentifié et non-SUPER_ADMIN, l'isolation stricte par school_id s'applique.
    const actor = await getSessionActor(req).catch(() => null);
    const isSuper = actor?.role === ROLES.SUPER_ADMIN;
    const now = new Date().toISOString();

    const recordScan = async (type: string, result: string, schoolId: string | null) => {
      await db.insert(qrScanHistory).values({
        id: newId(),
        token,
        type,
        result,
        school_id: schoolId,
        created_at: now,
      });
    };

    // 1) Recherche dans `qr_codes` (cartes élèves, classes, documents, bulletins…)
    const qrRows = await db.select().from(qrCodes).where(eq(qrCodes.token, token)).limit(1);
    const row = qrRows[0];
    if (row) {
      // Isolation multi-établissements si appelant authentifié
      if (actor && !isSuper && (!actor.schoolId || row.school_id !== actor.schoolId)) {
        await recordScan(row.type ?? "qr", "Refusé : QR appartenant à un autre établissement", row.school_id ?? null);
        return NextResponse.json(
          { valid: false, status: "forbidden", result: "Accès refusé : QR d'un autre établissement." },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }

      // Révocation
      if (row.status === "revoked" || Boolean(row.revoked_at)) {
        const result = "QR révoqué — ce jeton n'est plus valide.";
        await recordScan(row.type ?? "qr", result, row.school_id ?? null);
        return NextResponse.json(
          { valid: false, status: "revoked", type: row.type, result },
          { status: 410, headers: { "Cache-Control": "no-store" } },
        );
      }

      // Expiration temporelle
      if (row.expires_at && row.expires_at < now) {
        const result = "QR expiré.";
        await recordScan(row.type ?? "qr", result, row.school_id ?? null);
        return NextResponse.json(
          { valid: false, status: "expired", type: row.type, result },
          { status: 410, headers: { "Cache-Control": "no-store" } },
        );
      }

      // Vérification de l'année scolaire active pour les cartes élèves
      let activeYear: string | null = null;
      if (row.school_id) {
        activeYear = await getActiveSchoolYear(row.school_id);
      }
      if (row.type === "student" && activeYear && row.school_year && row.school_year !== activeYear) {
        const result = `Carte expirée — année scolaire ${row.school_year} inactive (active : ${activeYear}).`;
        await recordScan("student", result, row.school_id ?? null);
        return NextResponse.json(
          { valid: false, status: "expired_year", type: "student", school_year: row.school_year, result },
          { status: 410, headers: { "Cache-Control": "no-store" } },
        );
      }

      // Métadonnées minimales non sensibles
      let establishmentName: string | null = null;
      if (row.school_id) {
        const [est] = await db
          .select({ name: establishments.name })
          .from(establishments)
          .where(eq(establishments.id, row.school_id))
          .limit(1);
        establishmentName = est?.name ?? null;
      }

      let studentMeta: { verified_initials?: string; class_name?: string | null; status?: string | null } | undefined;
      if (row.type === "student" && row.linked_id) {
        const [stu] = await db
          .select({
            first_name: students.first_name,
            last_name: students.last_name,
            class_id: students.class_id,
            status: students.status,
            school_id: students.school_id,
          })
          .from(students)
          .where(eq(students.id, row.linked_id))
          .limit(1);
        if (!stu || (row.school_id && stu.school_id !== row.school_id)) {
          const result = "Carte invalide — dossier élève introuvable ou incohérent.";
          await recordScan("student", result, row.school_id ?? null);
          return NextResponse.json(
            { valid: false, status: "invalid", type: "student", result },
            { status: 410, headers: { "Cache-Control": "no-store" } },
          );
        }
        let className: string | null = null;
        if (stu.class_id) {
          const [cls] = await db.select({ name: classes.name }).from(classes).where(eq(classes.id, stu.class_id)).limit(1);
          className = cls?.name ?? null;
        }
        const initials = `${(stu.first_name ?? "")[0] ?? ""}${(stu.last_name ?? "")[0] ?? ""}`.toUpperCase();
        studentMeta = { verified_initials: initials || undefined, class_name: className, status: stu.status ?? "actif" };
      }

      // Pour les appels authentifiés du même établissement : renvoyer aussi le linked_id (nécessaire au scan de carte en classe).
      // Pour les scans publics anonymes : JAMAIS d'identifiant interne ni PII.
      const result = `Authentique — ${row.type ?? "document"}${row.school_year ? ` (${row.school_year})` : ""}`;
      await recordScan(row.type ?? "qr", result, row.school_id ?? null);

      return NextResponse.json(
        {
          valid: true,
          status: "active",
          type: row.type,
          school_year: row.school_year ?? activeYear,
          establishment: establishmentName,
          ...(actor ? { title: row.title, linked_id: row.linked_id } : {}),
          ...(studentMeta ? { student: studentMeta } : {}),
          result,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // 2) Fallback : recherche dans `attendance_sessions` (QR de présence de séance)
    const sessRows = await db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.qr_token, token))
      .limit(1);
    const sess = sessRows[0];
    if (sess) {
      if (actor && !isSuper && (!actor.schoolId || sess.school_id !== actor.schoolId)) {
        await recordScan("attendance", "Refusé : séance d'un autre établissement", sess.school_id ?? null);
        return NextResponse.json(
          { valid: false, status: "forbidden", result: "Accès refusé : séance d'un autre établissement." },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }

      const isOpen = sess.status === "ouvert" && !sess.closed_at;
      const result = isOpen
        ? `Séance de présence ouverte (${sess.date ?? ""})`
        : "Séance de présence fermée.";
      await recordScan("attendance", result, sess.school_id ?? null);

      let className: string | null = null;
      if (sess.class_id) {
        const [cls] = await db.select({ name: classes.name }).from(classes).where(eq(classes.id, sess.class_id)).limit(1);
        className = cls?.name ?? null;
      }

      return NextResponse.json(
        {
          valid: isOpen,
          status: isOpen ? "open" : "closed",
          type: "attendance",
          date: sess.date,
          class_name: className,
          school_year: sess.school_year ?? null,
          ...(actor ? { session_id: sess.id, class_id: sess.class_id } : {}),
          result,
        },
        { status: isOpen ? 200 : 410, headers: { "Cache-Control": "no-store" } },
      );
    }

    // 3) Jeton inconnu
    const result = "QR introuvable — token invalide";
    await recordScan("inconnu", result, null);
    return NextResponse.json(
      { valid: false, status: "invalid", result },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[verify-qr]", error);
    return internalErrorResponse(error);
  }
}
