/**
 * Phase 3B — Helpers serveur partagés pour les QR Codes & séances de présence QR.
 *
 * • Jetons cryptographiquement aléatoires (192 bits, base64url, jamais Math.random).
 * • Résolution de l'année scolaire active strictement par établissement (`school_id`).
 * • Aucune donnée personnelle sensible dans le jeton lui-même.
 */
import crypto from "crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { academicYears, establishments } from "@/db/schema";

/** Forme stricte d'un jeton QR (base64url / UUID-like, borné). */
export const QR_TOKEN_RE = /^[A-Za-z0-9_-]{6,128}$/;

/** Génère un jeton opaque CSPRNG de 192 bits (32 caractères base64url). */
export function genQrToken(prefix = "qr"): string {
  const random = crypto.randomBytes(24).toString("base64url");
  return `${prefix}-${random}`;
}

/**
 * Retourne le nom de l'année scolaire active d'un établissement.
 * Priorité :
 *   1. `academic_years` status='ACTIVE' pour `school_id` ;
 *   2. `academic_years` status='ACTIVE' globale (`school_id IS NULL`) ;
 *   3. `establishments.school_year` ;
 *   4. null (jamais de valeur inventée).
 */
export async function getActiveSchoolYear(schoolId: string | null | undefined): Promise<string | null> {
  if (schoolId) {
    const schoolYear = await db
      .select({ name: academicYears.name })
      .from(academicYears)
      .where(and(eq(academicYears.school_id, schoolId), eq(academicYears.status, "ACTIVE")))
      .orderBy(desc(academicYears.start_date))
      .limit(1);
    if (schoolYear[0]?.name) return String(schoolYear[0].name).trim();
  }

  const globalYear = await db
    .select({ name: academicYears.name })
    .from(academicYears)
    .where(and(isNull(academicYears.school_id), eq(academicYears.status, "ACTIVE")))
    .orderBy(desc(academicYears.start_date))
    .limit(1);
  if (globalYear[0]?.name) return String(globalYear[0].name).trim();

  if (schoolId) {
    const [est] = await db
      .select({ school_year: establishments.school_year })
      .from(establishments)
      .where(eq(establishments.id, schoolId))
      .limit(1);
    if (est?.school_year) return String(est.school_year).trim();
  }
  return null;
}

/** Extrait un jeton opaque depuis une URL `/api/verify-qr/<token>`, un JSON `{token}`, ou un jeton brut. */
export function extractQrToken(rawInput: string): string | null {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) return null;

  // URL complète ou relative : .../api/verify-qr/<token>
  const urlMatch = trimmed.match(/\/api\/verify-qr\/([A-Za-z0-9_-]{6,128})(?:[/?#]|$)/i);
  if (urlMatch?.[1]) return urlMatch[1];

  // Fallback legacy JSON `{ token: "..." }`
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { token?: unknown };
      if (typeof parsed.token === "string" && QR_TOKEN_RE.test(parsed.token.trim())) {
        return parsed.token.trim();
      }
    } catch {
      return null;
    }
  }

  // Jeton brut
  return QR_TOKEN_RE.test(trimmed) ? trimmed : null;
}
