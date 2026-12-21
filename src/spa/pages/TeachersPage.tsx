import { useState } from "react";
import { GraduationCap, Network } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui";
import { CrudPage } from "../components/CrudPage";
import { TeacherAssignmentsModal } from "../components/TeacherAssignmentsModal";
import { Pill } from "../components/ui-kit";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { fullName, type Teacher } from "../lib/types";

export default function TeachersPage() {
  const { can } = useAuth();
  const canUpdateUsers = can("users.update");
  const canDeleteUsers = can("users.delete");
  const [assignmentsFor, setAssignmentsFor] = useState<Teacher | null>(null);

  async function saveTeacher({ id, values }: { id: string | null; values: Record<string, unknown> }) {
    if (!id) throw new Error("La création d'un enseignant se fait via Gestion des accès.");
    const res = await apiFetch("/api/teachers/directory", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...values }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error ?? "Impossible de mettre à jour la fiche enseignant.");
    toast.success("Fiche enseignant mise à jour");
  }

  async function deactivateTeacher(id: string) {
    const res = await apiFetch("/api/teachers/directory", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
    if (!res.ok || !data.ok) throw new Error(data.error ?? "Impossible de désactiver la fiche enseignant.");
    toast.success("Fiche enseignant désactivée (affectations conservées)");
  }

  return (
    <>
      <CrudPage<Teacher>
        table="teachers"
        title="Enseignants"
        subtitle="Équipe pédagogique et matières enseignées"
        singular="Enseignant"
        icon={GraduationCap}
        createBlocked="La création d'un enseignant (compte + fiche) se fait via Gestion des accès."
        canEdit={canUpdateUsers}
        canDelete={canDeleteUsers}
        onSave={saveTeacher}
        onDelete={deactivateTeacher}
        deleteTitle="Désactiver cette fiche enseignant ?"
        deleteDescription="La fiche passe au statut inactif afin de préserver les affectations et l'emploi du temps."
        deleteActionLabel="Désactiver"
        searchable={(r) => `${r.first_name} ${r.last_name} ${r.email ?? ""}`}
        fields={[
          { name: "first_name", label: "Prénom", required: true },
          { name: "last_name", label: "Nom", required: true },
          { name: "gender", label: "Genre", type: "select", defaultValue: "M", options: [{ value: "M", label: "Masculin" }, { value: "F", label: "Féminin" }] },
          { name: "email", label: "E-mail", type: "email" },
          { name: "phone", label: "Téléphone", type: "tel" },
          { name: "hire_date", label: "Date d'embauche", type: "date" },
          { name: "status", label: "Statut", type: "select", defaultValue: "actif", options: [{ value: "actif", label: "Actif" }, { value: "conge", label: "En congé" }, { value: "inactif", label: "Inactif" }] },
          { name: "subject_names", label: "Matières (séparées par des virgules)", type: "list", full: true },
        ]}
        columns={[
          { header: "Enseignant", render: (r) => <span className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-info/12 text-xs font-bold text-info">{r.first_name.slice(0, 1)}{r.last_name.slice(0, 1)}</span><span className="font-semibold">{fullName(r)}</span></span> },
          { header: "Matières", render: (r) => <span className="flex flex-wrap gap-1">{(r.subject_names ?? []).length ? (r.subject_names ?? []).map((n) => <Pill key={n} tone="primary">{n}</Pill>) : <span className="text-muted-foreground">—</span>}</span> },
          { header: "Contact", render: (r) => <span><span className="block">{r.email ?? "—"}</span><span className="block text-xs text-muted-foreground">{r.phone ?? ""}</span></span> },
          { header: "Compte", render: (r) => (r.user_id ? <Pill tone="success">Compte lié</Pill> : <Pill tone="warning">À réconcilier</Pill>) },
          { header: "Affectations", render: (r) => canUpdateUsers ? <Button variant="outline" size="sm" onClick={() => setAssignmentsFor(r)}><Network className="size-3.5" /> Établissements / classes</Button> : <span className="text-xs text-muted-foreground">—</span> },
          { header: "Embauche", render: (r) => r.hire_date ?? "—" },
          { header: "Statut", render: (r) => <Pill tone={r.status === "actif" ? "success" : "warning"}>{r.status}</Pill> },
        ]}
      />
      <TeacherAssignmentsModal teacher={assignmentsFor} onClose={() => setAssignmentsFor(null)} />
    </>
  );
}
