import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ScanLine, Wand2, Upload, Loader2, ImageIcon, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { LoadingRows, PageHeader, Pill, SectionCard } from "../components/ui-kit";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui";
import { useAuth } from "../lib/auth";
import { useBulkInsert, useRows } from "../lib/data";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import { GRADE_TYPES, TERMS, TERM_KEYS, fullName, type SchoolClass, type Student, type Subject } from "../lib/types";
import { apiFetch } from "../lib/api";

type SourceMode = "none" | "ocr" | "simulation" | "manual";
type OcrCheckState = "checking" | "available" | "unavailable" | "error";

export default function OcrGradesPage() {
  const { session, can } = useAuth();
  const canCreateGrades = can("grades.create");
  const isDemoEnv = session?.environment === "demo";
  const { yearName, isLoading: yearLoading, isError: yearError, refetch: refetchYear } = useActiveSchoolYear();

  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const subjects = useRows<Subject>("subjects", { order: "name", ascending: true });
  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const bulk = useBulkInsert("grades");

  const today = new Date().toISOString().slice(0, 10);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [type, setType] = useState("controle");
  const [term, setTerm] = useState("T1");
  const [date, setDate] = useState(today);
  const [values, setValues] = useState<Record<string, string>>({});
  const [sourceMode, setSourceMode] = useState<SourceMode>("none");
  const [preview, setPreview] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [ocrState, setOcrState] = useState<OcrCheckState>("checking");
  const [ocrStateMsg, setOcrStateMsg] = useState("");
  const [confirmSimOpen, setConfirmSimOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const activeClass = classId || (classes.data ?? [])[0]?.id || "";
  const classStudents = useMemo(() => (students.data ?? []).filter((s) => s.class_id === activeClass), [students.data, activeClass]);
  const filledCount = Object.values(values).filter((v) => v !== undefined && v !== "").length;

  const isLoading = classes.isLoading || subjects.isLoading || students.isLoading;
  const isError = classes.isError || subjects.isError || students.isError;
  const loadErrorMsg = [classes.error, subjects.error, students.error].find((e) => e instanceof Error)?.message;

  function retryLoad() {
    void classes.refetch();
    void subjects.refetch();
    void students.refetch();
    void refetchYear();
  }

  useEffect(() => {
    let active = true;
    apiFetch("/api/ocr")
      .then(async (r) => {
        if (!active) return;
        const body = (await r.json().catch(() => ({}))) as { available?: boolean; error?: string };
        if (!r.ok) {
          setOcrState("error");
          setOcrStateMsg(body.error ?? `Erreur HTTP ${r.status}`);
          return;
        }
        setOcrState(body.available ? "available" : "unavailable");
        setOcrStateMsg("");
      })
      .catch((err) => {
        if (!active) return;
        setOcrState("error");
        setOcrStateMsg(err instanceof Error ? err.message : "Erreur réseau");
      });
    return () => {
      active = false;
    };
  }, []);

  function onFile(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Veuillez sélectionner une image.");
    if (file.size > 4_000_000) return toast.error("Image trop volumineuse (max 4 Mo).");
    const reader = new FileReader();
    reader.onload = () => {
      setPreview(reader.result as string);
      setValues({});
      setSourceMode("none");
      toast.success("Image chargée", { description: "Cliquez sur « Scanner par IA » pour extraire les notes." });
    };
    reader.readAsDataURL(file);
  }

  async function scanWithAi() {
    if (!preview) return toast.error("Chargez d'abord une image de relevé de notes.");
    if (!activeClass) return toast.error("Choisissez une classe.");
    if (ocrState !== "available") return toast.error("Le service OCR IA n'est pas disponible actuellement.");
    setScanning(true);
    try {
      const res = await apiFetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ classId: activeClass, image: preview }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        grades?: { studentId: string; value: number }[];
        error?: string;
        count?: number;
      };
      if (!res.ok) throw new Error(data.error ?? `Échec du scan (HTTP ${res.status})`);
      const next: Record<string, string> = {};
      for (const g of data.grades ?? []) next[g.studentId] = String(g.value);
      setValues(next);
      setSourceMode(Object.keys(next).length > 0 ? "ocr" : "none");
      toast.success(`${data.count ?? 0} note(s) extraite(s) par OCR IA`, {
        description: "Vérifiez attentivement chaque valeur avant d'importer.",
      });
    } catch (e) {
      toast.error("Scan IA échoué", { description: (e as Error).message });
    } finally {
      setScanning(false);
    }
  }

  function simulate() {
    if (!isDemoEnv) return;
    if (!classStudents.length) return toast.error("Aucun élève dans cette classe.");
    const next: Record<string, string> = {};
    classStudents.forEach((s) => {
      const v = Math.max(4, Math.min(19.5, Math.round((8 + Math.random() * 10) * 4) / 4));
      next[s.id] = String(v);
    });
    setValues(next);
    setSourceMode("simulation");
    toast.warning("Simulation DEMO générée (notes fictives)", {
      description: `${classStudents.length} notes aléatoires créées pour démonstration — elles ne proviennent PAS d'une copie scannée.`,
    });
  }

  function buildImportRows(): Record<string, unknown>[] | null {
    if (!canCreateGrades) {
      toast.error("Vous n'avez pas la permission d'importer des notes.");
      return null;
    }
    if (!yearName) {
      toast.error("Année scolaire active introuvable", {
        description: "Activez une année scolaire pour cet établissement avant d'importer des notes.",
      });
      return null;
    }
    if (!subjectId) {
      toast.error("Choisissez une matière");
      return null;
    }
    const rows: Record<string, unknown>[] = [];
    for (const s of classStudents) {
      const raw = values[s.id];
      if (raw === undefined || raw === "") continue;
      const value = Number(raw);
      if (Number.isNaN(value) || value < 0 || value > 20) {
        toast.error(`Note invalide pour ${fullName(s)}`, { description: "La note doit être comprise entre 0 et 20." });
        return null;
      }
      rows.push({
        student_id: s.id,
        subject_id: subjectId,
        class_id: activeClass || null,
        type,
        value,
        max_value: 20,
        term,
        school_year: yearName,
        date,
        appreciation: value >= 16 ? "Excellent" : value >= 12 ? "Bien" : value >= 10 ? "Passable" : "Insuffisant",
      });
    }
    if (!rows.length) {
      toast.error("Aucune note à enregistrer");
      return null;
    }
    return rows;
  }

  async function executeImport() {
    const rows = buildImportRows();
    if (!rows) return;
    try {
      await bulk.mutateAsync(rows);
      toast.success(
        sourceMode === "simulation"
          ? `${rows.length} note(s) de démonstration importée(s) (${yearName})`
          : `${rows.length} note(s) importée(s) (${yearName})`,
      );
      setValues({});
      setSourceMode("none");
      setConfirmSimOpen(false);
    } catch {
      // L'erreur détaillée est déjà affichée par onError de useBulkInsert.
      setConfirmSimOpen(false);
    }
  }

  function handleImportClick() {
    const rows = buildImportRows();
    if (!rows) return;
    if (sourceMode === "simulation") {
      setConfirmSimOpen(true);
      return;
    }
    void executeImport();
  }

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        title="Scan de copies (OCR)"
        subtitle={
          yearName
            ? `Importez une photo de relevé de notes — Année scolaire active : ${yearName}`
            : "Importez une photo de relevé de notes — aucune année scolaire active détectée."
        }
        action={
          <div className="flex flex-wrap gap-2">
            {isDemoEnv && canCreateGrades && (
              <Button variant="outline" onClick={simulate} disabled={isLoading || !classStudents.length}>
                <Wand2 className="mr-2 size-4" /> Simuler (démo)
              </Button>
            )}
            {canCreateGrades && (
              <Button onClick={handleImportClick} disabled={bulk.isPending || !yearName || filledCount === 0}>
                Importer les notes
              </Button>
            )}
          </div>
        }
      />

      {!yearLoading && (yearError || !yearName) && (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">
              {yearError ? "Erreur de chargement de l&apos;année scolaire active" : "Aucune année scolaire active"}
            </p>
            <p className="mt-0.5 text-xs text-foreground">
              L&apos;importation de notes est bloquée tant qu&apos;une année scolaire active n&apos;est pas configurée pour votre établissement.
            </p>
          </div>
        </div>
      )}

      {sourceMode === "simulation" && (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-warning/60 bg-warning/15 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="font-semibold text-foreground">SIMULATION DE DÉMONSTRATION — Notes fictives</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Les valeurs affichées ci-dessous ont été générées aléatoirement pour tester le flux d&apos;importation.
              Elles ne proviennent d&apos;aucune copie scannée ni d&apos;aucune reconnaissance OCR.
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <LoadingRows />
      ) : isError ? (
        <div className="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center">
          <AlertTriangle className="size-8 text-destructive" />
          <p className="font-semibold text-destructive">Impossible de charger les données de la classe</p>
          <p className="max-w-md text-sm text-muted-foreground">{loadErrorMsg ?? "Erreur réseau ou serveur."}</p>
          <Button variant="outline" size="sm" onClick={retryLoad}>
            <RefreshCw className="mr-1.5 size-3.5" /> Réessayer
          </Button>
        </div>
      ) : (
      <>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Select value={activeClass} onValueChange={(v) => { setClassId(v); setValues({}); setSourceMode("none"); }}>
          <SelectTrigger><SelectValue placeholder="Classe" /></SelectTrigger>
          <SelectContent>{(classes.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={subjectId} onValueChange={setSubjectId}>
          <SelectTrigger><SelectValue placeholder="Matière" /></SelectTrigger>
          <SelectContent>{(subjects.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(GRADE_TYPES).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={term} onValueChange={setTerm}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{TERM_KEYS.map((t) => <SelectItem key={t} value={t}>{TERMS[t]}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <SectionCard title="Image du relevé" description="Photo d'une feuille de notes (JPG/PNG, max 4 Mo)" icon={Upload}>
          <div
            className="flex min-h-[200px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border p-6 text-center transition hover:border-primary hover:bg-accent/50"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
          >
            {preview ? (
              <div className="w-full">
                <img src={preview} alt="Aperçu" className="mx-auto max-h-[240px] rounded-lg border border-border object-contain" />
                <p className="mt-2 text-xs text-muted-foreground">Cliquer pour remplacer l&apos;image</p>
              </div>
            ) : (
              <>
                <ImageIcon className="size-10 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">Glissez une image ici ou cliquez pour parcourir</p>
                <p className="mt-1 text-xs text-muted-foreground">L&apos;OCR IA lit les noms et notes lorsque le fournisseur est configuré</p>
              </>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={scanWithAi} disabled={!preview || scanning || ocrState !== "available"}>
              {scanning ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Sparkles className="mr-2 size-4" />}
              {scanning ? "Scan en cours…" : "Scanner par IA"}
            </Button>
            {ocrState === "checking" && (
              <Pill tone="muted"><Loader2 className="mr-1 size-3 animate-spin" /> Vérification du service OCR…</Pill>
            )}
            {ocrState === "available" && (
              <Pill tone="success"><Sparkles className="mr-1 size-3" /> OCR IA disponible</Pill>
            )}
            {ocrState === "unavailable" && (
              <Pill tone="muted"><ScanLine className="mr-1 size-3" /> OCR IA non configuré sur le serveur</Pill>
            )}
            {ocrState === "error" && (
              <Pill tone="danger"><AlertTriangle className="mr-1 size-3" /> Service OCR invérifiable ({ocrStateMsg})</Pill>
            )}
          </div>
        </SectionCard>

        <SectionCard title="État des valeurs pré-remplies" description={`${filledCount} note(s) renseignée(s) sur ${classStudents.length} élève(s)`}>
          <div className="flex h-full min-h-[200px] items-center justify-center text-center text-sm text-muted-foreground">
            {filledCount > 0 && sourceMode === "simulation" ? (
              <div className="space-y-2">
                <Pill tone="warning">SIMULATION DEMO — NOTES FICTIVES</Pill>
                <p className="font-bold text-foreground">{filledCount} note(s) simulée(s) (non reconnues)</p>
                <p className="text-xs">Une confirmation explicite vous sera demandée avant tout enregistrement.</p>
              </div>
            ) : filledCount > 0 && sourceMode === "ocr" ? (
              <div className="space-y-2">
                <Pill tone="success">OCR IA — À vérifier</Pill>
                <p className="font-bold text-foreground">{filledCount} note(s) extraite(s) par OCR IA</p>
                <p className="text-xs">Contrôlez chaque note dans le tableau avant de cliquer sur « Importer les notes ».</p>
              </div>
            ) : filledCount > 0 ? (
              <div>
                <p className="font-bold text-foreground">{filledCount} note(s) saisie(s) manuellement</p>
                <p className="mt-1 text-xs">Vérifiez le tableau puis cliquez sur « Importer les notes ».</p>
              </div>
            ) : (
              <div>
                <ScanLine className="mx-auto size-10 text-muted-foreground" />
                <p className="mt-3">
                  {isDemoEnv
                    ? "Chargez une image pour un scan IA, saisissez manuellement, ou utilisez la simulation de démonstration."
                    : "Chargez une image pour lancer l'OCR IA ou saisissez les notes manuellement."}
                </p>
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Saisie / vérification des notes" description="Modifiez les valeurs avant import (sur 20)">
        {classStudents.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Aucun élève dans cette classe.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Élève</TableHead>
                  <TableHead className="w-40">Note /20</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {classStudents.map((s) => {
                  const filled = values[s.id] !== undefined && values[s.id] !== "";
                  return (
                    <TableRow key={s.id} className={filled ? (sourceMode === "simulation" ? "bg-warning/10" : "bg-success/5") : ""}>
                      <TableCell className="font-semibold">{fullName(s)}</TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.25"
                          min={0}
                          max={20}
                          disabled={!canCreateGrades}
                          value={values[s.id] ?? ""}
                          onChange={(e) => {
                            setValues((prev) => ({ ...prev, [s.id]: e.target.value }));
                            if (sourceMode === "none") setSourceMode("manual");
                          }}
                          className="w-32"
                          placeholder="—"
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
      </>
      )}

      <AlertDialog open={confirmSimOpen} onOpenChange={setConfirmSimOpen}>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirmer l&apos;importation de notes simulées ?</AlertDialogTitle>
          <AlertDialogDescription>
            Ces {filledCount} note(s) ont été générées aléatoirement en mode DÉMONSTRATION (elles ne proviennent pas d&apos;un scan OCR réel).
            Voulez-vous vraiment les enregistrer dans la base de données pour l&apos;année scolaire {yearName ?? "—"} ?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction onClick={() => void executeImport()}>
            Importer ces notes de démo
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialog>
    </div>
  );
}
