import { cn } from "../lib/utils";

type BrandTone = "paper" | "chalk";

export function LogoMark({
  className,
}: {
  className?: string;
  lines?: string;
  ribbon?: string;
}) {
  return (
    <img
      src="/brand/EduGabon-icon.svg"
      alt="EduGabon"
      className={cn("size-8 shrink-0 object-contain", className)}
      width={512}
      height={512}
    />
  );
}

export function Wordmark({
  className,
  tone: _tone,
}: {
  className?: string;
  tone?: BrandTone;
}) {
  return (
    <span className={cn("inline-flex max-w-full items-center rounded-md bg-[#F7F3EA] p-2", className)}>
      <img
        src="/brand/EduGabon-logo.svg"
        alt="EduGabon — Gestion scolaire"
        className="block h-auto w-[210px] max-w-full object-contain"
        width={1090}
        height={360}
      />
    </span>
  );
}

export function Cachet({
  className,
  tone = "paper",
  top = "ÉTABLISSEMENT SCOLAIRE",
  bottom = "EDUGABON · GESTION SCOLAIRE",
  center = "EDUGABON",
  year = "2026",
}: {
  className?: string;
  tone?: BrandTone;
  top?: string;
  bottom?: string;
  center?: string;
  year?: string;
}) {
  const ink = tone === "chalk" ? "#F4C542" : "#0E8F6E";
  return (
    <span
      className={cn("inline-flex size-32 shrink-0 flex-col items-center justify-center rounded-full border-2 p-3 text-center", className)}
      style={{ borderColor: ink, color: ink }}
      aria-label={top + " — " + center + " — " + year}
    >
      <span className="text-[8px] font-semibold uppercase tracking-[0.12em]">{top}</span>
      <strong className="my-1 text-[12px] font-extrabold uppercase tracking-[0.08em]">{center}</strong>
      <span className="text-[9px] font-semibold tabular-nums">{year}</span>
      <span className="mt-1 text-[7px] font-semibold uppercase tracking-[0.08em]">{bottom}</span>
    </span>
  );
}
