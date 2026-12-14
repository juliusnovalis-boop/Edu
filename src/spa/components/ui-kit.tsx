import { type ReactNode } from "react";
import { type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";

/* ══════════════════════════════════════════════════════════════════
 *  Blocs d'interface « Registre »
 *  · PageHeader  → colonne de titre de registre (sur-titre + filet)
 *  · StatCard    → cellule de bande comptable (chiffre en display)
 *  · SectionCard → en-tête de tableau, filet pleine largeur
 * ══════════════════════════════════════════════════════════════════ */

export function PageHeader({
  title,
  subtitle,
  action,
  eyebrow = "Registre général",
  meta,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  eyebrow?: string;
  meta?: string;
}) {
  return (
    <header className="mb-9">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-border pb-2.5">
        <span className="eyebrow">{eyebrow}</span>
        {meta && <span className="eyebrow tnum">{meta}</span>}
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-display text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.025em] sm:text-[3rem]">
            {title}
          </h1>
          <span className="mt-4 block h-[3px] w-20 origin-left bg-stamp animate-rule" />
          {subtitle && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
          )}
        </div>
        {action}
      </div>
    </header>
  );
}

const TONES: Record<string, string> = {
  violet: "bg-primary text-primary-foreground",
  blue: "bg-info text-info-foreground",
  green: "bg-success text-success-foreground",
  amber: "bg-warning text-warning-foreground",
};

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "violet",
  hint,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: keyof typeof TONES | string;
  hint?: string;
}) {
  return (
    <div className="surface-card flex h-full flex-col justify-between p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="eyebrow max-w-[11rem] leading-[1.4]">{label}</span>
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-sm", TONES[tone] ?? TONES.violet)}>
          <Icon className="size-4" />
        </span>
      </div>
      <div className="mt-6">
        <p className="tnum font-display text-[2.75rem] font-semibold leading-none tracking-[-0.03em]">
          {value}
        </p>
        {hint && <p className="mt-2 text-[11px] text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
}) {
  return (
    <div className="ledger-lines flex flex-col items-center justify-center rounded-sm border border-dashed border-border px-6 py-20 text-center">
      <span className="flex size-14 items-center justify-center rounded-sm border border-border bg-background text-primary">
        <Icon className="size-6" />
      </span>
      <p className="mt-5 font-display text-xl font-semibold">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  icon: Icon,
  children,
  className,
  action,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <section className={cn("surface-card overflow-hidden", className)}>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-muted/60 px-5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && <Icon className="size-4 shrink-0 text-stamp" />}
          <h2 className="truncate font-display text-[1.05rem] font-semibold tracking-[-0.01em]">
            {title}
          </h2>
          {description && (
            <span className="hidden truncate text-xs text-muted-foreground md:inline">
              · {description}
            </span>
          )}
        </div>
        {action}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Pill({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "success" | "warning" | "danger" | "primary" | "info";
}) {
  const tones: Record<string, string> = {
    muted: "border-border bg-muted text-muted-foreground",
    success: "border-success/35 bg-success/12 text-success",
    warning: "border-warning/50 bg-warning/20 text-warning-foreground",
    danger: "border-destructive/35 bg-destructive/12 text-destructive",
    primary: "border-primary/30 bg-primary/10 text-primary",
    info: "border-info/35 bg-info/12 text-info",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm border px-2 py-[3px] text-[10px] font-semibold uppercase tracking-[0.12em]",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-px overflow-hidden rounded-sm border border-border">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="h-12 animate-pulse bg-muted/70"
          style={{ animationDelay: `${index * 90}ms` }}
        />
      ))}
    </div>
  );
}
