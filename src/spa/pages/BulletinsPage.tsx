import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileStack, FileText, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Pill, SectionCard } from "../components/ui-kit";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { buildBulletinLines, downloadCsv, rankStudents, toCsv, weightedAverage } from "../lib/grades";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import {
  TERMS,
  TERM_KEYS,
  fullName,
  mention,
  type Attendance,
  type Establishment,
  type Grade,
  type SchoolClass,
  type Student,
  type Subject,
} from "../lib/types";

type BulletinTemplate = {
  id: string;
  kind: string;
  name: string;
  description?: string | null;
  version?: number | null;
  is_default?: boolean | null;
  school_id?: string | null;
};

type GeneratedBulletin = {
  html: string;
  title: string;
  templateId: string;
  studentId: string;
  term: string;
  meta?: {
    etablissement?: string;
    eleve?: string;
    classe?: string;
    annee?: string;
    periode?: string | null;
    moyenne?: number | null;
    rang?: number | null;
    effectif?: number | null;
    absences?: number | null;
    retards?: number | null;
  };
};

export default function BulletinsPage() {
  const { session } = useAuth();
  const { yearName, isLoading: yearLoading } = useActiveSchoolYear();
  const students = useRows<Student>("students");
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const subjects = useRows<Subject>("subjects", { order: "name", ascending: true });
  const grades = useRows<Grade>("grades");
  const attendance = useRows<Attendance>("attendance");
  const establishments = useRows<Establishment>("establishments");

  const [classId, setClassId] = useState("all");
  const [term, setTerm] = useState("T1");
  const [studentId, setStudentId] = useState("");
  const [templates, setTemplates] = useState<BulletinTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string>("standard");
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<GeneratedBulletin | null>(null);
  const [genError, setGenError] = useState("");
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const activeSchool = (establishments.data ?? []).find((e) => e.id === session?.schoolId) ?? (establishments.data ?? [])[0];
  const displaySchoolName = activeSchool?.name || "EduGabon";
  const displaySchoolYear = yearName || activeSchool?.school_year || (yearLoading ? "Chargement…" : "Année non définie");

  useEffect(() => {
    let alive = true;
    async function loadMeta() {
      try {
        const tplRes = await apiFetch("/api/document-templates?kind=BULLETIN");
        if (!alive) return;
        if (tplRes.ok) {
          const data = (await tplRes.json()) as { rows?: BulletinTemplate[] };
          const list = Array.isArray(data.rows) ? data.rows : [];
          setTemplates(list);
          const def = list.find((t) => t.is_default);
          if (def) setTemplateId(def.id);
        }
      } catch {
        /* silencieux — repli sur le modèle intégré standard */
      }
    }
    void loadMeta();
    return () => {
      alive = false;
    };
  }, []);

  const classStudents = useMemo(
    () =>
      (students.data ?? [])
        .filter((s) => classId === "all" || s.class_id === classId)
        .sort((a, b) => a.last_name.localeCompare(b.last_name)),
    [students.data, classId],
  );
  const student = classStudents.find((s) => s.id === studentId) ?? classStudents[0] ?? null;
  const schoolClass = (classes.data ?? []).find((c) => c.id === student?.class_id) ?? null;
  const lines = useMemo(
    () => (student ? buildBulletinLines(grades.data ?? [], subjects.data ?? [], student.id, term) : []),
    [student, subjects.data, grades.data, term],
  );
  const generale = weightedAverage(lines);
  const rank = useMemo(() => {
    if (!student) return { position: 0, total: 0 };
    const peers = (students.data ?? []).filter((s) => s.class_id === student.class_id);
    const scored = rankStudents(peers, grades.data ?? [], subjects.data ?? [], term);
    return { position: scored.find((r) => r.student.id === student.id)?.rank ?? 0, total: scored.length };
  }, [student, students.data, grades.data, subjects.data, term]);

  const assiduite = useMemo(() => {
    if (!student) return { absences: 0, retards: 0 };
    const own = (attendance.data ?? []).filter((a) => a.student_id === student.id);
    return {
      absences: own.filter((a) => String(a.status ?? "").toLowerCase() === "absent").length,
      retards: own.filter((a) => String(a.status ?? "").toLowerCase() === "retard").length,
    };
  }, [student, attendance.data]);

  async function generateFromTemplate(selectedTemplateId: string, selectedStudentId: string, selectedTerm: string) {
    if (!selectedTemplateId || selectedTemplateId === "standard" || !selectedStudentId) return;
    setGenerating(true);
    setGenError("");
    try {
      const res = await apiFetch("/api/documents/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_id: selectedTemplateId,
          student_id: selectedStudentId,
          class_id: schoolClass?.id,
          term: selectedTerm,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        html?: string;
        title?: string;
        meta?: GeneratedBulletin["meta"];
      };
      if (!res.ok || !data.html) {
        const msg = data.error || "Impossible de générer le bulletin avec ce modèle.";
        setGenError(msg);
        setGenerated(null);
        toast.error("Génération échouée", { description: msg });
        return;
      }
      setGenerated({
        html: data.html,
        title: data.title || "Bulletin",
        templateId: selectedTemplateId,
        studentId: selectedStudentId,
        term: selectedTerm,
        meta: data.meta,
      });
    } catch {
      const msg = "Erreur réseau lors de la génération du bulletin.";
      setGenError(msg);
      setGenerated(null);
      toast.error("Erreur", { description: msg });
    } finally {
      setGenerating(false);
    }
  }

  useEffect(() => {
    if (templateId !== "standard" && student?.id) {
      void generateFromTemplate(templateId, student.id, term);
    } else {
      setGenerated(null);
      setGenError("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, student?.id, term]);

  function printCurrent() {
    if (templateId !== "standard" && generated?.html) {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
      const popup = window.open("", "_blank");
      if (popup) {
        popup.document.open();
        popup.document.write(generated.html);
        popup.document.close();
        popup.focus();
        popup.print();
      }
      return;
    }
    window.print();
  }

  function downloadTemplateHtml() {
    if (!generated?.html || !student) return;
    const blob = new Blob([generated.html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bulletin-${term}-${student.last_name}-${student.first_name}.html`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    if (!student) return;
    const content = toCsv(
      ["Établissement", "Année", "Élève", "Classe", "Période", "Matière", "Notes", "Moyenne", "Coef.", "Points", "Appréciation"],
      [
        ...lines.map((l): (string | number)[] => [
          displaySchoolName,
          displaySchoolYear,
          fullName(student),
          schoolClass?.name ?? "",
          TERMS[term] ?? term,
          l.subject.name,
          l.count,
          l.moyenne.toFixed(2),
          l.coefficient,
          l.points.toFixed(2),
          l.appreciation || mention(l.moyenne),
        ]),
        [
          displaySchoolName,
          displaySchoolYear,
          fullName(student),
          schoolClass?.name ?? "",
          TERMS[term] ?? term,
          "MOYENNE GÉNÉRALE",
          lines.reduce((s, l) => s + l.count, 0),
          generale.toFixed(2),
          "",
          "",
          mention(generale),
        ],
      ],
    );
    downloadCsv(`bulletin-${term}-${student.last_name}-${student.first_name}.csv`, content);
  }

  const activeTemplate = templates.find((t) => t.id === templateId);

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        title="Bulletins"
        subtitle="Génération des bulletins par période (standard ou modèles personnalisés de l'établissement)."
        action={
          student && (lines.length > 0 || generated) ? (
            <div className="flex flex-wrap gap-2 print:hidden">
              {lines.length > 0 && (
                <Button variant="outline" onClick={exportCsv}>
                  <Download className="mr-2 size-4" /> CSV
                </Button>
              )}
              {templateId !== "standard" && generated?.html && (
                <Button variant="outline" onClick={downloadTemplateHtml}>
                  <FileStack className="mr-2 size-4" /> Télécharger HTML
                </Button>
              )}
              <Button onClick={printCurrent}>
                <Printer className="mr-2 size-4" /> Imprimer
              </Button>
            </div>
          ) : undefined
        }
      />

      <div className="mb-6 flex flex-wrap gap-3 print:hidden">
        <Select value={classId} onValueChange={(v) => { setClassId(v); setStudentId(""); }}>
          <SelectTrigger className="w-52"><SelectValue placeholder="Classe" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les classes</SelectItem>
            {(classes.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={student?.id ?? ""} onValueChange={setStudentId}>
          <SelectTrigger className="w-60"><SelectValue placeholder="Choisir un élève" /></SelectTrigger>
          <SelectContent>{classStudents.map((s) => <SelectItem key={s.id} value={s.id}>{fullName(s)}</SelectItem>)}</SelectContent>
        </Select>

        <Select value={term} onValueChange={setTerm}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>{TERM_KEYS.map((t) => <SelectItem key={t} value={t}>{TERMS[t]}</SelectItem>)}</SelectContent>
        </Select>

        <Select value={templateId} onValueChange={setTemplateId}>
          <SelectTrigger className="w-64"><SelectValue placeholder="Modèle de bulletin" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="standard">Modèle intégré EduGabon</SelectItem>
            {templates.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}{t.is_default ? " (par défaut)" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!student ? (
        <SectionCard title="Bulletin" icon={FileText}>
          <p className="py-12 text-center text-sm text-muted-foreground">Aucun élève disponible pour ce filtre.</p>
        </SectionCard>
      ) : templateId !== "standard" ? (
        <SectionCard
          title={activeTemplate ? `Modèle personnalisé : ${activeTemplate.name}` : "Bulletin personnalisé"}
          description={
            activeTemplate?.description ||
            `Rendu serveur sécurisé avec données réelles — ${displaySchoolName} (${displaySchoolYear})`
          }
          icon={FileStack}
        >
          {generating ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Génération du bulletin…
            </div>
          ) : genError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
              {genError}
            </div>
          ) : generated?.html ? (
            <div className="space-y-3">
              {generated.meta && (
                <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <Pill tone="info">{generated.meta.etablissement || displaySchoolName}</Pill>
                  <Pill tone="muted">{generated.meta.annee || displaySchoolYear}</Pill>
                  {generated.meta.moyenne != null && <Pill tone="success">Moyenne : {generated.meta.moyenne.toFixed(2)}/20</Pill>}
                  {generated.meta.rang != null && generated.meta.rang > 0 && (
                    <Pill tone="info">
                      Rang : {generated.meta.rang === 1 ? "1er" : `${generated.meta.rang}e`} / {generated.meta.effectif ?? "—"}
                    </Pill>
                  )}
                  <Pill tone="muted">{generated.meta.absences ?? 0} abs. · {generated.meta.retards ?? 0} ret.</Pill>
                </div>
              )}
              <iframe
                ref={iframeRef}
                title="Aperçu du bulletin personnalisé"
                srcDoc={generated.html}
                sandbox="allow-modals allow-same-origin"
                className="h-[780px] w-full rounded-xl border border-border bg-white"
              />
            </div>
          ) : null}
        </SectionCard>
      ) : (
        <section className="surface-card p-8">
          <header className="flex flex-wrap items-start justify-between gap-6 border-b border-border pb-6">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary">{displaySchoolName}</p>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight">Bulletin de notes — {TERMS[term]}</h2>
              <p className="text-sm text-muted-foreground">Année scolaire {displaySchoolYear}</p>
            </div>
            <div className="text-right text-sm">
              <p className="text-lg font-bold">{fullName(student)}</p>
              <p className="text-muted-foreground">
                Classe : {schoolClass?.name ?? "—"}
                {schoolClass?.level ? ` (${schoolClass.level})` : ""}
              </p>
              <p className="text-muted-foreground">Matricule : {student.matricule ?? "—"}</p>
            </div>
          </header>

          {lines.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Aucune note enregistrée pour cette période.</p>
          ) : (
            <>
              <div className="mt-6 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Matière</TableHead>
                      <TableHead className="text-center">Notes</TableHead>
                      <TableHead className="text-center">Moyenne</TableHead>
                      <TableHead className="text-center">Coef.</TableHead>
                      <TableHead className="text-center">Points</TableHead>
                      <TableHead>Appréciation</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((l) => (
                      <TableRow key={l.subject.id}>
                        <TableCell className="font-semibold">{l.subject.name}</TableCell>
                        <TableCell className="text-center">{l.count}</TableCell>
                        <TableCell className="text-center font-bold">{l.moyenne.toFixed(2)}</TableCell>
                        <TableCell className="text-center">{l.subject.coefficient}</TableCell>
                        <TableCell className="text-center">{(l.moyenne * Number(l.subject.coefficient || 1)).toFixed(2)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{l.appreciation || mention(l.moyenne)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="mt-8 grid gap-4 sm:grid-cols-4">
                <div className="rounded-xl bg-muted p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Moyenne générale</p>
                  <p className="mt-1 text-3xl font-extrabold">{generale.toFixed(2)}/20</p>
                </div>
                <div className="rounded-xl bg-muted p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Rang</p>
                  <p className="mt-1 text-3xl font-extrabold">
                    {rank.position > 0 ? (rank.position === 1 ? "1er" : `${rank.position}e`) : "—"}
                    <span className="text-base font-semibold text-muted-foreground">{rank.total ? ` / ${rank.total}` : ""}</span>
                  </p>
                </div>
                <div className="rounded-xl bg-muted p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Mention</p>
                  <p className="mt-2">
                    <Pill tone={generale >= 12 ? "success" : generale >= 10 ? "info" : "danger"}>{mention(generale)}</Pill>
                  </p>
                </div>
                <div className="rounded-xl bg-muted p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Assiduité</p>
                  <p className="mt-1 text-xl font-extrabold">
                    {assiduite.absences} abs. · {assiduite.retards} ret.
                  </p>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
