import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { cn } from "../lib/utils";

/* ══════════════════════════════════════════════════════════════════
 *  COUCHE DE MOTION — « Registre »
 *
 *  Modèle emprunté à React Bits / Skiper UI / Vengeance UI :
 *  un fichier = un composant, source copiée dans le projet (aucune
 *  dépendance externe), typé TS + Tailwind, personnalisable par props.
 *
 *  Contrainte d'identité : rien ne rebondit. Tout se pose, se tamponne
 *  ou se compose — courbe cubic-bezier(.22,1,.36,1), durées 300–900 ms.
 *  `prefers-reduced-motion` est respecté partout.
 * ══════════════════════════════════════════════════════════════════ */

const EASE = "cubic-bezier(.22,1,.36,1)";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* ───────────────────────────── 1. SplitText ─────────────────────────────
 * Le titre se compose mot à mot, comme une ligne dactylographiée
 * qui se pose sur la page. (cf. React Bits « SplitText / BlurText ») */

export function SplitText({
  text,
  className,
  highlight,
  highlightClass,
  delay = 55,
  duration = 800,
}: {
  text: string;
  className?: string;
  highlight?: string;
  highlightClass?: string;
  delay?: number;
  duration?: number;
}) {
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setOn(true);
      return;
    }
    const id = window.requestAnimationFrame(() => setOn(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const words = text.split(" ");

  return (
    <span className={cn("inline", className)} aria-label={text}>
      {words.map((word, i) => (
        <Fragment key={`${word}-${i}`}>
          <span
            aria-hidden="true"
            className="inline-block will-change-transform"
            style={{
              transform: on ? "translateY(0)" : "translateY(0.5em)",
              opacity: on ? 1 : 0,
              transition: `transform ${duration}ms ${EASE} ${i * delay}ms, opacity ${
                duration * 0.7
              }ms ease ${i * delay}ms`,
            }}
          >
            <span className={cn(word === highlight && highlightClass)}>{word}</span>
          </span>
          {i < words.length - 1 ? " " : null}
        </Fragment>
      ))}
    </span>
  );
}

/* ───────────────────────────── 2. FadeContent ─────────────────────────────
 * Apparition au scroll, une seule fois. (cf. React Bits « FadeContent ») */

export function FadeContent({
  children,
  className,
  delay = 0,
  distance = 18,
  threshold = 0.12,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  distance?: number;
  threshold?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);

  return (
    <div
      ref={ref}
      className={cn(
        "transition-[opacity,transform] duration-700 ease-[cubic-bezier(.22,1,.36,1)]",
        visible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
        className,
      )}
      style={{ transitionDelay: `${delay}ms`, willChange: "opacity, transform" }}
    >
      {children}
    </div>
  );
}

/* ───────────────────────────── 3. CountUp ─────────────────────────────
 * Les chiffres du registre se posent de zéro à leur valeur.
 * Chiffres tabulaires : la largeur ne clignote jamais. */

export function CountUp({
  value,
  decimals = 0,
  duration = 1100,
  prefix = "",
  suffix = "",
  className,
}: {
  value: number;
  decimals?: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || Number.isNaN(value)) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      setDisplay(value);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || started.current) return;
        started.current = true;
        const t0 = performance.now();
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 4);
          setDisplay(value * eased);
          if (p < 1) window.requestAnimationFrame(tick);
        };
        window.requestAnimationFrame(tick);
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [value, duration]);

  return (
    <span ref={ref} className={cn("tnum", className)}>
      {prefix}
      {display.toLocaleString("fr-FR", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}

/* ───────────────────────────── 4. Magnetic ─────────────────────────────
 * L'élément suit le pointeur de ~30 % de sa course, puis revient. */

export function Magnetic({
  children,
  className,
  strength = 0.3,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || window.matchMedia("(hover: none)").matches) return;

    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) * strength;
      const y = (e.clientY - (r.top + r.height / 2)) * strength;
      window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(() => {
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      });
    };
    const onLeave = () => {
      window.cancelAnimationFrame(raf);
      el.style.transform = "translate3d(0,0,0)";
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      window.cancelAnimationFrame(raf);
    };
  }, [strength]);

  return (
    <span
      ref={ref}
      className={cn(
        "inline-block will-change-transform transition-transform duration-300 ease-out",
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ───────────────────────────── 5. GlareCard ─────────────────────────────
 * Halo chaud qui suit le pointeur sous la feuille — le reflet de la
 * lampe du bureau, pas un néon. (cf. React Bits « GlareHover ») */

export function GlareCard({
  children,
  className,
  tint = "rgba(199,64,42,0.16)",
}: {
  children: ReactNode;
  className?: string;
  tint?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--gx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  };

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      className={cn("group relative overflow-hidden", className)}
      style={{ "--gx": "50%", "--gy": "-10%" } as CSSProperties}
    >
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background: `radial-gradient(420px circle at var(--gx) var(--gy), ${tint}, transparent 62%)`,
        }}
      />
    </div>
  );
}

/* ───────────────────────────── 6. Tooltip ─────────────────────────────
 * Étiquette administrative qui se déplie au survol et au focus clavier. */

export function Tooltip({
  label,
  children,
  side = "top",
  className,
}: {
  label: string;
  children: ReactNode;
  side?: "top" | "bottom";
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className={cn("relative inline-flex", className)}
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      <span
        role="tooltip"
        aria-hidden={!open}
        className={cn(
          "pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-sm border border-[#0d1f1a] bg-[#1c1a16] px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f3eee4] shadow-[0_8px_20px_-12px_rgba(0,0,0,0.8)] transition-all duration-200 ease-out",
          side === "top" ? "bottom-full mb-2" : "top-full mt-2",
          open ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
        )}
      >
        {label}
      </span>
    </span>
  );
}

/* ───────────────────────────── 7. Marquee ─────────────────────────────
 * Fil continu d'actualités du registre. Pause au survol. */

export function Marquee({
  children,
  className,
  duration = 38,
}: {
  children: ReactNode;
  className?: string;
  duration?: number;
}) {
  return (
    <div className={cn("marquee-pause group relative overflow-hidden", className)}>
      <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused]">
        <span className="flex shrink-0 items-center gap-10 pr-10" aria-hidden="false">
          {children}
        </span>
        <span className="flex shrink-0 items-center gap-10 pr-10" aria-hidden="true">
          {children}
        </span>
      </div>
      <style>{`.animate-marquee{animation:marquee ${duration}s linear infinite}`}</style>
    </div>
  );
}
