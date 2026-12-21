import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { ScanLine, Plus, Clock, Users, CheckCircle2, Loader2, Lock, Unlock, RefreshCw, AlertCircle, CameraOff, Copy, Keyboard } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Pill, SectionCard, StatCard } from "../components/ui-kit";
import { Button, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui";
import { QrCameraScanner, type CameraScanFeedback } from "../components/QrCameraScanner";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { fullName, type AttendanceSession, type SchoolClass, type Student } from "../lib/types";

/**
 * Scanner caméra mis temporairement en pause pour cette phase.
 * Le composant `QrCameraScanner` et ses permissions restent intacts afin de
 * pouvoir être réactivés ultérieurement (passer à `false`).
 */
const CAMERA_SCANNER_PAUSED = true;

/** Anti-rebond court adapté aux douchettes HID (CR+LF / double envoi de la même lecture). */
const SCANNER_DUPLICATE_DEBOUNCE_MS = 600;

type SessionRow = AttendanceSession & { school_year?: string | null; closed_at?: string | null };
type RecordRow = { id: string; session_id: string; student_id: string; scanned_at: string; status: string };

export default function QrAttendancePage() {
  const { authedFetch } = useAuth();
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const records = useRows<RecordRow>("attendance_qr_records", { order: "created_at" });

  const scanInputRef = useRef<HTMLInputElement | null>(null);
  const submitGuardRef = useRef<{ lastRaw: string; lastAt: number; inFlight: boolean }>({
    lastRaw: "",
    lastAt: 0,
    inFlight: false,
  });

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [classId, setClassId] = useState("");
  const [activeSession, setActiveSession] = useState<SessionRow | null>(null);
  const [qrUrl, setQrUrl] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [scanInput, setScanInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [feedbackEntry, setFeedbackEntry] = useState<{ sessionId: string | null; value: CameraScanFeedback } | null>(null);

  const focusScanInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      scanInputRef.current?.focus();
    });
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      const res = await authedFetch("/api/qr/attendance/sessions");
      if (!res.ok) return;
      const list = (await res.json()) as SessionRow[];
      setSessions(list);
      setActiveSession((prev) => {
        if (!prev) return list[0] ?? null;
        return list.find((s) => s.id === prev.id) ?? list[0] ?? null;
      });
    } catch {
      /* silencieux */
    }
  }, [authedFetch]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await authedFetch("/api/qr/attendance/sessions");
        if (!res.ok || cancelled) return;
        const list = (await res.json()) as SessionRow[];
        if (cancelled) return;
        setSessions(list);
        setActiveSession((prev) => {
          if (!prev) return list[0] ?? null;
          return list.find((s) => s.id === prev.id) ?? list[0] ?? null;
        });
      } catch {
        /* silencieux */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authedFetch]);

  // Régénère l'image QR à partir du jeton serveur opaque dès que la séance active change
  useEffect(() => {
    let cancelled = false;
    async function renderQr() {
      if (!activeSession?.qr_token) {
        setQrUrl("");
        return;
      }
      const verifyUrl = `${window.location.origin}/api/verify-qr/${activeSession.qr_token}`;
      const dataUrl = await QRCode.toDataURL(verifyUrl, {
        width: 350,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#12355B", light: "#ffffff" },
      });
      if (!cancelled) setQrUrl(dataUrl);
    }
    void renderQr();
    return () => {
      cancelled = true;
    };
  }, [activeSession?.qr_token]);

  const activeClass = classId || (classes.data ?? [])[0]?.id || "";
  const sessionRecords = (records.data ?? []).filter((r) => r.session_id === activeSession?.id);
  const presentIds = new Set(sessionRecords.map((r) => r.student_id));
  const classStudents = (students.data ?? []).filter((s) => s.class_id === activeSession?.class_id);
  const classStudentIds = new Set(classStudents.map((s) => s.id));
  const presentCount = [...presentIds].filter((id) => classStudentIds.has(id)).length;
  const isOpen = activeSession?.status === "ouvert" && !activeSession?.closed_at;

  // Donne automatiquement le focus au champ douchette / saisie dès qu'une séance ouverte est active
  useEffect(() => {
    if (activeSession?.id && isOpen) {
      focusScanInput();
    }
  }, [activeSession?.id, isOpen, focusScanInput]);

  // Résultat de la dernière lecture, automatiquement rattaché à la séance active
  const lastFeedback =
    feedbackEntry && feedbackEntry.sessionId === (activeSession?.id ?? null)
      ? feedbackEntry.value
      : null;
  const setLastFeedback = useCallback(
    (value: CameraScanFeedback | null) => {
      setFeedbackEntry(value ? { sessionId: activeSession?.id ?? null, value } : null);
    },
    [activeSession?.id],
  );

  async function createSession() {
    if (!activeClass) return toast.error("Choisissez une classe");
    setCreating(true);
    try {
      const res = await authedFetch("/api/qr/attendance/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ class_id: activeClass }),
      });
      const data = (await res.json()) as { session?: SessionRow; error?: string };
      if (!res.ok || !data.session) {
        throw new Error(data.error ?? "Impossible de créer la séance");
      }
      // Aucune fermeture différée ni stale closure : l'état vient directement du serveur.
      setSessions((prev) => [data.session!, ...prev.filter((s) => s.id !== data.session!.id)]);
      setActiveSession(data.session);
      toast.success("Séance créée — affichez le QR aux élèves");
    } catch (e) {
      toast.error("Erreur", { description: (e as Error).message });
    } finally {
      setCreating(false);
    }
  }

  async function toggleSessionStatus() {
    if (!activeSession) return;
    setToggling(true);
    try {
      const targetStatus = isOpen ? "ferme" : "ouvert";
      const res = await authedFetch("/api/qr/attendance/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeSession.id, status: targetStatus }),
      });
      const data = (await res.json()) as { session?: SessionRow; error?: string };
      if (!res.ok || !data.session) {
        throw new Error(data.error ?? "Action impossible");
      }
      setSessions((prev) => prev.map((s) => (s.id === data.session!.id ? data.session! : s)));
      setActiveSession(data.session);
      toast.success(targetStatus === "ferme" ? "Séance fermée" : "Séance réouverte");
    } catch (e) {
      toast.error("Erreur", { description: (e as Error).message });
    } finally {
      setToggling(false);
    }
  }

  /** Soumission unique serveur — partagée entre le mode douchette/manuel et la caméra (en pause). */
  const submitScan = useCallback(
    async (payload: { student_id?: string; student_token?: string }): Promise<CameraScanFeedback> => {
      if (!activeSession) {
        const res: CameraScanFeedback = {
          kind: "error",
          title: "Aucune séance active",
          detail: "Créez ou sélectionnez une séance ouverte.",
        };
        setLastFeedback(res);
        return res;
      }
      setScanning(true);
      try {
        const res = await authedFetch("/api/qr/attendance/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: activeSession.id, ...payload }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          duplicate?: boolean;
          student?: { name: string };
          error?: string;
        };

        if (res.status === 409 && data.duplicate) {
          const feedback: CameraScanFeedback = {
            kind: "duplicate",
            title: "Présence déjà enregistrée",
            detail: data.error ?? "Doublon bloqué côté serveur.",
          };
          setLastFeedback(feedback);
          toast.info("Déjà pointé", { description: feedback.detail });
          return feedback;
        }
        if (!res.ok) {
          const title =
            res.status === 403
              ? "Pointage refusé"
              : res.status === 409
                ? "Séance fermée"
                : res.status === 410
                  ? "Carte révoquée ou expirée"
                  : res.status === 400 || res.status === 404
                    ? "QR Code invalide"
                    : "Échec du pointage";
          const detail = data.error ?? "Vérification serveur refusée.";
          const feedback: CameraScanFeedback = { kind: "error", title, detail };
          setLastFeedback(feedback);
          toast.error(title, { description: detail });
          return feedback;
        }

        const studentName = data.student?.name ?? "Élève identifié";
        const feedback: CameraScanFeedback = {
          kind: "success",
          title: `Présence enregistrée — ${studentName}`,
          detail: "Validé et persisté en base de données.",
        };
        setLastFeedback(feedback);
        toast.success("Présence enregistrée", { description: studentName });
        await records.refetch();
        return feedback;
      } catch (e) {
        const msg = (e as Error).message;
        const feedback: CameraScanFeedback = { kind: "error", title: "Erreur réseau", detail: msg };
        setLastFeedback(feedback);
        toast.error("Erreur", { description: msg });
        return feedback;
      } finally {
        setScanning(false);
      }
    },
    [activeSession, authedFetch, records, setLastFeedback],
  );

  async function handleManualSubmit(rawOverride?: string) {
    const raw = (rawOverride ?? scanInput).replace(/[\r\n\t]+/g, "").trim();
    if (!raw) {
      focusScanInput();
      return;
    }
    const now = Date.now();
    // Bloque les soumissions concurrentes ou le double envoi immédiat (ex. CR+LF d'une douchette HID)
    if (
      submitGuardRef.current.inFlight ||
      (raw === submitGuardRef.current.lastRaw && now - submitGuardRef.current.lastAt < SCANNER_DUPLICATE_DEBOUNCE_MS)
    ) {
      setScanInput("");
      focusScanInput();
      return;
    }
    submitGuardRef.current.inFlight = true;
    submitGuardRef.current.lastRaw = raw;
    submitGuardRef.current.lastAt = now;
    try {
      await submitScan({ student_token: raw });
    } finally {
      submitGuardRef.current.inFlight = false;
      setScanInput("");
      focusScanInput();
    }
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader
        title="Présence QR"
        subtitle="Créez une séance, puis pointez les cartes élèves avec une douchette QR (USB / Bluetooth) ou par saisie manuelle."
      />
      <div className="mb-6 grid gap-5 sm:grid-cols-3">
        <StatCard label="Présents" value={`${presentCount}/${classStudentIds.size}`} icon={CheckCircle2} tone="green" />
        <StatCard label="Taux présence" value={classStudentIds.size ? `${Math.round((presentCount / classStudentIds.size) * 100)}%` : "—"} icon={Users} tone="violet" />
        <StatCard label="Séances totales" value={sessions.length} icon={Clock} tone="blue" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Séance de présence" icon={Plus}>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Classe</Label>
              <Select value={activeClass} onValueChange={setClassId}>
                <SelectTrigger><SelectValue placeholder="Choisir" /></SelectTrigger>
                <SelectContent>{(classes.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button onClick={createSession} disabled={creating} className="w-full">
              {creating ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />} Créer la séance & générer le QR
            </Button>

            {sessions.length > 0 && (
              <div className="space-y-2">
                <Label>Séance affichée</Label>
                <Select
                  value={activeSession?.id ?? ""}
                  onValueChange={(id) => setActiveSession(sessions.find((s) => s.id === id) ?? null)}
                >
                  <SelectTrigger><SelectValue placeholder="Choisir une séance" /></SelectTrigger>
                  <SelectContent>
                    {sessions.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.date} — {(classes.data ?? []).find((c) => c.id === s.class_id)?.name ?? "Classe"} ({s.teacher_name || "—"})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {activeSession && qrUrl && (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-border p-4">
                <img src={qrUrl} alt="QR présence" className="rounded-lg" width={240} height={240} />
                <p className="text-center text-sm font-semibold">
                  {activeSession.teacher_name ? `Animée par ${activeSession.teacher_name}` : "Séance de présence"}
                  {activeSession.school_year ? ` · ${activeSession.school_year}` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={isOpen ? "success" : "muted"}>{isOpen ? "Séance ouverte" : "Séance fermée"}</Pill>
                  <Button variant="outline" size="sm" onClick={toggleSessionStatus} disabled={toggling}>
                    {isOpen ? <Lock className="mr-1.5 size-3.5" /> : <Unlock className="mr-1.5 size-3.5" />}
                    {isOpen ? "Fermer la séance" : "Réouvrir"}
                  </Button>
                </div>
              </div>
            )}

            {activeSession && isOpen && (
              <div className="space-y-3">
                {/* Mode prioritaire : douchette QR (USB / Bluetooth mode clavier) & saisie manuelle */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleManualSubmit();
                  }}
                  className="space-y-3 rounded-xl border-2 border-[#12355B]/30 bg-[#FBF8F1]/90 p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="qr-scanner-input" className="flex items-center gap-2 text-sm font-semibold text-[#12355B]">
                      <Keyboard className="size-4" />
                      <span>Douchette QR / Saisie manuelle</span>
                    </Label>
                    <Pill tone={scanning ? "warning" : "success"}>
                      {scanning ? "Vérification…" : "Prêt (Entrée auto)"}
                    </Pill>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Scannez une carte élève avec une douchette QR USB/Bluetooth (mode clavier) ou saisissez une URL{" "}
                    <code className="rounded bg-black/5 px-1">/api/verify-qr/…</code> ou un jeton. La touche{" "}
                    <strong>Entrée</strong> déclenche automatiquement le pointage.
                  </p>

                  <div className="flex gap-2">
                    <input
                      id="qr-scanner-input"
                      ref={scanInputRef}
                      type="text"
                      value={scanInput}
                      onChange={(e) => setScanInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleManualSubmit(e.currentTarget.value);
                        }
                      }}
                      autoFocus
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      aria-label="Champ de lecture douchette QR ou saisie manuelle"
                      placeholder="Scannez le QR code ou saisissez /api/verify-qr/... ou le jeton"
                      className="flex h-11 w-full rounded-sm border border-input bg-white px-3.5 py-1 font-mono text-sm text-foreground shadow-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/35"
                    />
                    <Button
                      type="submit"
                      disabled={!scanInput.trim() || scanning}
                      className="shrink-0 bg-[#12355B] text-white hover:bg-[#12355B]/90"
                    >
                      {scanning ? <Loader2 className="size-4 animate-spin" /> : "Pointer"}
                    </Button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Le champ est vidé et refocalisé automatiquement après chaque lecture.</span>
                    <button
                      type="button"
                      onClick={focusScanInput}
                      className="font-medium text-[#12355B] underline-offset-2 hover:underline"
                    >
                      Reprendre le focus
                    </button>
                  </div>

                  {/* Résultat explicite et persistant de la dernière lecture */}
                  {lastFeedback && (
                    <div
                      role="status"
                      aria-live="polite"
                      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                        lastFeedback.kind === "success"
                          ? "border-[#0E8F6E]/40 bg-[#0E8F6E]/10 text-[#0A6A52]"
                          : lastFeedback.kind === "duplicate"
                            ? "border-[#F4C542]/60 bg-[#F4C542]/15 text-[#7A5900]"
                            : "border-destructive/40 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {lastFeedback.kind === "success" ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                      ) : lastFeedback.kind === "duplicate" ? (
                        <Copy className="mt-0.5 size-4 shrink-0" />
                      ) : (
                        <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      )}
                      <div>
                        <p className="font-semibold">{lastFeedback.title}</p>
                        {lastFeedback.detail && <p className="mt-0.5 opacity-90">{lastFeedback.detail}</p>}
                      </div>
                    </div>
                  )}
                </form>

                {/* Lecteur caméra conservé intact mais mis temporairement en pause dans l'interface */}
                {CAMERA_SCANNER_PAUSED ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-[#12355B]/25 bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <CameraOff className="mt-0.5 size-4 shrink-0 text-[#12355B]/70" />
                    <div>
                      <p className="font-semibold text-foreground">Lecture caméra temporairement indisponible</p>
                      <p className="mt-0.5">
                        Utilisez une douchette QR USB/Bluetooth (mode clavier) ou la saisie manuelle ci-dessus pour pointer les présences.
                      </p>
                    </div>
                  </div>
                ) : (
                  <QrCameraScanner
                    disabled={!isOpen}
                    onDetect={(rawValue) => submitScan({ student_token: rawValue })}
                  />
                )}
              </div>
            )}
          </div>
        </SectionCard>

        <SectionCard
          title="Présences en temps réel"
          description={activeSession ? `${presentCount} présent(s)` : "Aucune séance active"}
          icon={ScanLine}
          action={
            <Button variant="ghost" size="icon" title="Actualiser" onClick={() => { void records.refetch(); void loadSessions(); }}>
              <RefreshCw className="size-4" />
            </Button>
          }
        >
          {!activeSession ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Créez une séance pour voir les présences.</p>
          ) : (
            <div className="max-h-[420px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Élève</TableHead>
                    <TableHead className="text-right">Statut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classStudents.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-semibold">{fullName(s)}</TableCell>
                      <TableCell className="text-right">
                        {presentIds.has(s.id) ? (
                          <Pill tone="success">Présent</Pill>
                        ) : isOpen ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={scanning}
                            onClick={() => void submitScan({ student_id: s.id })}
                          >
                            Marquer présent
                          </Button>
                        ) : (
                          <Pill tone="muted">Absent</Pill>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
