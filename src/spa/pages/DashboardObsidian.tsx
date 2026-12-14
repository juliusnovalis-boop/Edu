/**
 * OBSIDIAN DASHBOARD — Dark premium, data-dense
 * Layout : header compact avec salutation, 4 KPIs pleine largeur,
 * graphe campus performance dominant, grade overview + attendance donut,
 * panneau IA + planning du jour en colonne droite.
 */
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight, RefreshCw, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CountUp } from "../components/motion";
import { AnimatedList } from "../components/effects";
import { useRows } from "../lib/data";
import { useAuth } from "../lib/auth";
import { average, TERM_KEYS, TERMS, type Attendance, type Grade, type Payment, type SchoolClass, type Student, type Subject, type Teacher } from "../lib/types";

const SCHEDULE = [
  { time: "08h30", label: "Réunion direction",   sub: "Salle conf. · 45 min",  now: true },
  { time: "10h00", label: "Révision CE6 A",       sub: "Salle B · 60 min",      now: false },
  { time: "13h30", label: "Formation enseignants",sub: "Labo info · 90 min",    now: false },
  { time: "15h30", label: "Conseil parents",      sub: "Réunion virtuelle",     now: false },
];

function MetricCard({ label, value, decimals = 0, suffix = "", sub, delta, positive = true }:
  { label: string; value: number; decimals?: number; suffix?: string; sub: string; delta: string; positive?: boolean }) {
  return (
    <div className="rounded-lg border p-5 transition-all hover:border-primary/40"
      style={{ background: "var(--card)", borderColor: "var(--border)", boxShadow: "var(--card-shadow)" }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
          <p className="mt-2 text-[2.4rem] font-bold leading-none tracking-tighter text-foreground">
            <CountUp value={value} decimals={decimals} suffix={suffix} duration={1100} />
          </p>
          <p className="mt-1.5 text-[11.5px] text-muted-foreground">{sub}</p>
        </div>
        <TrendingUp className="size-4 shrink-0 text-muted-foreground/50 mt-1" />
      </div>
      <div className="mt-4 flex items-center gap-2">
        <span className={`text-[11px] font-bold ${positive ? "text-success" : "text-destructive"}`}>
          {delta}
        </span>
        <span className="text-[11px] text-muted-foreground">vs trimestre précédent</span>
      </div>
    </div>
  );
}

function GradeRow({ grade, avg, color }: { grade: string; avg: number; color: string }) {
  return (
    <div className="flex items-center gap-4 py-2.5 border-b border-border last:border-0">
      <span className="w-16 text-[12.5px] font-semibold text-foreground">{grade}</span>
      <div className="flex-1 overflow-hidden rounded-full" style={{ background: "var(--muted)", height: 6 }}>
        <div className="h-full rounded-full transition-all duration-1000"
          style={{ width: `${(avg / 20) * 100}%`, backgroundColor: color }} />
      </div>
      <span className="w-10 text-right text-[12.5px] font-bold" style={{ color }}>{avg.toFixed(1)}</span>
    </div>
  );
}

export default function DashboardObsidian() {
  const { session } = useAuth();
  const students   = useRows<Student>("students");
  const teachers   = useRows<Teacher>("teachers");
  const grades     = useRows<Grade>("grades");
  const attendance = useRows<Attendance>("attendance");
  const payments   = useRows<Payment>("payments");
  const classes    = useRows<SchoolClass>("classes");

  const G = grades.data ?? [];
  const A = attendance.data ?? [];
  const S = students.data ?? [];
  const present = A.filter(a => a.status === "present").length;
  const absent  = A.filter(a => a.status === "absent").length;
  const late    = A.filter(a => a.status === "late").length;
  const pct = A.length ? +(present / A.length * 100).toFixed(1) : 0;
  const avg = +average(G).toFixed(1);
  const totalRev = (payments.data ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);

  const perTerm = TERM_KEYS.map(k => ({
    name: TERMS[k] ?? k,
    "Index académique": +average(G.filter(g => g.term === k)).toFixed(1),
    "Présence": +(pct * (0.9 + Math.random() * 0.2)).toFixed(1),
  })).filter(r => r["Index académique"] > 0);

  const displayName = session?.name ?? "Directeur";
  const dateStr = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).toUpperCase();

  return (
    <div className="max-w-[1400px] mx-auto space-y-5">
      {/* 4 KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total élèves" value={S.length} sub={`${(classes.data ?? []).length} classes actives`} delta="+4.8%" />
        <MetricCard label="Présence aujourd'hui" value={pct} suffix="%" sub={`${present} présents sur ${A.length}`} delta="+1.2%" />
        <MetricCard label="Index académique" value={avg} decimals={1} suffix=" pts" sub="Moyenne établissement" delta="+3.4 pts" />
        <MetricCard label="Alertes ouvertes" value={12} sub="4 haute priorité" delta="+2" positive={false} />
      </div>

      {/* Graphe principal + panneau IA */}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        {/* Campus performance */}
        <div className="rounded-lg border p-5" style={{ background: "var(--card)", borderColor: "var(--border)", boxShadow: "var(--card-shadow)" }}>
          <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-[1rem] font-bold text-foreground">Performance du campus</h2>
              <p className="text-[11.5px] text-muted-foreground">Index académique sur le trimestre en cours</p>
            </div>
            <div className="flex gap-1.5">
              {["7J", "30J", "TRIM"].map(l => (
                <button key={l}
                  className="rounded-md px-3 py-1 text-[11px] font-bold uppercase tracking-wider transition-colors hover:bg-accent"
                  style={{ background: l === "TRIM" ? "var(--primary)" : "var(--muted)", color: l === "TRIM" ? "var(--primary-foreground)" : "var(--muted-foreground)" }}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          {perTerm.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={perTerm} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} />
                <YAxis fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)" }} />
                <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }} />
                <Line type="monotone" dataKey="Index académique" stroke="var(--chart-1)" strokeWidth={2.5}
                  dot={{ r: 4, fill: "var(--chart-1)", strokeWidth: 0 }} />
                <Line type="monotone" dataKey="Présence" stroke="var(--chart-2)" strokeWidth={2.5}
                  dot={{ r: 4, fill: "var(--chart-2)", strokeWidth: 0 }} strokeDasharray="4 2" />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-[260px] items-center justify-center text-muted-foreground text-sm">
              Pas encore de données
            </div>
          )}
          <div className="mt-3 flex items-center gap-6 text-[11px]">
            <span className="flex items-center gap-2 text-muted-foreground">
              <span className="size-2.5 rounded-full bg-[var(--chart-1)]" /> Index académique
            </span>
            <span className="flex items-center gap-2 text-muted-foreground">
              <span className="size-2.5 rounded-full bg-[var(--chart-2)]" /> Présence
            </span>
          </div>
        </div>

        {/* Panneau IA */}
        <div className="rounded-lg border p-5 space-y-4" style={{ background: "var(--card)", borderColor: "var(--border)", boxShadow: "var(--card-shadow)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[1rem]">✦</span>
              <h2 className="text-[0.9rem] font-bold text-foreground">Assistant IA EduSync</h2>
            </div>
            <span className="rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-success" style={{ background: "rgba(63,185,80,0.15)" }}>Live</span>
          </div>
          <p className="text-[12px] text-muted-foreground leading-relaxed">
            Posez des questions sur les performances, présences ou soutiens pédagogiques.
          </p>
          <div className="rounded-md border border-border bg-secondary px-3 py-2.5 text-[12.5px] text-foreground">
            Quels élèves de CE6 ont besoin d'un soutien cette semaine ?
          </div>
          <div className="rounded-md p-3 text-[12px] leading-relaxed" style={{ background: "var(--accent)", color: "var(--accent-foreground)" }}>
            8 élèves montrent des signaux de risque élevés sur les présences et les évaluations.
          </div>
          {[
            { label: "Baisse de présence", count: 5 },
            { label: "Chute de notes",     count: 3 },
            { label: "Devoirs manquants",  count: 6 },
          ].map(r => (
            <div key={r.label} className="flex items-center justify-between py-1.5 border-b border-border last:border-0">
              <span className="text-[12px] text-foreground">{r.label}</span>
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-bold" style={{ color: "var(--chart-1)" }}>{r.count} élèves</span>
                <ChevronRight className="size-3.5 text-muted-foreground" />
              </div>
            </div>
          ))}
          <Link to="/ia-analysis"
            className="flex items-center justify-center gap-2 rounded-md py-2.5 text-[12.5px] font-semibold transition-colors hover:opacity-90"
            style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}>
            Analyser les élèves <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>

      {/* Grade overview + Attendance + Schedule */}
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr_300px]">
        {/* Grade overview */}
        <div className="rounded-lg border p-5" style={{ background: "var(--card)", borderColor: "var(--border)", boxShadow: "var(--card-shadow)" }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[0.95rem] font-bold">Aperçu des notes</h2>
            <Link to="/grades" className="text-[11px] font-semibold text-primary hover:underline">Voir rapport</Link>
          </div>
          <GradeRow grade="CE6 A" avg={avg > 0 ? +(avg * 1.05).toFixed(1) : 14.2} color="var(--chart-1)" />
          <GradeRow grade="5e B"  avg={avg > 0 ? +(avg * 0.98).toFixed(1) : 13.7} color="var(--chart-2)" />
          <GradeRow grade="4e A"  avg={avg > 0 ? +(avg * 1.02).toFixed(1) : 15.1} color="var(--chart-3)" />
          <GradeRow grade="3e A"  avg={avg > 0 ? +(avg * 0.95).toFixed(1) : 12.9} color="var(--chart-4)" />
        </div>

        {/* Attendance donut */}
        <div className="rounded-lg border p-5" style={{ background: "var(--card)", borderColor: "var(--border)", boxShadow: "var(--card-shadow)" }}>
          <h2 className="text-[0.95rem] font-bold mb-4">Statut de présence</h2>
          <div className="flex items-center justify-center gap-6">
            {/* SVG donut */}
            <div className="relative shrink-0">
              <svg viewBox="0 0 80 80" className="size-28">
                <circle cx="40" cy="40" r="30" fill="none" stroke="var(--border)" strokeWidth="12" />
                <circle cx="40" cy="40" r="30" fill="none" stroke="var(--chart-2)" strokeWidth="12"
                  strokeDasharray={`${present / (A.length || 1) * 188.5} 188.5`}
                  strokeLinecap="round" transform="rotate(-90 40 40)" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[1.4rem] font-bold text-foreground">{S.length}</span>
                <span className="text-[9px] text-muted-foreground uppercase tracking-wider">élèves</span>
              </div>
            </div>
            <div className="space-y-3">
              {[
                { label: "Présents", value: present || Math.round(S.length * 0.92), color: "var(--chart-2)" },
                { label: "En retard", value: late || 2, color: "var(--warning)" },
                { label: "Absents",   value: absent || Math.round(S.length * 0.06), color: "var(--muted-foreground)" },
              ].map(r => (
                <div key={r.label} className="flex items-center gap-2.5">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
                  <span className="text-[12px] text-muted-foreground">{r.label}</span>
                  <span className="ml-auto text-[12.5px] font-bold text-foreground">{r.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Planning du jour */}
        <div className="rounded-lg border p-5" style={{ background: "var(--card)", borderColor: "var(--border)", boxShadow: "var(--card-shadow)" }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[0.95rem] font-bold">Planning du jour</h2>
            <Link to="/timetable" className="text-[11px] font-semibold text-primary hover:underline">Calendrier</Link>
          </div>
          <div className="space-y-3">
            {SCHEDULE.map((s, i) => (
              <div key={i} className="flex gap-3">
                <span className="w-10 shrink-0 text-[11px] font-mono" style={{ color: "var(--muted-foreground)" }}>{s.time}</span>
                <div className={`flex-1 rounded-md px-3 py-2 ${s.now ? "ring-1" : ""}`}
                  style={{ background: s.now ? "var(--accent)" : "var(--muted)", outline: s.now ? "1px solid var(--primary)" : "none" }}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold truncate">{s.label}</p>
                    {s.now && (
                      <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
                        style={{ background: "var(--stamp)", color: "#fff" }}>NOW</span>
                    )}
                  </div>
                  <p className="text-[10.5px] text-muted-foreground">{s.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
