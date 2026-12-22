/**
 * Journalisation d'erreur assainie (sans message brut, stack trace, URL,
 * jeton, secret fournisseur ou donnée personnelle).
 */
export function logSafeError(scope: string, error: unknown): void {
  const name = error instanceof Error ? error.name : typeof error;
  const rawCode =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const safeCode = /^[A-Z0-9_.-]{1,40}$/i.test(rawCode) ? rawCode : "";
  console.error(`[${scope}]`, safeCode ? `${name} (${safeCode})` : name);
}
