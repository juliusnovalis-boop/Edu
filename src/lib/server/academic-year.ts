/**
 * Validation stricte des années scolaires (ANO-19).
 *
 * Règles impératives :
 *  - Exclusivement depuis la table `academic_years`.
 *  - Strictement rattachée à `school_id` (jamais d'année globale `school_id IS NULL`).
 *  - Jamais de repli vers `establishments.school_year` ni de valeur codée en dur.
 *  - Ne modifie pas `getActiveSchoolYear()` dans `src/lib/server/qr.ts` afin d'éviter
 *    toute régression sur les fonctionnalités QR.
 */
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { academicYears } from "@/db/schema";

export type SchoolYearValidationResult =
  | { ok: true; schoolYear: string; academicYearId: string }
  | { ok: false; status: 400 | 403 | 409; error: string };

/**
 * Retourne strictement l'année scolaire `ACTIVE` de l'établissement donné,
 * ou `null` si aucune ligne `academic_years` correspondante n'est active.
 */
export async function getStrictActiveSchoolYearRow(
  schoolId: string | null | undefined,
): Promise<{ id: string; name: string } | null> {
  const sid = String(schoolId ?? "").trim();
  if (!sid) return null;

  const rows = await db
    .select({ id: academicYears.id, name: academicYears.name })
    .from(academicYears)
    .where(and(eq(academicYears.school_id, sid), eq(academicYears.status, "ACTIVE")))
    .orderBy(desc(academicYears.start_date))
    .limit(1);

  const row = rows[0];
  if (!row || !String(row.name ?? "").trim()) return null;
  return { id: row.id, name: String(row.name).trim() };
}

export async function getStrictActiveSchoolYear(
  schoolId: string | null | undefined,
): Promise<string | null> {
  const row = await getStrictActiveSchoolYearRow(schoolId);
  return row ? row.name : null;
}

/**
 * Valide l'année scolaire pour une opération d'écriture rattachée à `schoolId`.
 *
 * Codes de retour :
 *  - 400 : établissement absent, année absente (aucune active) ou inexistante pour cet établissement.
 *  - 403 : année rattachée à un autre établissement (sans divulguer d'information sur l'autre école).
 *  - 409 : année présente pour l'établissement mais fermée / non active.
 */
export async function validateActiveSchoolYearForSchool(params: {
  schoolId: string | null | undefined;
  explicitSchoolYear?: string | null;
}): Promise<SchoolYearValidationResult> {
  const schoolId = String(params.schoolId ?? "").trim();
  if (!schoolId) {
    return { ok: false, status: 400, error: "Établissement cible requis pour valider l'année scolaire." };
  }

  const explicit = String(params.explicitSchoolYear ?? "").trim();
  if (!explicit) {
    const active = await getStrictActiveSchoolYearRow(schoolId);
    if (!active) {
      return {
        ok: false,
        status: 400,
        error: "Aucune année scolaire active n'est configurée pour cet établissement.",
      };
    }
    return { ok: true, schoolYear: active.name, academicYearId: active.id };
  }

  // 1) Recherche dans l'établissement cible.
  const ownRows = await db
    .select({ id: academicYears.id, name: academicYears.name, status: academicYears.status })
    .from(academicYears)
    .where(and(eq(academicYears.school_id, schoolId), eq(academicYears.name, explicit)))
    .orderBy(desc(academicYears.start_date))
    .limit(1);

  const own = ownRows[0];
  if (own) {
    if (String(own.status ?? "").toUpperCase() !== "ACTIVE") {
      return {
        ok: false,
        status: 409,
        error: "Cette année scolaire est fermée ou inactive et ne peut pas être utilisée pour cette opération.",
      };
    }
    return { ok: true, schoolYear: String(own.name).trim(), academicYearId: own.id };
  }

  // 2) Vérifie si l'année appartient à un autre établissement (sans fuite d'information).
  const foreignRows = await db
    .select({ id: academicYears.id })
    .from(academicYears)
    .where(
      and(
        eq(academicYears.name, explicit),
        isNotNull(academicYears.school_id),
        ne(academicYears.school_id, schoolId),
      ),
    )
    .limit(1);

  if (foreignRows.length > 0) {
    return {
      ok: false,
      status: 403,
      error: "Cette année scolaire n'est pas autorisée pour cet établissement.",
    };
  }

  // 3) Inexistante (ou uniquement globale, refusée car non rattachée à l'établissement).
  return {
    ok: false,
    status: 400,
    error: "Année scolaire inexistante pour cet établissement.",
  };
}
