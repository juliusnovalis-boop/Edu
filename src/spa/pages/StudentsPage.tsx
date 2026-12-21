import { Users, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CrudPage } from "../components/CrudPage";
import { ImportExport } from "../components/ImportExport";
import { Button } from "../components/ui";
import { Pill } from "../components/ui-kit";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import { fullName, type SchoolClass, type Student } from "../lib/types";

export default function StudentsPage() {
  const { can } = useAuth();
  const { yearName } = useActiveSchoolYear();
  const classes = useRows<SchoolClass>("classes", { order: "name", ascending: true });
  const classOptions = (classes.data ?? []).map((i) => ({ value: i.id, label: i.name }));
  const classById = new Map((classes.data ?? []).map((i) => [i.id, i.name]));

  async function saveStudent({ id, values }: { id: string | null; values: Record<string, unknown> }) {
    if (!id) throw new Error("La création d'un élève se fait via Gestion des accès.");
    const res = await apiFetch("/api/students/directory", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...values }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error ?? "Impossible de mettre à jour la fiche élève.");
    toast.success("Fiche élève mise à jour");
  }

  async function deactivateStudent(id: string) {
    const res = await apiFetch("/api/students/directory", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
    if (!res.ok || !data.ok) throw new Error(data.error ?? "Impossible de désactiver la fiche élève.");
    toast.success("Fiche élève désactivée (historique conservé)");
  }

  return (
    <CrudPage<Student>
      table="students"
      title="Élèves"
      subtitle="Répertoire des élèves inscrits dans l'établissement"
      singular="Élève"
      icon={Users}
      createBlocked="La création d'un élève (compte + fiche) se fait via Gestion des accès."
      canEdit={can("users.update")}
      canDelete={can("users.delete")}
      onSave={saveStudent}
      onDelete={deactivateStudent}
      deleteTitle="Désactiver cette fiche élève ?"
      deleteDescription="La fiche passe au statut suspendu afin de préserver les notes, présences, paiements et liens parent-enfant."
      deleteActionLabel="Désactiver"
      toolbar={<div className="flex items-center gap-2">
        <ImportExport table="students" disableImport filename="eleves-edugabon.csv" label="élève(s)" columns={[
          { key: "first_name", label: "Prénom" }, { key: "last_name", label: "Nom" }, { key: "gender", label: "Genre" },
          { key: "birth_date", label: "Date naissance" }, { key: "matricule", label: "Matricule" }, { key: "class_id", label: "Classe ID" },
          { key: "parent_name", label: "Parent" }, { key: "parent_phone", label: "Téléphone" }, { key: "status", label: "Statut" },
        ]} />
        {can("users.create") && (
          <Link to="/intake">
            <Button variant="outline" size="sm">
              <Upload className="mr-1.5 size-3.5" /> Import massif
            </Button>
          </Link>
        )}
      </div>}
      searchable={(r) => `${r.first_name} ${r.last_name} ${r.matricule ?? ""} ${r.parent_name ?? ""}`}
      fields={[
        { name: "first_name", label: "Prénom", required: true },
        { name: "last_name", label: "Nom", required: true },
        { name: "gender", label: "Genre", type: "select", defaultValue: "M", options: [{ value: "M", label: "Masculin" }, { value: "F", label: "Féminin" }] },
        { name: "birth_date", label: "Date de naissance", type: "date" },
        { name: "matricule", label: "Matricule" },
        { name: "class_id", label: "Classe", type: "select", options: classOptions },
        { name: "parent_name", label: "Nom du parent" },
        { name: "parent_phone", label: "Téléphone parent", type: "tel" },
        { name: "parent_email", label: "E-mail parent", type: "email" },
        { name: "school_year", label: "Année scolaire", required: true, defaultValue: yearName ?? "" },
        { name: "status", label: "Statut", type: "select", defaultValue: "actif", options: [{ value: "actif", label: "Actif" }, { value: "suspendu", label: "Suspendu" }, { value: "transfere", label: "Transféré" }, { value: "diplome", label: "Diplômé" }] },
        { name: "address", label: "Adresse", type: "textarea", full: true },
      ]}
      columns={[
        { header: "Élève", render: (r) => <span className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground">{r.first_name.slice(0, 1)}{r.last_name.slice(0, 1)}</span><span><span className="block font-semibold">{fullName(r)}</span><span className="block text-xs text-muted-foreground">{r.matricule ?? "—"}</span></span></span> },
        { header: "Genre", render: (r) => (r.gender === "F" ? "Féminin" : "Masculin") },
        { header: "Classe", render: (r) => (r.class_id ? (classById.get(r.class_id) ?? "—") : "—") },
        { header: "Compte", render: (r) => r.user_id ? (
          <span className="flex flex-col gap-0.5">
            {r.login_id ? (
              <>
                <Pill tone="success">Compte lié</Pill>
                <span className="font-mono text-xs text-muted-foreground">{r.login_id}</span>
              </>
            ) : (
              <Pill tone="warning">Profil à compléter</Pill>
            )}
          </span>
        ) : (
          <Pill tone="warning">À réconcilier</Pill>
        ) },
        { header: "Parent", render: (r) => <span><span className="block">{r.parent_name ?? "—"}</span><span className="block text-xs text-muted-foreground">{r.parent_phone ?? ""}</span></span> },
        { header: "Statut", render: (r) => <Pill tone={r.status === "actif" ? "success" : "warning"}>{r.status}</Pill> },
      ]}
    />
  );
}
