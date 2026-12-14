import type { ReactNode } from "react";
import { cn } from "../lib/utils";

export type ThemeId = "registre";
export const STORAGE_KEY = "edusync-theme";
const EVENT = "edusync:theme";

export const THEMES = [
  {
    id: "registre" as const,
    label: "EduGabon",
    hint: "Bleu encre, vert émeraude, jaune signal et blanc cassé",
    swatch: ["#12355B", "#0E8F6E", "#F4C542", "#F7F3EA"] as [string, string, string, string],
  },
];

export function applyTheme(_id: ThemeId = "registre") {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = "registre";
  try { window.localStorage.setItem(STORAGE_KEY, "registre"); } catch { /* stockage indisponible */ }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: "registre" }));
}

export function readTheme(): ThemeId {
  return "registre";
}

export function ThemeSwitcher({
  className,
}: {
  variant?: "compact" | "gallery";
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-2 rounded-md border border-border px-3 py-2", className)} role="status" aria-label="Identité visuelle EduGabon">
      <span className="flex h-4 w-16 overflow-hidden rounded-sm">
        <span className="flex-1 bg-[#12355B]" />
        <span className="flex-1 bg-[#0E8F6E]" />
        <span className="flex-1 bg-[#F4C542]" />
        <span className="flex-1 bg-[#F7F3EA]" />
      </span>
      <span className="text-[10px] font-semibold uppercase tracking-[0.12em]">EduGabon</span>
    </div>
  );
}

export function ThemeBar({ children }: { children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-y border-border bg-muted/50 px-4 py-3">
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Identité visuelle officielle</span>
      <ThemeSwitcher />
      {children}
    </div>
  );
}
