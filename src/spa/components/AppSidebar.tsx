import { useMemo, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  LayoutGrid,
  Users,
  GraduationCap,
  Building2,
  BookOpen,
  ClipboardList,
  ScanLine,
  CalendarCheck,
  Wallet,
  Trophy,
  FileText,
  CalendarDays,
  BarChart3,
  Sparkles,
  Settings,
  Megaphone,
  NotebookPen,
  CalendarRange,
  QrCode,
  Camera,
  FileStack,
  IdCard,
  Printer,
  FolderOpen,
  ShieldCheck,
  Bell,
  BotMessageSquare,
  ChevronRight,
  UserPlus,
  type LucideIcon,
  Wrench,
  Library,
} from "lucide-react";
import { PERM } from "../lib/types";
import { cn } from "../lib/utils";
import { useAuth } from "../lib/auth";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import { LogoMark } from "./Brand";

type NavItem = { title: string; url: string; icon: LucideIcon; permission?: string };

/* ─── Répertoire complet (source unique, aussi lu par l'en-tête) ─── */
export const NAV_ITEMS: NavItem[] = [
  { title: "Tableau de bord", url: "/dashboard", icon: LayoutGrid, permission: PERM.DASHBOARD_VIEW },
  { title: "Élèves", url: "/students", icon: Users, permission: PERM.USERS_READ },
  { title: "Enseignants", url: "/teachers", icon: GraduationCap, permission: PERM.SCHOOLS_READ },
  { title: "Classes", url: "/classes", icon: Building2, permission: PERM.CLASSES_READ },
  { title: "Matières", url: "/subjects", icon: BookOpen, permission: PERM.SUBJECTS_READ },
  { title: "Notes", url: "/grades", icon: ClipboardList, permission: PERM.GRADES_READ },
  { title: "Scan de copies", url: "/ocr-grades", icon: ScanLine, permission: PERM.GRADES_UPDATE },
  { title: "Présences", url: "/attendance", icon: CalendarCheck, permission: PERM.ATTENDANCE_READ },
  { title: "Paiements", url: "/payments", icon: Wallet, permission: PERM.PAYMENTS_READ },
  { title: "Classement", url: "/ranking", icon: Trophy, permission: PERM.GRADES_READ },
  { title: "Bulletins", url: "/bulletins", icon: FileText, permission: PERM.GRADES_READ },
  { title: "Emploi du temps", url: "/timetable", icon: CalendarDays, permission: PERM.DASHBOARD_VIEW },
  { title: "Rapports", url: "/reports", icon: BarChart3, permission: PERM.CLASSES_READ },
  { title: "Analyse IA", url: "/ia-analysis", icon: Sparkles, permission: PERM.AI_USE },
  { title: "Assistant EduGabon", url: "/ai-assistant", icon: BotMessageSquare, permission: PERM.AI_ASSISTANT_USE },
  { title: "Notifications", url: "/notifications", icon: Bell, permission: PERM.NOTIFICATIONS_READ },
  { title: "QR Center", url: "/qr-center", icon: QrCode, permission: PERM.USERS_READ },
  { title: "Scanner", url: "/scanner", icon: Camera, permission: PERM.CLASSES_READ },
  { title: "Présence QR", url: "/qr-attendance", icon: ScanLine, permission: PERM.ATTENDANCE_MANAGE },
  { title: "Document Studio", url: "/document-studio", icon: FileStack, permission: PERM.DOCUMENTS_MANAGE },
  { title: "Cartes scolaires", url: "/student-cards", icon: IdCard, permission: PERM.USERS_READ },
  { title: "Impression", url: "/print-center", icon: Printer, permission: PERM.DOCUMENTS_MANAGE },
  { title: "Documents", url: "/documents", icon: FolderOpen, permission: PERM.DOCUMENTS_READ },
  { title: "Communication", url: "/communication", icon: Megaphone, permission: PERM.COMMUNICATION_USE },
  { title: "Devoirs", url: "/assignments", icon: NotebookPen, permission: PERM.DOCUMENTS_READ },
  { title: "Calendrier", url: "/calendar", icon: CalendarRange, permission: PERM.DASHBOARD_VIEW },
  { title: "Établissements", url: "/establishments", icon: Building2, permission: PERM.SCHOOLS_READ },
  { title: "Gestion des accès", url: "/access", icon: ShieldCheck, permission: PERM.USERS_CREATE },
  { title: "EduGabon Tools", url: "/tools", icon: Wrench, permission: PERM.TOOLS_USE },
  { title: "EduGabon Knowledge", url: "/knowledge", icon: Library, permission: PERM.KNOWLEDGE_READ },
  { title: "Paramètres", url: "/settings", icon: Settings, permission: PERM.DASHBOARD_VIEW },
  { title: "Inscriptions & passages", url: "/intake", icon: UserPlus, permission: PERM.USERS_CREATE },
  { title: "Modèles administratifs", url: "/references", icon: FileStack, permission: PERM.DOCUMENTS_READ },
];

/* ─── Groupes : la sidebar n'est plus une liste de 31 entrées ─── */
const GROUPS: Array<{ id: string; label: string; hint: string; urls: string[] }> = [
  {
    id: "pilotage",
    label: "Pilotage",
    hint: "Vue d'ensemble",
    urls: ["/dashboard", "/reports", "/notifications"],
  },
  {
    id: "scolarite",
    label: "Scolarité",
    hint: "Répertoire & horaires",
    urls: ["/intake", "/students", "/teachers", "/classes", "/subjects", "/timetable", "/calendar"],
  },
  {
    id: "evaluation",
    label: "Évaluation",
    hint: "Notes, présences, bulletins",
    urls: [
      "/grades", "/ocr-grades", "/bulletins", "/ranking",
      "/attendance", "/qr-attendance", "/assignments",
    ],
  },
  { id: "finances", label: "Finances", hint: "Frais scolaires", urls: ["/payments"] },
  {
    id: "outils",
    label: "Outils & IA",
    hint: "Production de documents",
    urls: [
      "/qr-center", "/scanner", "/document-studio", "/student-cards", "/print-center",
      "/references", "/documents", "/communication", "/tools", "/knowledge", "/ia-analysis", "/ai-assistant",
    ],
  },
  {
    id: "administration",
    label: "Administration",
    hint: "Établissements & accès",
    urls: ["/establishments", "/access", "/settings"],
  },
];

const BRAND_PALETTE = [
  { hex: "#F7F3EA", name: "Blanc cassé" },
  { hex: "#12355B", name: "Bleu encre" },
  { hex: "#0E8F6E", name: "Vert émeraude" },
  { hex: "#F4C542", name: "Jaune signal" },
];

export function AppSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useAuth();
  const { yearName, isLoading: yearLoading } = useActiveSchoolYear();
  const [closed, setClosed] = useState<Record<string, boolean>>({});

  const byUrl = useMemo(() => new Map(NAV_ITEMS.map((item) => [item.url, item])), []);

  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        items: group.urls
          .map((url) => byUrl.get(url))
          .filter((item): item is NavItem => Boolean(item))
          .filter((item) => !item.permission || can(item.permission)),
      })).filter((group) => group.items.length > 0),
    [byUrl, can],
  );

  /** La lueur suit le curseur sur la rangée survolée. */
  function trackPointer(event: React.MouseEvent<HTMLElement>) {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    el.style.setProperty("--my", `${event.clientY - rect.top}px`);
  }

  return (
    <div className="flex h-full flex-col">
      {/* ── Plaque de marque : papier du kit, lisible quelle que soit la teinte ── */}
      <div
        className="relative shrink-0 border-b border-[rgba(18,53,91,0.14)] px-4 pb-3.5 pt-4"
        style={{ background: "#F7F3EA" }}
      >
        <NavLink to="/dashboard" onClick={onNavigate} className="group flex items-center gap-2.5">
          <LogoMark className="size-9 shrink-0" tone="brand" />
          <span className="leading-none">
            <span className="block font-display text-[1.2rem] font-extrabold tracking-[-0.03em] text-[#12355B]">
              Edu<span className="text-[#0E8F6E]">Gabon</span>
            </span>
            <span className="mt-1.5 block text-[9px] font-semibold uppercase tracking-[0.24em] text-[#12355B]/70">
              Gestion scolaire
            </span>
          </span>
        </NavLink>
        {/* filet de marque : émeraude → jaune signal */}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px]"
          style={{ background: "linear-gradient(90deg, #0E8F6E 0%, #F4C542 100%)" }}
        />
      </div>

      {/* ── Navigation groupée, repliable ── */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {groups.map((group) => {
          const isOpen = !closed[group.id];
          return (
            <section key={group.id} className="mb-1.5">
              <button
                type="button"
                onClick={() => setClosed((c) => ({ ...c, [group.id]: isOpen }))}
                aria-expanded={isOpen}
                className="group flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left transition-colors hover:bg-white/[0.06]"
              >
                <span className="text-[9.5px] font-bold uppercase tracking-[0.26em] text-[#F4C542]/85">
                  {group.label}
                </span>
                <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
                <ChevronRight
                  className={cn(
                    "size-3.5 shrink-0 text-white/40 transition-transform duration-300 ease-out",
                    isOpen && "rotate-90",
                  )}
                />
              </button>

              <div
                className="grid transition-[grid-template-rows] duration-300 ease-out"
                style={{ gridTemplateRows: isOpen ? "1fr" : "0fr" }}
              >
                <div className="overflow-hidden">
                  <ul className="mt-0.5 space-y-0.5">
                    {group.items.map((item, i) => (
                      <li key={item.url}>
                        <NavLink
                          to={item.url}
                          onClick={onNavigate}
                          onMouseMove={trackPointer}
                          style={{ animationDelay: `${Math.min(i, 12) * 26}ms` }}
                          className={({ isActive }) =>
                            cn(
                              "nav-item nav-rise relative flex items-center gap-3 rounded-sm px-3 py-2 text-[13px] font-medium transition-colors",
                              isActive
                                ? "bg-white/[0.10] font-semibold text-white shadow-[inset_3px_0_0_#F4C542]"
                                : "text-white/70 hover:text-white",
                            )
                          }
                        >
                          <item.icon className="size-4 shrink-0 opacity-90" />
                          <span className="truncate">{item.title}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          );
        })}
      </nav>

      {/* ── Pied de sidebar ── */}
      <div className="shrink-0 border-t border-white/10 px-4 py-3.5">
        <span className="mb-2 block text-[9.5px] font-semibold uppercase tracking-[0.2em] text-white/45">
          Palette officielle
        </span>
        <div className="mb-3.5 flex items-center gap-1.5" aria-label="Palette EduGabon">
          {BRAND_PALETTE.map((c) => (
            <span
              key={c.hex}
              title={`${c.name} · ${c.hex}`}
              className="size-4 rounded-full border border-white/25 transition-transform duration-200 ease-out hover:scale-125"
              style={{ background: c.hex }}
            />
          ))}
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-white/45">
            Année
          </span>
          <span className="tnum font-mono text-[10.5px] text-white/85">
            {yearLoading ? "…" : (yearName ? yearName.replace("-", "—") : "Non définie")}
          </span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-white/45">
            Dossier
          </span>
          <NavLink
            to="/design"
            onClick={onNavigate}
            className="tnum font-mono text-[10.5px] text-[#F4C542] underline-offset-2 hover:underline"
          >
            Éd. 01 · design ↗
          </NavLink>
        </div>
      </div>
    </div>
  );
}

export default AppSidebar;
