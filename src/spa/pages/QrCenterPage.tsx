import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, QrCode as QrIcon, RefreshCw, Ban, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Pill, SectionCard } from "../components/ui-kit";
import { Button, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Input } from "../components/ui";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { fullName, type SchoolClass, type Student } from "../lib/types";

type QrType = "student" | "class" | "bulletin" | "document" | "wifi";
type QrRow = {
  id: string;
  type: string;
  token: string;
  title: string;
  linked_id: string | null;
  status: string;
  school_year: string | null;
  revoked_at: string | null;
  created_at: string;
};

const QR_TYPES: { value: QrType; label: string }[] = [
  { value: "student", label: "Élève" },
  { value: "class", label: "Classe" },
  { value: "bulletin", label: "Bulletin" },
  { value: "document", label: "Document" },
  { value: "wifi", label: "Wi-Fi" },
];

export default function QrCenterPage() {
  const { authedFetch } = useAuth();
  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });

  const [type, setType] = useState<QrType>("student");
  const [studentId, setStudentId] = useState("");
  const [classId, setClassId] = useState("");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPass, setWifiPass] = useState("");
  const [generated, setGenerated] = useState<{ id: string; url: string; title: string; verifyUrl?: string; schoolYear?: string | null } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [history, setHistory] = useState<QrRow[]>([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await authedFetch("/api/qr/codes");
      if (res.ok) setHistory((await res.json()) as QrRow[]);
    } catch {
      /* silencieux */
    }
  }, [authedFetch]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function issue(regenerate = false) {
    setGenerating(true);
    try {
      if (type === "student") {
        const s = (students.data ?? []).find((x) => x.id === studentId);
        if (!s) { toast.error("Sélectionnez un élève"); return; }
        const res = await authedFetch("/api/qr/codes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "student", linked_id: s.id, title: `Carte élève — ${fullName(s)}`, regenerate }),
        });
        const data = (await res.json()) as { row?: QrRow; verify_path?: string; reused?: boolean; error?: string };
        if (!res.ok || !data.row || !data.verify_path) throw new Error(data.error ?? "Échec de génération");
        const verifyUrl = `${window.location.origin}${data.verify_path}`;
        const url = await QRCode.toDataURL(verifyUrl, { width: 400, margin: 2, errorCorrectionLevel: "M", color: { dark: "#12355B", light: "#ffffff" } });
        setGenerated({ id: data.row.id, url, title: data.row.title, verifyUrl, schoolYear: data.row.school_year });
        toast.success(data.reused ? "QR actif existant récupéré" : regenerate ? "QR régénéré (ancien révoqué)" : "QR Code sécurisé généré");
      } else if (type === "class") {
        const c = (classes.data ?? []).find((x) => x.id === classId);
        if (!c) { toast.error("Sélectionnez une classe"); return; }
        const res = await authedFetch("/api/qr/codes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "class", linked_id: c.id, title: `Classe — ${c.name}`, regenerate }),
        });
        const data = (await res.json()) as { row?: QrRow; verify_path?: string; error?: string };
        if (!res.ok || !data.row || !data.verify_path) throw new Error(data.error ?? "Échec de génération");
        const verifyUrl = `${window.location.origin}${data.verify_path}`;
        const url = await QRCode.toDataURL(verifyUrl, { width: 400, margin: 2, errorCorrectionLevel: "M", color: { dark: "#12355B", light: "#ffffff" } });
        setGenerated({ id: data.row.id, url, title: data.row.title, verifyUrl, schoolYear: data.row.school_year });
        toast.success("QR Code classe généré");
      } else if (type === "wifi") {
        if (!wifiSsid) { toast.error("Entrez le nom du réseau Wi-Fi"); return; }
        const res = await authedFetch("/api/qr/codes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "wifi", title: `Wi-Fi — ${wifiSsid}` }),
        });
        const data = (await res.json()) as { row?: QrRow; error?: string };
        if (!res.ok || !data.row) throw new Error(data.error ?? "Échec");
        const content = `WIFI:T:WPA;S:${wifiSsid};P:${wifiPass};;`;
        const url = await QRCode.toDataURL(content, { width: 400, margin: 2, color: { dark: "#12355B", light: "#ffffff" } });
        setGenerated({ id: data.row.id, url, title: data.row.title });
        toast.success("QR Wi-Fi généré");
      } else {
        const res = await authedFetch("/api/qr/codes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, title: `${type} — ${new Date().toLocaleDateString("fr-FR")}` }),
        });
        const data = (await res.json()) as { row?: QrRow; verify_path?: string; error?: string };
        if (!res.ok || !data.row || !data.verify_path) throw new Error(data.error ?? "Échec");
        const verifyUrl = `${window.location.origin}${data.verify_path}`;
        const url = await QRCode.toDataURL(verifyUrl, { width: 400, margin: 2, errorCorrectionLevel: "M", color: { dark: "#12355B", light: "#ffffff" } });
        setGenerated({ id: data.row.id, url, title: data.row.title, verifyUrl, schoolYear: data.row.school_year });
        toast.success("QR Code généré");
      }
      await loadHistory();
    } catch (e) {
      toast.error("Erreur", { description: (e as Error).message });
    } finally {
      setGenerating(false);
    }
  }

  async function revoke(id: string) {
    try {
      const res = await authedFetch(`/api/qr/codes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Révocation refusée");
      toast.success("QR révoqué");
      if (generated?.id === id) setGenerated(null);
      await loadHistory();
    } catch (e) {
      toast.error("Erreur", { description: (e as Error).message });
    }
  }

  function download() {
    if (!generated) return;
    const link = document.createElement("a");
    link.href = generated.url;
    link.download = `qr-${generated.title.replace(/\s+/g, "-").toLowerCase()}.png`;
    link.click();
  }

  return (
    <div className="mx-auto max-w-[1000px] space-y-6">
      <PageHeader title="QR Center" subtitle="Générez des jetons QR opaques, vérifiables et révocables." />
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Créer un QR Code" description="Jeton cryptographique unique émis par le serveur" icon={QrIcon}>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Type de QR Code</Label>
              <Select value={type} onValueChange={(v) => setType(v as QrType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{QR_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {type === "student" && (
              <div className="space-y-2"><Label>Élève</Label>
                <Select value={studentId} onValueChange={setStudentId}><SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
                  <SelectContent>{(students.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{fullName(s)}</SelectItem>)}</SelectContent></Select>
              </div>
            )}
            {type === "class" && (
              <div className="space-y-2"><Label>Classe</Label>
                <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
                  <SelectContent>{(classes.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
              </div>
            )}
            {type === "wifi" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2"><Label>SSID (réseau)</Label><Input value={wifiSsid} onChange={(e) => setWifiSsid(e.target.value)} placeholder="MonReseau" /></div>
                <div className="space-y-2"><Label>Mot de passe</Label><Input value={wifiPass} onChange={(e) => setWifiPass(e.target.value)} placeholder="••••••" /></div>
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={() => void issue(false)} disabled={generating} className="flex-1">
                {generating ? <Sparkles className="mr-2 size-4 animate-spin" /> : <QrIcon className="mr-2 size-4" />} Générer / Récupérer
              </Button>
              {(type === "student" || type === "class") && (
                <Button variant="outline" onClick={() => void issue(true)} disabled={generating} title="Révoquer l'ancien et régénérer">
                  <RefreshCw className="size-4" />
                </Button>
              )}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Aperçu" description="QR Code vérifiable" icon={QrIcon}>
          {generated ? (
            <div className="flex flex-col items-center gap-4">
              <img src={generated.url} alt="QR Code" className="rounded-xl border border-border p-4" width={280} height={280} />
              <div className="text-center">
                <p className="font-bold">{generated.title}</p>
                {generated.schoolYear && <p className="text-xs text-muted-foreground">Année scolaire : {generated.schoolYear}</p>}
                <Pill tone="success">✓ Jeton opaque actif</Pill>
              </div>
              <div className="flex gap-2">
                <Button onClick={download} variant="outline"><Download className="mr-2 size-4" /> Télécharger PNG</Button>
                <Button onClick={() => void revoke(generated.id)} variant="outline"><Ban className="mr-2 size-4" /> Révoquer</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <QrIcon className="size-12 opacity-40" />
              <p className="mt-3 text-sm">Configurez et générez un QR Code.</p>
            </div>
          )}
        </SectionCard>
      </div>

      {history.length > 0 && (
        <SectionCard title="QR Codes actifs" description={`${history.length} jeton(s) actif(s)`} icon={QrIcon}>
          <div className="space-y-2">
            {history.slice(0, 15).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <div>
                  <span className="font-semibold">{r.title}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{r.type}{r.school_year ? ` · ${r.school_year}` : ""}</span>
                </div>
                <Button variant="ghost" size="sm" onClick={() => void revoke(r.id)}>
                  <Ban className="mr-1.5 size-3.5" /> Révoquer
                </Button>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
