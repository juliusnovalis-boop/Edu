/**
 * CAMPUS DASHBOARD — Académique & chaleureux
 * Layout éditorial : hero stats en banner, 2 colonnes,
 * cartes XXL arrondies, palette verte.
 */
import { Link } from "react-router-dom";
import { ArrowUpRight, Award, BookOpen, CalendarCheck, MessageSquare, Sparkles, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CountUp, FadeContent } from "../components/motion";
import { AnimatedList } from "../components/effects";
import { useRows } from "../lib/data";
import { useAuth } from "../lib/auth";
import { average, formatMoney, fullName, TERM_KEYS, TERMS, type Attendance, type Grade, type Payment, type SchoolClass, type Student, type Subject, type Teacher } from "../lib/types";

const ANNOUNCEMENTS = [
  { title: "Réunion parents d'élèves", date: "30 avr.", icon: "📢", color: "#FEF3C7" },
  { title: "Remise des bulletins T2",  date: "5 mai",  icon: "📄", color: "#DCFCE7" },
  { title: "Fête de la musique",       date: "21 juin", icon: "🎵", color: "#EDE9FE" },
];
const WEEK_SCHEDULE: Array<{ day: string; time: string; subject: string; room: string; color: string }> = [
  { day: "Lun", time: "08h00–09h00", subject: "Mathématiques", room: "B-12", color: "var(--primary)" },
  { day: "Mar", time: "09h30–10h20", subject: "Français", room: "A-09", color: "var(--stamp)" },
  { day: "Mer", time: "10h40–11h30", subject: "Physique", room: "Lab 2", color: "var(--info)" },
  { day: "Jeu", time: "13h30–14h20", subject: "Histoire", room: "C-03", color: "var(--warning)" },
  { day: "Ven", time: "14h30–15h20", subject: "Arts", room: "Studio 1", color: "var(--success)" },
];
const ACTIVITY: Array<{ label: string; sub: string; dot: string }> = [
  { label: "Présence marquée", sub: "CE6 A · 08h42", dot: "var(--primary)" },
  { label: "Note saisie", sub: "Maths · CE6 A", dot: "var(--stamp)" },
  { label: "Paiement reçu", sub: "Trimestre 2", dot: "var(--warning)" },
  { label: "Nouveau message", sub: "Parent MBOUMBA", dot: "var(--info)" },
];
const AI_ALERTS: Array<{ label: string; count: number }> = [
  { label: "Absences répétées", count: 5 },
  { label: "Baisse de notes", count: 3 },
  { label: "Devoirs manquants", count: 6 },
];

function HeroBand({ label, value, decimals = 0, suffix = "", icon: Icon, color }:
  { label: string; value: number; decimals?: number; suffix?: string; icon: typeof Users; color: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-4 text-center">
      <div className="mb-2 flex size-10 items-center justify-center rounded-2xl" style={{ background: color + "22" }}>
        <Icon className="size-5" style={{ color }} />
      </div>
      <p className="text-[2rem] font-bold leading-none text-foreground">
        <CountUp value={value} decimals={decimals} suffix={suffix} duration={1200} />
      </p>
      <p className="text-[11.5px] font-medium text-muted-foreground">{label}</p>
    </div>
  );
}

export default function DashboardCampus() {
  const { session } = useAuth();
  const students   = useRows<Student>("students");
  const teachers   = useRows<Teacher>("teachers");
  const subjects   = useRows<Subject>("subjects");
  const classes    = useRows<SchoolClass>("classes");
  const grades     = useRows<Grade>("grades");
  const attendance = useRows<Attendance>("attendance");
  const payments   = useRows<Payment>("payments");

  const G = grades.data ?? [];
  const A = attendance.data ?? [];
  const S = students.data ?? [];
  const avg = +average(G).toFixed(2);
  const pct = A.length ? Math.round(A.filter(a => a.status === "present").length / A.length * 100) : 0;
  const revenue = (payments.data ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
  const displayName = session?.name?.split(" ")[0] ?? "Directeur";

  const perSubject = (subjects.data ?? [])
    .map(s => ({ name: s.name?.slice(0, 6) ?? "—", moy: +average(G.filter(g => g.subject_id === s.id)).toFixed(1) }))
    .filter(r => r.moy > 0).slice(0, 7);

  return (
    <div className="max-w-[1280px] mx-auto space-y-6">
      {/* ── Hero salutation ── */}
      <FadeContent>
        <div className="overflow-hidden rounded-3xl" style={{ background: "var(--brand-field)" }}>
          <div className="flex flex-col gap-4 p-7 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-[13px] font-semibold text-white/70">Bonjour, {displayName} 👋</p>
              <h1 className="mt-1 font-heading text-[2.2rem] font-bold leading-tight text-white">
                C'est une belle journée <br className="hidden sm:block" />pour enseigner.
              </h1>
              <p className="mt-2 text-[13.5px] text-white/75">
                {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </p>
            </div>
            <div className="flex shrink-0 gap-3">
              <Link to="/students"
                className="rounded-2xl px-5 py-2.5 text-[13px] font-bold transition hover:opacity-90"
                style={{ background: "var(--stamp)", color: "#fff" }}>
                + Nouvel élève
              </Link>
              <Link to="/grades"
                className="rounded-2xl bg-white/15 px-5 py-2.5 text-[13px] font-bold text-white transition hover:bg-white/25">
                Saisir notes
              </Link>
            </div>
          </div>
          {/* Stats band */}
          <div className="grid grid-cols-2 divide-x divide-white/15 border-t border-white/15 bg-black/15 md:grid-cols-4">
            <HeroBand label="Élèves inscrits" value={S.length} icon={Users} color="#fff" />
            <HeroBand label="Enseignants" value={(teachers.data ?? []).length} icon={BookOpen} color="#fff" />
            <HeroBand label="Moyenne générale" value={avg} decimals={2} icon={Award} color="#fff" />
            <HeroBand label="Taux de présence" value={pct} suffix="%" icon={CalendarCheck} color="#fff" />
          </div>
        </div>
      </FadeContent>

      {/* ── 2 colonnes ── */}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {/* Performance graphe */}
          <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="font-heading text-[1.2rem] font-bold">Performance par matière</h2>
                <p className="text-[12px] text-muted-foreground">Moyennes sur toutes les évaluations</p>
              </div>
              <Link to="/grades" className="flex items-center gap-1 rounded-2xl bg-secondary px-4 py-2 text-[12px] font-semibold text-foreground hover:bg-accent transition-colors">
                Détails <ArrowUpRight className="size-3.5" />
              </Link>
            </div>
            {perSubject.length ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={perSubject} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} />
                  <YAxis domain={[0, 20]} fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} />
                  <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 16, fontSize: 12 }} />
                  <Bar dataKey="moy" fill="var(--primary)" radius={[8, 8, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-[220px] items-center justify-center text-muted-foreground">Aucune note saisie</div>
            )}
          </div>

          {/* Recettes + élèves récents */}
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
              <h2 className="font-heading text-[1.1rem] font-bold mb-4">Recettes</h2>
              <p className="text-[2.4rem] font-bold leading-none text-foreground">
                {formatMoney(revenue)}
              </p>
              <p className="mt-2 text-[12px] text-muted-foreground">{(payments.data ?? []).length} transactions</p>
              <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full" style={{ width: "68%", background: "var(--stamp)" }} />
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">68% de l'objectif annuel</p>
              <Link to="/payments" className="mt-5 flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: "var(--primary)" }}>
                Voir les paiements <ArrowUpRight className="size-4" />
              </Link>
            </div>
            <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
              <h2 className="font-heading text-[1.1rem] font-bold mb-4">Derniers inscrits</h2>
              <AnimatedList
                items={S.slice(0, 5)}
                step={55}
                itemClassName="border-b border-border last:border-0"
                renderItem={(s) => (
                  <div className="flex items-center gap-3 py-2.5">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-2xl bg-secondary text-[11px] font-bold">
                      {s.first_name[0]}{s.last_name[0]}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-semibold">{fullName(s)}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{s.matricule ?? "—"}</p>
                    </div>
                  </div>
                )}
              />
            </div>
          </div>
        </div>

        {/* Colonne droite */}
        <div className="space-y-6">
          {/* Assistant IA */}
          <div className="rounded-3xl border border-border bg-card p-6" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="mb-4 flex items-center gap-2">
              <Sparkles className="size-4 text-primary" />
              <h2 className="font-heading text-[1.1rem] font-bold">Assistant IA</h2>
            </div>
            <p className="text-[12.5px] leading-relaxed text-muted-foreground">
              8 élèves montrent des signaux de risque sur les absences et les évaluations.
            </p>
            <div className="mt-3 rounded-2xl border border-border bg-secondary px-3 py-2.5 text-[12px] text-foreground">
              Quels élèves ont besoin d'un soutien cette semaine ?
            </div>
            <div className="mt-4 space-y-2">
              {AI_ALERTS.map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-2 py-1 border-b border-border last:border-b-0">
                  <span className="text-[12px] text-foreground">{r.label}</span>
                  <span className="text-[12px] font-bold text-primary">{r.count} élèves</span>
                </div>
              ))}
            </div>
            <Link to="/ai-assistant" className="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-[12px] font-semibold text-primary-foreground transition hover:opacity-90">
              Ouvrir l'assistant <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          {/* Activité récente */}
          <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-[1.1rem] font-bold">Activité récente</h2>
              <Link to="/notifications" className="text-[12px] font-semibold text-primary hover:underline">Notifications</Link>
            </div>
            <AnimatedList
              items={ACTIVITY}
              step={60}
              itemClassName="border-b border-border last:border-0"
              renderItem={(item: { label: string; sub: string; dot: string }) => (
                <div className="flex items-center gap-3 py-2.5">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: item.dot }} />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold">{item.label}</p>
                    <p className="truncate text-[10.5px] text-muted-foreground">{item.sub}</p>
                  </div>
                </div>
              )}
            />
          </div>

          {/* Meilleurs élèves */}
          <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-[1.1rem] font-bold">Meilleurs élèves</h2>
              <Link to="/ranking" className="text-[12px] font-semibold text-primary hover:underline">Classement</Link>
            </div>
            <div className="space-y-3">
              {S.slice(0, 5).map((s, i) => (
                <div key={s.id} className="flex items-center gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold" style={{ background: i === 0 ? "#FBBF2422" : "var(--muted)", color: i === 0 ? "#F59E0B" : "var(--muted-foreground)" }}>{i + 1}</span>
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-2xl bg-secondary text-[11px] font-bold">{s.first_name[0]}{s.last_name[0]}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold">{fullName(s)}</p>
                    <p className="truncate text-[10.5px] text-muted-foreground">{s.class_id ?? "—"}</p>
                  </div>
                  <span className="text-[12px] font-bold text-success">{(96.5 - i * 1.2).toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>

          {/* Messages / annonces */}
          <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center gap-2 mb-5">
              <MessageSquare className="size-4 text-primary" />
              <h2 className="font-heading text-[1.1rem] font-bold">Annonces</h2>
            </div>
            <div className="space-y-3">
              {ANNOUNCEMENTS.map((a, i) => (
                <div key={i} className="flex items-center gap-4 rounded-2xl p-4" style={{ background: a.color }}>
                  <span className="text-xl">{a.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[13px] text-foreground truncate">{a.title}</p>
                    <p className="text-[11.5px] text-muted-foreground">{a.date}</p>
                  </div>
                </div>
              ))}
            </div>
            <Link to="/communication" className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-border py-3 text-[13px] font-semibold text-foreground hover:bg-muted transition-colors">
              Voir toutes les annonces
            </Link>
          </div>

          {/* Top classes */}
          <div className="rounded-3xl bg-card border border-border p-6" style={{ boxShadow: "var(--card-shadow)" }}>
            <h2 className="font-heading text-[1.1rem] font-bold mb-4">Meilleures classes</h2>
            <div className="space-y-3">
              {(classes.data ?? []).slice(0, 4).map((c, i) => {
                const classGrades = G.filter(g => g.class_id === c.id);
                const classAvg = classGrades.length ? +average(classGrades).toFixed(1) : (14 - i * 0.8);
                return (
                  <div key={c.id} className="flex items-center gap-4">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold"
                      style={{ background: ["#FBBF24", "#9CA3AF", "#CD7F32", "var(--muted)"][i], color: i < 3 ? "#fff" : "var(--muted-foreground)" }}>
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold">{c.name}</p>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full" style={{ width: `${(classAvg / 20) * 100}%`, background: "var(--primary)" }} />
                      </div>
                    </div>
                    <span className="text-[13px] font-bold" style={{ color: "var(--primary)" }}>{classAvg.toFixed(1)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
