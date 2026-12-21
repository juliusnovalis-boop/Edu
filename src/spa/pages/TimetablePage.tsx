import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { LoadingRows, PageHeader, SectionCard } from "../components/ui-kit";
import { Button, Dialog, DialogCloseButton, DialogFooter, DialogHeader, DialogTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger } from "../components/ui";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useDeleteRow, useRows } from "../lib/data";
import { DAYS, fullName, type CourseSession, type SchoolClass, type Subject, type Teacher } from "../lib/types";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const NONE = "__none__";
const EMPTY_FORM = { subject_id: NONE, teacher_id: NONE, day_of_week: "1", start_time: "08:00", end_time: "09:00", room: "" };

export default function TimetablePage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = can("classes.update");
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const subjects = useRows<Subject>("subjects", { order: "name", ascending: true });
  const teachers = useRows<Teacher>("teachers", { order: "last_name", ascending: true, enabled: can("users.read") });
  const sessions = useRows<CourseSession>("course_sessions", { order: "start_time", ascending: true });
  const deleteSession = useDeleteRow("course_sessions", "Cours");

  const isLoading = classes.isLoading || subjects.isLoading || sessions.isLoading;
  const isError = classes.isError || subjects.isError || sessions.isError;
  const errorMsg = [classes.error, subjects.error, sessions.error].find((e) => e instanceof Error)?.message;

  function retryAll() {
    void classes.refetch();
    void subjects.refetch();
    if (can("users.read")) void teachers.refetch();
    void sessions.refetch();
  }

  const [classId, setClassId] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CourseSession | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeClass = classId || (classes.data ?? [])[0]?.id || "";
  const subjectById = new Map((subjects.data ?? []).map((s) => [s.id, s]));
  const teacherById = new Map((teachers.data ?? []).map((t) => [t.id, t]));

  const byDay = useMemo(() => {
    const m = new Map<number, CourseSession[]>();
    DAYS.forEach((_, i) => m.set(i + 1, []));
    (sessions.data ?? []).filter((s) => s.class_id === activeClass).forEach((s) => m.get(s.day_of_week)?.push(s));
    for (const list of m.values()) list.sort((a, b) => a.start_time.localeCompare(b.start_time));
    return m;
  }, [sessions.data, activeClass]);

  const timeInvalid =
    !TIME_RE.test(form.start_time) || !TIME_RE.test(form.end_time) || form.start_time >= form.end_time;

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setOpen(true);
  }

  function openEdit(session: CourseSession) {
    setEditing(session);
    setForm({
      subject_id: session.subject_id || NONE,
      teacher_id: session.teacher_id || NONE,
      day_of_week: String(session.day_of_week),
      start_time: session.start_time,
      end_time: session.end_time,
      room: session.room || "",
    });
    setFormError(null);
    setOpen(true);
  }

  async function submit() {
    if (!canEdit) return;
    const targetClassId = editing?.class_id || activeClass;
    if (!targetClassId) {
      setFormError("Choisissez une classe avant de planifier un cours.");
      return;
    }
    const dayNum = Number(form.day_of_week);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > DAYS.length) {
      setFormError(`Jour invalide (1 à ${DAYS.length}).`);
      return;
    }
    if (!TIME_RE.test(form.start_time) || !TIME_RE.test(form.end_time)) {
      setFormError("Renseignez des horaires valides au format HH:MM.");
      return;
    }
    if (form.start_time >= form.end_time) {
      setFormError("L'heure de début doit être strictement antérieure à l'heure de fin.");
      return;
    }

    const values = {
      class_id: targetClassId,
      subject_id: form.subject_id === NONE ? null : form.subject_id,
      teacher_id: form.teacher_id === NONE ? null : form.teacher_id,
      day_of_week: dayNum,
      start_time: form.start_time,
      end_time: form.end_time,
      room: form.room.trim() || null,
    };

    setSubmitting(true);
    setFormError(null);
    try {
      const url = editing ? `/api/data/course_sessions/${editing.id}` : "/api/data/course_sessions";
      const res = await apiFetch(url, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        let msg = `Erreur HTTP ${res.status}`;
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) msg = data.error;
        } catch {
          // Non-JSON response
        }
        setFormError(msg);
        if (res.status === 409) {
          toast.error("Conflit d'emploi du temps", { description: msg });
        } else {
          toast.error("Impossible d'enregistrer le cours", { description: msg });
        }
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["course_sessions"] });
      toast.success(editing ? "Cours modifié" : "Cours ajouté");
      setOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erreur réseau.";
      setFormError(msg);
      toast.error("Erreur réseau", { description: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader
        title="Emploi du temps"
        subtitle="Planification hebdomadaire des cours par classe."
        action={canEdit ? <Button disabled={!activeClass} onClick={openCreate}><Plus className="mr-2 size-4" /> Nouveau cours</Button> : undefined}
      />

      <div className="mb-6">
        <Select value={activeClass} onValueChange={setClassId}>
          <SelectTrigger className="w-56">
            <span className="truncate">
              {(classes.data ?? []).find((c) => c.id === activeClass)?.name ?? "Classe"}
            </span>
          </SelectTrigger>
          <SelectContent>{(classes.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <LoadingRows />
      ) : isError ? (
        <div className="surface-card flex flex-col items-center justify-center gap-3 p-10 text-center">
          <AlertTriangle className="size-8 text-destructive" />
          <p className="font-semibold text-destructive">Impossible de charger l&apos;emploi du temps</p>
          <p className="max-w-md text-sm text-muted-foreground">{errorMsg ?? "Erreur réseau ou serveur."}</p>
          <Button variant="outline" size="sm" onClick={retryAll}>
            <RefreshCw className="mr-1.5 size-3.5" /> Réessayer
          </Button>
        </div>
      ) : (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {DAYS.map((day, i) => {
          const list = byDay.get(i + 1) ?? [];
          return (
            <SectionCard key={day} title={day} description={`${list.length} cours`}>
              {list.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Aucun cours.</p>
              ) : (
                <ul className="space-y-2">
                  {list.map((s) => {
                    const subj = s.subject_id ? subjectById.get(s.subject_id) : null;
                    return (
                      <li key={s.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                        <span className="flex size-3 shrink-0 rounded-full" style={{ backgroundColor: subj?.color || "#0E8F6E" }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{subj?.name ?? "—"}</span>
                          <span className="block truncate text-xs text-muted-foreground">{s.start_time} – {s.end_time}{s.room ? ` · ${s.room}` : ""}{s.teacher_id && teacherById.has(s.teacher_id) ? ` · ${fullName(teacherById.get(s.teacher_id)!)}` : ""}</span>
                        </span>
                        {canEdit && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              className="inline-flex items-center justify-center rounded-md border border-border bg-card p-1.5 text-primary transition hover:bg-accent"
                              title="Modifier ce cours"
                              aria-label="Modifier ce cours"
                              onClick={() => openEdit(s)}
                            >
                              <Pencil className="size-4" />
                            </button>
                            <button
                              type="button"
                              className="inline-flex items-center justify-center rounded-md border border-border bg-card p-1.5 text-destructive transition hover:bg-destructive/10"
                              title="Supprimer ce cours"
                              aria-label="Supprimer ce cours"
                              disabled={deleteSession.isPending}
                              onClick={() => deleteSession.mutate(s.id)}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>
          );
        })}
      </div>
      )}

      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setEditing(null); setFormError(null); } }}>
        <div>
          <DialogCloseButton onClick={() => { setOpen(false); setEditing(null); setFormError(null); }} />
          <DialogHeader><DialogTitle>{editing ? "Modifier le cours" : "Ajouter un cours"}</DialogTitle></DialogHeader>
          {formError && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label>Matière</Label>
              <Select value={form.subject_id} onValueChange={(v) => setForm({ ...form, subject_id: v })}>
                <SelectTrigger>
                  <span className="truncate">
                    {form.subject_id === NONE
                      ? "— Non précisée —"
                      : (subjectById.get(form.subject_id)?.name ?? "Choisir")}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>— Non précisée —</SelectItem>
                  {(subjects.data ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Enseignant</Label>
              <Select value={form.teacher_id} onValueChange={(v) => setForm({ ...form, teacher_id: v })}>
                <SelectTrigger>
                  <span className="truncate">
                    {form.teacher_id === NONE
                      ? "— Aucun —"
                      : (teacherById.has(form.teacher_id) ? fullName(teacherById.get(form.teacher_id)!) : "Choisir")}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>— Aucun —</SelectItem>
                  {(teachers.data ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{fullName(t)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Jour</Label>
              <Select value={form.day_of_week} onValueChange={(v) => setForm({ ...form, day_of_week: v })}>
                <SelectTrigger>
                  <span className="truncate">{DAYS[Number(form.day_of_week) - 1] ?? "Choisir"}</span>
                </SelectTrigger>
                <SelectContent>{DAYS.map((d, idx) => <SelectItem key={d} value={String(idx + 1)}>{d}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Salle</Label><Input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder="Ex. Salle 12, Terrain" /></div>
            <div className="space-y-2"><Label>Début</Label><Input type="time" value={form.start_time} onChange={(e) => { setForm({ ...form, start_time: e.target.value }); setFormError(null); }} /></div>
            <div className="space-y-2"><Label>Fin</Label><Input type="time" value={form.end_time} onChange={(e) => { setForm({ ...form, end_time: e.target.value }); setFormError(null); }} /></div>
          </div>
          {timeInvalid && !formError && (
            <p className="mt-3 text-xs text-destructive">L&apos;heure de début doit être strictement antérieure à l&apos;heure de fin.</p>
          )}
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => { setOpen(false); setEditing(null); setFormError(null); }}>Annuler</Button>
            <Button onClick={submit} disabled={submitting || timeInvalid}>{submitting ? "Enregistrement…" : editing ? "Enregistrer" : "Ajouter"}</Button>
          </DialogFooter>
        </div>
      </Dialog>
    </div>
  );
}
