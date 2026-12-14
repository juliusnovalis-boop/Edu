import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "../lib/utils";
import {
  applyVisualTheme,
  readVisualTheme,
  VISUAL_THEMES,
  type VisualTheme,
} from "../lib/theme-store";

function useVTheme(): [VisualTheme, (id: VisualTheme) => void] {
  const [t, setT] = useState<VisualTheme>(readVisualTheme);
  useEffect(() => {
    setT(readVisualTheme());
    const sync = () => setT(readVisualTheme());
    window.addEventListener("edusync:visual-theme", sync);
    return () => window.removeEventListener("edusync:visual-theme", sync);
  }, []);
  return [t, applyVisualTheme];
}

/** Pastilles compactes (dans la sidebar) */
export function VThemeSwitcher({
  compact,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const [theme, setTheme] = useVTheme();

  if (compact) {
    return (
      <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
        {VISUAL_THEMES.map((t) => {
          const active = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              title={`${t.label} — ${t.tagline}`}
              aria-label={t.label}
              aria-pressed={active}
              className={cn(
                "flex h-5 w-9 overflow-hidden rounded-full border-2 transition-all duration-200 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50",
                active ? "border-white/80 scale-110" : "border-transparent opacity-60 hover:opacity-90",
              )}
            >
              {t.colors.map((c) => (
                <span key={c} className="flex-1" style={{ backgroundColor: c }} />
              ))}
            </button>
          );
        })}
      </div>
    );
  }

  /* Version galerie pleine */
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5", className)}>
      {VISUAL_THEMES.map((t) => {
        const active = t.id === theme;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => setTheme(t.id)}
            aria-pressed={active}
            className={cn(
              "group relative overflow-hidden rounded-xl border-2 bg-card text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg",
              active ? "border-primary shadow-md" : "border-border hover:border-primary/40",
            )}
          >
            {/* Preview palette */}
            <div className="flex h-20 w-full">
              {t.colors.map((c, i) => (
                <span
                  key={c}
                  className="flex-1"
                  style={{
                    backgroundColor: c,
                    opacity: i === 0 ? 1 : i === 1 ? 0.9 : 0.7,
                  }}
                />
              ))}
            </div>
            {/* Info */}
            <div className="p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-foreground">{t.label}</span>
                {active && (
                  <span className="flex size-4 items-center justify-center rounded-full bg-primary">
                    <Check className="size-2.5 text-primary-foreground" />
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{t.tagline}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
