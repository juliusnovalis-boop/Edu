import { useEffect, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Tooltip } from "./motion";
import { cn } from "../lib/utils";

/* ══════════════════════════════════════════════════════════════════
 *  SIX THÈMES — un sélecteur, six identités complètes.
 *  Les jetons sont redéfinis en totalité dans globals.css : aucun
 *  thème ne « fuit » dans un autre. Persistance localStorage +
 *  synchronisation entre instances par évènement personnalisé.
 * ══════════════════════════════════════════════════════════════════ */

export type ThemeId = "registre" | "tableau" | "nuit" | "kraft" | "bleu" | "sanguine";

export const STORAGE_KEY = "edusync-theme";
const EVENT = "edusync:theme";

export const THEMES: Array<{
  id: ThemeId;
  label: string;
  hint: string;
  swatch: [string, string, string];
}> = [
  {
    id: "registre",
    label: "Registre",
    hint: "Papier crème, encre, vert tableau, cachet vermillon",
    swatch: ["#f3eee4", "#1e3d34", "#c7402a"],
  },
  {
    id: "tableau",
    label: "Tableau",
    hint: "Ardoise nocturne, craie blanche, jaune de craie",
    swatch: ["#101512", "#e9e7dc", "#e8c34a"],
  },
  {
    id: "nuit",
    label: "Nuit",
    hint: "Encre de nuit, laiton doré, filets bleutés",
    swatch: ["#0e1420", "#c9a227", "#e9e4d6"],
  },
  {
    id: "kraft",
    label: "Kraft",
    hint: "Sable chaud, noix de terre, vert olive",
    swatch: ["#f2e7d5", "#7a4a24", "#2f6f5e"],
  },
  {
    id: "bleu",
    label: "Ministère",
    hint: "Bleu administratif, blanc cassé, sceau rouge",
    swatch: ["#eef1f6", "#1b3f8f", "#c1121f"],
  },
  {
    id: "sanguine",
    label: "Sanguine",
    hint: "Papier rosé, encre rouge profonde, or en filets",
    swatch: ["#f9efe9", "#8c1d18", "#f0c76a"],
  },
];

export function applyTheme(id: ThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = id;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
}

export function readTheme(): ThemeId {
  if (typeof document === "undefined") return "registre";
  const current = document.documentElement.dataset.theme as ThemeId | undefined;
  if (current) return current;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY) as ThemeId | null;
    if (stored && THEMES.some((t) => t.id === stored)) return stored;
  } catch {
    /* stockage indisponible */
  }
  return "registre";
}

function useTheme(): [ThemeId, (id: ThemeId) => void] {
  const [theme, setTheme] = useState<ThemeId>("registre");

  useEffect(() => {
    setTheme(readTheme());
    const sync = () => setTheme(readTheme());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return [theme, applyTheme];
}

/* ───────────────── Compact : six pastilles dans la barre latérale ───────────────── */

export function ThemeSwitcher({
  variant = "compact",
  className,
}: {
  variant?: "compact" | "gallery";
  className?: string;
}) {
  const [theme, setTheme] = useTheme();

  if (variant === "gallery") {
    return (
      <div className={cn("grid gap-px overflow-hidden rounded-sm border border-border bg-border sm:grid-cols-2 lg:grid-cols-3", className)}>
        {THEMES.map((t) => {
          const active = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              aria-pressed={active}
              className={cn(
                "group relative bg-card p-5 text-left transition-colors hover:bg-muted/60",
                active && "ring-2 ring-inset ring-[var(--stamp)]",
              )}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="font-display text-[1.15rem] font-semibold">{t.label}</span>
                {active && (
                  <span className="flex size-5 items-center justify-center rounded-sm bg-[var(--stamp)] text-white">
                    <Check className="size-3.5" />
                  </span>
                )}
              </span>

              <span className="mt-4 flex h-14 overflow-hidden rounded-sm border border-border">
                {t.swatch.map((c) => (
                  <span key={c} className="flex-1" style={{ backgroundColor: c }} />
                ))}
              </span>

              <span className="mt-3 block text-[12.5px] leading-snug text-muted-foreground">
                {t.hint}
              </span>
              <span className="mt-3 block font-mono text-[11px] text-muted-foreground/80">
                data-theme="{t.id}"
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label="Thème de l'interface">
      {THEMES.map((t) => {
        const active = t.id === theme;
        return (
          <Tooltip key={t.id} label={t.label}>
            <button
              type="button"
              onClick={() => setTheme(t.id)}
              aria-label={`Thème ${t.label}`}
              aria-pressed={active}
              className={cn(
                "flex size-6 overflow-hidden rounded-sm border transition-all duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                active
                  ? "border-[var(--ring)] ring-1 ring-[var(--ring)]"
                  : "border-black/25 hover:border-black/50",
              )}
            >
              {t.swatch.map((c) => (
                <span key={c} className="flex-1" style={{ backgroundColor: c }} />
              ))}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Bandeau de changement de thème — version pleine largeur, au besoin. */
export function ThemeBar({ children }: { children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-y border-border bg-muted/50 px-4 py-3">
      <span className="eyebrow">Thème de l'interface</span>
      <ThemeSwitcher variant="compact" />
      {children}
    </div>
  );
}
