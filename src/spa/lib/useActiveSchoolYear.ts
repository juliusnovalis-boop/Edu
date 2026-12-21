import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { apiFetch } from "./api";
import type { AcademicYear } from "./types";

/**
 * ANO-19 — Résolution dynamique de l'année scolaire active de l'établissement.
 *  1) Année `ACTIVE` rattachée à l'établissement de la session (`school_id === session.schoolId`).
 *  2) À défaut, année `ACTIVE` globale (`school_id IS NULL`).
 *  3) Si aucune année active n'existe : `yearName = null` (aucune année codée en dur).
 */
export function useActiveSchoolYear() {
  const { session, can } = useAuth();
  const canRead = Boolean(session && can("academic_year.read"));
  const schoolId = session?.schoolId ?? null;

  const query = useQuery<(AcademicYear & { school_id?: string | null })[]>({
    queryKey: ["academic-years", schoolId ?? "global"],
    enabled: canRead,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await apiFetch("/api/academic-years");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Erreur chargement années scolaires (${res.status})`);
      }
      const rows = (await res.json()) as AcademicYear[];
      return Array.isArray(rows) ? rows : [];
    },
  });

  const rows = query.data ?? [];
  const activeForSchool = schoolId
    ? rows.find((y) => y.status === "ACTIVE" && y.school_id === schoolId)
    : undefined;
  const activeGlobal = rows.find((y) => y.status === "ACTIVE" && !y.school_id);
  const resolved = activeForSchool ?? activeGlobal ?? null;

  return {
    activeYear: resolved,
    yearName: resolved?.name ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    hasActiveYear: Boolean(resolved),
  };
}
