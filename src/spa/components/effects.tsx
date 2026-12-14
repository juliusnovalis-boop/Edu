import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { cn } from "../lib/utils";

/* ══════════════════════════════════════════════════════════════════
 *  ÉLÉMENTS EMPRUNTÉS — reactbits · skiper-ui · vengeanceui
 *  Deuxième couche : structure de page (barre de progression,
 *  dock d'accès rapide, listes échelonnées) et micro-interactions
 *  (flou, déchiffrement, bascule3D, étincelles au clic).
 *  Même contrat : un fichier, aucune dépendance, TS + Tailwind,
 *  prefers-reduced-motion respecté.
 * ══════════════════════════════════════════════════════════════════ */

const EASE = "cubic-bezier(.22,1,.36,1)";

function reduced(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* ───────────────────── 1. BlurText (reactbits) ─────────────────────
 * Le texte sort du flou, mot à mot — la ligne qui se fixe. */

export function BlurText({
  text,
  className,
  delay = 70,
  duration = 900,
}: {
  text: string;
  className?: string;
  delay?: number;
  duration?: number;
}) {
  const [on, setOn] = useState(false);

  useEffect(() => {
    if (reduced()) {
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
        <span key={`${word}-${i}`} className="inline">
          <span
            aria-hidden="true"
            className="inline-block will-change-[filter,transform,opacity]"
            style={{
              filter: on ? "blur(0px)" : "blur(7px)",
              opacity: on ? 1 : 0,
              transform: on ? "translateY(0)" : "translateY(0.35em)",
              transition: `filter ${duration}ms ${EASE} ${i * delay}ms, transform ${duration}ms ${EASE} ${
                i * delay
              }ms, opacity ${duration * 0.6}ms ease ${i * delay}ms`,
            }}
          >
            {word}
          </span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </span>
  );
}

/* ───────────────────── 2. DecryptedText (reactbits) ─────────────────────
 * Déchiffrement caractère par caractère au survol. */

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*";

export function DecryptedText({
  text,
  className,
  speed = 34,
  trigger = "hover",
}: {
  text: string;
  className?: string;
  speed?: number;
  trigger?: "hover" | "mount";
}) {
  const [display, setDisplay] = useState(text);
  const running = useRef(false);

  const run = () => {
    if (reduced() || running.current) return;
    running.current = true;
    const target = text.split("");
    let frame = 0;
    const total = target.length * 2 + 8;

    const tick = () => {
      frame += 1;
      const revealed = Math.floor((frame / total) * target.length);
      setDisplay(
        target
          .map((ch, i) => {
            if (ch === " ") return " ";
            if (i < revealed) return ch;
            return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
          })
          .join(""),
      );
      if (frame < total) window.setTimeout(tick, speed);
      else {
        setDisplay(text);
        running.current = false;
      }
    };
    window.setTimeout(tick, speed);
  };

  useEffect(() => {
    if (trigger === "mount") run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <span
      className={cn("cursor-default select-none", className)}
      onPointerEnter={run}
      onFocus={run}
      tabIndex={0}
      aria-label={text}
    >
      <span aria-hidden="true">{display}</span>
    </span>
  );
}

/* ───────────────────── 3. TiltCard (reactbits) ─────────────────────
 * Bascule3D douce autour du pointeur, halo chaud en complément. */

export function TiltCard({
  children,
  className,
  max = 7,
  shine = "rgba(199,64,42,0.14)",
}: {
  children: ReactNode;
  className?: string;
  max?: number;
  shine?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({});

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reduced()) return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    setStyle({
      transform: `perspective(1100px) rotateX(${((0.5 - py) * max * 2).toFixed(
        2,
      )}deg) rotateY(${((px - 0.5) * max * 2).toFixed(2)}deg)`,
      ["--tx" as string]: `${(px * 100).toFixed(1)}%`,
      ["--ty" as string]: `${(py * 100).toFixed(1)}%`,
    });
  };

  const reset = () => setStyle({ transform: "perspective(1100px) rotateX(0deg) rotateY(0deg)" });

  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={reset}
      className={cn(
        "relative overflow-hidden transition-transform duration-300 ease-out will-change-transform",
        className,
      )}
      style={{ transformStyle: "preserve-3d", ...style }}
    >
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background: `radial-gradient(380px circle at var(--tx, 50%) var(--ty, 0%), ${shine}, transparent 60%)`,
        }}
      />
    </div>
  );
}

/* ───────────────────── 4. ClickSpark (reactbits) ─────────────────────
 * Étincelles au clic, partout dans l'application. */

export function ClickSpark() {
  const [sparks, setSparks] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const seq = useRef(0);

  useEffect(() => {
    if (reduced()) return;
    const onDown = (e: PointerEvent) => {
      const id = ++seq.current;
      setSparks((s) => [...s, { id, x: e.clientX, y: e.clientY }]);
      window.setTimeout(() => setSparks((s) => s.filter((k) => k.id !== id)), 620);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, []);

  if (!sparks.length) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100]">
      {sparks.map((s) => (
        <span key={s.id} className="absolute" style={{ left: s.x, top: s.y }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              className="absolute block h-[7px] w-[1.5px] animate-[spark_520ms_ease-out_forwards]"
              style={{
                background: "var(--stamp)",
                rotate: `${i * 45}deg`,
                transformOrigin: "bottom center",
                animationDelay: `${i * 12}ms`,
              }}
            />
          ))}
        </span>
      ))}
    </div>
  );
}

/* ───────────────────── 5. ScrollProgress (vengeance) ─────────────────────
 * Filet de progression collé en haut, comme la règle d'un bordereau. */

export function ScrollProgress({ className }: { className?: string }) {
  const [pct, setPct] = useState(0);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      const el = document.documentElement;
      const max = el.scrollHeight - el.clientHeight;
      const next = max > 0 ? Math.min(1, el.scrollTop / max) : 0;
      setPct(next);
      raf = 0;
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className={cn("fixed inset-x-0 top-0 z-50 h-[3px] bg-transparent", className)}
    >
      <div
        className="h-full origin-left transition-transform duration-150 ease-out"
        style={{
          background: "var(--stamp)",
          transform: `scaleX(${pct})`,
          boxShadow: pct > 0.02 ? "0 0 10px -2px var(--stamp)" : "none",
        }}
      />
    </div>
  );
}

/* ───────────────────── 6. Dock (reactbits) ─────────────────────
 * Bande d'accès rapide en bas d'écran : les gestes du quotidien,
 * toujours à portée. Étiquette au survol, agrandissement progressif. */

export type DockItem = { label: string; url: string; icon: ReactNode };

export function Dock({ items, className }: { items: DockItem[]; className?: string }) {
  return (
    <nav
      aria-label="Accès rapide"
      className={cn(
        "fixed bottom-4 left-1/2 z-40 hidden -translate-x-1/2 items-end gap-1 rounded-sm border border-border bg-card/95 px-2 py-2 shadow-[0_18px_40px_-28px_rgba(0,0,0,0.9)] backdrop-blur lg:flex",
        className,
      )}
    >
      {items.map((item, i) => (
        <Link
          key={item.url}
          to={item.url}
          className="group relative flex flex-col items-center gap-1.5 rounded-sm px-3 py-2 transition-colors hover:bg-accent"
          style={{ transitionDelay: `${i * 10}ms` }}
        >
          <span className="flex size-6 items-center justify-center text-foreground transition-transform duration-300 ease-out group-hover:-translate-y-1.5 group-hover:scale-110">
            {item.icon}
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition-colors group-hover:text-foreground">
            {item.label}
          </span>
          <span className="absolute -top-9 left-1/2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-sm border border-[#12355B] bg-[#12355B] px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#F7F3EA] opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
            {item.label}
          </span>
        </Link>
      ))}
    </nav>
  );
}

/* ───────────────────── 7. AnimatedList (reactbits) ─────────────────────
 * Liste échelonnée : chaque ligne se pose à son tour. */

export function AnimatedList<T>({
  items,
  renderItem,
  className,
  itemClassName,
  step = 60,
}: {
  items: T[];
  renderItem: (item: T, index: number) => ReactNode;
  className?: string;
  itemClassName?: string;
  step?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const uid = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced() || typeof IntersectionObserver === "undefined") {
      setOn(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={cn("space-y-px", className)}>
      {items.map((item, i) => (
        <div
          key={`${uid}-${i}`}
          className={cn(
            "transition-[opacity,transform] duration-500 ease-[cubic-bezier(.22,1,.36,1)]",
            itemClassName,
            on ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
          )}
          style={{ transitionDelay: `${i * step}ms` }}
        >
          {renderItem(item, i)}
        </div>
      ))}
    </div>
  );
}
