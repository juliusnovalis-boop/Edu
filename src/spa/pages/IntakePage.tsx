import { useMemo, useState } from "react";
import { ArrowUpCircle, CheckCircle2, FileSpreadsheet, Loader2, Sparkles, Undo2, Upload, UserPlus, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import {
  UNSUPPORTED_IMPORT_FORMAT_MESSAGE,
  decodeAndValidateDelimitedBytes,
  validateDelimitedImportFile,
} from "../lib/csv";
import { Button, Label } from "../components/ui";
import { useRows } from "../lib/data";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import { type SchoolClass } from "../lib/types";

/* ══════════════════════════════════════════════════════════════════
 *  IMPORTATION MASSIVE (CSV / TSV UTF-8) + PROMOTIONS SCOLAIRES
 *  1. téléversement  2. lecture & mapping des colonnes  3. aperçu
 *  4. doublons  5. classes/parents  6. erreurs  7. validation
 *  8. comptes  9. identifiants  10. rapport final
 *
 *  Promotions : aperçu → décision par élève (admis / redoublant /
 *  transféré / sorti) → application transactionnelle → rapport →
 *  annulation contrôlée. Les notes et bulletins ne sont jamais touchés.
 * ══════════════════════════════════════════════════════════════════
 */

type Row = Record<string, string>;
type PreviewRow = {
  index: number; last_name: string; first_name: string; birth_date: string; class_name: string;
  status: "CREATE" | "DUPLICATE" | "INVALID"; reason: string; class_to_create: boolean;
};
type ImportResult = {
  imported: number; skipped: { line: number; reason: string }[]; errors: string[];
  created_classes: string[];
  student_accounts: { login: string; password: string; student: string }[];
  parent_accounts: { login: string; password: string; student: string }[];
  report: Record<string, number>;
};
type PromotePreview = {
  from: string; to: string | null; to_id: string | null;
  rows: { student_id: string; name: string; matricule: string; status: string; proposed: string }[];
  summary: Record<string, number>;
};

const FIELDS: { key: keyof Row; label: string; syn: string[]; required?: boolean }[] = [
  { key: "last_name", label: "Nom", syn: ["nom", "last name", "lastname", "nom de famille", "family"], required: true },
  { key: "first_name", label: "Prénom", syn: ["prénom", "prenom", "first name", "firstname", "given"], required: true },
  { key: "birth_date", label: "Date de naissance", syn: ["naissance", "date de naissance", "birth", "dob", "date naiss"] },
  { key: "gender", label: "Sexe", syn: ["sexe", "genre", "gender", "sex"] },
  { key: "parent_name", label: "Parent / tuteur", syn: ["parent", "tuteur", "responsable", "guardian", "mère", "pere", "père"] },
  { key: "parent_phone", label: "Téléphone parent", syn: ["téléphone", "telephone", "tel", "phone", "contact", "mobile"] },
  { key: "parent_email", label: "E-mail parent", syn: ["email", "e-mail", "mail", "courriel"] },
  { key: "class_name", label: "Classe", syn: ["classe", "class", "niveau", "level", "division"] },
  { key: "matricule", label: "Identifiant / matricule", syn: ["matricule", "identifiant", "id", "code", "ine"] },
  { key: "address", label: "Adresse", syn: ["adresse", "address", "domicile"] },
];

const DEMO = [
  "NOM;PRÉNOM;DATE_NAISSANCE;SEXE;PARENT;TÉLÉPHONE;CLASSE",
  "MBA;Léa;2014-03-12;F;Mme MBA Alice;+241 06 12 34 56;6e A",
  "OBAME;Jules;2013-07-02;M;M. OBAME Pierre;+241 07 98 76 54;6e A",
].join("\n");

const PROMO_STATUSES = [
  { value: "ADMIS", label: "Admis (classe supérieure)" },
  { value: "REDOUBLANT", label: "Redoublant (même classe)" },
  { value: "TRANSFERE", label: "Transféré (sortant)" },
  { value: "SORTI", label: "Sorti / diplômé" },
];

export default function IntakePage() {
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const { yearName } = useActiveSchoolYear();

  /* ── Import ── */
  const [headers, setHeaders] = useState<string[]>([]);
  const [grid, setGrid] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [createAccounts, setCreateAccounts] = useState(true);
  const [createParents, setCreateParents] = useState(true);

  /* ── Promotion ── */
  const [fromClass, setFromClass] = useState("");
  const [toClass, setToClass] = useState("");
  const [pp, setPp] = useState<PromotePreview | null>(null);
  const [decisions, setDecisions] = useState<Record<string, string>>({});
  const [busyPromo, setBusyPromo] = useState(false);
  const [promoReport, setPromoReport] = useState<Record<string, number> | null>(null);
  const [batchId, setBatchId] = useState("");
  const [history, setHistory] = useState<{ batch_id: string; created_at: string | null; counts: Record<string, number>; undone: boolean }[]>([]);

  function autoMap(headerRow: string[]) {
    const m: Record<string, number> = {};
    headerRow.forEach((h, i) => {
      const low = String(h ?? "").toLowerCase().trim();
      if (!low) return;
      const found = FIELDS.find((f) => f.syn.some((s) => low === s || low.includes(s)));
      if (found && m[found.key] === undefined) m[found.key] = i;
    });
    return m;
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setResult(null); setPreview(null); setSummary(null); setFileError(null);

    // Contrôle obligatoire par liste blanche AVANT toute lecture du fichier
    const validation = validateDelimitedImportFile(f);
    if (!validation.ok) {
      setFileName("");
      setHeaders([]);
      setGrid([]);
      setMapping({});
      setFileError(UNSUPPORTED_IMPORT_FORMAT_MESSAGE);
      toast.error(UNSUPPORTED_IMPORT_FORMAT_MESSAGE, {
        description:
          validation.reason === "excel"
            ? "Ouvrez le fichier dans Excel ou LibreOffice, puis enregistrez-le au format CSV UTF-8 (.csv) ou TSV (.tsv)."
            : "Extensions autorisées uniquement : .csv et .tsv (UTF-8).",
      });
      return;
    }

    try {
      const buf = await f.arrayBuffer();
      const { matrix, warnings } = decodeAndValidateDelimitedBytes(new Uint8Array(buf), {
        forcedSeparator: validation.forcedSeparator,
      });
      const headerIdx = matrix.findIndex((r) => r.filter((c) => String(c).trim()).length >= 2);
      const head = headerIdx >= 0 ? matrix[headerIdx].map((c) => String(c ?? "").trim()) : [];
      const body = headerIdx >= 0 ? matrix.slice(headerIdx + 1) : matrix;
      setFileName(f.name);
      setHeaders(head);
      setGrid(body.map((r) => r.map((c) => String(c ?? ""))));
      setMapping(autoMap(head));
      if (headerIdx < 0) {
        toast.warning("En-tête non détecté : vérifiez le mapping manuellement.");
      } else if (warnings.length > 0) {
        toast.warning(`${warnings.length} ligne(s) avec un nombre de colonnes différent de l'en-tête.`, {
          description: warnings[0],
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Vérifiez que le fichier est un CSV ou TSV UTF-8 valide.";
      setFileName("");
      setHeaders([]);
      setGrid([]);
      setMapping({});
      setFileError(msg);
      toast.error("Lecture du fichier impossible", {
        description: msg,
      });
    }
  }

  function loadDemo() {
    const matrix = DEMO.split("\n").map((l) => l.split(";"));
    setFileName("exemple.csv");
    setFileError(null);
    setHeaders(matrix[0]);
    setGrid(matrix.slice(1));
    setMapping(autoMap(matrix[0]));
    setResult(null); setPreview(null);
  }

  const rows = useMemo<Row[]>(() => {
    if (!grid.length) return [];
    return grid.map((cells) => {
      const o: Row = {};
      FIELDS.forEach((f) => {
        const idx = mapping[f.key];
        o[f.key] = idx === undefined ? "" : String(cells[idx] ?? "").trim();
      });
      return o;
    });
  }, [grid, mapping]);

  const missing = FIELDS.filter((f) => f.required && mapping[f.key] === undefined);

  async function analyze() {
    if (!rows.length) return toast.error("Aucune ligne à analyser");
    if (missing.length) return toast.error(`Colonnes manquantes : ${missing.map((m) => m.label).join(", ")}`);
    setBusy(true); setResult(null);
    try {
      const res = await apiFetch("/api/students/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "import_preview", rows }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Analyse impossible");
      setPreview(d.rows); setSummary(d.summary);
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }

  async function commit() {
    setBusy(true);
    try {
      const res = await apiFetch("/api/students/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "import", rows, create_accounts: createAccounts, create_parents: createParents }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Import impossible");
      setResult(d as ImportResult);
      toast.success(`${d.imported} élève(s) enregistré(s)`, { description: `${d.report.student_accounts} comptes élèves · ${d.report.parent_accounts} comptes parents` });
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }

  /* ── Promotions ── */
  async function previewPromo() {
    if (!fromClass) return toast.error("Classe de départ requise");
    setBusyPromo(true); setPromoReport(null);
    try {
      const res = await apiFetch("/api/students/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "promote_preview", class_id: fromClass, target_class_id: toClass || undefined }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Aperçu impossible");
      setPp(d as PromotePreview);
      setDecisions(Object.fromEntries((d.rows as { student_id: string }[]).map((r) => [r.student_id, "ADMIS"])));
    } catch (err) { toast.error((err as Error).message); } finally { setBusyPromo(false); }
  }

  async function applyPromo() {
    if (!pp) return;
    if (!yearName) {
      return toast.error("Aucune année scolaire active définie pour cet établissement.");
    }
    setBusyPromo(true);
    try {
      const payload = (pp.rows ?? []).map((r) => ({ student_id: r.student_id, status: decisions[r.student_id] ?? "ADMIS", to_class_id: decisions[r.student_id] === "ADMIS" ? (pp.to_id ?? undefined) : undefined }));
      const res = await apiFetch("/api/students/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "promote_apply", decisions: payload, target_class_id: pp.to_id ?? undefined, class_id: fromClass, school_year: yearName }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Promotion impossible");
      setPromoReport(d.report); setBatchId(d.batch_id);
      toast.success(`Promotion appliquée — ${d.touched} élève(s)`);
      setPp(null);
      await loadHistory();
    } catch (err) { toast.error((err as Error).message); } finally { setBusyPromo(false); }
  }

  async function loadHistory() {
    try {
      const res = await apiFetch("/api/students/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "promote_history" }) });
      const d = await res.json();
      setHistory(d.rows ?? []);
    } catch { /* historique indisponible */ }
  }

  async function undo() {
    if (!batchId) return;
    setBusyPromo(true);
    try {
      const res = await apiFetch("/api/students/bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "promote_undo", batch_id: batchId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Annulation impossible");
      toast.success(`${d.restored} élève(s) rétabli(s)`);
      setPromoReport(null); setBatchId("");
      await loadHistory();
    } catch (err) { toast.error((err as Error).message); } finally { setBusyPromo(false); }
  }

  const statusChip = (s: string) =>
    s === "CREATE" ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success"><CheckCircle2 className="size-3" /> Créer</span>
      : s === "DUPLICATE" ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-warning"><XCircle className="size-3" /> Doublon</span>
        : <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive"><XCircle className="size-3" /> Invalide</span>;

  return (
    <div className="mx-auto max-w-[1280px]">
      <header className="border-b border-border pb-5">
        <span className="eyebrow">Scolarité · rentrée & promotions</span>
        <h1 className="mt-2 font-display text-[2.4rem] font-extrabold leading-[1.05] tracking-[-0.03em]">
          Importations & promotions
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Import CSV / TSV UTF-8 en dix étapes — mapping des colonnes, aperçu, doublons, classes et
          parents, validation, création des comptes, identifiants et rapport final. Puis promotion
          collective avec aperçu, décision par élève, rapport et annulation contrôlée.
        </p>
      </header>

      {/* ════════ IMPORT ════════ */}
      <section className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="halo surface-card space-y-4 p-5">
          <div className="flex items-center gap-2"><FileSpreadsheet className="size-4 text-primary" /><span className="eyebrow">1 · Téléversement & lecture</span></div>

          <div className="flex flex-wrap items-center gap-3">
            <input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={onFile}
              className="block rounded-sm border border-dashed border-input bg-muted/40 px-3 py-3 text-xs file:mr-3 file:rounded-sm file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-[11px] file:font-semibold file:uppercase file:tracking-[0.12em] file:text-primary-foreground" />
            <Button type="button" variant="ghost" size="sm" onClick={loadDemo}><Upload className="mr-1 size-3.5" /> Charger l&apos;exemple</Button>
            {fileName && <span className="font-mono text-[11px] text-muted-foreground">{fileName} · {grid.length} ligne(s)</span>}
          </div>
          <p className="text-[11.5px] text-muted-foreground">
            Formats acceptés : <strong>.csv</strong> (virgule ou point-virgule) et <strong>.tsv</strong> (tabulations) en UTF-8.
            Les fichiers <strong>.xls</strong>, <strong>.xlsx</strong> et autres formats sont refusés pour raisons de sécurité : ouvrez votre fichier dans Excel ou LibreOffice puis enregistrez-le au format <strong>CSV UTF-8 (.csv)</strong>.
          </p>
          {fileError && (
            <div role="alert" className="rounded-sm border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {fileError}
            </div>
          )}

          {headers.length > 0 && (
            <div className="space-y-3 border-t border-border pt-4">
              <span className="eyebrow">2 · Mapping des colonnes</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {FIELDS.map((f) => (
                  <label key={f.key} className="flex items-center gap-2 text-[12px]">
                    <span className="w-36 shrink-0 text-muted-foreground">{f.label}{f.required ? " *" : ""}</span>
                    <select value={mapping[f.key] ?? ""} onChange={(e) => setMapping((m) => {
                      const next: Record<string, number> = { ...m };
                      if (e.target.value === "") delete next[f.key];
                      else next[f.key] = Number(e.target.value);
                      return next;
                    })}
                      className="h-8 flex-1 rounded-sm border border-input bg-background px-2 text-xs">
                      <option value="">— ignoré —</option>
                      {headers.map((h, i) => <option key={i} value={i}>{h || `Colonne ${i + 1}`}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {missing.length > 0 && <p className="text-[11.5px] text-destructive">Colonnes obligatoires manquantes : {missing.map((m) => m.label).join(", ")}</p>}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" onClick={analyze} disabled={busy || missing.length > 0}>
                  {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Sparkles className="mr-1 size-4" />} Analyser & prévisualiser
                </Button>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={createAccounts} onChange={(e) => setCreateAccounts(e.target.checked)} className="size-4 accent-[var(--primary)]" /> Comptes élèves
                </label>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={createParents} onChange={(e) => setCreateParents(e.target.checked)} className="size-4 accent-[var(--primary)]" /> Comptes parents reliés
                </label>
              </div>
            </div>
          )}

          {summary && (
            <div className="grid grid-cols-2 gap-2 border-t border-border pt-4 sm:grid-cols-5">
              {[["Total", summary.total], ["À créer", summary.create], ["Doublons", summary.duplicate], ["Invalides", summary.invalid], ["Nouvelles classes", summary.new_classes]].map(([l, v]) => (
                <div key={String(l)} className="rounded-sm border border-border p-2.5 text-center">
                  <p className="tnum font-display text-lg font-bold">{String(v)}</p>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{String(l)}</p>
                </div>
              ))}
            </div>
          )}

          {preview && (
            <div className="space-y-3 border-t border-border pt-4">
              <span className="eyebrow">3–6 · Aperçu, doublons et erreurs</span>
              <div className="max-h-72 overflow-auto rounded-sm border border-border">
                <table className="w-full text-[12px]">
                  <thead className="sticky top-0 bg-muted text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    <tr><th className="px-2 py-2 text-left">#</th><th className="px-2 py-2 text-left">Nom</th><th className="px-2 py-2 text-left">Prénom</th><th className="px-2 py-2 text-left">Classe</th><th className="px-2 py-2 text-left">Décision</th><th className="px-2 py-2 text-left">Observation</th></tr>
                  </thead>
                  <tbody>
                    {preview.map((r) => (
                      <tr key={r.index} className="border-t border-border">
                        <td className="px-2 py-1.5 font-mono text-muted-foreground">{r.index}</td>
                        <td className="px-2 py-1.5">{r.last_name}</td>
                        <td className="px-2 py-1.5">{r.first_name}</td>
                        <td className="px-2 py-1.5">{r.class_name || "—"}{r.class_to_create ? " (nouvelle)" : ""}</td>
                        <td className="px-2 py-1.5">{statusChip(r.status)}</td>
                        <td className="px-2 py-1.5 text-muted-foreground">{r.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button type="button" onClick={commit} disabled={busy || summary?.create === 0}>
                {busy ? <Loader2 className="mr-1 size-4 animate-spin" /> : <UserPlus className="mr-1 size-4" />}
                Valider définitivement ({summary?.create ?? 0} élève(s))
              </Button>
            </div>
          )}

          {result && (
            <div className="stagger space-y-3 rounded-sm border border-success/40 bg-success/10 p-4">
              <p className="font-display text-base font-semibold">Rapport final</p>
              <div className="grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
                <span>Importés : <strong className="tnum">{result.imported}</strong></span>
                <span>Ignorés : <strong className="tnum">{result.skipped.length}</strong></span>
                <span>Rejetés : <strong className="tnum">{result.errors.length}</strong></span>
                <span>Classes créées : <strong className="tnum">{result.created_classes.length}</strong></span>
              </div>
              {result.skipped.length > 0 && (
                <ul className="text-[11.5px] text-muted-foreground">{result.skipped.slice(0, 5).map((s) => <li key={s.line}>Ligne {s.line} — {s.reason}</li>)}</ul>
              )}
              {(result.student_accounts.length > 0 || result.parent_accounts.length > 0) && (
                <div className="rounded-sm border border-border bg-background p-3">
                  <p className="eyebrow mb-2">Identifiants — transmis une seule fois (mots de passe jamais réaffichés)</p>
                  <div className="max-h-48 space-y-1 overflow-y-auto">
                    {[...result.student_accounts, ...result.parent_accounts].map((c) => (
                      <div key={`${c.login}-${c.student}`} className="flex items-baseline justify-between gap-3 font-mono text-[11.5px]">
                        <span className="truncate text-muted-foreground">{c.student}</span>
                        <span className="shrink-0 font-semibold">{c.login}</span>
                        <span className="shrink-0 text-[var(--stamp)]">{c.password}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ════════ PROMOTION ════════ */}
        <div className="space-y-4">
          <div className="halo surface-card space-y-4 p-5">
            <div className="flex items-center gap-2"><ArrowUpCircle className="size-4 text-primary" /><span className="eyebrow">Promotion collective</span></div>
            <div className="space-y-1.5">
              <Label>Classe de départ</Label>
              <select value={fromClass} onChange={(e) => { setFromClass(e.target.value); setToClass(""); setPp(null); }} className="h-10 w-full rounded-sm border border-input bg-background px-3 text-sm">
                <option value="">— Choisir —</option>
                {(classes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Classe d&apos;arrivée</Label>
              <select value={toClass} onChange={(e) => setToClass(e.target.value)} className="h-10 w-full rounded-sm border border-input bg-background px-3 text-sm">
                <option value="">— Détection automatique —</option>
                {(classes.data ?? []).filter((c) => c.id !== fromClass).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <Button type="button" className="w-full" variant="secondary" onClick={previewPromo} disabled={busyPromo || !fromClass}>
              {busyPromo ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Users className="mr-1 size-4" />} Aperçu avant validation
            </Button>

            {pp && (
              <div className="space-y-2 border-t border-border pt-3">
                <p className="text-[12px] text-muted-foreground">{pp.from} → {pp.to ?? "à définir"} · {pp.rows.length} élève(s)</p>
                <div className="max-h-56 space-y-1.5 overflow-y-auto">
                  {pp.rows.map((r) => (
                    <div key={r.student_id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-[12px]">{r.name}</span>
                      <select value={decisions[r.student_id] ?? "ADMIS"} onChange={(e) => setDecisions({ ...decisions, [r.student_id]: e.target.value })}
                        className="h-7 rounded-sm border border-input bg-background px-1.5 text-[11px]">
                        {PROMO_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
                <Button type="button" className="w-full" onClick={applyPromo} disabled={busyPromo}>
                  {busyPromo ? <Loader2 className="mr-1 size-4 animate-spin" /> : <CheckCircle2 className="mr-1 size-4" />} Valider la promotion
                </Button>
                <p className="text-[10.5px] leading-relaxed text-muted-foreground">Transaction PostgreSQL : aucune promotion partielle. Notes et bulletins antérieurs inchangés.</p>
              </div>
            )}

            {promoReport && (
              <div className="space-y-2 rounded-sm border border-success/40 bg-success/10 p-3">
                <p className="font-display text-sm font-semibold">Rapport de promotion</p>
                <div className="grid grid-cols-2 gap-1 text-[11.5px]">
                  {Object.entries(promoReport).map(([k, v]) => <span key={k}>{k} : <strong className="tnum">{v}</strong></span>)}
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={undo} disabled={busyPromo || !batchId}>
                  <Undo2 className="mr-1 size-3.5" /> Annuler ce lot
                </Button>
              </div>
            )}
          </div>

          <div className="halo surface-card space-y-2 p-5">
            <span className="eyebrow">Historique des promotions</span>
            <Button type="button" size="sm" variant="ghost" onClick={loadHistory}>Actualiser</Button>
            {history.length === 0 && <p className="text-[11.5px] text-muted-foreground">Aucun lot enregistré.</p>}
            {history.map((h) => (
              <div key={h.batch_id} className="flex items-baseline justify-between gap-2 border-t border-border pt-2 text-[11.5px]">
                <span className="truncate font-mono">{h.batch_id}</span>
                <span className="text-muted-foreground">{Object.entries(h.counts).map(([k, v]) => `${k}:${v}`).join(" · ")}</span>
                <span className={h.undone ? "text-destructive" : "text-success"}>{h.undone ? "annulé" : "appliqué"}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
