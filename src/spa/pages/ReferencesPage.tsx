import { useEffect, useMemo, useState } from "react";
import {
  Archive, ArchiveRestore, Eye, FileText, Loader2, Pencil, Plus, Printer, Star, Trash2, Download, Layers,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Button, Input, Label } from "../components/ui";
import { Pill } from "../components/ui-kit";
import { useRows } from "../lib/data";
import { fullName, type Student } from "../lib/types";

/* ══════════════════════════════════════════════════════════════════
 *  CENTRE ADMINISTRATIF DOCUMENTAIRE
 *  · modèles PDF / DOCX / images + contenu de référence
 *  · catégories personnalisées de l'établissement
 *  · versions, archivage, modèle par défaut, confidentialité
 *  · moteur de génération : champs dynamiques, logo, cachet,
 *    signature, QR — prévisualisation, impression, téléchargement
 * ══════════════════════════════════════════════════════════════════
 */

type Template = {
  id: string; kind: string; category_id?: string | null; name: string;
  description?: string | null; version?: number | null; archived?: boolean | null;
  confidential?: boolean | null; file_name?: string | null; file_type?: string | null;
  file_data?: string | null; content?: string | null; is_default?: boolean | null;
  created_at?: string | null;
};
type Category = { id: string; name: string; code?: string | null };
type Version = { id: string; version: number; name?: string | null; note?: string | null; created_at?: string | null };

const KINDS = ["BULLETIN", "CONVOCATION", "CERTIFICAT", "ATTESTATION", "CARTE_ELEVE", "EXCLUSION", "DISCIPLINAIRE", "AUTRE"];

export default function ReferencesPage() {
  const [rows, setRows] = useState<Template[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [versions, setVersions] = useState<Record<string, Version[]>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [filterCat, setFilterCat] = useState("");
  const [newCat, setNewCat] = useState("");

  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const [gen, setGen] = useState<{ template: Template; student: string } | null>(null);
  const [genHtml, setGenHtml] = useState<string>("");
  const [genMeta, setGenMeta] = useState<Record<string, string> | null>(null);
  const [generating, setGenerating] = useState(false);

  const empty = { kind: "BULLETIN", category_id: "", name: "", description: "", content: "", is_default: true, confidential: false };
  const [form, setForm] = useState<typeof empty>(empty);
  const [file, setFile] = useState<{ name: string; type: string; data: string } | null>(null);

  async function load(showSpinner = false) {
    // Aucun setState SYNCHRONE ici : l'effet de montage s'appuie sur
    // `loading = true` initial, un état stable pour react-hooks.
    if (showSpinner) setLoading(true);
    try {
      const q = new URLSearchParams();
      if (showArchived) q.set("include", "archived");
      if (filterCat) q.set("category_id", filterCat);
      const [r, c] = await Promise.all([
        apiFetch(`/api/document-templates?${q.toString()}`),
        apiFetch("/api/document-categories"),
      ]);
      const rd = await r.json();
      const cd = await c.json();
      setRows(rd.rows ?? []);
      setCats(cd.rows ?? []);
    } catch {
      toast.error("Impossible de charger le centre documentaire");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load();   }, [showArchived, filterCat]);

  async function toggleVersions(id: string) {
    try {
      const res = await apiFetch(`/api/document-templates?versions=${encodeURIComponent(id)}`);
      const d = await res.json();
      // Fermeture si déjà ouvert : aucun setState synchrone (react-hooks).
      setVersions((v) => ({ ...v, [id]: v[id] ? undefined : (d.rows ?? []) }));
    } catch {
      toast.error("Historique indisponible");
    }
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 1_800_000) { toast.error("Fichier trop volumineux", { description: "1,8 Mo maximum." }); e.target.value = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      setFile({ name: f.name, type: f.type || "application/octet-stream", data: String(reader.result) });
      if (!form.name) setForm((s) => ({ ...s, name: f.name.replace(/\.[^.]+$/, "") }));
    };
    reader.readAsDataURL(f);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Nom du modèle requis");
    if (!file && !form.content.trim() && !editing) return toast.error("Déposez un fichier ou saisissez un contenu");
    setSaving(true);
    try {
      const payload = {
        ...form,
        category_id: form.category_id || null,
        file_name: file?.name ?? null,
        file_type: file?.type ?? null,
        file_data: file?.data ?? null,
        note: editing ? "Remplacement du modèle" : undefined,
      };
      const res = await apiFetch(editing ? "/api/document-templates" : "/api/document-templates", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { ...payload, id: editing } : payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Enregistrement impossible");
      toast.success(editing ? `Modèle mis à jour — version ${d.version ?? ""}` : "Modèle enregistré");
      setForm(empty); setFile(null); setEditing(null);
      await load(true);
    } catch (err) { toast.error((err as Error).message); } finally { setSaving(false); }
  }

  async function patch(t: Template, changes: Record<string, unknown>, message: string) {
    try {
      const res = await apiFetch("/api/document-templates", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: t.id, ...changes }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Opération impossible");
      toast.success(message);
      await load(true);
    } catch (err) { toast.error((err as Error).message); }
  }

  async function remove(t: Template) {
    try {
      const res = await apiFetch(`/api/document-templates?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Suppression impossible");
      toast.success("Modèle supprimé");
      await load(true);
    } catch (err) { toast.error((err as Error).message); }
  }

  async function addCategory() {
    const name = newCat.trim();
    if (!name) return;
    try {
      const res = await apiFetch("/api/document-categories", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
      });
      if (!res.ok) throw new Error("Création impossible");
      setNewCat(""); toast.success(`Catégorie « ${name} » créée`);
      const c = await apiFetch("/api/document-categories"); setCats((await c.json()).rows ?? []);
    } catch (err) { toast.error((err as Error).message); }
  }

  async function generate() {
    if (!gen) return;
    setGenerating(true);
    try {
      const res = await apiFetch("/api/documents/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template_id: gen.template.id, student_id: gen.student || undefined }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Génération impossible");
      setGenHtml(d.html);
      setGenMeta(d.meta ?? null);
    } catch (err) { toast.error((err as Error).message); } finally { setGenerating(false); }
  }

  const grouped = useMemo(() => KINDS.map((k) => ({ k, items: rows.filter((r) => r.kind === k) })), [rows]);
  const catName = (id?: string | null) => cats.find((c) => c.id === id)?.name;

  return (
    <div className="mx-auto max-w-[1280px]">
      <header className="border-b border-border pb-5">
        <span className="eyebrow">Centre administratif documentaire</span>
        <h1 className="mt-2 font-display text-[2.4rem] font-extrabold leading-[1.05] tracking-[-0.03em]">
          Modèles & génération
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Modèles PDF, DOCX et images, catégories de l&apos;établissement, versions, archivage et modèle
          par défaut — puis génération avec les données réelles (établissement, élève, parent, classe,
          année, date), emplacements logo / signature / cachet / QR, prévisualisation et impression.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            Afficher les archivés
          </label>
          <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className="h-9 rounded-sm border border-input bg-background px-2.5 text-xs">
            <option value="">Toutes les catégories</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span className="tnum ml-auto font-mono text-[11px] text-muted-foreground">{rows.length} modèle(s)</span>
        </div>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[400px_1fr]">
        {/* ── Formulaire ── */}
        <div className="space-y-4">
          <form onSubmit={submit} className="halo surface-card space-y-4 p-5">
            <span className="eyebrow">{editing ? "Modifier / remplacer" : "Déposer un modèle"}</span>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="h-10 w-full rounded-sm border border-input bg-background px-2.5 text-sm">
                  {KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Catégorie</Label>
                <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="h-10 w-full rounded-sm border border-input bg-background px-2.5 text-sm">
                  <option value="">— aucune —</option>
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Nom du modèle *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Bulletin — modèle officiel" />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="En-tête, mentions, barème…" />
            </div>
            <div className="space-y-1.5">
              <Label>Fichier (PDF, DOCX, image)</Label>
              <input type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.svg,.odt" onChange={onPick}
                className="block w-full rounded-sm border border-dashed border-input bg-muted/40 px-3 py-3 text-xs file:mr-3 file:rounded-sm file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-[11px] file:font-semibold file:uppercase file:tracking-[0.12em] file:text-primary-foreground" />
              {file && <p className="truncate font-mono text-[11px] text-muted-foreground">{file.name} · {Math.round(file.data.length / 1024)} Ko</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Ou contenu de référence (champs dynamiques)</Label>
              <textarea rows={5} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="Élève : {{eleve.nom_complet}} — Classe : {{classe.nom}} — Année : {{annee_scolaire}}"
                className="w-full rounded-sm border border-input bg-background px-3 py-2 font-mono text-[12px]" />
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Champs disponibles : <code>{"{{etablissement.nom}}"}</code> <code>{"{{eleve.nom_complet}}"}</code>{" "}
              <code>{"{{eleve.matricule}}"}</code> <code>{"{{parent.nom}}"}</code> <code>{"{{classe.nom}}"}</code>{" "}
              <code>{"{{annee_scolaire}}"}</code> <code>{"{{date_longue}}"}</code> <code>{"{{logo}}"}</code>{" "}
              <code>{"{{cachet}}"}</code> <code>{"{{signature}}"}</code> <code>{"{{qr}}"}</code>
            </p>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} className="size-4 accent-[var(--primary)]" /> Défaut du type
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={form.confidential} onChange={(e) => setForm({ ...form, confidential: e.target.checked })} className="size-4 accent-[var(--primary)]" /> Confidentiel
              </label>
            </div>

            <div className="flex gap-2">
              <Button type="submit" className="flex-1" disabled={saving}>
                {saving ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Plus className="mr-1 size-4" />}
                {editing ? "Enregistrer la version" : "Enregistrer"}
              </Button>
              {editing && <Button type="button" variant="ghost" onClick={() => { setEditing(null); setForm(empty); setFile(null); }}>Annuler</Button>}
            </div>
          </form>

          <div className="halo surface-card space-y-3 p-5">
            <span className="eyebrow">Catégories de l&apos;établissement</span>
            <div className="flex gap-2">
              <Input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Ex. Discipline, Sorties, Bourses" />
              <Button type="button" variant="secondary" onClick={addCategory}>Créer</Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {cats.length === 0 && <span className="text-xs text-muted-foreground">Aucune catégorie personnalisée.</span>}
              {cats.map((c) => (
                <span key={c.id} className="inline-flex items-center gap-1.5 rounded-sm border border-border px-2 py-1 text-[11px]">
                  {c.name}
                  <button type="button" aria-label={`Supprimer ${c.name}`} onClick={async () => {
                    await apiFetch(`/api/document-categories?id=${c.id}`, { method: "DELETE" });
                    setCats((x) => x.filter((y) => y.id !== c.id));
                  }} className="text-destructive hover:opacity-70">×</button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* ── Bibliothèque ── */}
        <div className="space-y-6">
          {loading ? (
            <div className="surface-card flex items-center gap-3 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Chargement…</div>
          ) : rows.length === 0 ? (
            <div className="surface-card flex flex-col items-center gap-3 px-6 py-14 text-center">
              <FileText className="size-8 text-muted-foreground/60" />
              <p className="font-display text-lg font-semibold">Aucun modèle</p>
              <p className="max-w-md text-sm text-muted-foreground">Déposez d&apos;abord un bulletin : il servira de référence pour tous les bulletins produits.</p>
            </div>
          ) : grouped.filter((g) => g.items.length).map((g) => (
            <section key={g.k}>
              <div className="mb-3 flex items-baseline gap-3">
                <h2 className="eyebrow">{g.k}</h2><span className="h-px flex-1 bg-border" />
                <span className="tnum font-mono text-[11px] text-muted-foreground">{String(g.items.length).padStart(2, "0")}</span>
              </div>
              <div className="stagger grid gap-3 sm:grid-cols-2">
                {g.items.map((t) => (
                  <article key={t.id} className={`lift halo surface-card flex flex-col p-4 ${t.archived ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-display text-[1.05rem] font-semibold">{t.name}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          {t.category_id && <Pill tone="info">{catName(t.category_id) ?? "Catégorie"}</Pill>}
                          <Pill tone="muted">v{t.version ?? 1}</Pill>
                          {t.confidential && <Pill tone="warning">Confidentiel</Pill>}
                        </p>
                      </div>
                      {t.is_default ? <Pill tone="success">Défaut</Pill> : null}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
                      <Button type="button" size="sm" variant="secondary" onClick={() => { setGen({ template: t, student: "" }); setGenHtml(""); setGenMeta(null); }}>
                        <Eye className="mr-1 size-3.5" /> Générer
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => {
                        setEditing(t.id);
                        setForm({ kind: t.kind, category_id: t.category_id ?? "", name: t.name, description: t.description ?? "", content: t.content ?? "", is_default: Boolean(t.is_default), confidential: Boolean(t.confidential) });
                        setFile(null);
                      }}><Pencil className="mr-1 size-3.5" /> Modifier</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => void toggleVersions(t.id)}>
                        <Layers className="mr-1 size-3.5" /> Versions
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => patch(t, { archived: !t.archived }, t.archived ? "Modèle restauré" : "Modèle archivé")}>
                        {t.archived ? <ArchiveRestore className="mr-1 size-3.5" /> : <Archive className="mr-1 size-3.5" />}
                      </Button>
                      {!t.is_default && <Button type="button" size="sm" variant="ghost" onClick={() => patch(t, { is_default: true }, "Modèle par défaut défini")}><Star className="mr-1 size-3.5" /></Button>}
                      <Button type="button" size="sm" variant="ghost" onClick={() => remove(t)} className="text-destructive"><Trash2 className="size-3.5" /></Button>
                      {t.file_data && (
                        <a href={t.file_data} download={t.file_name ?? "modele"} className="inline-flex items-center gap-1 rounded-sm border border-border px-2 py-1.5 text-[11px] font-semibold transition-colors hover:bg-muted">
                          <Download className="size-3" />
                        </a>
                      )}
                    </div>

                    {versions[t.id] && (
                      <div className="mt-3 space-y-1 border-t border-border pt-3">
                        <p className="eyebrow">Historique</p>
                        {versions[t.id].length === 0 && <p className="text-[11px] text-muted-foreground">Version initiale (v{t.version ?? 1}).</p>}
                        {versions[t.id].map((v) => (
                          <p key={v.id} className="flex items-baseline justify-between gap-2 font-mono text-[11px] text-muted-foreground">
                            <span>v{v.version} · {v.name}</span>
                            <span>{v.created_at?.slice(0, 10)}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* ── Prévisualisation / génération ── */}
      {gen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm">
          <div className="mt-8 w-full max-w-4xl rounded-sm border border-border bg-background p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="eyebrow">Générer · {gen.template.name}</span>
              <select value={gen.student} onChange={(e) => setGen({ ...gen, student: e.target.value })} className="h-9 flex-1 rounded-sm border border-input bg-background px-2.5 text-sm">
                <option value="">— Établissement / modèle seul —</option>
                {(students.data ?? []).map((s) => <option key={s.id} value={s.id}>{fullName(s)} · {s.matricule ?? ""}</option>)}
              </select>
              <Button type="button" size="sm" onClick={generate} disabled={generating}>
                {generating ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Printer className="mr-1 size-3.5" />} Générer l&apos;aperçu
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setGen(null); setGenHtml(""); }}>Fermer</Button>
            </div>

            {genMeta && (
              <p className="mt-3 text-[11px] text-muted-foreground">
                {genMeta.etablissement} · {genMeta.eleve || "sans élève"} · {genMeta.classe || "—"} · {genMeta.annee} · {genMeta.date}
              </p>
            )}

            {genHtml ? (
              <>
                <iframe title="Aperçu du document" srcDoc={genHtml} className="mt-3 h-[62vh] w-full rounded-sm border border-border bg-white" />
                <div className="mt-3 flex gap-2">
                  <Button type="button" size="sm" onClick={() => { const w = window.open("", "_blank"); if (w) { w.document.write(genHtml); w.document.close(); w.focus(); setTimeout(() => w.print(), 350); } }}>
                    <Printer className="mr-1 size-3.5" /> Imprimer / PDF
                  </Button>
                  <a href={`data:text/html;charset=utf-8,${encodeURIComponent(genHtml)}`} download={`${gen.template.name.replace(/\s+/g, "-").toLowerCase()}.html`}
                    className="inline-flex items-center gap-1 rounded-sm border border-border px-3 py-1.5 text-[11px] font-semibold hover:bg-muted">
                    <Download className="size-3" /> Télécharger
                  </a>
                </div>
              </>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Sélectionnez un élève puis générez l&apos;aperçu du document rempli.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
