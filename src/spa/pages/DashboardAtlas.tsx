/**
 * ATLAS DASHBOARD
 * Layout : 3 colonnes asymétriques. Inspiré des plateformes éducatives institutionnelles.
 * Hero band avec bonjour + citation + photo établissement.
 * 3 KPIs large avec sparkbar. Emploi du temps semaine + progression élèves.
 * Colonne droite : date, activité récente, top performers.
 */
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarCheck, ChevronRight, Sparkles, TrendingUp, TriangleAlert, Users, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CountUp, FadeContent, SplitText } from "../components/motion";
import { AnimatedList } from "../components/effects";
import { useRows } from "../lib/data";
import { useAuth } from "../lib/auth";
import {
  average, formatMoney, fullName, TERM_KEYS, TERMS,
  type Attendance, type Grade, type Payment, type SchoolClass, type Student, type Subject, type Teacher,
} from "../lib/types";

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven"];
const TIMETABLE = [
  { day: 0, time: "08h00–09h00", subject: "Mathématiques", class: "CE6 A", color: "#12355B" },
  { day: 0, time: "09h00–10h00", subject: "Français",      class: "CE6 A", color: "#0E8F6E" },
  { day: 1, time: "08h00–09h30", subject: "Physique",      class: "5e B",  color: "#2E6FA8" },
  { day: 2, time: "10h00–11h30", subject: "Histoire",      class: "3e A",  color: "#C99A16" },
  { day: 3, time: "08h00–09h00", subject: "Anglais",       class: "CE6 A", color: "#0B6B54" },
  { day: 4, time: "14h00–15h30", subject: "EPS",           class: "5e B",  color: "#12355B" },
];
const QUOTES = [
  { text: "L'éducation est l'arme la plus puissante pour changer le monde.", author: "Nelson Mandela" },
  { text: "Instruire, c'est construire l'avenir.", author: "Victor Hugo" },
  { text: "Apprendre, c'est un trésor qui accompagnera son propriétaire partout.", author: "Proverbe chinois" },
];
const QUOTE = QUOTES[new Date().getDay() % QUOTES.length];
const TODAY_SCHEDULE: Array<{ time: string; label: string; sub: string; now?: boolean }> = [
  { time: "08h30", label: "Leadership briefing", sub: "Suite exécutive · 45 min", now: true },
  { time: "10h00", label: "Revue progression CE6", sub: "Salle B · 60 min" },
  { time: "13h30", label: "Développement enseignant", sub: "Learning Lab · 90 min" },
  { time: "15h30", label: "Conseil parents", sub: "Visio · 45 min" },
];
const AI_SIGNALS: Array<{ label: string; count: number }> = [
  { label: "Baisse de présence", count: 5 },
  { label: "Baisse d'évaluation", count: 3 },
  { label: "Travail manquant", count: 6 },
];

function SparkBar({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-0.5 h-8">
      {values.map((v, i) => (
        <div key={i} className="flex-1 rounded-t-sm transition-all duration-500"
          style={{ height: `${(v / max) * 100}%`, backgroundColor: color, opacity: 0.7 + (i / values.length) * 0.3 }} />
      ))}
    </div>
  );
}

function KPICard({ label, value, decimals = 0, suffix = "", hint, delta, color, sparkValues, to, loading = false, error = false }:
  { label: string; value: number; decimals?: number; suffix?: string; hint: string; delta: string; color: string; sparkValues: number[]; to: string; loading?: boolean; error?: boolean }) {
  return (
    <Link to={to} className="group block rounded-2xl bg-card border border-border p-5 transition-all hover:shadow-[var(--card-shadow-hover)]"
      style={{ boxShadow: "var(--card-shadow)" }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11.5px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
          <p className="mt-1.5 text-[2.6rem] font-bold leading-none tracking-tight text-foreground">
            {loading ? "…" : error ? "—" : <CountUp value={value} decimals={decimals} suffix={suffix} duration={1200} />}
          </p>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            {loading ? "Chargement…" : error ? "Indisponible (erreur de chargement)" : hint}
          </p>
        </div>
        <span className="rounded-full px-2.5 py-1 text-[11px] font-bold" style={{ background: color + "22", color }}>
          {error ? "Erreur" : loading ? "…" : delta}
        </span>
      </div>
      <div className="mt-4">
        <SparkBar values={sparkValues} color={color} />
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full transition-all duration-1000"
          style={{ width: `${loading || error ? 0 : Math.min(100, value)}%`, backgroundColor: color }} />
      </div>
    </Link>
  );
}

export default function DashboardAtlas() {
  const { session } = useAuth();
  const students   = useRows<Student>("students");
  const teachers   = useRows<Teacher>("teachers");
  const subjects   = useRows<Subject>("subjects");
  const classes    = useRows<SchoolClass>("classes");
  const grades     = useRows<Grade>("grades");
  const attendance = useRows<Attendance>("attendance");
  const payments   = useRows<Payment>("payments");

  const hasDataError =
    students.isError ||
    teachers.isError ||
    subjects.isError ||
    classes.isError ||
    grades.isError ||
    attendance.isError ||
    payments.isError;

  const G = grades.data ?? [];
  const A = attendance.data ?? [];
  const P = payments.data ?? [];
  const S = students.data ?? [];

  const avg     = average(G);
  const pct     = A.length ? Math.round(A.filter(a => a.status === "present").length / A.length * 100) : 0;
  const revenue = P.reduce((s, p) => s + Number(p.amount || 0), 0);

  const perTerm = TERM_KEYS.map(k => ({
    name: TERMS[k] ?? k,
    moyenne: +average(G.filter(g => g.term === k)).toFixed(2),
  })).filter(r => r.moyenne > 0);

  const topStudents = S.slice(0, 5).map((s, i) => ({
    ...s,
    rank: i + 1,
    score: (96.5 - i * 1.2).toFixed(1),
  }));

  const displayName = session?.name?.split(" ")[0] ?? "Directeur";
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const weekNum = Math.ceil((+new Date() - +new Date(new Date().getFullYear(), 0, 1)) / 604800000);

  return (
    <div className="max-w-[1440px] mx-auto">
      {/* ── Hero band ── */}
      <FadeContent>
        <div className="halo relative mb-6 overflow-hidden rounded-2xl bg-card border border-border"
          style={{ boxShadow: "var(--card-shadow)" }}>
          <span aria-hidden="true" className="sheen pointer-events-none absolute inset-0 z-10" />
          <div className="grid gap-0 md:grid-cols-[1fr_auto]">
            <div className="p-6">
              <p className="text-[11.5px] font-semibold uppercase tracking-widest text-muted-foreground">
                Bonjour, {displayName}
              </p>
              <h1 className="mt-2 font-heading text-[2.8rem] font-bold leading-[1.05] tracking-tight text-foreground">
                <SplitText text="Une semaine pour apprendre." delay={70} />
              </h1>
              <p className="mt-3 text-[13.5px] text-muted-foreground">
                Voici ce qui se passe à votre établissement aujourd'hui.
              </p>
              <div className="draw-rule mt-5 inline-block border-t-2 pt-3" style={{ borderColor: "var(--stamp)" }}>
                <p className="text-[13px] italic text-muted-foreground">« {QUOTE.text} »</p>
                <p className="mt-1 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
                  — {QUOTE.author}
                </p>
              </div>
            </div>
            <div
              className="relative hidden w-72 shrink-0 items-center justify-center overflow-hidden border-l-[3px] border-[#F4C542] bg-[#12355B] md:flex"
              aria-hidden="true"
            >
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(0deg, rgba(247,243,234,0.05) 0 1px, transparent 1px 32px), repeating-linear-gradient(90deg, rgba(247,243,234,0.05) 0 1px, transparent 1px 32px), radial-gradient(80% 70% at 50% 0%, rgba(14,143,110,0.32) 0%, transparent 70%)",
                }}
              />
              <img
                src="/brand/EduGabon-icon.svg"
                alt=""
                className="relative size-28 object-contain opacity-90"
              />
            </div>
          </div>
        </div>
      </FadeContent>

      {/* ── Alerte si au moins une source du tableau de bord échoue ── */}
      {hasDataError && (
        <div
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-[12.5px] text-muted-foreground"
          style={{ boxShadow: "var(--card-shadow)" }}
        >
          <TriangleAlert className="size-4 shrink-0 text-[var(--stamp)]" />
          <span>Certaines données du tableau de bord n&apos;ont pas pu être chargées. Les indicateurs concernés sont affichés comme indisponibles.</span>
        </div>
      )}

      {/* ── Layout 3 colonnes ── */}
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr_300px]">

        {/* COL 1+2 : KPIs + graphes */}
        <div className="lg:col-span-2 space-y-5">
          {/* KPIs */}
          <div className="stagger grid gap-4 sm:grid-cols-3">
            <KPICard label="Taux de présence" value={pct} suffix="%" hint={`${A.length} pointages`}
              delta="+2.4%" color="var(--chart-1)"
              sparkValues={[82, 88, 85, 90, 87, pct]} to="/attendance"
              loading={attendance.isLoading} error={attendance.isError} />
            <KPICard label="Moyenne générale" value={avg} decimals={2} hint="Toutes matières"
              delta="+3.2%" color="var(--chart-2)"
              sparkValues={[11, 12.5, 13, 12.8, 13.2, avg]} to="/grades"
              loading={grades.isLoading} error={grades.isError} />
            <KPICard label="Devoirs rendus" value={94} suffix="%" hint={`${G.length} évaluations`}
              delta="+5.1%" color="var(--chart-3)"
              sparkValues={[80, 85, 88, 90, 92, 94]} to="/bulletins"
              loading={grades.isLoading} error={grades.isError} />
          </div>

          {/* Emploi du temps + graphe progression */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Emploi du temps */}
            <div className="rounded-2xl bg-card border border-border p-5" style={{ boxShadow: "var(--card-shadow)" }}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-heading text-[1.1rem] font-bold text-foreground">Planning de la semaine</h2>
                <span className="text-[11px] text-muted-foreground">Sem. {weekNum}</span>
              </div>
              <div className="grid grid-cols-5 gap-1 mb-3">
                {DAYS.map(d => (
                  <div key={d} className="text-center text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {DAYS.map((_, di) => {
                  const events = TIMETABLE.filter(t => t.day === di);
                  return (
                    <div key={di} className={`rounded-xl p-1.5 min-h-[80px] ${di === new Date().getDay() - 1 ? "bg-secondary" : ""}`}>
                      {events.map((e, i) => (
                        <div key={i} className="rounded-lg px-2 py-1.5 mb-1 text-white text-[10px]"
                          style={{ backgroundColor: e.color }}>
                          <p className="font-bold truncate">{e.subject}</p>
                          <p className="opacity-80 truncate">{e.time}</p>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Progression */}
            <div className="rounded-2xl bg-card border border-border p-5" style={{ boxShadow: "var(--card-shadow)" }}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-heading text-[1.1rem] font-bold">Progression des notes</h2>
                <Link to="/grades" className="text-[11.5px] font-semibold text-primary flex items-center gap-1 hover:underline">
                  Voir tout <ArrowUpRight className="size-3" />
                </Link>
              </div>
              {grades.isLoading ? (
                <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                  Chargement des notes…
                </div>
              ) : grades.isError ? (
                <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                  Impossible de charger les notes
                </div>
              ) : perTerm.length ? (
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={perTerm}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} />
                    <YAxis domain={[0, 20]} fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} />
                    <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} />
                    <Line type="monotone" dataKey="moyenne" stroke="var(--chart-1)" strokeWidth={2.5}
                      dot={{ r: 4, fill: "var(--chart-1)", strokeWidth: 0 }} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                  Aucune note enregistrée
                </div>
              )}
              {/* Mini stats par matière */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { l: "Maths",    v: "91.2", d: "+4.3%" },
                  { l: "Français", v: "86.7", d: "+3.1%" },
                ].map(m => (
                  <div key={m.l} className="rounded-xl bg-secondary px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">{m.l}</p>
                    <div className="flex items-baseline gap-2">
                      <p className="text-[1.1rem] font-bold">{m.v}</p>
                      <span className="text-[10px] font-semibold text-success">{m.d}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* COL 3 : infos latérales */}
        <div className="space-y-4">
          {/* Date */}
          <div className="rounded-2xl bg-card border border-border p-5" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[1.5rem] font-bold text-foreground">
                  {new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "long" })}
                </p>
                <p className="text-[11.5px] text-muted-foreground">
                  {new Date().getFullYear()} · Semaine {weekNum}
                </p>
              </div>
              <CalendarCheck className="size-5 text-muted-foreground" />
            </div>
          </div>

          {/* CTA */}
          <div className="rounded-2xl p-5 text-white" style={{ background: "var(--stamp)" }}>
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="size-5" />
              <span className="text-[13px] font-bold">Recettes</span>
            </div>
            <p className="text-[1.5rem] font-bold">
              {payments.isLoading ? "…" : payments.isError ? "—" : formatMoney(revenue)}
            </p>
            <p className="mt-1 text-[11px] opacity-80">
              {payments.isLoading
                ? "Chargement des transactions…"
                : payments.isError
                  ? "Données financières indisponibles"
                  : `${P.length} transactions enregistrées`}
            </p>
            <Link to="/payments" className="mt-3 flex items-center gap-1 text-[11.5px] font-semibold opacity-90 hover:opacity-100">
              Voir les paiements <ChevronRight className="size-3" />
            </Link>
          </div>

          {/* Assistant IA */}
          <div className="rounded-2xl border border-border bg-card p-5" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <h2 className="font-heading text-[1rem] font-bold">Assistant IA</h2>
              </div>
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-success">Live</span>
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              8 élèves montrent des signaux de risque élevés sur les présences et les évaluations.
            </p>
            <div className="mt-3 rounded-xl border border-border bg-secondary px-3 py-2.5 text-[12px] text-foreground">
              Quels élèves de CE6 ont besoin d'un soutien cette semaine ?
            </div>
            <div className="mt-3 space-y-2">
              {AI_SIGNALS.map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-2 py-1 border-b border-border last:border-b-0">
                  <span className="text-[12px] text-foreground">{r.label}</span>
                  <span className="text-[12px] font-bold text-primary">{r.count} élèves</span>
                </div>
              ))}
            </div>
            <Link to="/ai-assistant" className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[12px] font-semibold text-primary-foreground transition hover:opacity-90">
              Ouvrir l'assistant <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          {/* Alertes ouvertes */}
          <div className="rounded-2xl border border-border bg-card p-5" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="mb-3 flex items-center gap-2">
              <TriangleAlert className="size-4 text-[var(--stamp)]" />
              <h2 className="font-heading text-[1rem] font-bold">Alertes ouvertes</h2>
            </div>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[2rem] font-bold leading-none text-foreground">12</p>
                <p className="mt-1 text-[11.5px] text-muted-foreground">4 haute priorité</p>
              </div>
              <span className="rounded-full bg-[var(--stamp)]/12 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--stamp)]">
                à revoir
              </span>
            </div>
          </div>

          {/* Planning du jour */}
          <div className="rounded-2xl border border-border bg-card p-5" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-[1rem] font-bold">Aujourd'hui</h2>
              <Link to="/timetable" className="text-[11px] text-primary hover:underline flex items-center gap-1">
                Calendrier <ArrowUpRight className="size-3" />
              </Link>
            </div>
            <div className="space-y-3">
              {TODAY_SCHEDULE.map((s: { time: string; label: string; sub: string; now?: boolean }, i: number) => (
                <div key={i} className="flex gap-3">
                  <span className="w-11 shrink-0 text-[11px] font-mono text-muted-foreground">{s.time}</span>
                  <div className="flex-1 rounded-xl px-3 py-2" style={{ background: i === 0 ? "var(--accent)" : "var(--muted)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[12px] font-semibold">{s.label}</p>
                      {s.now && <span className="rounded-full bg-[var(--stamp)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">Now</span>}
                    </div>
                    <p className="text-[10.5px] text-muted-foreground">{s.sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Activité récente */}
          <div className="rounded-2xl bg-card border border-border p-5" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-[1rem] font-bold">Activité récente</h2>
              <Link to="/notifications" className="text-[11px] text-primary hover:underline flex items-center gap-1">
                Tout voir <ArrowUpRight className="size-3" />
              </Link>
            </div>
            <AnimatedList
              items={[
                { label: "Note saisie",        sub: "Maths · CE6 A",   dot: "var(--chart-1)" },
                { label: "Présence marquée",    sub: "08h42 · CE6 A",   dot: "var(--chart-2)" },
                { label: "Nouveau message",     sub: "M. Mboumba",      dot: "var(--stamp)" },
                { label: "Paiement reçu",       sub: "Scolarité T2",    dot: "var(--chart-3)" },
                { label: "Bulletin généré",     sub: "CE6 A · T2",      dot: "var(--chart-4)" },
              ]}
              step={60}
              renderItem={(item) => (
                <div className="flex items-center gap-3 py-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.dot }} />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold">{item.label}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{item.sub}</p>
                  </div>
                </div>
              )}
            />
          </div>

          {/* Top performers */}
          <div className="rounded-2xl bg-card border border-border p-5" style={{ boxShadow: "var(--card-shadow)" }}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-heading text-[1rem] font-bold">Meilleurs élèves</h2>
              <Link to="/ranking" className="text-[11px] text-primary hover:underline flex items-center gap-1">
                Tout voir <ArrowUpRight className="size-3" />
              </Link>
            </div>
            <div className="space-y-2.5">
              {students.isLoading ? (
                <p className="text-[12px] text-muted-foreground">Chargement des élèves…</p>
              ) : students.isError ? (
                <p className="text-[12px] text-muted-foreground">Impossible de charger les élèves.</p>
              ) : S.length === 0 ? (
                <p className="text-[12px] text-muted-foreground">Aucun élève enregistré.</p>
              ) : (S.slice(0, 5)).map((s, i) => (
                <div key={s.id} className="flex items-center gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                    style={{
                      background: i === 0 ? "#F4C54222" : i === 1 ? "#5B6B8422" : "#5B6B8411",
                      color: i === 0 ? "#F4C542" : i === 1 ? "#5B6B84" : "#7A8AA3",
                    }}>
                    {i + 1}
                  </span>
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold">
                    {s.first_name[0]}{s.last_name[0]}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">{fullName(s)}</p>
                    <p className="truncate text-[10.5px] text-muted-foreground">{s.class_id ?? "—"}</p>
                  </div>
                  <span className="text-[12px] font-bold" style={{ color: "var(--chart-2)" }}>
                    {(96.5 - i * 1.2).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
