import { useId } from "react";
import { cn } from "../lib/utils";

/**
 * Marque EduSync Pro — « le registre ouvert ».
 * Deux pages réglées + signet vermillon (la correction au crayon rouge).
 * Dessiné en SVG pur : lisible à 16px comme à 200px, monochrome possible.
 */
export function LogoMark({
  className,
  lines = "var(--background)",
  ribbon = "var(--stamp)",
}: {
  className?: string;
  lines?: string;
  ribbon?: string;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("size-8", className)}
      fill="none"
      role="img"
      aria-label="EduSync Pro"
    >
      <path
        d="M3.4 7.2c3.3-1.9 7.3-2.2 11.2-.6 3.9-1.6 7.9-1.3 11.2.6v18.4c-3.3-1.9-7.3-2.2-11.2-.6-3.9-1.6-7.9-1.3-11.2.6z"
        fill="currentColor"
      />
      <path
        d="M6.6 12.1c1.7-.5 3.6-.7 5.5-.5M6.6 15.6c1.7-.5 3.6-.7 5.5-.5M25.4 12.1c-1.7-.5-3.6-.7-5.5-.5M25.4 15.6c-1.7-.5-3.6-.7-5.5-.5"
        stroke={lines}
        strokeOpacity="0.5"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path
        d="M16 6.6v18.6"
        stroke={lines}
        strokeOpacity="0.6"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path d="M19.6 6.9h4.3v12.2l-2.15-2.3L19.6 19.1z" fill={ribbon} />
    </svg>
  );
}

/** Lockup complet : mark + nom + sous-titre. */
export function Wordmark({
  className,
  tone = "paper",
}: {
  className?: string;
  tone?: "paper" | "chalk";
}) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-sm",
          tone === "chalk"
            ? "bg-[var(--on-brand)] text-[var(--brand-scrim)]"
            : "bg-primary text-primary-foreground",
        )}
      >
        <LogoMark
          className="size-7"
          lines={tone === "chalk" ? "var(--on-brand)" : "var(--primary)"}
          ribbon={tone === "chalk" ? "var(--brand-rule)" : "var(--stamp)"}
        />
      </span>
      <span className="leading-none">
        <span className="block font-display text-[1.35rem] font-semibold tracking-[-0.01em]">
          EduSync&nbsp;Pro
        </span>
        <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.3em] opacity-70">
          Registre scolaire
        </span>
      </span>
    </span>
  );
}

/**
 * Le cachet de l'établissement — signature graphique de l'identité.
 * Double cercle, texte circulaire, cœur « REGISTRE ». Léger défaut
 * d'aplomb et mix-blend-multiply : il est tamponné, pas dessiné.
 */
export function Cachet({
  className,
  tone = "paper",
  top = "ÉTABLISSEMENT SCOLAIRE",
  bottom = "EDUSYNC PRO · GABON",
  center = "REGISTRE",
  year = "2026",
}: {
  className?: string;
  tone?: "paper" | "chalk";
  top?: string;
  bottom?: string;
  center?: string;
  year?: string;
}) {
  const id = useId().replace(/[:]/g, "");
  const color = tone === "chalk" ? "var(--brand-rule)" : "var(--stamp)";
  const fill = tone === "chalk" ? "var(--on-brand)" : "var(--card)";

  return (
    <svg
      viewBox="0 0 132 132"
      className={cn("size-32", className)}
      role="img"
      aria-label={`${center} ${year}`}
    >
      <defs>
        <path id={`${id}-top`} d="M66,66 m-46,0 a46,46 0 1,1 92,0" fill="none" />
        <path id={`${id}-bottom`} d="M66,66 m-42,0 a42,42 0 1,0 84,0" fill="none" />
      </defs>

      <circle cx="66" cy="66" r="60" fill="none" stroke={color} strokeWidth="3.5" opacity="0.92" />
      <circle cx="66" cy="66" r="52" fill="none" stroke={color} strokeWidth="1.2" opacity="0.7" />

      <text
        fill={color}
        fontSize="10.5"
        fontWeight="700"
        letterSpacing="2.4"
        fontFamily="var(--font-archivo), sans-serif"
      >
        <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">
          {top}
        </textPath>
      </text>
      <text
        fill={color}
        fontSize="9"
        fontWeight="600"
        letterSpacing="2.2"
        fontFamily="var(--font-archivo), sans-serif"
      >
        <textPath href={`#${id}-bottom`} startOffset="50%" textAnchor="middle">
          {bottom}
        </textPath>
      </text>

      {/* filets horizontaux du cœur */}
      <path d="M32 58h68M32 84h68" stroke={color} strokeWidth="1" opacity="0.55" />
      <rect x="30" y="56" width="72" height="30" fill={fill} opacity="0.85" />

      <text
        x="66"
        y="70"
        textAnchor="middle"
        fill={color}
        fontSize="13"
        fontWeight="800"
        letterSpacing="3"
        fontFamily="var(--font-archivo), sans-serif"
      >
        {center}
      </text>
      <text
        x="66"
        y="81.5"
        textAnchor="middle"
        fill={color}
        fontSize="9"
        fontWeight="600"
        letterSpacing="4"
        fontFamily="var(--font-mono), monospace"
      >
        {year}
      </text>
    </svg>
  );
}
