"use client";

import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ClipboardList,
  FileText,
  GraduationCap,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trophy,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { ROLE_LABELS } from "../lib/types";
import { ClickSpark, ScrollProgress } from "./effects";
import { VThemeSwitcher } from "./VThemeSwitcher";
import { readVisualTheme, type VisualTheme } from "../lib/theme-store";

const NAV = [
  { label: "Tableau de bord", url: "/dashboard", icon: LayoutGrid },
  { label: "Élèves", url: "/students", icon: Users },
  { label: "Enseignants", url: "/teachers", icon: GraduationCap },
  { label: "Classes", url: "/classes", icon: BookOpen },
  { label: "Notes", url: "/grades", icon: ClipboardList },
  { label: "Présences", url: "/attendance", icon: CalendarCheck },
  { label: "Paiements", url: "/payments", icon: Wallet },
  { label: "Classement", url: "/ranking", icon: Trophy },
  { label: "Bulletins", url: "/bulletins", icon: FileText },
  { label: "Rapports", url: "/reports", icon: BarChart3 },
  { label: "Messages", url: "/communication", icon: MessageSquare },
  { label: "Accès", url: "/access", icon: Shield },
  { label: "Paramètres", url: "/settings", icon: Settings },
];

function useVTheme(): VisualTheme {
  const [t, setT] = useState<VisualTheme>(readVisualTheme);
  useEffect(() => {
    const sync = () => setT(readVisualTheme());
    window.addEventListener("edusync:visual-theme", sync);
    return () => window.removeEventListener("edusync:visual-theme", sync);
  }, []);
  return t;
}

function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-primary-foreground"
      style={{ width: size, height: size, fontSize: size * 0.38, background: "var(--primary)" }}
    >
      {initials}
    </span>
  );
}

type LayoutProps = {
  session: ReturnType<typeof useAuth>["session"] & object;
  signOut: () => void;
  navigate: (path: string, opts?: { replace?: boolean }) => void;
};

function MobileNav({
  open,
  onClose,
  displayName,
  roleLabel,
  signOut,
  navigate,
}: {
  open: boolean;
  onClose: () => void;
  displayName: string;
  roleLabel: string;
  signOut: () => void;
  navigate: (path: string, opts?: { replace?: boolean }) => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 lg:hidden">
      <button
        type="button"
        aria-label="Fermer le menu"
        className="absolute inset-0 bg-black/55 backdrop-blur-sm"
        onClick={onClose}
      />
      <aside
        className="absolute inset-y-0 left-0 flex w-[86vw] max-w-[320px] flex-col border-r bg-card text-card-foreground shadow-2xl"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center justify-between border-b px-4 py-4" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <p className="text-[13px] font-bold tracking-tight">EduSync Pro</p>
              <p className="text-[10px] text-muted-foreground">Navigation</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {NAV.map((item) => (
            <NavLink
              key={item.url}
              to={item.url}
              onClick={onClose}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all ${
                  isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground hover:bg-muted"
                }`
              }
            >
              <item.icon className="size-4 shrink-0" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t px-4 py-4 space-y-4" style={{ borderColor: "var(--border)" }}>
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">Thèmes</p>
            <VThemeSwitcher compact />
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-muted/70 p-3">
            <Avatar name={displayName} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold">{displayName}</p>
              <p className="truncate text-[10.5px] text-muted-foreground">{roleLabel}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                signOut();
                navigate("/auth", { replace: true });
                onClose();
              }}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-card hover:text-destructive"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function AtlasLayout({ session, signOut, navigate }: LayoutProps) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const displayName = session.name || "Utilisateur";
  const roleLabel = ROLE_LABELS[session.role] ?? "Utilisateur";

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <MobileNav open={open} onClose={() => setOpen(false)} displayName={displayName} roleLabel={roleLabel} signOut={signOut} navigate={navigate} />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] flex-col border-r border-sidebar-border lg:flex" style={{ background: "var(--sidebar)", boxShadow: "2px 0 12px rgba(0,0,0,0.08)" }}>
        <div className="flex h-[64px] shrink-0 items-center gap-3 border-b border-sidebar-border px-5">
          <div className="flex size-9 items-center justify-center rounded-lg bg-[var(--brand-accent)]">
            <GraduationCap className="size-5 text-white" />
          </div>
          <div>
            <div className="text-[13.5px] font-bold tracking-tight text-white">EduSync Pro</div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.18em] text-white/50">Learn · Manage · Belong</div>
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV.map((item) => (
            <NavLink key={item.url} to={item.url} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-all ${isActive ? "bg-white/18 text-white font-semibold shadow-sm" : "text-white/60 hover:bg-white/10 hover:text-white/90"}`}>
              <item.icon className="size-4 shrink-0" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-sidebar-border px-4 py-4 space-y-3">
          <VThemeSwitcher compact />
          <div className="flex items-center gap-2.5">
            <Avatar name={displayName} size={32} />
            <div className="min-w-0">
              <p className="truncate text-[12px] font-semibold text-white">{displayName}</p>
              <p className="truncate text-[10px] text-white/50">{roleLabel}</p>
            </div>
            <button onClick={() => { signOut(); navigate("/auth", { replace: true }); }} className="ml-auto text-white/40 hover:text-white transition-colors">
              <LogOut className="size-3.5" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col lg:pl-[220px]">
        <header className="sticky top-0 z-20 flex h-[64px] shrink-0 items-center gap-4 border-b border-border bg-card px-6" style={{ boxShadow: "0 1px 0 var(--border)" }}>
          <button type="button" className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden" onClick={() => setOpen(true)}>
            <Menu className="size-5" />
          </button>
          <div className="relative hidden max-w-sm flex-1 lg:block">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input placeholder="Rechercher élèves, classes…" className="h-9 w-full rounded-lg border border-border bg-muted pl-9 pr-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" onKeyDown={(e) => e.key === "Enter" && navigate("/students")} />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <button className="relative rounded-full p-2 text-muted-foreground hover:bg-muted transition-colors"><Bell className="size-4" /><span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[var(--brand-accent)]" /></button>
            <div className="hidden text-right sm:block"><p className="text-[13px] font-semibold">{displayName}</p><p className="text-[11px] text-muted-foreground">{roleLabel}</p></div>
            <Avatar name={displayName} size={34} />
          </div>
        </header>
        <main className="flex-1 p-6"><Outlet /></main>
      </div>
    </div>
  );
}

function ObsidianLayout({ session, signOut, navigate }: LayoutProps) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const displayName = session.name || "Utilisateur";
  const roleLabel = ROLE_LABELS[session.role] ?? "Utilisateur";

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <MobileNav open={open} onClose={() => setOpen(false)} displayName={displayName} roleLabel={roleLabel} signOut={signOut} navigate={navigate} />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] flex-col border-r border-sidebar-border lg:flex" style={{ background: "var(--sidebar)" }}>
        <div className="flex h-[56px] shrink-0 items-center gap-3 border-b border-sidebar-border px-4">
          <div className="flex size-7 items-center justify-center rounded-md border border-primary/40 bg-primary/10"><GraduationCap className="size-4 text-primary" /></div>
          <div className="min-w-0"><span className="text-[13px] font-bold text-foreground">EduSync</span><span className="ml-1 rounded bg-primary/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-primary">Pro</span></div>
        </div>
        <div className="border-b border-sidebar-border px-4 py-3">
          <button className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"><span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/60">Workspace</span><ChevronDown className="size-3" /></button>
          <p className="mt-1 px-2 text-[13px] font-semibold text-foreground">Académie EduSync</p>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
          {NAV.map((item) => (
            <NavLink key={item.url} to={item.url} className={({ isActive }) => `group flex items-center gap-3 rounded-md px-3 py-2 text-[12.5px] font-medium transition-all ${isActive ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"}`}>
              <item.icon className="size-4 shrink-0" />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="m-3 rounded-lg border border-primary/30 bg-primary/10 p-3">
          <div className="flex items-center gap-2 text-primary"><Zap className="size-3.5" /><span className="text-[11px] font-bold">EduSync Intelligence</span></div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">Analyse IA avancée pour votre établissement.</p>
          <Link to="/ia-analysis" className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline">Explorer l'IA <span>→</span></Link>
        </div>
        <div className="border-t border-sidebar-border p-3 flex items-center gap-2.5">
          <Avatar name={displayName} size={34} />
          <div className="min-w-0 flex-1"><p className="truncate text-[12px] font-semibold text-foreground">{displayName}</p><p className="truncate text-[10.5px] text-muted-foreground">{roleLabel}</p></div>
          <button onClick={() => { signOut(); navigate("/auth", { replace: true }); }} className="text-muted-foreground hover:text-foreground transition-colors"><LogOut className="size-3.5" /></button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col lg:pl-[240px]">
        <header className="sticky top-0 z-20 flex h-[56px] shrink-0 items-center gap-4 border-b border-border bg-card/80 px-5 backdrop-blur">
          <button type="button" className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:hidden" onClick={() => setOpen(true)}>
            <Menu className="size-4" />
          </button>
          <div className="relative hidden flex-1 max-w-md lg:block">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input placeholder="Rechercher élèves, classes, rapports…" className="h-8 w-full rounded-md border border-border bg-secondary pl-9 pr-4 text-[12.5px] text-foreground outline-none focus:border-primary transition-colors" onKeyDown={(e) => e.key === "Enter" && navigate("/students")} />
          </div>
          <div className="ml-auto flex items-center gap-2"><VThemeSwitcher compact /><button className="relative rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"><Bell className="size-4" /><span className="absolute right-1 top-1 size-1.5 rounded-full bg-[var(--stamp)]" /></button><button className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"><RefreshCw className="size-3.5" /></button><div className="ml-1 h-5 w-px bg-border" /><Avatar name={displayName} size={28} /></div>
        </header>
        <div className="border-b border-border bg-background px-5 py-3"><p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).toUpperCase()}</p><h1 className="mt-0.5 font-heading text-[1.6rem] font-bold leading-none tracking-tight">Bonjour, {displayName.split(" ")[0]}</h1></div>
        <main className="flex-1 p-5"><Outlet /></main>
        <footer className="border-t border-border bg-card px-5 py-2 flex items-center gap-4 text-[11px] text-muted-foreground"><span className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-[var(--stamp)]" />Systèmes opérationnels</span><span className="ml-auto">Dernière sync : {new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span></footer>
      </div>
    </div>
  );
}

function CampusLayout({ session, signOut, navigate }: LayoutProps) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const displayName = session.name || "Utilisateur";
  const roleLabel = ROLE_LABELS[session.role] ?? "Utilisateur";

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <MobileNav open={open} onClose={() => setOpen(false)} displayName={displayName} roleLabel={roleLabel} signOut={signOut} navigate={navigate} />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col border-r border-sidebar-border lg:flex" style={{ background: "var(--sidebar)", boxShadow: "1px 0 0 var(--border)" }}>
        <div className="flex h-[72px] shrink-0 items-center gap-3 px-6"><div className="flex size-10 items-center justify-center rounded-2xl bg-primary"><GraduationCap className="size-5 text-white" /></div><div><div className="text-[15px] font-bold tracking-tight text-foreground">EduSync Pro</div><div className="text-[10px] text-muted-foreground">Gestion scolaire</div></div></div>
        <nav className="flex-1 overflow-y-auto px-4 py-3">
          <div className="mb-2 px-2 text-[10.5px] font-bold uppercase tracking-widest text-muted-foreground/60">Principal</div>
          {NAV.slice(0, 6).map((item) => <NavLink key={item.url} to={item.url} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all mb-0.5 ${isActive ? "bg-primary text-white shadow-md" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}><item.icon className="size-4 shrink-0" />{item.label}</NavLink>)}
          <div className="mb-2 mt-5 px-2 text-[10.5px] font-bold uppercase tracking-widest text-muted-foreground/60">Académique</div>
          {NAV.slice(6, 11).map((item) => <NavLink key={item.url} to={item.url} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all mb-0.5 ${isActive ? "bg-primary text-white shadow-md" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}><item.icon className="size-4 shrink-0" />{item.label}</NavLink>)}
          <div className="mb-2 mt-5 px-2 text-[10.5px] font-bold uppercase tracking-widest text-muted-foreground/60">Administration</div>
          {NAV.slice(11).map((item) => <NavLink key={item.url} to={item.url} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-all mb-0.5 ${isActive ? "bg-primary text-white shadow-md" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"}`}><item.icon className="size-4 shrink-0" />{item.label}</NavLink>)}
        </nav>
        <div className="border-t border-border p-4 space-y-3"><VThemeSwitcher compact /><div className="flex items-center gap-3 rounded-2xl bg-secondary p-3"><Avatar name={displayName} size={36} /><div className="min-w-0 flex-1"><p className="truncate text-[12.5px] font-semibold">{displayName}</p><p className="truncate text-[11px] text-muted-foreground">{roleLabel}</p></div><button onClick={() => { signOut(); navigate("/auth", { replace: true }); }} className="text-muted-foreground hover:text-destructive transition-colors"><LogOut className="size-4" /></button></div></div>
      </aside>

      <div className="flex flex-1 flex-col lg:pl-[260px]">
        <header className="sticky top-0 z-20 flex h-[72px] shrink-0 items-center gap-4 border-b border-border bg-card/95 px-6 backdrop-blur">
          <button type="button" className="rounded-xl p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:hidden" onClick={() => setOpen(true)}><Menu className="size-5 text-muted-foreground" /></button>
          <div className="relative hidden flex-1 max-w-lg lg:block"><Search className="absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input placeholder="Rechercher dans l'établissement…" className="h-11 w-full rounded-2xl border border-border bg-secondary pl-11 pr-4 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all" onKeyDown={(e) => e.key === "Enter" && navigate("/students")} /></div>
          <div className="ml-auto flex items-center gap-3"><button className="relative rounded-2xl bg-secondary p-2.5 text-muted-foreground hover:text-foreground transition-colors"><Bell className="size-4.5" /><span className="absolute right-2 top-2 size-2 rounded-full bg-[var(--stamp)]" /></button><div className="hidden sm:block text-right"><p className="text-[13.5px] font-bold">{displayName}</p><p className="text-[11px] text-muted-foreground">{roleLabel}</p></div><Avatar name={displayName} size={38} /></div>
        </header>
        <main className="flex-1 p-6"><Outlet /></main>
      </div>
    </div>
  );
}

function AuroraLayout({ session, signOut, navigate }: LayoutProps) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const displayName = session.name || "Utilisateur";
  const roleLabel = ROLE_LABELS[session.role] ?? "Utilisateur";

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen text-foreground" style={{ background: "var(--background)" }}>
      <MobileNav open={open} onClose={() => setOpen(false)} displayName={displayName} roleLabel={roleLabel} signOut={signOut} navigate={navigate} />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] flex-col border-r lg:flex" style={{ background: "var(--sidebar)", borderColor: "var(--sidebar-border)", backdropFilter: "blur(16px)" }}>
        <div className="flex h-[60px] shrink-0 items-center gap-3 px-5"><div className="relative flex size-8 items-center justify-center"><div className="absolute inset-0 rounded-full bg-primary opacity-30 blur-md" /><GraduationCap className="relative size-5 text-primary" /></div><div><span className="bg-gradient-to-r from-primary to-[var(--stamp)] bg-clip-text text-[14px] font-bold text-transparent">EduSync Pro</span></div></div>
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">{NAV.map((item) => <NavLink key={item.url} to={item.url} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-[12.5px] font-medium transition-all ${isActive ? "bg-sidebar-accent text-sidebar-accent-foreground shadow-[0_0_12px_rgba(124,58,237,0.3)]" : "text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground"}`}><item.icon className="size-4 shrink-0" />{item.label}</NavLink>)}</nav>
        <div className="border-t p-3 space-y-2.5" style={{ borderColor: "var(--sidebar-border)" }}><VThemeSwitcher compact /><div className="flex items-center gap-2.5"><Avatar name={displayName} size={30} /><div className="min-w-0 flex-1"><p className="truncate text-[11.5px] font-semibold text-foreground">{displayName}</p><p className="truncate text-[10px] text-muted-foreground">{roleLabel}</p></div><button onClick={() => { signOut(); navigate("/auth", { replace: true }); }} className="text-muted-foreground hover:text-primary transition-colors"><LogOut className="size-3.5" /></button></div></div>
      </aside>

      <div className="flex flex-1 flex-col lg:pl-[220px]">
        <header className="sticky top-0 z-20 flex h-[60px] shrink-0 items-center gap-4 px-5" style={{ background: "rgba(15,12,41,0.7)", backdropFilter: "blur(12px)", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <button type="button" className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground lg:hidden" onClick={() => setOpen(true)}><Menu className="size-4" /></button>
          <div className="relative hidden flex-1 max-w-sm lg:block"><Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" /><input placeholder="Rechercher…" className="h-8 w-full rounded-lg pl-9 pr-3 text-[12.5px] text-foreground outline-none focus:ring-1 focus:ring-primary transition-all" style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)" }} onKeyDown={(e) => e.key === "Enter" && navigate("/students")} /></div>
          <div className="ml-auto flex items-center gap-3"><button className="relative rounded-lg p-2 text-muted-foreground hover:text-foreground transition-colors" style={{ background: "rgba(255,255,255,0.06)" }}><Bell className="size-4" /><span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-primary" /></button><div className="hidden text-right sm:block"><p className="text-[12.5px] font-semibold text-foreground">{displayName}</p><p className="text-[10.5px] text-muted-foreground">{roleLabel}</p></div><Avatar name={displayName} size={30} /></div>
        </header>
        <main className="flex-1 p-5"><Outlet /></main>
      </div>
    </div>
  );
}

function TerminalLayout({ session, signOut, navigate }: LayoutProps) {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const displayName = session.name || "Utilisateur";
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen bg-background text-foreground font-mono">
      <MobileNav open={open} onClose={() => setOpen(false)} displayName={displayName} roleLabel={ROLE_LABELS[session.role] ?? "Utilisateur"} signOut={signOut} navigate={navigate} />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[200px] flex-col border-r lg:flex" style={{ background: "var(--sidebar)", borderColor: "var(--border)" }}>
        <div className="border-b px-4 py-3" style={{ borderColor: "var(--border)" }}><div className="text-[11px] text-muted-foreground">$ edusync --version</div><div className="mt-1 text-[13px] font-bold" style={{ color: "var(--primary)" }}>EduSync Pro v1.0</div></div>
        <nav className="flex-1 overflow-y-auto px-2 py-2">{NAV.map((item) => <NavLink key={item.url} to={item.url} className={({ isActive }) => `flex items-center gap-2 px-2 py-1.5 text-[11.5px] transition-all ${isActive ? "text-[var(--primary)] bg-sidebar-accent" : "text-muted-foreground hover:text-[var(--primary)] hover:bg-sidebar-accent/50"}`}>{({ isActive }) => <><span style={{ color: isActive ? "var(--primary)" : "var(--muted-foreground)" }}>›</span>{item.label.toLowerCase()}</>}</NavLink>)}</nav>
        <div className="border-t px-3 py-3 space-y-1.5 text-[10px]" style={{ borderColor: "var(--border)" }}><VThemeSwitcher compact /><div className="text-muted-foreground">USER: {displayName.split(" ")[0].toUpperCase()}</div><div className="text-muted-foreground">ROLE: {session.role}</div><div style={{ color: "var(--primary)" }}>SYSTEM: ONLINE ■</div><button onClick={() => { signOut(); navigate("/auth", { replace: true }); }} className="text-muted-foreground hover:text-[var(--stamp)] transition-colors text-[10px]">[logout]</button></div>
      </aside>

      <div className="flex flex-1 flex-col lg:pl-[200px]">
        <header className="sticky top-0 z-20 flex h-[48px] shrink-0 items-center justify-between border-b px-4" style={{ background: "var(--card)", borderColor: "var(--border)" }}>
          <div className="flex items-center gap-3 text-[11px]">
            <button type="button" className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-[var(--primary)] lg:hidden" onClick={() => setOpen(true)}><Menu className="size-4" /></button>
            <span className="text-muted-foreground">edusync@school</span><span style={{ color: "var(--primary)" }}>~</span><span className="text-muted-foreground">$</span>
          </div>
          <div className="flex items-center gap-4 text-[11px]"><span style={{ color: "var(--primary)" }}>{now.toLocaleTimeString("fr-FR")}</span><VThemeSwitcher compact /><button className="text-muted-foreground hover:text-[var(--primary)]"><Bell className="size-3.5" /></button></div>
        </header>
        <main className="flex-1 p-4"><Outlet /></main>
        <footer className="border-t px-4 py-1.5 text-[10px] text-muted-foreground flex gap-4" style={{ borderColor: "var(--border)" }}><span>CPU: 12%</span><span>MEM: 234MB</span><span style={{ color: "var(--primary)" }}>DB: OK</span><span className="ml-auto">Last sync: {now.toLocaleTimeString("fr-FR")}</span></footer>
      </div>
    </div>
  );
}

export default function ThemeLayout() {
  const { session, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const vtheme = useVTheme();

  useEffect(() => {
    if (!loading && !session) navigate("/auth", { replace: true });
  }, [loading, session, navigate]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="text-center">
          <div className="mx-auto size-10 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="mt-4 text-sm text-muted-foreground">Chargement…</p>
        </div>
      </div>
    );
  }

  const props: LayoutProps = { session: session as LayoutProps["session"], signOut, navigate };

  return (
    <>
      <ScrollProgress />
      <ClickSpark />
      {vtheme === "atlas" && <AtlasLayout {...props} />}
      {vtheme === "obsidian" && <ObsidianLayout {...props} />}
      {vtheme === "campus" && <CampusLayout {...props} />}
      {vtheme === "aurora" && <AuroraLayout {...props} />}
      {vtheme === "terminal" && <TerminalLayout {...props} />}
    </>
  );
}
