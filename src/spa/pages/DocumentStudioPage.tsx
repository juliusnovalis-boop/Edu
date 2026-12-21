import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Award, Download, Eye, FileStack, FileText, Loader2, Receipt } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, SectionCard } from "../components/ui-kit";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "../components/ui";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { OFFICIAL_DOC_TYPES, buildOfficialDocumentPdf, type OfficialDocPayload, type OfficialDocType } from "../lib/pdf-documents";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import { fullName, type Establishment, type SchoolClass, type Student } from "../lib/types";

const DOC_ICON: Record<OfficialDocType, typeof FileText> = {
  certificat: Award,
  attestation: FileText,
  recu: Receipt,
};

export default function DocumentStudioPage() {
  const { session, can } = useAuth();
  const canSaveDoc = can("documents.manage");
  const { yearName, isLoading: yearLoading } = useActiveSchoolYear();
  const queryClient = useQueryClient();

  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const establishments = useRows<Establishment>("establishments");

  const [docType, setDocType] = useState<OfficialDocType>("certificat");
  const [studentId, setStudentId] = useState("");
  const [amount, setAmount] = useState("");
  const [customText, setCustomText] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const selectedStudent = useMemo(
    () => (students.data ?? []).find((s) => s.id === studentId) ?? null,
    [students.data, studentId],
  );
  const studentSchoolId = (selectedStudent as (Student & { school_id?: string | null }) | null)?.school_id ?? null;
  const activeSchool =
    (establishments.data ?? []).find((e) => studentSchoolId && e.id === studentSchoolId) ??
    (establishments.data ?? []).find((e) => session?.schoolId && e.id === session.schoolId) ??
    (establishments.data ?? [])[0];
  const resolvedSchoolYear = yearName || activeSchool?.school_year || "";

  const currentPayload = useMemo<OfficialDocPayload | null>(() => {
    if (!selectedStudent || !resolvedSchoolYear) return null;
    const cls = (classes.data ?? []).find((c) => c.id === selectedStudent.class_id);
    const meta = OFFICIAL_DOC_TYPES.find((d) => d.value === docType)!;
    const parsedAmount = amount.trim() ? Number(amount) : null;
    return {
      version: 1,
      docType,
      title: meta.label,
      studentName: fullName(selectedStudent),
      birthDate: selectedStudent.birth_date ?? null,
      matricule: selectedStudent.matricule ?? null,
      className: cls?.name ?? null,
      schoolName: activeSchool?.name || "EduGabon",
      schoolCity: activeSchool?.city ?? null,
      schoolYear: resolvedSchoolYear,
      directorName: activeSchool?.director_name || "Le Directeur",
      amount: parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null,
      customText: customText.trim() || null,
      issuedAt: new Date().toISOString(),
    };
  }, [selectedStudent, classes.data, docType, activeSchool, resolvedSchoolYear, amount, customText]);

  // Génère un véritable aperçu PDF dans un iframe et libère proprement les Blob URLs.
  const previewUrl = useMemo(() => {
    if (!currentPayload) return null;
    const { doc } = buildOfficialDocumentPdf(currentPayload);
    return String(doc.output("bloburl"));
  }, [currentPayload]);

  useEffect(() => {
    if (!previewUrl || !previewUrl.startsWith("blob:")) return;
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function archiveAndDownload() {
    setSaveError(null);
    if (!selectedStudent) return toast.error("Sélectionnez un élève");
    if (!resolvedSchoolYear) {
      return toast.error("Année scolaire active manquante", {
        description: "Configurez une année scolaire active avant de générer un document officiel.",
      });
    }
    if (!currentPayload) return;

    if (docType === "recu" && (currentPayload.amount === null || currentPayload.amount <= 0)) {
      return toast.error("Indiquez un montant valide (FCFA) pour le reçu de paiement.");
    }

    const { doc, filename } = buildOfficialDocumentPdf(currentPayload);
    setSaving(true);
    try {
      if (canSaveDoc) {
        const res = await apiFetch("/api/data/digital_documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `${currentPayload.title} — ${currentPayload.studentName}`,
            type: currentPayload.docType,
            student_id: selectedStudent.id,
            class_id: selectedStudent.class_id ?? null,
            data: JSON.stringify(currentPayload),
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          const msg = errBody.error ?? `Erreur HTTP ${res.status}`;
          setSaveError(`Échec de l'archivage en bibliothèque : ${msg}`);
          toast.error("Document non archivé", { description: msg });
          return;
        }
        await queryClient.invalidateQueries({ queryKey: ["digital_documents"] });
        doc.save(filename);
        toast.success("Document archivé et téléchargé", { description: filename });
      } else {
        doc.save(filename);
        toast.success("PDF téléchargé (non archivé — lecture seule)", { description: filename });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur réseau";
      setSaveError(`Échec de l'archivage en bibliothèque : ${msg}`);
      toast.error("Erreur lors de l'archivage", { description: msg });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title="Document Studio"
        subtitle={
          resolvedSchoolYear
            ? `Générez des documents officiels (PDF) avec aperçu réel — Année scolaire : ${resolvedSchoolYear}`
            : "Générez des documents officiels (PDF) : certificats, attestations, reçus."
        }
      />

      {!yearLoading && !resolvedSchoolYear && (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>Aucune année scolaire active disponible pour cet établissement. Veuillez en activer une avant de générer un document officiel.</span>
        </div>
      )}

      {saveError && (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_460px]">
        <SectionCard title="Créer un document" icon={FileStack}>
          <div className="space-y-5">
            <div>
              <Label className="mb-3 block">Type de document</Label>
              <div className="grid gap-3 sm:grid-cols-3">
                {OFFICIAL_DOC_TYPES.map((d) => {
                  const Icon = DOC_ICON[d.value];
                  return (
                    <button key={d.value} type="button" onClick={() => setDocType(d.value)}
                      className={`rounded-xl border p-4 text-left transition ${docType === d.value ? "border-primary bg-accent/50 ring-1 ring-ring" : "border-border hover:bg-accent/30"}`}>
                      <Icon className="size-5 text-primary" />
                      <span className="mt-2 block text-sm font-bold">{d.label}</span>
                      <span className="text-xs text-muted-foreground">{d.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-2"><Label>Élève concerné</Label>
              <Select value={studentId} onValueChange={setStudentId}><SelectTrigger><SelectValue placeholder="Choisir un élève" /></SelectTrigger>
                <SelectContent>{(students.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{fullName(s)}</SelectItem>)}</SelectContent></Select>
            </div>
            {docType === "recu" && <div className="space-y-2"><Label>Montant (FCFA)</Label><Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="150000" /></div>}
            {docType === "attestation" && <div className="space-y-2"><Label>Texte complémentaire (optionnel)</Label><Textarea value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="Mention spéciale, observations..." /></div>}
            <Button onClick={() => void archiveAndDownload()} disabled={saving || !currentPayload} className="w-full">
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Download className="mr-2 size-4" />}
              {saving ? "Archivage en cours…" : canSaveDoc ? "Archiver et télécharger le PDF" : "Télécharger le PDF"}
            </Button>
          </div>
        </SectionCard>

        <SectionCard title="Aperçu PDF réel" description={selectedStudent ? `${currentPayload?.title ?? ""} — ${fullName(selectedStudent)}` : "Sélectionnez un élève pour afficher le document"} icon={Eye}>
          {previewUrl ? (
            <iframe
              title="Aperçu du document PDF"
              src={previewUrl}
              className="h-[520px] w-full rounded-xl border border-border bg-white"
            />
          ) : (
            <div className="flex h-[320px] flex-col items-center justify-center gap-3 text-center text-muted-foreground">
              <div className="rounded-xl border-2 border-dashed border-border p-8">
                <FileText className="mx-auto size-12 opacity-40" />
                <p className="mt-3 text-sm font-medium">{OFFICIAL_DOC_TYPES.find((d) => d.value === docType)?.label}</p>
                <p className="mt-1 text-xs">Choisissez un élève pour générer l&apos;aperçu PDF fidèle avant téléchargement.</p>
              </div>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
