import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Award, Download, Eye, FileText, FolderOpen, Receipt, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Pill, LoadingRows, EmptyState } from "../components/ui-kit";
import { Button, Dialog, DialogCloseButton, DialogFooter, DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useRows, useDeleteRow } from "../lib/data";
import { buildOfficialDocumentPdf, parseOfficialDocPayload, type OfficialDocPayload } from "../lib/pdf-documents";
import { fullName, type DigitalDocument, type Student } from "../lib/types";

const DOC_ICON: Record<string, typeof FileText> = { certificat: Award, attestation: FileText, recu: Receipt };
const DOC_LABEL: Record<string, string> = { certificat: "Certificat", attestation: "Attestation", recu: "Reçu de paiement" };

export default function DocumentsPage() {
  const { can } = useAuth();
  const canDelete = can("documents.manage");
  const docs = useRows<DigitalDocument>("digital_documents", { order: "created_at" });
  const students = useRows<Student>("students");
  const remove = useDeleteRow("digital_documents", "Document");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [previewDoc, setPreviewDoc] = useState<{ title: string; payload: OfficialDocPayload } | null>(null);

  const studentById = useMemo(
    () => new Map((students.data ?? []).map((s) => [s.id, fullName(s)])),
    [students.data],
  );

  const previewUrl = useMemo(() => {
    if (!previewDoc) return null;
    const { doc } = buildOfficialDocumentPdf(previewDoc.payload);
    return String(doc.output("bloburl"));
  }, [previewDoc]);

  useEffect(() => {
    if (!previewUrl || !previewUrl.startsWith("blob:")) return;
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function downloadPdf(payload: OfficialDocPayload) {
    const { doc, filename } = buildOfficialDocumentPdf(payload);
    doc.save(filename);
    toast.success("PDF téléchargé", { description: filename });
  }

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (docs.data ?? []).filter((d) => {
      const matchType = typeFilter === "all" || d.type === typeFilter;
      const matchQuery = !term || d.title.toLowerCase().includes(term) || (studentById.get(d.student_id ?? "") ?? "").toLowerCase().includes(term);
      return matchType && matchQuery;
    });
  }, [docs.data, query, typeFilter, studentById]);

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader title="Documents numériques" subtitle="Bibliothèque des documents générés : certificats, attestations, reçus." />

      <div className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher..." className="rounded-full bg-muted pl-9" />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}><SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les types</SelectItem>
              <SelectItem value="certificat">Certificats</SelectItem>
              <SelectItem value="attestation">Attestations</SelectItem>
              <SelectItem value="recu">Reçus</SelectItem>
            </SelectContent></Select>
          <span className="text-sm text-muted-foreground">{filtered.length} document(s)</span>
        </div>

        {docs.isLoading ? (
          <div className="p-6"><LoadingRows /></div>
        ) : docs.isError ? (
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <AlertTriangle className="size-8 text-destructive" />
            <p className="font-semibold text-destructive">Impossible de charger les documents</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {docs.error instanceof Error ? docs.error.message : "Erreur réseau ou serveur."}
            </p>
            <Button variant="outline" size="sm" onClick={() => void docs.refetch()}>
              <RefreshCw className="mr-1.5 size-3.5" /> Réessayer
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={FolderOpen} title="Aucun document" description="Générez des documents depuis le Document Studio." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Document</TableHead><TableHead>Type</TableHead><TableHead>Élève</TableHead>
                <TableHead>Date</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {filtered.map((d) => {
                  const Icon = DOC_ICON[d.type] ?? FileText;
                  const payload = parseOfficialDocPayload(d.data);
                  return (
                    <TableRow key={d.id}>
                      <TableCell>
                        <span className="flex items-center gap-2"><Icon className="size-4 text-primary" /><span className="font-semibold">{d.title}</span></span>
                        {!payload && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Fichier non archivé — régénérez depuis le Document Studio
                          </span>
                        )}
                      </TableCell>
                      <TableCell><Pill tone="info">{DOC_LABEL[d.type] ?? d.type}</Pill></TableCell>
                      <TableCell>{d.student_id ? (studentById.get(d.student_id) ?? "—") : "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{new Date(d.created_at).toLocaleDateString("fr-FR")}</TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-2">
                          {payload && (
                            <>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-accent"
                                onClick={() => setPreviewDoc({ title: d.title, payload })}
                              >
                                <Eye className="size-3.5" /> Aperçu
                              </button>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-foreground hover:bg-accent"
                                onClick={() => downloadPdf(payload)}
                              >
                                <Download className="size-3.5" /> PDF
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button type="button" className="text-xs text-destructive hover:underline" onClick={() => remove.mutate(d.id)}>
                              Supprimer
                            </button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Dialog open={previewDoc !== null} onOpenChange={(next) => !next && setPreviewDoc(null)}>
        <div className="max-w-3xl">
          <DialogCloseButton onClick={() => setPreviewDoc(null)} />
          <DialogHeader><DialogTitle>{previewDoc?.title ?? "Aperçu du document"}</DialogTitle></DialogHeader>
          {previewUrl && (
            <iframe
              title="Aperçu du document archivé"
              src={previewUrl}
              className="h-[520px] w-full rounded-xl border border-border bg-white"
            />
          )}
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setPreviewDoc(null)}>Fermer</Button>
            {previewDoc && (
              <Button onClick={() => downloadPdf(previewDoc.payload)}>
                <Download className="mr-2 size-4" /> Télécharger le PDF
              </Button>
            )}
          </DialogFooter>
        </div>
      </Dialog>
    </div>
  );
}
