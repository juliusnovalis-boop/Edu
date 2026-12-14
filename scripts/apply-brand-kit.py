from pathlib import Path
from textwrap import dedent
import shutil

ROOT = Path(".")
BRAND_SOURCE = ROOT / "brand-kit-reference" / "final"
BRAND_TARGET = ROOT / "public" / "brand"
BRAND_TARGET.mkdir(parents=True, exist_ok=True)

required = {
    "EduGabon-logo.svg",
    "EduGabon-logo-monochrome.svg",
    "EduGabon-icon.svg",
    "EduGabon-icon-512.png",
    "EduGabon-icon-1024.png",
}
for name in required:
    source = BRAND_SOURCE / name
    if not source.is_file():
        raise SystemExit(f"Brand-kit asset missing: {name}")
    shutil.copyfile(source, BRAND_TARGET / name)

for source in BRAND_SOURCE.iterdir():
    if source.is_file() and source.suffix.lower() in {".svg", ".png"}:
        target = BRAND_TARGET / source.name
        if not target.exists():
            shutil.copyfile(source, target)

def read(path: str) -> str:
    return Path(path).read_text(encoding="utf-8")

def write(path: str, value: str) -> None:
    Path(path).write_text(dedent(value).lstrip("\n"), encoding="utf-8", newline="\n")

write("src/spa/components/Brand.tsx", """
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
    """)

write("src/spa/components/themes.tsx", """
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
    """)

write("src/spa/lib/theme-store.ts", """
    export type VisualTheme = "atlas";

    export const VISUAL_THEMES = [
      {
        id: "atlas" as const,
        label: "EduGabon",
        tagline: "Identité officielle — Gestion scolaire",
        colors: ["#12355B", "#0E8F6E", "#F4C542", "#F7F3EA"] as [string, string, string, string],
      },
    ];

    const KEY = "edusync-visual-theme";
    const EV = "edusync:visual-theme";

    export function applyVisualTheme(_id: VisualTheme = "atlas") {
      if (typeof document === "undefined") return;
      document.documentElement.dataset.vtheme = "atlas";
      try { localStorage.setItem(KEY, "atlas"); } catch { /* stockage indisponible */ }
      window.dispatchEvent(new CustomEvent(EV, { detail: "atlas" }));
    }

    export function readVisualTheme(): VisualTheme {
      return "atlas";
    }
    """)

sidebar_path = Path("src/spa/components/AppSidebar.tsx")
sidebar = read(str(sidebar_path))
sidebar = sidebar.replace('import { LogoMark } from "./Brand";', 'import { Wordmark } from "./Brand";')
sidebar = sidebar.replace('import { ThemeSwitcher } from "./themes";\n', "")
sidebar = sidebar.replace('import { VThemeSwitcher } from "./VThemeSwitcher";\n', "")
old_header = '''        <NavLink to="/dashboard" onClick={onNavigate} className="group flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-sm bg-[var(--on-brand)] text-[var(--brand-scrim)] transition group-hover:brightness-105">
            <LogoMark className="size-7" lines="var(--on-brand)" ribbon="var(--brand-rule)" />
          </span>
          <span className="leading-none">
            <span className="block font-display text-[1.2rem] font-semibold tracking-[-0.015em] text-sidebar-primary-foreground">
              EduSync&nbsp;Pro
            </span>
            <span className="mt-1.5 block text-[9.5px] font-semibold uppercase tracking-[0.26em] text-sidebar-foreground/70">
              Registre scolaire
            </span>
          </span>
        </NavLink>'''
new_header = '''        <NavLink to="/dashboard" onClick={onNavigate} className="group block max-w-full">
          <Wordmark tone="chalk" className="transition-opacity group-hover:opacity-90" />
        </NavLink>'''
if old_header in sidebar:
    sidebar = sidebar.replace(old_header, new_header)
elif new_header not in sidebar:
    raise SystemExit("Could not safely locate the current sidebar brand block.")
old_switchers = '''        <span className="mb-2 block text-[9.5px] font-semibold uppercase tracking-[0.2em] text-sidebar-foreground/60">
          Thème visuel
        </span>
        <VThemeSwitcher compact className="mb-3" />

        <span className="mb-2 block text-[9.5px] font-semibold uppercase tracking-[0.2em] text-sidebar-foreground/60">
          Palette
        </span>
        <ThemeSwitcher className="mb-4" />'''
new_identity = '''        <div className="mb-4 rounded-md border border-sidebar-border px-3 py-2">
          <span className="block text-[9px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/65">Identité officielle</span>
          <span className="mt-1 block text-[11px] font-semibold text-sidebar-foreground">EduGabon · Gestion scolaire</span>
        </div>'''
if old_switchers in sidebar:
    sidebar = sidebar.replace(old_switchers, new_identity)
elif "Identité officielle" not in sidebar:
    raise SystemExit("Could not safely locate the sidebar identity block.")
write(str(sidebar_path), sidebar)

css_path = Path("src/app/globals.css")
css = read(str(css_path))
brand_marker = "/* ---------- Identité unique officielle : EduGabon ---------- */"
if "/* ---------- Mode clair : papier ---------- */" in css:
    start = css.index("/* ---------- Mode clair : papier ---------- */")
    end = css.index("/* ---------- Base ---------- */", start)
    brand_tokens = """
    /* ---------- Identité unique officielle : EduGabon ---------- */
    :root,
    [data-theme="registre"] {
      --radius: 0.375rem;
      --ink: #12355B;
      --chalk: #0E8F6E;
      --kraft: #F7F3EA;
      --stamp: #F4C542;

      --background: #F7F3EA;
      --foreground: #12355B;
      --card: #FFFFFF;
      --card-foreground: #12355B;
      --popover: #FFFFFF;
      --popover-foreground: #12355B;
      --primary: #12355B;
      --primary-foreground: #F7F3EA;
      --secondary: #E8EFEA;
      --secondary-foreground: #12355B;
      --muted: #F0EDE5;
      --muted-foreground: #52677D;
      --accent: #E5F1EC;
      --accent-foreground: #0E8F6E;
      --destructive: #B42318;
      --destructive-foreground: #FFFFFF;
      --success: #0E8F6E;
      --success-foreground: #FFFFFF;
      --warning: #F4C542;
      --warning-foreground: #12355B;
      --info: #12355B;
      --info-foreground: #F7F3EA;
      --border: rgba(18, 53, 91, 0.16);
      --input: rgba(18, 53, 91, 0.24);
      --ring: #0E8F6E;
      --chart-1: #12355B;
      --chart-2: #0E8F6E;
      --chart-3: #F4C542;
      --chart-4: #52779A;
      --chart-5: #8A9AA8;
      --sidebar: #12355B;
      --sidebar-foreground: #F7F3EA;
      --sidebar-primary: #F4C542;
      --sidebar-primary-foreground: #12355B;
      --sidebar-accent: #1A466F;
      --sidebar-accent-foreground: #FFFFFF;
      --sidebar-border: rgba(247, 243, 234, 0.2);

      --font-archivo: "Helvetica Neue", Helvetica, Arial, sans-serif;
      --font-fraunces: "Helvetica Neue", Helvetica, Arial, sans-serif;
      --font-jetbrains: ui-monospace, "SFMono-Regular", Consolas, monospace;

      --paper-texture: none;
      --paper-blend: normal;
      --brand-field: #12355B;
      --on-brand: #F7F3EA;
      --on-brand-dim: rgba(247, 243, 234, 0.82);
      --brand-accent: #F4C542;
      --brand-rule: #F4C542;
      --brand-scrim: #12355B;
      --sidebar-wash: #12355B;
    }

    """
else:
    if brand_marker not in css:
        raise SystemExit("EduGabon brand palette marker not found in globals.css.")
    brand_tokens = ""

if brand_tokens:
    if "/* ---------- Mode clair : papier ---------- */" in css:
    css = css[:start] + dedent(brand_tokens).lstrip("\n") + css[end:]
elif brand_marker not in css:
    raise SystemExit("EduGabon brand palette marker not found in globals.css.")
css = css.replace("background-image: var(--brand-field);", "background-color: var(--brand-field); background-image: none;")
css = css.replace('font-family: var(--font-fraunces), Georgia, "Times New Roman", serif;', 'font-family: "Helvetica Neue", Helvetica, Arial, sans-serif;')
write(str(css_path), css)

write("src/app/layout.tsx", """
    import type { Metadata, Viewport } from "next";
    import type { ReactNode } from "react";
    import "./globals.css";

    export const metadata: Metadata = {
      title: {
        default: "EduGabon — Gestion scolaire",
        template: "%s · EduGabon",
      },
      description:
        "EduGabon — plateforme de gestion scolaire : élèves, enseignants, classes, notes, présences, bulletins, paiements et documents administratifs.",
      applicationName: "EduGabon",
      keywords: ["EduGabon", "gestion scolaire", "Gabon", "établissement scolaire"],
      icons: {
        icon: [
          { url: "/brand/EduGabon-icon.svg", type: "image/svg+xml" },
          { url: "/brand/EduGabon-icon-512.png", sizes: "512x512", type: "image/png" },
        ],
        apple: [{ url: "/brand/EduGabon-icon-1024.png", sizes: "1024x1024", type: "image/png" }],
      },
    };

    export const viewport: Viewport = {
      themeColor: "#12355B",
      width: "device-width",
      initialScale: 1,
    };

    export default function RootLayout({ children }: { children: ReactNode }) {
      return (
        <html lang="fr">
          <body className="antialiased">
            <script
              dangerouslySetInnerHTML={{
                __html:
                  'try{localStorage.setItem("edusync-theme","registre");localStorage.setItem("edusync-visual-theme","atlas");}catch(e){}document.documentElement.setAttribute("data-theme","registre");document.documentElement.setAttribute("data-vtheme","atlas");',
              }}
            />
            {children}
          </body>
        </html>
      );
    }
    """)

app_layout = read("src/spa/components/AppLayout.tsx")
write("src/spa/components/AppLayout.tsx", app_layout.replace("Chargement d'EduSync Pro…", "Chargement d'EduGabon…"))
auth_path = Path("src/spa/pages/AuthPage.tsx")
write(str(auth_path), read(str(auth_path)).replace("Bienvenue sur EduSync Pro", "Bienvenue sur EduGabon"))

write("src/spa/pages/DesignStudioPage.tsx", """
    const PALETTE = [
      { name: "Bleu encre", hex: "#12355B", role: "Couleur institutionnelle principale" },
      { name: "Vert émeraude", hex: "#0E8F6E", role: "Accent et progression" },
      { name: "Jaune signal", hex: "#F4C542", role: "Repère visuel et contraste" },
      { name: "Blanc cassé", hex: "#F7F3EA", role: "Fond papier et respiration" },
    ];

    export default function DesignStudioPage() {
      return (
        <main className="min-h-screen bg-[#F7F3EA] px-5 py-10 text-[#12355B] sm:px-10">
          <div className="mx-auto max-w-5xl">
            <header className="flex flex-wrap items-center justify-between gap-5 border-b border-[#12355B]/20 pb-6">
              <img src="/brand/EduGabon-logo.svg" alt="EduGabon — Gestion scolaire" className="h-auto w-[230px] max-w-full" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#12355B]/65">Charte officielle · Gestion scolaire</span>
            </header>

            <section className="py-10">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#0E8F6E]">Identité de marque</p>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Une école. Une identité. EduGabon.</h1>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-[#12355B]/75">
                Le système visuel officiel repose sur un langage simple, lisible et institutionnel :
                bleu encre, vert émeraude, jaune signal et blanc cassé.
              </p>
            </section>

            <section className="border-t border-[#12355B]/15 pt-7">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#12355B]/65">Logo principal</h2>
              <div className="mt-4 flex min-h-40 items-center justify-center rounded-md border border-[#12355B]/10 bg-white p-8">
                <img src="/brand/EduGabon-logo.svg" alt="Logo principal EduGabon" className="h-auto w-full max-w-2xl" />
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-md border border-[#12355B]/10 bg-white p-5">
                  <img src="/brand/EduGabon-icon.svg" alt="Icône officielle EduGabon" className="mx-auto size-28" />
                  <p className="mt-3 text-center text-xs text-[#12355B]/70">Icône seule — application et raccourcis</p>
                </div>
                <div className="rounded-md border border-[#12355B]/10 bg-[#F7F3EA] p-5">
                  <img src="/brand/EduGabon-logo-monochrome.svg" alt="Logo EduGabon monochrome" className="mx-auto mt-7 h-auto w-full max-w-sm" />
                  <p className="mt-8 text-center text-xs text-[#12355B]/70">Version monochrome — documents et impression</p>
                </div>
              </div>
            </section>

            <section className="mt-10 border-t border-[#12355B]/15 pt-7">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#12355B]/65">Palette officielle</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {PALETTE.map((item) => (
                  <article key={item.hex} className="overflow-hidden rounded-md border border-[#12355B]/10 bg-white">
                    <div className="h-20" style={{ backgroundColor: item.hex }} />
                    <div className="p-3">
                      <p className="text-sm font-bold">{item.name}</p>
                      <p className="mt-1 font-mono text-[11px] text-[#12355B]/65">{item.hex}</p>
                      <p className="mt-2 text-xs leading-5 text-[#12355B]/70">{item.role}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <section className="mt-10 border-t border-[#12355B]/15 pt-7">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#12355B]/65">Règles d’utilisation</h2>
              <ul className="mt-4 grid gap-3 text-sm leading-6 sm:grid-cols-2">
                <li>Mot-symbole : « Edu » bleu encre, « Gabon » vert émeraude.</li>
                <li>Baseline officielle : « GESTION SCOLAIRE ».</li>
                <li>Respecter une zone de respiration autour du logo.</li>
                <li>Largeur minimale du logo horizontal : 140 px.</li>
                <li>Utiliser l’icône seule dans les petits formats.</li>
                <li>Version monochrome pour l’impression une couleur.</li>
                <li>Ne pas ajouter de drapeau, armoiries ou emblème officiel.</li>
                <li>Ne pas déformer le logo, lui ajouter du relief ou un dégradé.</li>
              </ul>
            </section>

            <footer className="mt-12 border-t border-[#12355B]/20 pt-5 text-xs text-[#12355B]/65">
              EduGabon · Gestion scolaire · Identité visuelle officielle
            </footer>
          </div>
        </main>
      );
    }
    """)

print("EDUGABON BRAND KIT APPLIED")
for path in sorted(BRAND_TARGET.iterdir()):
    if path.is_file():
        print(f"ASSET {path.name} {path.stat().st_size} bytes")
print("Single theme: registre / visual layout: atlas")
