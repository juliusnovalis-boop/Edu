import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { LoadingRows, PageHeader, Pill, SectionCard, StatCard } from "../components/ui-kit";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { apiFetch } from "../lib/api";
import { ATTENDANCE_STATUS, fullName, type Attendance, type SchoolClass, type Student } from "../lib/types";

const STATUSES: { value: keyof typeof ATTENDANCE_STATUS; tone: string }[] = [
  { value: "present", tone: "bg-success text-success-foreground" },
  { value: "absent", tone: "bg-destructive text-destructive-foreground" },
  { value: "retard", tone: "bg-warning text-warning-foreground" },
  { value: "excuse", tone: "bg-info text-info-foreground" },
];

async function extractErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body?.error) return body.error;
  } catch {
    // Corps non-JSON
  }
  return `Erreur HTTP ${res.status}`;
}

export default function AttendancePage() {
  const { can } = useAuth();
  const canManage = can("attendance.manage");
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const attendance = useRows<Attendance>("attendance", { order: "date" });
  const queryClient = useQueryClient();

  const today = new Date().toISOString().slice(0, 10);
  const [classId, setClassId] = useState("");
  const [date, setDate] = useState(today);
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveSummary, setSaveSummary] = useState<{
    savedCount: number;
    failures: { studentId: string; studentName: string; message: string }[];
  } | null>(null);

  const isLoading = classes.isLoading || students.isLoading || attendance.isLoading;
  const isError = classes.isError || students.isError || attendance.isError;
  const loadErrorMsg = [classes.error, students.error, attendance.error].find((e) => e instanceof Error)?.message;

  function retryLoad() {
    void classes.refetch();
    void students.refetch();
    void attendance.refetch();
  }

  const activeClass = classId || (classes.data ?? [])[0]?.id || "";
  const classStudents = useMemo(
    () => (students.data ?? []).filter((s) => s.class_id === activeClass),
    [students.data, activeClass],
  );

  const dayRecords = useMemo(
    () => (attendance.data ?? []).filter((a) => a.date === date && a.class_id === activeClass),
    [attendance.data, date, activeClass],
  );
  const existingByStudent = useMemo(() => {
    const m = new Map<string, Attendance>();
    dayRecords.forEach((r) => m.set(r.student_id, r));
    return m;
  }, [dayRecords]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { present: 0, absent: 0, retard: 0, excuse: 0 };
    classStudents.forEach((s) => {
      const st = statuses[s.id] ?? existingByStudent.get(s.id)?.status ?? "present";
      c[st] = (c[st] ?? 0) + 1;
    });
    return c;
  }, [classStudents, statuses, existingByStudent]);

  function statusOf(studentId: string) {
    return statuses[studentId] ?? existingByStudent.get(studentId)?.status ?? "present";
  }
  function setStatus(studentId: string, value: string) {
    if (!canManage) return;
    setStatuses((prev) => ({ ...prev, [studentId]: value }));
  }

  function handleClassChange(nextClass: string) {
    setClassId(nextClass);
    setStatuses({});
    setSaveSummary(null);
  }

  function handleDateChange(nextDate: string) {
    setDate(nextDate);
    setStatuses({});
    setSaveSummary(null);
  }

  async function save() {
    if (!canManage) return toast.error("Vous n'avez pas la permission d'enregistrer les présences.");
    if (!activeClass) return toast.error("Choisissez une classe");
    if (!date) return toast.error("Choisissez une date");
    if (!classStudents.length) return toast.error("Aucun élève à enregistrer dans cette classe.");

    // Envoi individuel vérifié par élève pour distinguer précisément les lignes
    // réellement enregistrées des lignes en échec et éviter tout doublon à la reprise.
    setSaving(true);
    setSaveSummary(null);
    const savedIds: string[] = [];
    const failures: { studentId: string; studentName: string; message: string }[] = [];

    try {
      const tasks = classStudents.map(async (s) => {
        const status = statusOf(s.id);
        const ex = existingByStudent.get(s.id);
        const payload = ex
          ? { status, reason: status === "present" ? null : "Pointage" }
          : { student_id: s.id, class_id: activeClass, date, status, reason: status === "present" ? null : "Pointage" };

        try {
          const res = await apiFetch(ex ? `/api/data/attendance/${ex.id}` : "/api/data/attendance", {
            method: ex ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            failures.push({
              studentId: s.id,
              studentName: fullName(s),
              message: await extractErrorMessage(res),
            });
            return;
          }
          savedIds.push(s.id);
        } catch (err) {
          failures.push({
            studentId: s.id,
            studentName: fullName(s),
            message: err instanceof Error ? err.message : "Erreur réseau",
          });
        }
      });

      await Promise.all(tasks);

      if (savedIds.length > 0) {
        // Retire uniquement les saisies réellement enregistrées ; préserve les lignes en échec.
        setStatuses((prev) => {
          const next = { ...prev };
          for (const id of savedIds) delete next[id];
          return next;
        });
        await queryClient.invalidateQueries({ queryKey: ["attendance"] });
      }

      if (failures.length === 0) {
        toast.success(`Présences enregistrées (${savedIds.length} élève(s))`);
      } else if (savedIds.length === 0) {
        setSaveSummary({ savedCount: 0, failures });
        const sample = failures[0]?.message ?? "Échec de l'enregistrement";
        toast.error(`Aucune présence enregistrée (${failures.length} échec(s))`, { description: sample });
      } else {
        setSaveSummary({ savedCount: savedIds.length, failures });
        toast.warning(`Enregistrement partiel : ${savedIds.length} enregistrée(s), ${failures.length} en échec`, {
          description: "Les saisies en échec sont conservées pour reprise.",
        });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        title="Présences"
        subtitle="Pointez la présence des élèves par classe et par jour."
        action={canManage ? (
          <Button onClick={save} disabled={saving || isLoading || isError || !classStudents.length}>
            {saving ? "Enregistrement…" : "Enregistrer le pointage"}
          </Button>
        ) : undefined}
      />

      <div className="mb-6 grid gap-5 sm:grid-cols-4">
        <StatCard label="Présents" value={counts.present} icon={CalendarCheck} tone="green" />
        <StatCard label="Absents" value={counts.absent} icon={CalendarCheck} tone="amber" />
        <StatCard label="Retards" value={counts.retard} icon={CalendarCheck} tone="blue" />
        <StatCard label="Excusés" value={counts.excuse} icon={CalendarCheck} tone="violet" />
      </div>

      <div className="mb-6 flex flex-wrap gap-3">
        <Select value={activeClass} onValueChange={handleClassChange}>
          <SelectTrigger className="w-56"><SelectValue placeholder="Classe" /></SelectTrigger>
          <SelectContent>{(classes.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="date" value={date} onChange={(e) => handleDateChange(e.target.value)} className="w-44" />
      </div>

      {saveSummary && saveSummary.failures.length > 0 && (
        <div className="mb-6 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-destructive">
                {saveSummary.savedCount > 0
                  ? `Enregistrement partiel : ${saveSummary.savedCount} ligne(s) enregistrée(s), ${saveSummary.failures.length} en échec.`
                  : `Échec de l'enregistrement : ${saveSummary.failures.length} ligne(s) non enregistrée(s).`}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Les saisies en échec sont conservées. Vérifiez les erreurs ci-dessous puis relancez « Enregistrer le pointage ».
              </p>
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-foreground">
                {saveSummary.failures.slice(0, 10).map((f) => (
                  <li key={f.studentId}>
                    <span className="font-medium">{f.studentName}</span> : {f.message}
                  </li>
                ))}
                {saveSummary.failures.length > 10 && (
                  <li className="text-muted-foreground">… et {saveSummary.failures.length - 10} autre(s) échec(s).</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      )}

      {isLoading ? (
        <LoadingRows />
      ) : isError ? (
        <div className="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center">
          <AlertTriangle className="size-8 text-destructive" />
          <p className="font-semibold text-destructive">Impossible de charger les présences</p>
          <p className="max-w-md text-sm text-muted-foreground">{loadErrorMsg ?? "Erreur réseau ou serveur."}</p>
          <Button variant="outline" size="sm" onClick={retryLoad}>
            <RefreshCw className="mr-1.5 size-3.5" /> Réessayer
          </Button>
        </div>
      ) : (
      <SectionCard title={`Pointage — ${date}`} description={`${classStudents.length} élève(s)`}>
        {classStudents.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Aucun élève dans cette classe.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Élève</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-center">Définir</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {classStudents.map((s) => {
                  const st = statusOf(s.id);
                  const isFailed = saveSummary?.failures.some((f) => f.studentId === s.id);
                  return (
                    <TableRow key={s.id} className={isFailed ? "bg-destructive/5" : undefined}>
                      <TableCell className="font-semibold">
                        {fullName(s)}
                        {isFailed && <span className="ml-2 text-xs font-normal text-destructive">(non enregistré)</span>}
                      </TableCell>
                      <TableCell><Pill tone={st === "present" ? "success" : st === "absent" ? "danger" : st === "retard" ? "warning" : "info"}>{ATTENDANCE_STATUS[st] ?? st}</Pill></TableCell>
                      <TableCell>
                        <div className="flex flex-wrap justify-center gap-1">
                          {STATUSES.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={!canManage || saving}
                              onClick={() => setStatus(s.id, opt.value)}
                              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${st === opt.value ? opt.tone : "bg-muted text-muted-foreground hover:bg-accent"}`}
                            >
                              {ATTENDANCE_STATUS[opt.value]}
                            </button>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
      )}
    </div>
  );
}
