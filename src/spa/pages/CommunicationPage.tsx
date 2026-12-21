import { useCallback, useEffect, useState } from "react";
import { CheckCheck, Eye, Loader2, Megaphone, MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Pill, SectionCard } from "../components/ui-kit";
import {
  Button,
  Dialog,
  DialogCloseButton,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "../components/ui";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDeleteRow, useRows, useSaveRow } from "../lib/data";
import { ANNOUNCEMENT_AUDIENCES, ROLE_LABELS, fullName, type Announcement, type Message, type Student, type Teacher } from "../lib/types";

type ReceiptSummary = {
  delivered: number;
  read: number;
  last_delivered_at: string | null;
  last_read_at: string | null;
  my_read_at: string | null;
};

type ReceiptDetail = {
  id: string;
  message_id: string;
  user_id: string;
  user_name?: string;
  user_role?: string | null;
  delivered_at: string | null;
  read_at: string | null;
};

function fmtDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

export default function CommunicationPage() {
  const { session } = useAuth();
  const isStaff = session?.role === "TEACHER" || session?.role === "ADMIN" || session?.role === "SUPER_ADMIN";
  const isAdmin = session?.role === "ADMIN" || session?.role === "SUPER_ADMIN";

  const announcements = useRows<Announcement>("announcements", { order: "date" });
  const messages = useRows<Message>("messages", { order: "date" });
  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const teachers = useRows<Teacher>("teachers", { order: "last_name", ascending: true, enabled: isStaff });
  const links = useRows<{ parent_user_id: string; student_id: string }>("parent_student_links", { enabled: isStaff });

  const studentById = new Map((students.data ?? []).map((s) => [s.id, fullName(s)]));
  const teacherById = new Map((teachers.data ?? []).map((t) => [t.id, fullName(t)]));

  const [annOpen, setAnnOpen] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const [ann, setAnn] = useState({ title: "", body: "", audience: "all", priority: "normale" });
  const [msg, setMsg] = useState({ recipient_id: "", recipient_type: "student", subject: "", body: "" });

  const [summaries, setSummaries] = useState<Record<string, ReceiptSummary>>({});
  const [receiptDialogMsg, setReceiptDialogMsg] = useState<Message | null>(null);
  const [receiptDetails, setReceiptDetails] = useState<ReceiptDetail[]>([]);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptCounts, setReceiptCounts] = useState<{ delivered: number; read: number }>({ delivered: 0, read: 0 });
  const [markingId, setMarkingId] = useState<string | null>(null);

  const saveAnn = useSaveRow("announcements", "Annonce");
  const saveMsg = useSaveRow("messages", "Message");
  const delAnn = useDeleteRow("announcements", "Annonce");
  const delMsg = useDeleteRow("messages", "Message");

  const loadSummaries = useCallback(async () => {
    try {
      const res = await apiFetch("/api/communications/receipts?summary=1");
      if (!res.ok) return;
      const data = (await res.json()) as { summary?: Record<string, ReceiptSummary> };
      setSummaries(data.summary ?? {});
    } catch {
      /* silencieux */
    }
  }, []);

  useEffect(() => {
    void loadSummaries();
  }, [loadSummaries, messages.data?.length]);

  async function openReceipts(m: Message) {
    setReceiptDialogMsg(m);
    setReceiptLoading(true);
    setReceiptDetails([]);
    try {
      const res = await apiFetch(`/api/communications/receipts?message_id=${encodeURIComponent(m.id)}`);
      const data = (await res.json().catch(() => ({}))) as {
        rows?: ReceiptDetail[];
        delivered_count?: number;
        read_count?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error("Accusés indisponibles", { description: data.error || "Accès refusé" });
        return;
      }
      setReceiptDetails(data.rows ?? []);
      setReceiptCounts({ delivered: data.delivered_count ?? 0, read: data.read_count ?? 0 });
    } catch {
      toast.error("Erreur de chargement des accusés de réception");
    } finally {
      setReceiptLoading(false);
    }
  }

  async function markMessageRead(m: Message) {
    setMarkingId(m.id);
    try {
      const res = await apiFetch("/api/communications/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_id: m.id }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; read_at?: string; delivered_count?: number; read_count?: number };
      if (!res.ok) {
        toast.error("Impossible de marquer comme lu", { description: data.error });
        return;
      }
      toast.success("Message marqué comme lu");
      void loadSummaries();
      void messages.refetch();
      if (receiptDialogMsg?.id === m.id) {
        void openReceipts(m);
      }
    } catch {
      toast.error("Erreur réseau");
    } finally {
      setMarkingId(null);
    }
  }

  function submitAnn() {
    if (!ann.title || !ann.body) return toast.error("Titre et contenu requis");
    saveAnn.mutate(
      { values: { ...ann, author_name: session?.name || "Direction", date: new Date().toISOString().slice(0, 10) } },
      {
        onSuccess: () => {
          setAnnOpen(false);
          setAnn({ title: "", body: "", audience: "all", priority: "normale" });
        },
      },
    );
  }

  function submitMsg() {
    if (!msg.recipient_id || !msg.subject || !msg.body) return toast.error("Destinataire, objet et contenu requis");
    saveMsg.mutate(
      { values: { ...msg, sender_name: session?.name || "Direction", status: "unread", date: new Date().toISOString().slice(0, 10) } },
      {
        onSuccess: () => {
          setMsgOpen(false);
          setMsg({ recipient_id: "", recipient_type: "student", subject: "", body: "" });
          void loadSummaries();
        },
      },
    );
  }

  function recipientLabel(m: Message) {
    if (m.recipient_type === "parent") {
      const link = (links.data ?? []).find((l) => l.parent_user_id === m.recipient_id);
      const child = link ? studentById.get(link.student_id) : undefined;
      return child ? `Parent de ${child}` : "Parent";
    }
    if (m.recipient_type === "student") return studentById.get(m.recipient_id) ?? "Élève";
    if (m.recipient_type === "teacher") return teacherById.get(m.recipient_id) ?? "Enseignant";
    return m.recipient_id;
  }

  const parentOptions = Array.from(
    new Map(
      (links.data ?? []).map((l) => {
        const child = studentById.get(l.student_id);
        return [l.parent_user_id, { value: l.parent_user_id, label: child ? `Parent de ${child}` : `Parent (${l.parent_user_id.slice(0, 8)})` }];
      }),
    ).values(),
  );

  const recipientOptions =
    msg.recipient_type === "student"
      ? (students.data ?? []).map((s) => ({ value: s.id, label: fullName(s) }))
      : msg.recipient_type === "parent"
        ? parentOptions
        : (teachers.data ?? []).map((t) => ({ value: t.id, label: fullName(t) }));

  const msgList = messages.data ?? [];
  const totalDelivered = Object.values(summaries).reduce((acc, s) => acc + s.delivered, 0);
  const totalRead = Object.values(summaries).reduce((acc, s) => acc + s.read, 0);

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader title="Communication" subtitle="Annonces de l'établissement, messagerie interne et accusés de réception." />

      <Tabs defaultValue="announcements">
        <TabsList>
          <TabsTrigger value="announcements"><Megaphone className="mr-1 size-4" /> Annonces</TabsTrigger>
          <TabsTrigger value="messages"><MessageSquare className="mr-1 size-4" /> Messagerie</TabsTrigger>
        </TabsList>

        <TabsContent value="announcements">
          <SectionCard title="Annonces publiées" description={`${announcements.data?.length ?? 0} annonce(s)`} icon={Megaphone} className="mt-5">
            {isStaff && (
              <div className="mb-4"><Button onClick={() => setAnnOpen(true)}><Megaphone className="mr-2 size-4" /> Nouvelle annonce</Button></div>
            )}
            <ul className="space-y-3">
              {(announcements.data ?? []).length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Aucune annonce.</li>}
              {(announcements.data ?? []).map((a) => (
                <li key={a.id} className="rounded-xl border border-border p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold">{a.title}</h3>
                    <Pill tone={a.priority === "haute" ? "danger" : "muted"}>{a.priority === "haute" ? "Prioritaire" : "Normale"}</Pill>
                    <Pill tone="info">{ANNOUNCEMENT_AUDIENCES[a.audience] ?? a.audience}</Pill>
                    <span className="ml-auto text-xs text-muted-foreground">{a.date}</span>
                    {isAdmin && (
                      <button className="text-xs text-destructive hover:underline" onClick={() => delAnn.mutate(a.id)}>Supprimer</button>
                    )}
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{a.body}</p>
                  <p className="mt-2 text-xs text-muted-foreground">— {a.author_name ?? "Direction"}</p>
                </li>
              ))}
            </ul>
          </SectionCard>
        </TabsContent>

        <TabsContent value="messages">
          <SectionCard
            title={isStaff ? "Boîte d'envoi & suivi de lecture" : "Mes messages reçus"}
            description={`${msgList.length} message(s) · ${totalDelivered} transmis · ${totalRead} lu(s)`}
            icon={MessageSquare}
            className="mt-5"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              {isStaff ? (
                <Button onClick={() => setMsgOpen(true)}><Send className="mr-2 size-4" /> Nouveau message</Button>
              ) : (
                <span className="text-xs text-muted-foreground">Vous consultez uniquement les messages qui vous sont adressés.</span>
              )}
              <div className="flex flex-wrap gap-2 text-xs">
                <Pill tone="info">{msgList.length} message(s)</Pill>
                <Pill tone="muted">{totalDelivered} reçu(s)</Pill>
                <Pill tone="success">{totalRead} lu(s)</Pill>
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Destinataire</TableHead>
                    <TableHead>Objet</TableHead>
                    <TableHead>Expéditeur</TableHead>
                    <TableHead>Transmis le</TableHead>
                    <TableHead>Lecture</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {msgList.length === 0 && (
                    <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Aucun message.</TableCell></TableRow>
                  )}
                  {msgList.map((m) => {
                    const sum = summaries[m.id];
                    const deliveredCount = sum?.delivered ?? 0;
                    const readCount = sum?.read ?? 0;
                    const isRead = m.status === "read" || readCount > 0;
                    const canMarkRead = !isRead && (!isAdmin || m.recipient_id === session?.userId);
                    return (
                      <TableRow key={m.id}>
                        <TableCell>
                          <span className="block font-semibold">{recipientLabel(m)}</span>
                          <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">
                            {m.recipient_type === "parent" ? "Parent" : m.recipient_type === "teacher" ? "Enseignant" : "Élève"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="block font-medium">{m.subject}</span>
                          {m.body && <span className="line-clamp-1 text-xs text-muted-foreground">{m.body}</span>}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{m.sender_name}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          <span className="block">{m.date}</span>
                          {sum?.last_delivered_at && (
                            <span className="block opacity-80">Reçu : {fmtDateTime(sum.last_delivered_at)}</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <Pill tone={isRead ? "success" : "warning"}>
                              {isRead ? `Lu${deliveredCount > 0 ? ` (${readCount}/${deliveredCount})` : ""}` : `Non lu${deliveredCount > 0 ? ` (0/${deliveredCount})` : ""}`}
                            </Pill>
                            {sum?.last_read_at && (
                              <span className="text-[11px] text-muted-foreground">Lu le {fmtDateTime(sum.last_read_at)}</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canMarkRead && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={markingId === m.id}
                                onClick={() => void markMessageRead(m)}
                              >
                                {markingId === m.id ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <CheckCheck className="mr-1 size-3.5" />}
                                Marquer lu
                              </Button>
                            )}
                            <Button variant="ghost" size="sm" onClick={() => void openReceipts(m)}>
                              <Eye className="mr-1 size-3.5" /> Accusés
                            </Button>
                            {isAdmin && (
                              <button className="ml-1 text-xs text-destructive hover:underline" onClick={() => delMsg.mutate(m.id)}>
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
          </SectionCard>
        </TabsContent>
      </Tabs>

      <Dialog open={annOpen} onOpenChange={setAnnOpen}>
        <div>
          <DialogCloseButton onClick={() => setAnnOpen(false)} />
          <DialogHeader><DialogTitle>Nouvelle annonce</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="ann-title">Titre</Label><Input id="ann-title" value={ann.title} onChange={(e) => setAnn({ ...ann, title: e.target.value })} /></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Public cible</Label>
                <Select value={ann.audience} onValueChange={(v) => setAnn({ ...ann, audience: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(ANNOUNCEMENT_AUDIENCES).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
              </div>
              <div className="space-y-2"><Label>Priorité</Label>
                <Select value={ann.priority} onValueChange={(v) => setAnn({ ...ann, priority: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="normale">Normale</SelectItem><SelectItem value="haute">Haute</SelectItem></SelectContent></Select>
              </div>
            </div>
            <div className="space-y-2"><Label htmlFor="ann-body">Contenu</Label><Textarea id="ann-body" value={ann.body} onChange={(e) => setAnn({ ...ann, body: e.target.value })} rows={4} /></div>
          </div>
          <DialogFooter className="mt-4"><Button variant="outline" onClick={() => setAnnOpen(false)}>Annuler</Button><Button onClick={submitAnn} disabled={saveAnn.isPending}>Publier</Button></DialogFooter>
        </div>
      </Dialog>

      <Dialog open={msgOpen} onOpenChange={setMsgOpen}>
        <div>
          <DialogCloseButton onClick={() => setMsgOpen(false)} />
          <DialogHeader><DialogTitle>Nouveau message</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label>Type de destinataire</Label>
                <Select value={msg.recipient_type} onValueChange={(v) => setMsg({ ...msg, recipient_type: v, recipient_id: "" })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="student">Élève (+ copie parent)</SelectItem>
                    <SelectItem value="parent">Parent</SelectItem>
                    <SelectItem value="teacher">Enseignant</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label>Destinataire</Label>
                <Select value={msg.recipient_id} onValueChange={(v) => setMsg({ ...msg, recipient_id: v })}><SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger><SelectContent>{recipientOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select>
              </div>
            </div>
            <div className="space-y-2"><Label htmlFor="msg-subject">Objet</Label><Input id="msg-subject" value={msg.subject} onChange={(e) => setMsg({ ...msg, subject: e.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="msg-body">Message</Label><Textarea id="msg-body" value={msg.body} onChange={(e) => setMsg({ ...msg, body: e.target.value })} rows={4} /></div>
          </div>
          <DialogFooter className="mt-4"><Button variant="outline" onClick={() => setMsgOpen(false)}>Annuler</Button><Button onClick={submitMsg} disabled={saveMsg.isPending}><Send className="mr-2 size-4" /> Envoyer</Button></DialogFooter>
        </div>
      </Dialog>

      <Dialog open={Boolean(receiptDialogMsg)} onOpenChange={(open) => !open && setReceiptDialogMsg(null)} className="sm:max-w-xl">
        <div>
          <DialogCloseButton onClick={() => setReceiptDialogMsg(null)} />
          <DialogHeader>
            <DialogTitle>Accusés de réception</DialogTitle>
          </DialogHeader>
          {receiptDialogMsg && (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
                <p className="font-semibold">{receiptDialogMsg.subject}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Destinataire : {recipientLabel(receiptDialogMsg)} · Transmis le {receiptDialogMsg.date}
                </p>
                <div className="mt-2 flex gap-2">
                  <Pill tone="muted">{receiptCounts.delivered} reçu(s)</Pill>
                  <Pill tone="success">{receiptCounts.read} lu(s)</Pill>
                </div>
              </div>

              {receiptLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Chargement…
                </div>
              ) : receiptDetails.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Aucun accusé de réception enregistré pour ce message.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Utilisateur</TableHead>
                        <TableHead>Reçu le</TableHead>
                        <TableHead>Lu le</TableHead>
                        <TableHead>État</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {receiptDetails.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>
                            <span className="block font-medium">{r.user_name || "Utilisateur"}</span>
                            {r.user_role && (
                              <span className="text-[11px] text-muted-foreground">{ROLE_LABELS[r.user_role] ?? r.user_role}</span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{fmtDateTime(r.delivered_at)}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{fmtDateTime(r.read_at)}</TableCell>
                          <TableCell>
                            <Pill tone={r.read_at ? "success" : "warning"}>{r.read_at ? "Lu" : "Reçu"}</Pill>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setReceiptDialogMsg(null)}>Fermer</Button>
          </DialogFooter>
        </div>
      </Dialog>
    </div>
  );
}
