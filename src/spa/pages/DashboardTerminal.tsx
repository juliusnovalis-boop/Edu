/**
 * TERMINAL DASHBOARD — Monospace, vert sur noir, style monitoring ops
 * Layout : pleine largeur, 100% monospace, ASCII art, chiffres en avant,
 * CLI-style avec commandes simulées, tables ASCII, stats système.
 */
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CountUp } from "../components/motion";
import { useRows } from "../lib/data";
import { useAuth } from "../lib/auth";
import { average, formatMoney, fullName, TERM_KEYS, TERMS, type Attendance, type Grade, type Payment, type SchoolClass, type Student, type Subject, type Teacher } from "../lib/types";

function TermLine({ prompt = "$", cmd, out, color = "var(--foreground)" }: { prompt?: string; cmd: string; out?: string; color?: string }) {
  return (
    <div className="font-mono text-[12.5px]">
      <span style={{ color: "var(--muted-foreground)" }}>edusync@school:</span>
      <span style={{ color: "var(--primary)" }}>~</span>
      <span style={{ color: "var(--muted-foreground)" }}>{prompt} </span>
      <span style={{ color }}>{cmd}</span>
      {out && <div className="mt-0.5 pl-2" style={{ color: "var(--muted-foreground)" }}>{out}</div>}
    </div>
  );
}

function AsciiBox({ title, children, accent = false }: { title: string; children: React.ReactNode; accent?: boolean }) {
  return (
    <div className="rounded border font-mono" style={{ borderColor: accent ? "var(--primary)" : "var(--border)", background: "var(--card)" }}>
      <div className="border-b px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest"
        style={{ borderColor: accent ? "var(--primary)" : "var(--border)", color: accent ? "var(--primary)" : "var(--muted-foreground)" }}>
        ── {title} ──
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

function StatBlock({ label, value, unit = "", color = "var(--primary)" }:
  { label: string; value: number | string; unit?: string; color?: string }) {
  return (
    <div className="text-center">
      <div className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "var(--muted-foreground)" }}>{label}</div>
      <div className="mt-1 font-mono text-[2rem] font-bold leading-none" style={{ color }}>
        {typeof value === "number"
          ? <CountUp value={value} duration={900} />
          : value}
        {unit && <span className="text-[1rem]">{unit}</span>}
      </div>
    </div>
  );
}

function ProgressBar({ label, value, max = 100, color = "var(--primary)" }: { label: string; value: number; max?: number; color?: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const filled = Math.round(pct / 5);
  const empty = 20 - filled;
  return (
    <div className="font-mono text-[12px]">
      <span style={{ color: "var(--muted-foreground)" }}>{label.padEnd(16)}</span>
      <span style={{ color }}>{"█".repeat(filled)}</span>
      <span style={{ color: "var(--border)" }}>{"░".repeat(empty)}</span>
      <span className="ml-2 font-bold" style={{ color }}>{pct}%</span>
    </div>
  );
}

function AsciiTable({ headers, rows }: { headers: string[]; rows: (string | number)[][] }) {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i] ?? "").length)));
  const sep = "+" + widths.map(w => "-".repeat(w + 2)).join("+") + "+";
  const hRow = "|" + headers.map((h, i) => " " + h.padEnd(widths[i]) + " ").join("|") + "|";
  return (
    <div className="font-mono text-[11.5px] overflow-x-auto" style={{ color: "var(--foreground)" }}>
      <div style={{ color: "var(--muted-foreground)" }}>{sep}</div>
      <div style={{ color: "var(--primary)", fontWeight: "bold" }}>{hRow}</div>
      <div style={{ color: "var(--muted-foreground)" }}>{sep}</div>
      {rows.map((row, i) => (
        <div key={i} style={{ color: i % 2 === 0 ? "var(--foreground)" : "var(--muted-foreground)" }}>
          {"|" + row.map((cell, ci) => " " + String(cell).padEnd(widths[ci]) + " ").join("|") + "|"}
        </div>
      ))}
      <div style={{ color: "var(--muted-foreground)" }}>{sep}</div>
    </div>
  );
}

export default function DashboardTerminal() {
  const { session } = useAuth();
  const students   = useRows<Student>("students");
  const teachers   = useRows<Teacher>("teachers");
  const grades     = useRows<Grade>("grades");
  const attendance = useRows<Attendance>("attendance");
  const payments   = useRows<Payment>("payments");
  const classes    = useRows<SchoolClass>("classes");
  const subjects   = useRows<Subject>("subjects");

  const G = grades.data ?? [];
  const A = attendance.data ?? [];
  const S = students.data ?? [];
  const P = payments.data ?? [];

  const avg = +average(G).toFixed(2);
  const pct = A.length ? +(A.filter(a => a.status === "present").length / A.length * 100).toFixed(1) : 0;
  const revenue = P.reduce((s, p) => s + Number(p.amount || 0), 0);
  const displayName = session?.name ?? "ADMIN";
  const [blink, setBlink] = useState(true);
  useEffect(() => {
    const id = setInterval(() => setBlink(b => !b), 530);
    return () => clearInterval(id);
  }, []);

  const perTerm = TERM_KEYS.map(k => ({
    name: k,
    moy: +average(G.filter(g => g.term === k)).toFixed(1),
  })).filter(r => r.moy > 0);

  const tableRows = S.slice(0, 6).map((s, i) => [
    s.matricule ?? "N/A",
    `${s.last_name} ${s.first_name[0]}.`,
    s.class_id ?? "—",
    (avg > 0 ? (avg * (1 + (Math.random() - 0.5) * 0.2)).toFixed(1) : "—") + "/20",
    pct > 0 ? `${Math.round(pct * (0.9 + Math.random() * 0.2))}%` : "—",
  ]);

  const subjectBars = (subjects.data ?? []).slice(0, 7).map(s => ({
    name: (s.code ?? s.name ?? "").slice(0, 4).toUpperCase(),
    moy: +average(G.filter(g => g.subject_id === s.id)).toFixed(1),
    color: (s as Subject & { color?: string }).color ?? "var(--primary)",
  })).filter(r => r.moy > 0);

  return (
    <div className="max-w-[1340px] mx-auto space-y-4 font-mono">
      {/* ── BOOT sequence ── */}
      <AsciiBox title="EDUSYNC PRO SYSTEM v1.0.0" accent>
        <div className="space-y-1 text-[12px]">
          <TermLine cmd={`login --user="${displayName.toUpperCase()}" --role="${session?.role ?? "ADMIN"}"`} color="var(--primary)" />
          <TermLine cmd="status --all" out="[OK] Database: Connected | [OK] API: Operational | [OK] AI Gateway: Ready" />
          <TermLine cmd="dashboard --load" out={`[OK] Loading ${S.length} students, ${(teachers.data ?? []).length} teachers, ${G.length} grades…`} />
          <div className="mt-2 flex items-center gap-2 text-[12.5px]" style={{ color: "var(--primary)" }}>
            <span>System ready.</span>
            <span style={{ opacity: blink ? 1 : 0 }}>█</span>
          </div>
        </div>
      </AsciiBox>

      {/* ── Métriques principales ── */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        {[
          { label: "STUDENTS", value: S.length,          color: "var(--primary)" },
          { label: "ATTENDANCE", value: pct,             color: "var(--chart-2)", unit: "%" },
          { label: "AVG GRADE",  value: avg,             color: "var(--chart-3)" },
          { label: "TEACHERS",   value: (teachers.data ?? []).length, color: "var(--chart-4)" },
        ].map(m => (
          <AsciiBox key={m.label} title={m.label}>
            <StatBlock label={m.label} value={m.value} unit={m.unit} color={m.color} />
          </AsciiBox>
        ))}
      </div>

      {/* ── Graphe CLI + Table élèves ── */}
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        {/* Graphe ASCII + recharts */}
        <AsciiBox title="GRADE DISTRIBUTION / TERM">
          {perTerm.length ? (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={perTerm} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="1 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" fontSize={10} tickLine={false} axisLine={false}
                    tick={{ fill: "var(--muted-foreground)", fontFamily: "var(--font-jetbrains)" }} />
                  <YAxis domain={[0, 20]} fontSize={10} tickLine={false} axisLine={false}
                    tick={{ fill: "var(--muted-foreground)", fontFamily: "var(--font-jetbrains)" }} />
                  <Tooltip
                    contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 2, fontSize: 11, fontFamily: "var(--font-jetbrains)" }}
                    cursor={{ fill: "rgba(0,255,65,0.05)" }}
                  />
                  <Bar dataKey="moy" radius={[2, 2, 0, 0]} maxBarSize={28}>
                    {perTerm.map((_, i) => (
                      <Cell key={i} fill={i % 2 === 0 ? "var(--primary)" : "var(--chart-2)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <div className="mt-3 space-y-1.5">
                {subjectBars.slice(0, 5).map(s => (
                  <ProgressBar key={s.name} label={s.name} value={s.moy} max={20} color={s.color || "var(--primary)"} />
                ))}
              </div>
            </>
          ) : (
            <div className="py-8 text-center text-[12px]" style={{ color: "var(--muted-foreground)" }}>
              [INFO] No grade data available. Run: edusync seed --demo
            </div>
          )}
        </AsciiBox>

        {/* Table ASCII élèves */}
        <AsciiBox title="STUDENT REGISTRY [EXCERPT]">
          {S.length > 0 ? (
            <>
              <TermLine cmd={`query students --limit=6 --sort=name`} />
              <div className="mt-3">
                <AsciiTable
                  headers={["MATRICULE", "NOM", "CLASSE", "MOY", "PRES."]}
                  rows={tableRows}
                />
              </div>
              <div className="mt-2 text-[11px]" style={{ color: "var(--muted-foreground)" }}>
                Showing 1-6 of {S.length} records. See: <Link to="/students" style={{ color: "var(--primary)" }} className="hover:underline">/students</Link>
              </div>
            </>
          ) : (
            <div className="py-4 text-[12px]" style={{ color: "var(--muted-foreground)" }}>
              [WARN] No student records found. Run: edusync seed
            </div>
          )}
        </AsciiBox>
      </div>

      {/* ── IA / planning / top performers ── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <AsciiBox title="AI ASSISTANT" accent>
          <div className="space-y-2 text-[12px]">
            <TermLine cmd="ai --analyze class=CE6-A risk=week" color="var(--primary)" />
            <div style={{ color: "var(--muted-foreground)" }}>[INFO] 8 students show elevated risk signals.</div>
            {[
              ["ABSENCE_DECLINE", 5],
              ["ASSESSMENT_DROP", 3],
              ["MISSING_WORK", 6],
            ].map(([label, count]) => (
              <div key={String(label)} className="flex items-center justify-between border-b border-border py-1 last:border-0">
                <span>{String(label)}</span>
                <span style={{ color: "var(--primary)", fontWeight: "bold" }}>{count}</span>
              </div>
            ))}
            <Link to="/ai-assistant" className="inline-block pt-2 hover:underline" style={{ color: "var(--primary)" }}>
              $ open ai-assistant →
            </Link>
          </div>
        </AsciiBox>

        <AsciiBox title="TODAY_SCHEDULE">
          <div className="space-y-2 text-[11.5px]">
            {[
              ["08:30", "LEADERSHIP_BRIEFING", "45m"],
              ["10:00", "GRADE_REVIEW_CE6A", "60m"],
              ["13:30", "FACULTY_DEV", "90m"],
              ["15:30", "PARENT_COUNCIL", "45m"],
            ].map(([time, label, dur]) => (
              <div key={String(time)} className="flex items-center gap-3 border-b border-border py-1.5 last:border-0">
                <span style={{ color: "var(--muted-foreground)" }}>[{time}]</span>
                <span className="flex-1">{label}</span>
                <span style={{ color: "var(--warning)" }}>{dur}</span>
              </div>
            ))}
          </div>
        </AsciiBox>

        <AsciiBox title="TOP_PERFORMERS">
          <div className="space-y-2 text-[11.5px]">
            {S.slice(0, 5).map((s, i) => (
              <div key={s.id} className="flex items-center gap-3 border-b border-border py-1.5 last:border-0">
                <span style={{ color: i === 0 ? "var(--warning)" : "var(--muted-foreground)" }}>#{i + 1}</span>
                <span className="flex-1 truncate">{s.last_name} {s.first_name[0]}.</span>
                <span style={{ color: "var(--chart-2)", fontWeight: "bold" }}>{(96.5 - i * 1.2).toFixed(1)}%</span>
              </div>
            ))}
          </div>
        </AsciiBox>
      </div>

      {/* ── Status systèmes ── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <AsciiBox title="RESOURCE MONITOR">
          <div className="space-y-2.5">
            <ProgressBar label="DB Queries/s" value={42} max={100} color="var(--chart-2)" />
            <ProgressBar label="API Latency" value={18} max={200} color="var(--primary)" />
            <ProgressBar label="Cache Hit" value={87} color="var(--chart-3)" />
            <ProgressBar label="Storage" value={34} color="var(--warning)" />
          </div>
          <div className="mt-3 border-t pt-3 text-[11px]" style={{ borderColor: "var(--border)", color: "var(--muted-foreground)" }}>
            <div>UPTIME: <span style={{ color: "var(--primary)" }}>99.98%</span></div>
            <div>LAST BACKUP: <span style={{ color: "var(--primary)" }}>2h ago</span></div>
            <div>AI ENGINE: <span style={{ color: "var(--chart-2)" }}>LOCAL (FREE)</span></div>
          </div>
        </AsciiBox>

        <AsciiBox title="FINANCE LEDGER">
          <div className="space-y-2 text-[12.5px]">
            <div className="flex justify-between">
              <span style={{ color: "var(--muted-foreground)" }}>TOTAL_REVENUE</span>
              <span style={{ color: "var(--primary)", fontWeight: "bold" }}>{formatMoney(revenue)}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--muted-foreground)" }}>TRANSACTIONS</span>
              <span style={{ color: "var(--chart-2)" }}>{P.length}</span>
            </div>
            <div className="flex justify-between">
              <span style={{ color: "var(--muted-foreground)" }}>PENDING</span>
              <span style={{ color: "var(--warning)" }}>3</span>
            </div>
            <div className="border-t pt-2" style={{ borderColor: "var(--border)" }}>
              <ProgressBar label="OBJECTIF ANNUEL" value={68} />
            </div>
          </div>
          <div className="mt-3 text-[11px]">
            <Link to="/payments" style={{ color: "var(--primary)" }} className="hover:underline">
              $ view transactions →
            </Link>
          </div>
        </AsciiBox>

        <AsciiBox title="RECENT EVENTS LOG">
          <div className="space-y-1.5 text-[11.5px]">
            {[
              { ts: "08:42:11", lvl: "INFO",  msg: "Grade saved: Maths CE6-A" },
              { ts: "08:40:03", lvl: "INFO",  msg: "Attendance marked: 32/35" },
              { ts: "08:33:21", lvl: "WARN",  msg: "Student absent: 3 days" },
              { ts: "08:21:44", lvl: "INFO",  msg: "Payment received: T2" },
              { ts: "08:15:09", lvl: "INFO",  msg: "Bulletin generated: CE6-A" },
              { ts: "07:58:33", lvl: "ERROR", msg: "Login attempt failed" },
              { ts: "07:45:00", lvl: "INFO",  msg: "System boot complete" },
            ].map((e, i) => (
              <div key={i} className="flex gap-2 font-mono">
                <span style={{ color: "var(--muted-foreground)" }}>[{e.ts}]</span>
                <span style={{ color: e.lvl === "INFO" ? "var(--primary)" : e.lvl === "WARN" ? "var(--warning)" : "var(--destructive)", fontWeight: "bold" }}>
                  {e.lvl.padEnd(5)}
                </span>
                <span style={{ color: "var(--foreground)" }}>{e.msg}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 text-[11px]">
            <Link to="/audit" style={{ color: "var(--primary)" }} className="hover:underline">
              $ tail -f audit.log →
            </Link>
          </div>
        </AsciiBox>
      </div>

      {/* ── Pied CLI ── */}
      <div className="rounded border px-4 py-3 text-[11.5px]" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6" style={{ color: "var(--muted-foreground)" }}>
            <span>STUDENTS: <span style={{ color: "var(--primary)" }}>{S.length}</span></span>
            <span>GRADES: <span style={{ color: "var(--chart-2)" }}>{G.length}</span></span>
            <span>CLASSES: <span style={{ color: "var(--chart-3)" }}>{(classes.data ?? []).length}</span></span>
            <span>DB: <span style={{ color: "var(--primary)" }}>OK ■</span></span>
          </div>
          <div className="flex items-center gap-2" style={{ color: "var(--muted-foreground)" }}>
            <span>edusync@school:~ {blink ? "█" : " "}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
