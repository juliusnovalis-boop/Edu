/**
 * AURORA DASHBOARD — SaaS moderne, glassmorphism, gradient mesh
 * Layout : 2 colonnes, cartes glass, chiffres en gradient,
 * graphes avec glow, activité temps réel.
 */
import { Link } from "react-router-dom";
import { ArrowUpRight, Sparkles, Zap } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CountUp, FadeContent } from "../components/motion";
import { AnimatedList } from "../components/effects";
import { useRows } from "../lib/data";
import { useAuth } from "../lib/auth";
import { average, formatMoney, fullName, TERM_KEYS, TERMS, type Attendance, type Grade, type Payment, type SchoolClass, type Student, type Subject, type Teacher } from "../lib/types";

function GlassCard({ children, className = "", glow = "" }: { children: React.ReactNode; className?: string; glow?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-5 transition-all duration-300 hover:scale-[1.01] ${className}`}
      style={{
        background: "rgba(255,255,255,0.05)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        borderColor: "rgba(255,255,255,0.1)",
        boxShadow: glow
          ? `0 0 0 1px rgba(255,255,255,0.1), 0 8px 32px rgba(0,0,0,0.4), 0 0 60px ${glow}`
          : "0 0 0 1px rgba(255,255,255,0.1), 0 8px 32px rgba(0,0,0,0.4)",
      }}
    >
      {children}
    </div>
  );
}

function GradientNumber({ value, decimals = 0, suffix = "", from, to }:
  { value: number; decimals?: number; suffix?: string; from: string; to: string }) {
  return (
    <span
      className="font-bold leading-none tracking-tighter"
      style={{
        fontSize: "2.6rem",
        background: `linear-gradient(135deg, ${from}, ${to})`,
        WebkitBackgroundClip: "text",
        WebkitTextFillColor: "transparent",
        backgroundClip: "text",
      }}
    >
      <CountUp value={value} decimals={decimals} suffix={suffix} duration={1300} />
    </span>
  );
}

function ActivityDot({ color }: { color: string }) {
  return (
    <span className="relative flex size-2 shrink-0">
      <span className="absolute inline-flex size-full animate-ping rounded-full opacity-50" style={{ backgroundColor: color }} />
      <span className="relative inline-flex size-2 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

export default function DashboardAurora() {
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
  const pct = A.length ? +(A.filter(a => a.status === "present").length / A.length * 100).toFixed(1) : 0;
  const revenue = (payments.data ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
  const displayName = session?.name?.split(" ")[0] ?? "Admin";

  const areaData = TERM_KEYS.map((k, i) => ({
    name: TERMS[k]?.slice(0, 4) ?? k,
    notes: +average(G.filter(g => g.term === k)).toFixed(1) || 0,
    présence: Math.round(pct * (0.88 + i * 0.03)),
  })).filter(r => r.notes > 0 || r.présence > 0);

  const ACTIVITIES = [
    { label: "Note saisie en Maths", sub: "CE6 A · il y a 2 min", color: "#7C3AED" },
    { label: "Présence marquée",     sub: "08h42 · il y a 8 min", color: "#06B6D4" },
    { label: "Bulletin généré",      sub: "T2 · CE6 A · il y a 15 min", color: "#10B981" },
    { label: "Paiement reçu",        sub: "Scolarité · il y a 32 min", color: "#F59E0B" },
    { label: "Alerte IA",            sub: "3 élèves à risque · il y a 1h", color: "#EF4444" },
  ];
  const OPEN_ALERTS: Array<{ label: string; count: number }> = [
    { label: "Présence en baisse", count: 5 },
    { label: "Travaux manquants", count: 6 },
    { label: "Retard d'évaluation", count: 3 },
  ];
  const TODAY_SCHEDULE: Array<{ time: string; label: string; sub: string; now?: boolean }> = [
    { time: "08h30", label: "Briefing direction", sub: "45 min", now: true },
    { time: "10h00", label: "Revue CE6 A", sub: "60 min" },
    { time: "13h30", label: "Formation profs", sub: "90 min" },
    { time: "15h30", label: "Conseil parents", sub: "45 min" },
  ];

  return (
    <div className="max-w-[1360px] mx-auto space-y-5 pb-10">
      {/* ── Hero salutation glass ── */}
      <FadeContent>
        <div className="relative overflow-hidden rounded-2xl p-6"
          style={{ background: "linear-gradient(135deg, rgba(124,58,237,0.3) 0%, rgba(6,182,212,0.15) 60%, rgba(15,12,41,0.8) 100%)", border: "1px solid rgba(255,255,255,0.1)" }}>
          <div className="absolute -right-16 -top-16 size-64 rounded-full opacity-20 blur-3xl" style={{ background: "var(--primary)" }} />
          <div className="absolute -bottom-10 right-32 size-48 rounded-full opacity-15 blur-3xl" style={{ background: "var(--stamp)" }} />
          <div className="relative">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="size-4" style={{ color: "var(--primary)" }} />
              <span className="text-[11.5px] font-semibold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.6)" }}>
                Tableau de bord
              </span>
            </div>
            <h1 className="font-bold leading-tight text-white" style={{ fontSize: "2.4rem" }}>
              Bonjour, {displayName}
            </h1>
            <p className="mt-1.5 text-[14px]" style={{ color: "rgba(255,255,255,0.65)" }}>
              {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} · Tout est opérationnel
            </p>
          </div>
        </div>
      </FadeContent>

      {/* ── 4 KPIs glass ── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Élèves inscrits", value: S.length, from: "#7C3AED", to: "#A78BFA", suffix: "", hint: `${(classes.data ?? []).length} classes` },
          { label: "Taux de présence", value: pct, decimals: 1, suffix: "%", from: "#06B6D4", to: "#67E8F9", hint: `${A.length} pointages` },
          { label: "Moyenne générale", value: avg, decimals: 2, from: "#10B981", to: "#6EE7B7", suffix: "", hint: `${G.length} notes` },
          { label: "Recettes", value: Math.round(revenue / 1000), suffix: "k FCFA", from: "#F59E0B", to: "#FCD34D", hint: `${(payments.data ?? []).length} transactions` },
        ].map((k, i) => (
          <GlassCard key={k.label} glow={`${k.from}18`}>
            <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.5)" }}>{k.label}</p>
            <div className="mt-3">
              <GradientNumber value={k.value} decimals={k.decimals} suffix={k.suffix} from={k.from} to={k.to} />
            </div>
            <p className="mt-2 text-[11.5px]" style={{ color: "rgba(255,255,255,0.45)" }}>{k.hint}</p>
            <div className="mt-4 h-0.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.1)" }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, k.value)}%`, background: `linear-gradient(90deg, ${k.from}, ${k.to})` }} />
            </div>
          </GlassCard>
        ))}
      </div>

      {/* ── Graphe area + activité ── */}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <GlassCard>
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-[1rem] font-bold text-white">Performance globale</h2>
              <p className="text-[12px]" style={{ color: "rgba(255,255,255,0.5)" }}>Notes et présence par période</p>
            </div>
            <Link to="/reports" className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold text-white transition-colors hover:bg-white/10"
              style={{ border: "1px solid rgba(255,255,255,0.15)" }}>
              Rapports <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
          {areaData.length ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={areaData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#7C3AED" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 4" stroke="rgba(255,255,255,0.08)" vertical={false} />
                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "rgba(255,255,255,0.4)" }} />
                <YAxis fontSize={11} tickLine={false} axisLine={false} tick={{ fill: "rgba(255,255,255,0.4)" }} />
                <Tooltip contentStyle={{ background: "rgba(15,12,41,0.95)", border: "1px solid rgba(255,255,255,0.15)", borderRadius: 12, fontSize: 12, color: "#fff" }} />
                <Area type="monotone" dataKey="notes" stroke="#7C3AED" strokeWidth={2} fill="url(#g1)" />
                <Area type="monotone" dataKey="présence" stroke="#06B6D4" strokeWidth={2} fill="url(#g2)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-[240px] items-center justify-center text-[var(--muted-foreground)]">Données insuffisantes</div>
          )}
        </GlassCard>

        {/* Activité temps réel */}
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[1rem] font-bold text-white">Activité récente</h2>
            <div className="flex items-center gap-1.5">
              <ActivityDot color="#10B981" />
              <span className="text-[10.5px] font-semibold text-success">En direct</span>
            </div>
          </div>
          <AnimatedList
            items={ACTIVITIES}
            step={80}
            itemClassName="border-b border-white/[0.06] last:border-0"
            renderItem={(item) => (
              <div className="flex items-start gap-3 py-3">
                <ActivityDot color={item.color} />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-white">{item.label}</p>
                  <p className="truncate text-[11px]" style={{ color: "rgba(255,255,255,0.45)" }}>{item.sub}</p>
                </div>
              </div>
            )}
          />
        </GlassCard>
      </div>

      {/* ── IA card + Top élèves + Recettes ── */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* IA */}
        <GlassCard glow="rgba(124,58,237,0.2)" className="relative overflow-hidden">
          <div className="absolute -right-8 -top-8 size-32 rounded-full opacity-20 blur-3xl" style={{ background: "var(--primary)" }} />
          <div className="relative">
            <div className="mb-4 flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-xl" style={{ background: "rgba(124,58,237,0.3)" }}>
                <Sparkles className="size-4" style={{ color: "#A78BFA" }} />
              </div>
              <div>
                <p className="text-[12.5px] font-bold text-white">IA EduSync</p>
                <p className="text-[10.5px]" style={{ color: "rgba(255,255,255,0.5)" }}>Analyse intelligente</p>
              </div>
            </div>
            <p className="text-[12.5px] leading-relaxed" style={{ color: "rgba(255,255,255,0.65)" }}>
              3 élèves montrent une baisse significative des notes ce trimestre.
            </p>
            <div className="mt-4 space-y-2">
              {["Révision ciblée Maths", "Alerte absence répétée", "Soutien scolaire suggéré"].map(s => (
                <div key={s} className="flex items-center gap-2 rounded-xl px-3 py-2" style={{ background: "rgba(124,58,237,0.2)" }}>
                  <Zap className="size-3.5 shrink-0" style={{ color: "#A78BFA" }} />
                  <span className="text-[11.5px] text-white">{s}</span>
                </div>
              ))}
            </div>
            <Link to="/ia-analysis" className="mt-4 flex items-center justify-center gap-2 rounded-xl py-2.5 text-[12.5px] font-bold text-white transition-opacity hover:opacity-80"
              style={{ background: "linear-gradient(135deg, #7C3AED, #4F46E5)" }}>
              Explorer l'IA <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </GlassCard>

        {/* Top élèves */}
        <GlassCard>
          <h2 className="mb-4 text-[1rem] font-bold text-white">Meilleurs élèves</h2>
          <div className="space-y-3">
            {S.slice(0, 5).map((s, i) => (
              <div key={s.id} className="flex items-center gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                  style={{ background: ["rgba(251,191,36,0.2)", "rgba(156,163,175,0.2)", "rgba(205,127,50,0.2)", "rgba(255,255,255,0.08)", "rgba(255,255,255,0.06)"][i], color: ["#FBBF24", "#9CA3AF", "#CD7F32", "rgba(255,255,255,0.4)", "rgba(255,255,255,0.3)"][i] }}>
                  {i + 1}
                </span>
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                  style={{ background: "rgba(124,58,237,0.4)" }}>
                  {s.first_name[0]}{s.last_name[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-white">{fullName(s)}</p>
                  <p className="truncate text-[10.5px]" style={{ color: "rgba(255,255,255,0.4)" }}>{s.class_id ?? "—"}</p>
                </div>
                <span className="text-[12.5px] font-bold" style={{ background: "linear-gradient(135deg, #10B981, #6EE7B7)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                  {(96.5 - i * 1.2).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </GlassCard>

        {/* Recettes glass */}
        <GlassCard glow="rgba(245,158,11,0.15)">
          <h2 className="mb-1 text-[1rem] font-bold text-white">Recettes</h2>
          <p className="text-[11.5px]" style={{ color: "rgba(255,255,255,0.45)" }}>Paiements enregistrés</p>
          <div className="mt-5">
            <GradientNumber value={revenue} from="#F59E0B" to="#FCD34D" />
            <span className="ml-2 text-[14px] text-white/50">FCFA</span>
          </div>
          <p className="mt-2 text-[12px]" style={{ color: "rgba(255,255,255,0.45)" }}>
            {(payments.data ?? []).length} transactions · objectif 68%
          </p>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full" style={{ background: "rgba(255,255,255,0.1)" }}>
            <div className="h-full rounded-full transition-all duration-1000" style={{ width: "68%", background: "linear-gradient(90deg, #F59E0B, #FCD34D)" }} />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {["T1", "T2", "T3"].map((t, i) => (
              <div key={t} className="rounded-xl p-2.5 text-center" style={{ background: "rgba(255,255,255,0.06)" }}>
                <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "rgba(255,255,255,0.4)" }}>{t}</p>
                <p className="mt-1 text-[13px] font-bold text-white">{[42, 35, 23][i]}%</p>
              </div>
            ))}
          </div>
          <Link to="/payments" className="mt-4 flex items-center justify-center gap-2 rounded-xl border py-2.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-white/10"
            style={{ borderColor: "rgba(255,255,255,0.15)" }}>
            Voir les paiements <ArrowUpRight className="size-3.5" />
          </Link>
        </GlassCard>
      </div>

      {/* ── Planning + alertes ── */}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[1rem] font-bold text-white">Planning du jour</h2>
            <Link to="/timetable" className="text-[11.5px] font-semibold text-white/80 hover:text-white">Calendrier</Link>
          </div>
          <div className="space-y-3">
            {TODAY_SCHEDULE.map((s: { time: string; label: string; sub: string; now?: boolean }, i: number) => (
              <div key={`${s.time}-${s.label}`} className="flex gap-3 rounded-xl border px-3 py-2.5" style={{ borderColor: "rgba(255,255,255,0.08)", background: i === 0 ? "rgba(124,58,237,0.12)" : "rgba(255,255,255,0.04)" }}>
                <span className="w-11 shrink-0 text-[11px] font-mono text-white/45">{s.time}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[12.5px] font-semibold text-white">{s.label}</p>
                    {s.now && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">Now</span>}
                  </div>
                  <p className="text-[10.5px] text-white/45">{s.sub}</p>
                </div>
              </div>
            ))}
          </div>
        </GlassCard>

        <GlassCard>
          <div className="mb-4 flex items-center gap-2">
            <Sparkles className="size-4 text-white" />
            <h2 className="text-[1rem] font-bold text-white">Alertes ouvertes</h2>
          </div>
          <p className="mb-4 text-[12px] text-white/45">12 alertes · 4 haute priorité</p>
          <div className="space-y-2.5">
            {OPEN_ALERTS.map((a: { label: string; count: number }) => (
              <div key={a.label} className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2" style={{ borderColor: "rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.04)" }}>
                <span className="text-[12px] text-white">{a.label}</span>
                <span className="text-[12px] font-bold text-white/80">{a.count}</span>
              </div>
            ))}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
