/**
 * Policy de sécurité — EduGabon.
 *
 * Module PUR : aucune importation (ni `next/server`, ni `@/db`), testable en
 * Node natif (tests de non-régression `scripts/security-regression.test.mjs`).
 * Centralise les règles décisionnelles de CORS et d'extraction IP.
 */

/* -------------------------------- CORS ----------------------------------- */

/** Origine de production EXACTE (source de vérité). */
export const PRODUCTION_ORIGIN = "https://edu-sync-pro-nine.vercel.app";

/** Teste si `origin` correspond à un sous-domaine de Vercel (preview). */
export function isVercelPreview(origin: string): boolean {
  try {
    const u = new URL(origin);
    return u.protocol === "https:" && u.hostname.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

/**
 * Parse une liste d'origines explicites séparées par des virgules (ex. via
 * `CORS_ALLOWED_ORIGINS`). Refuse strictement `*`, les jokers et tout schéma
 * autre que http/https.
 */
export function parseAllowedOrigins(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const valid: string[] = [];
  for (const part of raw.split(",")) {
    const candidate = part.trim();
    if (!candidate || candidate.includes("*")) continue;
    try {
      const u = new URL(candidate);
      if (u.protocol !== "https:" && u.protocol !== "http:") continue;
      if (u.origin && !valid.includes(u.origin)) valid.push(u.origin);
    } catch {
      /* entrée invalide ignorée */
    }
  }
  return valid;
}

/**
 * Une origine est-elle autorisée ? (logique pure, injectable)
 *  • `allowPreview` (vrai en dev) → autorise aussi les previews `*.vercel.app`.
 *  • `extraOrigins` → allowlist explicite (ex. `CORS_ALLOWED_ORIGINS`), sans `*`.
 *  • En production → UNIQUEMENT l'origine exacte (+ allowlist explicite éventuelle).
 */
export function isAllowedOrigin(
  origin: string | null,
  allowPreview: boolean,
  extraOrigins: readonly string[] = [],
): boolean {
  if (!origin) return false;
  if (origin === PRODUCTION_ORIGIN) return true;
  if (allowPreview && isVercelPreview(origin)) return true;
  if (extraOrigins.length > 0 && extraOrigins.includes(origin)) return true;
  return false;
}

/** Méthodes et en-têtes autorisés sur les préflights CORS. */
export const CORS_ALLOW_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS";
export const CORS_ALLOW_HEADERS = "Content-Type, Authorization";

/* --------------------- Extraction de l'IP client ------------------------- */

/**
 * Extrait l'IP depuis la chaîne de proxy (Vercel). On ne prend QUE le premier
 * élément de `x-forwarded-for` (l'origine), les suivants étant forgeables.
 */
export function ipFromForwarded(forwarded: string | null | undefined, realIp: string | null | undefined): string {
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  if (realIp) return realIp.trim();
  return "unknown";
}