import { ArrowUpRight, Check, Type as TypeIcon } from "lucide-react";
import { Cachet, LogoMark, Wordmark } from "../components/Brand";
import {
  CountUp,
  FadeContent,
  GlareCard,
  Magnetic,
  Marquee,
  SplitText,
  Tooltip,
} from "../components/motion";
import { BlurText, DecryptedText, TiltCard } from "../components/effects";
import { Pill } from "../components/ui-kit";
import { cn } from "../lib/utils";

/* ══════════════════════════════════════════════════════════════════════
 *  DOSSIER DE DESIGN — Identité « EduGabon »
 *  Quatre maquettes + le système (couleur, typographie, marque, mouvement).
 *  Tout est composé en HTML/CSS : ce sont des écrans réels, pas des images.
 * ══════════════════════════════════════════════════════════════════════ */

const PALETTE = [
  { name: "Blanc cassé", hex: "#F7F3EA", role: "Fond de page — le papier du dossier", on: "#12355B" },
  { name: "Bleu encre", hex: "#12355B", role: "Texte courant, « Edu », actions principales", on: "#FFFFFF" },
  { name: "Vert émeraude", hex: "#0E8F6E", role: "« Gabon », le fleuve, états positifs", on: "#FFFFFF" },
  { name: "Jaune signal", hex: "#F4C542", role: "Modules du monogramme, rappels — ≤ 5 % de la page", on: "#12355B" },
  { name: "Blanc feuille", hex: "#FFFFFF", role: "Feuilles posées sur le papier, tableaux", on: "#12355B" },
  { name: "Encre d'information", hex: "#2E6FA8", role: "Liens, informations, séries de graphes", on: "#FFFFFF" },
];

function SectionHead({
  index,
  title,
  lede,
}: {
  index: string;
  title: string;
  lede: string;
}) {
  return (
    <FadeContent distance={22}>
      <div className="border-t border-border pt-6">
        <span className="eyebrow tnum">Section {index}</span>
        <h2 className="mt-3 font-display text-[2rem] font-semibold leading-[1.06] tracking-[-0.025em] sm:text-[2.4rem]">
          {title}
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">{lede}</p>
      </div>
    </FadeContent>
  );
}

function Frame({
  n,
  title,
  note,
  children,
  className,
}: {
  n: string;
  title: string;
  note: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn("surface-card overflow-hidden", className)}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border bg-muted/60 px-4 py-2.5">
        <span className="eyebrow tnum">Maquette {n}</span>
        <span className="text-[11.5px] font-semibold">{title}</span>
      </figcaption>
      <div className="bg-background p-3 sm:p-5">{children}</div>
      <p className="border-t border-border px-4 py-3 text-[11.5px] leading-relaxed text-muted-foreground">
        {note}
      </p>
    </figure>
  );
}

/* ───────────────────────────── maquette 01 : connexion ───────────────────────────── */
function MockAuth() {
  return (
    <div className="grid overflow-hidden rounded-sm border border-border sm:grid-cols-[1.05fr_0.95fr]">
      <div className="gradient-primary relative hidden min-h-[320px] overflow-hidden p-5 sm:block">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, rgba(247,243,234,0.05) 0 1px, transparent 1px 36px), repeating-linear-gradient(90deg, rgba(247,243,234,0.05) 0 1px, transparent 1px 36px), radial-gradient(90% 60% at 85% 15%, rgba(14,143,110,0.28) 0%, transparent 65%)",
          }}
        />
        <img
          src="/brand/EduGabon-icon.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -right-10 size-44 object-contain opacity-[0.08]"
        />
        <div className="relative flex h-full flex-col justify-between">
          <Wordmark tone="chalk" className="scale-90 origin-left" />
          <div>
            <p className="max-w-[12ch] font-display text-[1.75rem] font-semibold leading-[1] tracking-[-0.03em] text-[#F7F3EA]">
              Toute votre école, <span className="text-[#F4C542]">consignée</span> au registre.
            </p>
            <span className="mt-4 block h-[3px] w-16 bg-[#F4C542]" />
          </div>
          <div className="flex items-end justify-between">
            <span className="text-[9px] uppercase tracking-[0.18em] text-[#A9BFD4]">
              Éd. 01 · v1.0.0
            </span>
            <Cachet tone="chalk" className="size-20" />
          </div>
        </div>
      </div>

      <div className="bg-card p-5">
        <div className="flex items-baseline justify-between border-b border-border pb-2">
          <span className="eyebrow text-[9.5px]">Espace de gestion</span>
          <span className="eyebrow tnum text-[9.5px]">Form. 001</span>
        </div>
        <p className="mt-4 font-display text-[1.5rem] font-semibold leading-none tracking-[-0.02em]">
          Ouverture de session
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <span className="mb-1.5 block text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Identifiant
            </span>
            <div className="flex h-9 items-center rounded-sm border border-input bg-background px-3 text-[12px] text-muted-foreground">
              prenom.nom
            </div>
          </div>
          <div>
            <span className="mb-1.5 block text-[9.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Mot de passe
            </span>
            <div className="flex h-9 items-center rounded-sm border border-ring/70 bg-background px-3 font-mono text-[12px] tracking-[0.2em] text-foreground ring-2 ring-ring/25">
              ••••••••
            </div>
          </div>
          <div className="flex h-9 items-center justify-center rounded-sm bg-primary text-[10.5px] font-semibold uppercase tracking-[0.14em] text-primary-foreground">
            Se connecter
          </div>
        </div>
        <p className="mt-4 border-t border-border pt-3 text-center text-[9.5px] text-muted-foreground">
          Accès réservé aux personnels habilités · connexion journalisée
        </p>
      </div>
    </div>
  );
}

/* ───────────────────────────── maquette 02 : tableau de bord ───────────────────────────── */
function MockDashboard() {
  const cells = [
    { l: "Élèves inscrits", v: "36", h: "6 classe(s)" },
    { l: "Enseignants", v: "04", h: "7 matière(s)" },
    { l: "Moyenne générale", v: "13,42", h: "398 note(s)" },
    { l: "Taux de présence", v: "92 %", h: "180 pointage(s)" },
  ];
  const bars = [62, 74, 55, 81, 68, 77, 60];
  const rows = [
    ["Grace NKO", "EDU-2025-100", "CE6 A"],
    ["Aurèle MBADINGA", "EDU-2025-101", "CE6 A"],
    ["Prisca Ondo", "EDU-2025-102", "5e B"],
    ["Loïc Boussougou", "EDU-2025-103", "5e B"],
  ];

  return (
    <div className="rounded-sm border border-border bg-card p-4">
      <div className="flex items-baseline justify-between border-b border-border pb-2">
        <span className="eyebrow text-[9.5px]">Registre général</span>
        <span className="eyebrow tnum text-[9.5px]">Année 2026 — 2027</span>
      </div>
      <p className="mt-3 font-display text-[1.6rem] font-semibold leading-none tracking-[-0.025em]">
        Tableau de bord
      </p>
      <span className="mt-2.5 block h-[3px] w-14 bg-stamp" />

      <div className="mt-4 grid grid-cols-2 divide-x divide-y divide-border rounded-sm border border-border xl:grid-cols-4 xl:divide-y-0">
        {cells.map((c) => (
          <div key={c.l} className="p-3">
            <span className="block text-[8.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {c.l}
            </span>
            <p className="tnum mt-3 font-display text-[1.6rem] font-semibold leading-none tracking-[-0.03em]">
              {c.v}
            </p>
            <p className="mt-1.5 text-[9.5px] text-muted-foreground">{c.h}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="rounded-sm border border-border lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
            <span className="size-3 rounded-sm bg-stamp" />
            <span className="font-display text-[12.5px] font-semibold">Performance par matière</span>
          </div>
          <div className="flex h-32 items-end gap-2 px-3 py-3">
            {bars.map((b, i) => (
              <div key={i} className="flex-1 rounded-t-[2px] bg-[var(--chart-2)]" style={{ height: `${b}%` }} />
            ))}
          </div>
        </div>

        <div className="rounded-sm border border-border">
          <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
            <span className="size-3 rounded-sm bg-[var(--chart-3)]" />
            <span className="font-display text-[12.5px] font-semibold">Dernières inscriptions</span>
          </div>
          <ul className="divide-y divide-border px-3">
            {rows.map(([n, m, c]) => (
              <li key={m} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-[11.5px] font-semibold">{n}</span>
                  <span className="tnum block font-mono text-[9.5px] text-muted-foreground">{m}</span>
                </span>
                <span className="shrink-0 text-[9.5px] text-muted-foreground">{c}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── maquette 03 : annuaire ───────────────────────────── */
function MockDirectory() {
  const rows: Array<[string, string, string, string, "success" | "warning"]> = [
    ["Grace NKO", "EDU-2025-100", "CE6 A", "Active", "success"],
    ["Aurèle MBADINGA", "EDU-2025-101", "CE6 A", "Active", "success"],
    ["Prisca ONDO", "EDU-2025-102", "5e B", "Active", "success"],
    ["Loïc BOUSSOUGOU", "EDU-2025-103", "5e B", "En attente", "warning"],
    ["Merveille OKOUE", "EDU-2025-104", "3e A", "Active", "success"],
  ];

  return (
    <div className="rounded-sm border border-border bg-card p-4">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
        <div>
          <span className="eyebrow text-[9.5px]">Annuaire</span>
          <p className="mt-2 font-display text-[1.5rem] font-semibold leading-none tracking-[-0.025em]">
            Élèves inscrits
          </p>
        </div>
        <div className="flex gap-2">
          <span className="rounded-sm border border-foreground/25 bg-background px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em]">
            Filtrer
          </span>
          <span className="rounded-sm bg-primary px-3 py-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-primary-foreground">
            + Nouvel élève
          </span>
        </div>
      </div>

      <table className="w-full">
        <thead>
          <tr className="border-b border-border">
            {["Nom & prénom", "Matricule", "Classe", "Statut"].map((h) => (
              <th
                key={h}
                className="py-2 text-left text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(([n, m, c, s, tone]) => (
            <tr key={m} className="transition-colors hover:bg-muted/50">
              <td className="py-2.5 text-[12px] font-semibold">{n}</td>
              <td className="tnum py-2.5 font-mono text-[11px] text-muted-foreground">{m}</td>
              <td className="py-2.5 text-[12px]">{c}</td>
              <td className="py-2.5">
                <Pill tone={tone}>{s}</Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tnum mt-3 text-right font-mono text-[10px] text-muted-foreground">
        1 — 5 sur 36 · page 1/8
      </p>
    </div>
  );
}

/* ───────────────────────────── maquette 04 : bulletin ───────────────────────────── */
function MockBulletin() {
  const notes: Array<[string, string, string, string, string]> = [
    ["Français", "14,50", "12", "15,25", "Assez bien"],
    ["Mathématiques", "13,00", "11", "14,00", "Passable"],
    ["Histoire-Géographie", "15,25", "14", "15,75", "Bien"],
    ["Sciences physiques", "12,75", "13", "12,50", "Passable"],
    ["Anglais", "16,00", "15", "16,50", "Très bien"],
  ];

  return (
    <div className="rounded-sm border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-4 border-b-2 border-foreground/80 pb-3">
        <div>
          <p className="eyebrow text-[9px]">République Gabonaise · Ministère de l'Éducation</p>
          <p className="mt-2 font-display text-[1.4rem] font-semibold leading-none tracking-[-0.02em]">
            Bulletin de notes — 2<sup>e</sup> trimestre
          </p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            École Les Manguiers · Classe de CE6 A · Année 2026 — 2027
          </p>
        </div>
        <Cachet className="size-20 shrink-0 rotate-[-8deg]" center="VALIDÉ" year="2027" bottom="TRIMESTRE 2" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-b border-border pb-3 text-[11.5px] sm:grid-cols-4">
        <div>
          <span className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Élève
          </span>
          <span className="font-semibold">Grace NKO</span>
        </div>
        <div>
          <span className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Matricule
          </span>
          <span className="tnum font-mono">EDU-2025-100</span>
        </div>
        <div>
          <span className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Date de naissance
          </span>
          <span className="tnum font-mono">15/01/2012</span>
        </div>
        <div>
          <span className="block text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Effectif
          </span>
          <span className="tnum font-mono">32 élèves</span>
        </div>
      </div>

      <table className="w-full">
        <thead>
          <tr className="border-b border-border">
            {["Discipline", "Devoir", "Composition", "Moyenne", "Mention"].map((h) => (
              <th
                key={h}
                className="py-2 text-left text-[9px] font-semibold uppercase tracking-[0.14em] text-muted-foreground last:text-right"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {notes.map(([d, dv, comp, moy, mention]) => (
            <tr key={d}>
              <td className="py-2 text-[12px] font-semibold">{d}</td>
              <td className="tnum py-2 font-mono text-[11.5px]">{dv}</td>
              <td className="tnum py-2 font-mono text-[11.5px]">{comp}</td>
              <td className="tnum py-2 font-mono text-[11.5px] font-semibold text-stamp">{moy}</td>
              <td className="py-2 text-right text-[11.5px] text-muted-foreground">{mention}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-foreground/80">
            <td className="py-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Général
            </td>
            <td colSpan={2} />
            <td className="tnum py-2.5 font-mono text-[13px] font-bold">14,30</td>
            <td className="py-2.5 text-right text-[11.5px] font-semibold">Assez bien</td>
          </tr>
        </tfoot>
      </table>

      <div className="mt-4 flex items-end justify-between gap-4 border-t border-border pt-3">
        <p className="max-w-[26ch] text-[10px] leading-relaxed text-muted-foreground">
          Le présent bulletin est généré depuis le registre des notes et signé électroniquement.
        </p>
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em]">
          Le Principal
        </span>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════ */

export default function DesignStudioPage() {
  return (
    <div
      className="min-h-screen"
      style={{
        backgroundColor: "var(--background)",
        backgroundImage: 'url("/images/paper-texture.jpg?v=3")',
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      <div className="mx-auto max-w-[1180px] px-5 py-10 sm:px-8 sm:py-14">
        {/* ───────── Bandeau d'ouverture ───────── */}
        <header className="relative overflow-hidden rounded-sm border border-border bg-[#12355B]">
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              backgroundImage:
                "repeating-linear-gradient(0deg, rgba(247,243,234,0.045) 0 1px, transparent 1px 48px), repeating-linear-gradient(90deg, rgba(247,243,234,0.045) 0 1px, transparent 1px 48px), radial-gradient(85% 90% at 92% 18%, rgba(14,143,110,0.34) 0%, transparent 62%)",
            }}
          />
          <img
            src="/brand/EduGabon-icon.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 right-8 size-72 object-contain opacity-[0.08]"
          />
          <div className="relative px-7 py-10 text-[#F7F3EA] sm:px-12 sm:py-14">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span className="eyebrow text-[#A9BFD4]">Direction artistique · Édition 01</span>
              <span className="eyebrow tnum text-[#A9BFD4]">Dossier 4 maquettes</span>
            </div>

            <h1 className="mt-7 font-display text-[4.5rem] font-semibold leading-[0.86] tracking-[-0.045em] sm:text-[7rem]">
              <DecryptedText text="Registre" trigger="mount" speed={46} />
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-[#dbe3d8]/90">
              Refonte de l'identité d'EduGabon. Le point de départ n'est pas une tendance
              d'interface : c'est le cahier d'appel, le bulletin signé et le cachet de
              l'établissement — l'objet administratif que l'école manipule tous les jours.
            </p>

            <dl className="mt-10 grid gap-x-8 gap-y-5 border-t border-[#F7F3EA]/25 pt-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Support", "Web & mobile (Capacitor)"],
                ["Système", "Papier · encre · cachet"],
                ["Typographie", "Helvetica Neue / Archivo / JetBrains Mono"],
                ["Date", "Novembre 2026"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="eyebrow text-[#A9BFD4]">{k}</dt>
                  <dd className="mt-2 text-[13.5px] font-medium leading-snug text-[#F7F3EA]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </header>

        {/* ───────── 01 · Le principe ───────── */}
        <section className="mt-16">
          <SectionHead
            index="01"
            title="Trois contraintes, une personnalité"
            lede="Le système refuse délibérément les réflexes du logiciel de gestion générique : pas de dégradé violet, pas de cartes flottantes arrondies, pas de typographie sans caractère."
          />
          <div className="mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border md:grid-cols-3">
            {[
              {
                t: "Le filet, pas l'ombre",
                d: "Séparer, c'est tracer un trait d'un pixel — comme dans un registre. Les surfaces sont des feuilles posées sur un bureau, jamais des cartes qui flottent.",
              },
              {
                t: "Le chiffre est un contenu",
                d: "Les moyennes, les matricules et les recettes sont tabulaires et en serif display : une colonne de notes doit se lire d'un seul regard, alignée.",
              },
              {
                t: "Le vermillon est un signal",
                d: "Rouge uniquement là où l'administration tamponne : le cachet, le focus clavier, l'accent de titre, l'alerte. Jamais décoratif, jamais plus de 5 %.",
              },
            ].map((c, i) => (
              <div key={c.t} className="bg-card p-6">
                <span className="tnum font-mono text-[11px] text-stamp">0{i + 1}</span>
                <h3 className="mt-3 font-display text-lg font-semibold leading-tight">{c.t}</h3>
                <p className="mt-2.5 text-[13.5px] leading-relaxed text-muted-foreground">{c.d}</p>
              </div>
            ))}
          </div>

          <figure className="mt-8 overflow-hidden rounded-sm border border-border">
            <div
              className="relative flex h-[240px] w-full flex-col items-center justify-center gap-6 overflow-hidden bg-[#F7F3EA] px-6 sm:h-[320px]"
              style={{
                backgroundImage:
                  "repeating-linear-gradient(0deg, rgba(18,53,91,0.07) 0 1px, transparent 1px 32px)",
              }}
            >
              <div className="absolute inset-y-0 left-10 hidden w-px bg-[#B42318]/25 sm:block" aria-hidden="true" />
              <img
                src="/brand/EduGabon-logo.svg"
                alt="Identité officielle EduGabon — Gestion scolaire"
                className="relative h-auto w-[280px] max-w-full object-contain sm:w-[380px]"
                width={1090}
                height={360}
              />
              <div className="relative flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#12355B]/75">
                <span className="h-[2px] w-8 bg-[#0E8F6E]" />
                <span>Registre officiel · Charte EduGabon</span>
                <span className="h-[2px] w-8 bg-[#F4C542]" />
              </div>
              <Cachet
                className="absolute bottom-5 right-6 hidden size-24 rotate-[-8deg] opacity-90 sm:block"
                top="ÉTABLISSEMENT SCOLAIRE"
                bottom="GESTION SCOLAIRE"
              />
            </div>
            <figcaption className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-t border-border bg-card px-5 py-4">
              <span className="max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
                Le point de départ : un registre d'appel ouvert, une écriture à l'encre, un cachet
                posé de travers. Tout le système en découle — le filet, le papier crème, le
                vermillon.
              </span>
              <span className="eyebrow tnum">Fig. 01 · Objet de référence</span>
            </figcaption>
          </figure>
        </section>

        {/* ───────── 02 · Couleur ───────── */}
        <section className="mt-16">
          <SectionHead
            index="02"
            title="Palette : papier, encre, tableau"
            lede="Six teintes, chacune avec un rôle unique. Le fond n'est jamais blanc pur mais un papier crème légèrement chaud, texturé par une photo de fibre réelle."
          />
          <div className="mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {PALETTE.map((c) => (
              <div key={c.name} className="bg-card">
                <div
                  className="flex h-28 items-end justify-between p-4"
                  style={{ backgroundColor: c.hex, color: c.on }}
                >
                  <span className="font-display text-[1.05rem] font-semibold">{c.name}</span>
                  <span className="tnum font-mono text-[11px] uppercase opacity-80">{c.hex}</span>
                </div>
                <p className="px-4 py-3 text-[12.5px] leading-snug text-muted-foreground">{c.role}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ───────── 03 · Typographie ───────── */}
        <section className="mt-16">
          <SectionHead
            index="03"
            title="Typographie : trois voix"
            lede="Helvetica Neue tient l'interface (neutralité institutionnelle), Archivo porte les titres en gras 800, JetBrains Mono aligne les chiffres du registre."
          />

          <div className="mt-8 overflow-hidden rounded-sm border border-border bg-card">
            <div className="border-b border-border p-6 sm:p-8">
              <span className="eyebrow">Archivo · display · 800</span>
              <p className="mt-4 font-display text-[3.2rem] font-extrabold leading-[0.98] tracking-[-0.04em] sm:text-[4.5rem]">
                Cahier d'appel
                <span className="italic font-normal text-stamp"> &amp; </span>
                bulletins
              </p>
            </div>

            <div className="grid gap-px bg-border sm:grid-cols-2">
              <div className="bg-card p-6">
                <span className="eyebrow">Archivo · interface · 400 → 700</span>
                <p className="mt-4 text-[15px] leading-relaxed">
                  Élèves, enseignants, classes, matières, notes, présences, paiements — l'ensemble
                  des libellés d'interface, en capitales espacées pour les sur-titres.
                </p>
                <p className="mt-4 text-[13px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                  A B C D E F G H I J K L M
                </p>
              </div>

              <div className="bg-card p-6">
                <span className="eyebrow">JetBrains Mono · données · tabulaire</span>
                <p className="tnum mt-4 space-y-1.5 font-mono text-[14px] leading-relaxed">
                  <span className="block">EDU-2025-100 · 14,50 / 20</span>
                  <span className="block">2026 — 2027 · T2 · 92,4 %</span>
                  <span className="block text-stamp">FCFA 1 250 000 · solde 0</span>
                </p>
              </div>
            </div>

            <div className="grid gap-px bg-border sm:grid-cols-4">
              {[
                ["Display", "48 / 52 px", "titres d'écran"],
                ["Titre", "28 / 32 px", "sections"],
                ["Corps", "14 / 21 px", "texte courant"],
                ["Sur-titre", "11 px · +24 %", "étiquettes"],
              ].map(([a, b, c]) => (
                <div key={a} className="bg-card p-4">
                  <span className="eyebrow">{a}</span>
                  <p className="tnum mt-2 font-mono text-[13px]">{b}</p>
                  <p className="mt-1 text-[12px] text-muted-foreground">{c}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ───────── 04 · Marque ───────── */}
        <section className="mt-16">
          <SectionHead
            index="04"
            title="Le registre ouvert et son cachet"
            lede="Deux pages réglées et un signet vermillon : le geste de la correction au crayon rouge. Le cachet circulaire sert de signature sur les documents officiels."
          />

          <div className="mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col items-center justify-center gap-5 bg-card p-8">
              <Wordmark />
              <span className="eyebrow">Lockup — papier</span>
            </div>

            <div className="flex flex-col items-center justify-center gap-5 bg-[#12355B] p-8 text-[#F7F3EA]">
              <Wordmark tone="chalk" />
              <span className="eyebrow text-[#A9BFD4]">Lockup — tableau</span>
            </div>

            <div className="flex flex-col items-center justify-center gap-5 bg-card p-8">
              <span className="flex size-20 items-center justify-center rounded-sm bg-[#0E8F6E] text-[#F7F3EA]">
                <LogoMark className="size-14" />
              </span>
              <span className="eyebrow">Symbole seul</span>
            </div>

            <div className="ledger-lines flex flex-col items-center justify-center gap-5 bg-card p-8">
              <Cachet className="size-28 rotate-[-8deg]" />
              <span className="eyebrow">Cachet officiel</span>
            </div>
          </div>
        </section>

        {/* ───────── 05 · Maquettes ───────── */}
        <section className="mt-16">
          <SectionHead
            index="05"
            title="Quatre écrans, composés en dur"
            lede="Ces maquettes sont du HTML et du CSS réels, avec les tokens de production : aucune image d'écran, aucun export. Elles se comportent comme l'application."
          />

          <div className="mt-8 space-y-8">
            <Frame
              n="01"
              title="Ouverture de session"
              note="Volet marque photographié (école à la lumière rasante) traité en lumino-verre sur vert tableau ; volet papier avec un seul champ actif, filet vermillon et cachet tamponné en chargement."
            >
              <MockAuth />
            </Frame>

            <Frame
              n="02"
              title="Tableau de bord"
              note="Bande comptable : une seule feuille divisée par des filets, quatre chiffres en display. Les graphes emploient le vert tableau pour les barres et le vermillon pour la courbe."
            >
              <MockDashboard />
            </Frame>

            <div className="grid gap-8 lg:grid-cols-2">
              <Frame
                n="03"
                title="Annuaire des élèves"
                note="Tableau réglé : en-têtes en capitales espacées, matricules en mono, lignes séparées d'un filet, statut en pastille carrée."
              >
                <MockDirectory />
              </Frame>

              <Frame
                n="04"
                title="Bulletin de notes"
                note="Le document officiel : double filet d'en-tête, cachet « VALIDÉ » de travers, mentions en français, total en gras. C'est l'écran qui justifie toute l'identité."
              >
                <MockBulletin />
              </Frame>
            </div>
          </div>
        </section>

        {/* ───────── 06 · Mouvement ───────── */}
        <section className="mt-16">
          <SectionHead
            index="06"
            title="Mouvement & détails"
            lede="Le mouvement est bref et mécanique : rien ne rebondit, tout se pose ou se tamponne."
          />
          <div className="mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border md:grid-cols-3">
            {[
              ["Le filet se trace", "Titre de section : le trait vermillon part de la gauche en 700 ms, courbe 0.22/1/0.36/1.", "animate-rule"],
              ["La feuille se pose", "Apparition des blocs : 10 px de montée, 500 ms, décalage court. Aucune échelle.", "animate-fade-up"],
              ["Le cachet s'imprime", "Rotation -24° → -8°, échelle 1,5 → 1 en 700 ms, une seule fois, à l'ouverture.", "animate-stamp"],
            ].map(([t, d, anim]) => (
              <div key={t} className="bg-card p-6">
                <span
                  className={cn(
                    "block h-[3px] w-16 origin-left bg-stamp",
                    anim === "animate-rule" && "animate-rule",
                    anim === "animate-fade-up" && "animate-fade-up",
                    anim === "animate-stamp" && "animate-stamp",
                  )}
                />
                <h3 className="mt-5 font-display text-lg font-semibold">{t}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ───────── 07 · Motion ───────── */}
        <section className="mt-16">
          <SectionHead
            index="07"
            title="Motion : ce qui s'emprunte, ce qui se refuse"
            lede="Une couche de composants dans l'esprit de React Bits, Skiper UI et Vengeance UI — copiée dans le projet (un fichier par composant, zéro dépendance), réécrite pour l'identité Registre : rien ne rebondit, tout se pose."
          />

          <div className="mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border md:grid-cols-3">
            <div className="bg-card p-6">
              <span className="eyebrow">SplitText · reactbits</span>
              <p className="mt-4 font-display text-[1.5rem] font-semibold leading-[1.15]">
                <SplitText text="Le titre se compose, mot à mot." delay={45} />
              </p>
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                Décalage de 45 ms par mot, montée de 0,5 em, courbe du système. Sur l'écran de
                connexion, le mot « consignée » arrive en vermillon.
              </p>
            </div>

            <div className="bg-card p-6">
              <span className="eyebrow">CountUp · reactbits</span>
              <p className="mt-4">
                <CountUp
                  value={14.3}
                  decimals={2}
                  suffix=" / 20"
                  className="font-display text-[2.4rem] font-semibold tracking-[-0.03em]"
                />
              </p>
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                Les chiffres de la bande comptable montent depuis zéro à l'entrée dans le champ,
                en chiffres tabulaires : aucune largeur ne clignote pendant l'animation.
              </p>
            </div>

            <div className="bg-card p-6">
              <span className="eyebrow">Tooltip & Magnetic · vengeance / skiper</span>
              <div className="mt-5 flex flex-wrap items-center gap-5">
                <Tooltip label="Voir le bulletin">
                  <span className="flex size-11 cursor-pointer items-center justify-center rounded-sm border border-foreground/25 bg-background transition-colors hover:bg-accent">
                    <ArrowUpRight className="size-4" />
                  </span>
                </Tooltip>
                <Magnetic>
                  <span className="inline-flex h-11 cursor-pointer items-center rounded-sm bg-primary px-5 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-primary-foreground shadow-[0_1px_0_rgba(0,0,0,0.22)]">
                    Bouton magnétique
                  </span>
                </Magnetic>
              </div>
              <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
                L'infolibre se déplie au survol et au focus clavier ; le bouton suit le pointeur
                de 30 % de sa course puis revient. Désactivés au tactile et en mouvement réduit.
              </p>
            </div>
          </div>

          <GlareCard className="mt-8 rounded-sm border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-6 p-6">
              <div className="min-w-0 max-w-lg">
                <span className="eyebrow">Sources assumées</span>
                <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">
                  <strong className="font-semibold text-foreground">React Bits</strong> pour la
                  boîte à outils d'animation, <strong className="font-semibold text-foreground">Skiper&nbsp;UI</strong> pour le
                  modèle « un fichier = un composant », <strong className="font-semibold text-foreground">Vengeance&nbsp;UI</strong> pour
                  les effets de survol et d'infobulle. Aucun paquet n'est installé : le code vit
                  dans <span className="font-mono text-[12.5px]">src/spa/components/motion.tsx</span>.
                </p>
              </div>

              <Marquee
                className="w-full max-w-xs overflow-hidden rounded-sm border border-border bg-background px-4 py-3"
                duration={26}
              >
                {["reactbits.dev", "skiper-ui.com", "vengeanceui.com"].map((s) => (
                  <span
                    key={s}
                    className="flex shrink-0 items-center gap-3 whitespace-nowrap font-mono text-[12.5px] text-muted-foreground"
                  >
                    <span className="inline-block size-1.5 shrink-0 rounded-full bg-stamp" />
                    {s}
                  </span>
                ))}
              </Marquee>
            </div>
          </GlareCard>
        </section>

        {/* ───────── 08 · Structure de page ───────── */}
        <section className="mt-16">
          <SectionHead
            index="08"
            title="Structure : la page gagne des éléments"
            lede="Au-delà des effets, la page change de squelette : un filet de progression collé en haut, un dock d'accès rapide en bas, des listes échelonnées, des titres qui sortent du flou et des mots qui se déchiffrent."
          />

          <div className="mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border md:grid-cols-2">
            <div className="bg-card p-6">
              <span className="eyebrow">BlurText · sortie du flou</span>
              <p className="mt-4 font-display text-[1.5rem] font-semibold leading-[1.2]">
                <BlurText
                  text="Le cahier s'ouvre, la page se pose."
                  delay={55}
                  duration={950}
                />
              </p>
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                Utilisé sur l'accroche de l'écran de connexion : chaque mot sort de flou à son
                tour, sans clignotement et sans décalage de mise en page.
              </p>
            </div>

            <div className="bg-card p-6">
              <span className="eyebrow">DecryptedText · déchiffrement</span>
              <p className="mt-4 font-mono text-[1.5rem] font-semibold leading-[1.2]">
                <DecryptedText text="EDU-2025-100" trigger="hover" speed={38} />
              </p>
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                Survolez le matricule : les caractères se recomposent. Même mécanique sur le
                titre du dossier, à l'ouverture.
              </p>
            </div>

            <div className="bg-card p-6">
              <span className="eyebrow">TiltCard · bascule 3D</span>
              <TiltCard className="mt-4 rounded-sm border border-border bg-muted/40 p-5" max={6}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="eyebrow">Fiche élève</span>
                  <span className="tnum font-mono text-[11px] text-muted-foreground">CE6 A</span>
                </div>
                <p className="mt-3 font-display text-[1.35rem] font-semibold leading-none">
                  Grace NKO
                </p>
                <p className="tnum mt-2 font-mono text-[11.5px] text-muted-foreground">
                  EDU-2025-100 · 14,50 / 20
                </p>
              </TiltCard>
              <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
                Inclinaison maximale de 6° autour du pointeur, retour immédiat à la sortie.
              </p>
            </div>

            <div className="bg-card p-6">
              <span className="eyebrow">ScrollProgress · ClickSpark · Dock</span>
              <ul className="mt-4 space-y-2.5 text-[13.5px] leading-relaxed text-muted-foreground">
                <li>
                  <span className="font-semibold text-foreground">Filet de progression</span> —
                  collé en haut de fenêtre, il se remplit à la lecture du document.
                </li>
                <li>
                  <span className="font-semibold text-foreground">Étincelles au clic</span> — huit
                  traits vermillon qui s'ouvrent au point de clic, partout dans l'application.
                </li>
                <li>
                  <span className="font-semibold text-foreground">Dock</span> — six raccourcis en
                  bas d'écran sur le tableau de bord, étiquetés au survol.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* ───────── 09 · Six thèmes ───────── */}
        <section className="mt-16">
          <SectionHead
            index="09"
            title="Une identité, un seul thème"
            lede="Le thème « Papier » est l'unique thème de l'application : ses jetons (blanc cassé, bleu encre, vert émeraude, jaune signal) sont définis une seule fois. Les cinq autres thèmes ont été retirés de la charte."
          />

          <div className="stagger mt-8 grid gap-px overflow-hidden rounded-sm border border-border bg-border sm:grid-cols-4">
            {[
              ["Blanc cassé", "#F7F3EA", "le papier"],
              ["Bleu encre", "#12355B", "l'encre"],
              ["Vert émeraude", "#0E8F6E", "le fleuve"],
              ["Jaune signal", "#F4C542", "les modules"],
            ].map(([name, hex, role]) => (
              <div key={hex} className="lift halo bg-card p-5">
                <span
                  className="block h-14 w-full rounded-sm border border-border"
                  style={{ background: hex }}
                />
                <p className="mt-3 font-display text-[1.15rem] font-semibold">{name}</p>
                <p className="tnum mt-1 font-mono text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                  {hex} · {role}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-px overflow-hidden rounded-sm border border-border bg-border sm:grid-cols-3">
            {[
              ["Transition de page", "Se pose, jamais de rebond", "fondu + 14 px, 720 ms, à chaque navigation"],
              ["Entrée échelonnée", "La ligne se compose", "26 ms par entrée, navigation latérale et grilles"],
              ["Mouvement lent", "Respiration du dossier", "ken burns 28 s, filet qui se trace, lueur de bandeau"],
            ].map(([a, b, c]) => (
              <div key={a} className="bg-card p-5">
                <span className="eyebrow">{b}</span>
                <p className="mt-2.5 font-display text-[1.15rem] font-semibold">{a}</p>
                <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">{c}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ───────── Pied de dossier ───────── */}
        <footer className="mt-16 flex flex-wrap items-end justify-between gap-8 border-t border-border pt-8">
          <div>
            <div className="flex items-center gap-3">
              <LogoMark className="size-7 text-[#0E8F6E]" />
              <span className="font-display text-lg font-semibold">EduGabon</span>
            </div>
            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Dossier de conception — identité « Papier » EduGabon. Application en production sur
              l'établissement : la charte s'applique déjà aux écrans de connexion, du tableau de
              bord et de l'ensemble des composants.
            </p>
            <span className="mt-5 inline-flex items-center gap-2 rounded-sm border border-success/40 bg-success/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-success">
              <Check className="size-3.5" /> Système appliqué
            </span>
          </div>

          <div className="flex items-end gap-8">
            <span className="eyebrow flex items-center gap-2">
              <TypeIcon className="size-3.5" /> Éd. 01 · 2026
            </span>
            <Cachet className="size-24 rotate-[-8deg]" center="APPROUVÉ" year="2026" bottom="DIRECTION ARTISTIQUE" />
            <a
              href="/dashboard"
              className="inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-5 text-[12px] font-semibold uppercase tracking-[0.11em] text-primary-foreground transition hover:brightness-115"
            >
              Ouvrir l'app <ArrowUpRight className="size-4" />
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
