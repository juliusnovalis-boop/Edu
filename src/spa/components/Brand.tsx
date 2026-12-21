import { useId } from "react";
import { cn } from "../lib/utils";

/**
 * Identité officielle EduGabon — ressources vectorielles du brand kit.
 * Couleurs : bleu encre #12355B, vert émeraude #0E8F6E,
 * jaune signal #F4C542 et blanc cassé #F7F3EA.
 * Le mot-symbole et l'icône sont servis depuis leurs SVG originaux.
 */
export const BRAND = {
  ink: "#12355B",
  emerald: "#0E8F6E",
  yellow: "#F4C542",
  paper: "#F7F3EA",
} as const;

export function LogoMark({
  className,
  tone: _tone = "brand",
}: {
  className?: string;
  tone?: "brand" | "ink" | "chalk" | "mono";
}) {
  return (
    <img
      src="/brand/EduGabon-icon.svg"
      alt="Symbole officiel EduGabon"
      className={cn("size-8 shrink-0 object-contain", className)}
      width={512}
      height={512}
    />
  );
}

export function Wordmark({
  className,
  tone: _tone = "paper",
  size = "md",
}: {
  className?: string;
  tone?: "paper" | "chalk";
  size?: "sm" | "md";
}) {
  return (
    <span className={cn("inline-flex max-w-full items-center rounded-sm bg-[#F7F3EA] p-1.5", className)}>
      <img
        src="/brand/EduGabon-logo.svg"
        alt="EduGabon — Gestion scolaire"
        className={cn("block h-auto max-w-full object-contain", size === "sm" ? "w-[175px]" : "w-[210px]")}
        width={1090}
        height={360}
      />
    </span>
  );
}

/**
 * Cachet de l'établissement — conserve la composition existante,
 * avec le jaune signal de la charte officielle comme couleur principale.
 */

export function Cachet({
  className,
  tone = "paper",
  top = "ÉTABLISSEMENT SCOLAIRE",
  bottom = "GESTION SCOLAIRE",
  center = "EDUGABON",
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
