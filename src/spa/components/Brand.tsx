import { useId } from "react";
import { cn } from "../lib/utils";

/**
 * ══════════════════════════════════════════════════════════════════
 *  MARQUE EduGabon — « Gestion scolaire »
 *
 *  Sources : EduGabon-brand-kit.zip (final/). Le monogramme, le
 *  mot-symbole et la baseline reprennent littéralement les formes,
 *  les proportions et les couleurs du dossier de marque :
 *    · Bleu encre   #12355B  — « Edu », le monogramme, les filets
 *    · Vert émeraude #0E8F6E — « Gabon », le fleuve
 *    · Jaune signal #F4C542  — les modules, le point terminal
 *    · Blanc cassé  #F7F3EA  — le papier
 *  Interdits du kit : drapeau, armoiries, 3D, ombre, dégradé, texte ajouté.
 * ══════════════════════════════════════════════════════════════════
 */

export const BRAND = {
  ink: "#12355B",
  emerald: "#0E8F6E",
  yellow: "#F4C542",
  paper: "#F7F3EA",
} as const;

/** Vert émeraude lisible sur un champ bleu encre (assombri par mélange). */
const EMERALD_ON_INK = "color-mix(in srgb, #0E8F6E 55%, #FFFFFF)";

/**
 * Monogramme EduGabon — symbole « E » en modules + trait de fleuve.
 * Vectoriel du kit, redessiné en JSX : lisible de 16 px à 200 px.
 */
export function LogoMark({
  className,
  tone = "brand",
}: {
  className?: string;
  /** brand = plaque encre · ink = encre pleine · chalk = blanc (sur champ encre) */
  tone?: "brand" | "ink" | "chalk" | "mono";
}) {
  const plate = tone === "brand";
  const fg =
    tone === "chalk"
      ? "#FFFFFF"
      : tone === "ink"
        ? BRAND.ink
        : "#FFFFFF";
  const plateFill = tone === "mono" ? "transparent" : BRAND.ink;

  return (
    <svg
      viewBox="0 0 512 512"
      className={cn("size-8", className)}
      role="img"
      aria-label="EduGabon"
    >
      {plate && <rect width="512" height="512" fill={plateFill} />}
      <g transform="translate(104 96)" fill={fg}>
        <polygon points="8,40 48,8 48,280 8,312" />
        <rect x="66" y="8" width="52" height="304" />
        <rect x="118" y="8" width="178" height="54" />
        <rect x="118" y="258" width="178" height="54" />
        <rect
          x="144"
          y="92"
          width="124"
          height="50"
          fill={plate ? BRAND.yellow : fg}
        />
        <rect
          x="144"
          y="178"
          width="124"
          height="50"
          fill={plate ? BRAND.yellow : fg}
        />
      </g>
      <path
        d="M70 256 L452 256"
        fill="none"
        stroke={plate ? "#FFFFFF" : fg}
        strokeWidth="12"
      />
    </svg>
  );
}

/**
 * Mot-symbole : « Edu » bleu encre + « Gabon » vert émeraude,
 * baseline « GESTION SCOLAIRE » en capitales espacées (0.24 em).
 */
export function Wordmark({
  className,
  tone = "paper",
  size = "md",
}: {
  className?: string;
  tone?: "paper" | "chalk";
  size?: "sm" | "md";
}) {
  const chalk = tone === "chalk";
  const eduColor = chalk ? "#FFFFFF" : BRAND.ink;
  const gabonColor = chalk ? EMERALD_ON_INK : BRAND.emerald;
  const baseline = chalk ? "rgba(255,255,255,0.72)" : BRAND.ink;

  return (
    <span className={cn("flex items-center gap-3", className)}>
      <LogoMark
        className={size === "sm" ? "size-9 shrink-0" : "size-11 shrink-0"}
        tone={chalk ? "chalk" : "brand"}
      />
      <span className="leading-none">
        <span
          className={cn(
            "block font-display font-extrabold tracking-[-0.03em]",
            size === "sm" ? "text-[1.15rem]" : "text-[1.5rem]",
          )}
          style={{ color: eduColor }}
        >
          Edu
          <span style={{ color: gabonColor }}>Gabon</span>
        </span>
        <span
          className={cn(
            "mt-1.5 block font-semibold uppercase",
            size === "sm" ? "text-[9px] tracking-[0.24em]" : "text-[10px] tracking-[0.26em]",
          )}
          style={{ color: baseline }}
        >
          Gestion scolaire
        </span>
      </span>
    </span>
  );
}

/**
 * Le cachet de l'établissement — signature graphique de l'identité.
 * Double cercle, texte circulaire, cœur « EDUGABON ». Léger défaut
 * d'aplomb et mix-blend-multiply : il est tamponné, pas dessiné.
 */
export function Cachet({
  className,
  tone = "paper",
  top = "ÉTABLISSEMENT SCOLAIRE",
  bottom = "EDUGABON · GABON",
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
