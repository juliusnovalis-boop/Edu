import jsPDF from "jspdf";
import { Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { CrudPage } from "../components/CrudPage";
import { ImportExport } from "../components/ImportExport";
import { Button } from "../components/ui";
import { Pill, StatCard } from "../components/ui-kit";
import { useAuth } from "../lib/auth";
import { useRows } from "../lib/data";
import { useActiveSchoolYear } from "../lib/useActiveSchoolYear";
import { PAYMENT_METHODS, PAYMENT_TYPES, formatMoney, fullName, type Establishment, type Payment, type SchoolClass, type Student } from "../lib/types";

export default function PaymentsPage() {
  const { session } = useAuth();
  const { yearName } = useActiveSchoolYear();
  const students = useRows<Student>("students", { order: "last_name", ascending: true });
  const classes = useRows<SchoolClass>("classes");
  const establishments = useRows<Establishment>("establishments");
  const studentMap = new Map((students.data ?? []).map((s) => [s.id, s]));
  const studentById = new Map((students.data ?? []).map((s) => [s.id, fullName(s)]));
  const classById = new Map((classes.data ?? []).map((c) => [c.id, c.name]));
  const activeSchool = (establishments.data ?? []).find((e) => e.id === session?.schoolId) ?? (establishments.data ?? [])[0];

  function downloadReceipt(payment: Payment) {
    const student = studentMap.get(payment.student_id);
    const studentName = student ? fullName(student) : "—";
    const className = student?.class_id ? (classById.get(student.class_id) ?? "—") : "—";
    const schoolName = activeSchool?.name || "EduGabon";
    const schoolCity = activeSchool?.city ? ` — ${activeSchool.city}` : "";
    const schoolYear = yearName || activeSchool?.school_year || "Non définie";
    const statusLabel = payment.status === "paye" ? "Payé" : payment.status === "partiel" ? "Partiel" : "En attente";
    const refText = payment.reference || payment.id.slice(0, 10).toUpperCase();

    const doc = new jsPDF({ unit: "mm", format: "a5", orientation: "landscape" });
    const pageW = doc.internal.pageSize.getWidth();
    doc.setFillColor(18, 53, 91);
    doc.rect(0, 0, pageW, 24, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(schoolName.toUpperCase(), pageW / 2, 11, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(`Reçu de paiement${schoolCity} · Année scolaire ${schoolYear}`, pageW / 2, 18, { align: "center" });

    doc.setTextColor(18, 53, 91);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`REÇU N° ${refText}`, 14, 36);
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.text(`Date : ${payment.date}`, pageW - 14, 36, { align: "right" });

    doc.setDrawColor(14, 143, 110);
    doc.setLineWidth(0.6);
    doc.line(14, 40, pageW - 14, 40);

    let y = 52;
    const row = (label: string, val: string) => {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(91, 107, 132);
      doc.text(label, 14, y);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(18, 53, 91);
      doc.text(val, 62, y);
      y += 9;
    };
    row("Élève :", studentName);
    row("Matricule :", student?.matricule || "—");
    row("Classe :", className);
    row("Type de frais :", PAYMENT_TYPES[payment.type] ?? payment.type);
    row("Moyen de règlement :", PAYMENT_METHODS[payment.method] ?? payment.method);
    if (payment.month) row("Mois concerné :", payment.month);
    row("Statut :", statusLabel);

    doc.setFillColor(247, 243, 234);
    doc.roundedRect(14, y - 1, pageW - 28, 16, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(14, 143, 110);
    doc.text(`Montant : ${formatMoney(Number(payment.amount || 0))}`, 20, y + 9.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(110, 120, 135);
    doc.text(`Document édité le ${new Date().toLocaleDateString("fr-FR")} — EduGabon`, 14, 134);
    doc.text("La Direction", pageW - 14, 134, { align: "right" });

    const filename = `recu-${refText.replace(/[^a-z0-9_-]/gi, "-")}.pdf`;
    doc.save(filename);
    toast.success("Reçu téléchargé", { description: filename });
  }

  return (
    <CrudPage<Payment>
      table="payments"
      title="Paiements"
      subtitle="Recettes, échéances et statuts de règlement"
      singular="Paiement"
      icon={Wallet}
      order="date"
      toolbar={<ImportExport table="payments" filename="paiements-edugabon.csv" label="paiement(s)" columns={[
        { key: "student_id", label: "Élève ID" }, { key: "amount", label: "Montant" }, { key: "type", label: "Type" },
        { key: "method", label: "Moyen" }, { key: "date", label: "Date" }, { key: "status", label: "Statut" }, { key: "reference", label: "Référence" },
      ]} />}
      rowActions={(r) => (
        <Button variant="ghost" size="icon" aria-label="Télécharger le reçu PDF" title="Télécharger le reçu PDF" onClick={() => downloadReceipt(r)}>
          <Receipt className="size-4 text-primary" />
        </Button>
      )}
      searchable={(r) => `${studentById.get(r.student_id) ?? ""} ${r.reference ?? ""} ${r.type}`}
      header={(rows) => {
        const total = rows.reduce((s, r) => s + Number(r.amount || 0), 0);
        const paid = rows.filter((r) => r.status === "paye").reduce((s, r) => s + Number(r.amount || 0), 0);
        return (
          <div className="mb-6 grid gap-5 sm:grid-cols-3">
            <StatCard label="Total encaissé" value={formatMoney(paid)} icon={Wallet} tone="green" />
            <StatCard label="Montant total" value={formatMoney(total)} icon={Wallet} tone="violet" />
            <StatCard label="En attente" value={formatMoney(total - paid)} icon={Wallet} tone="amber" />
          </div>
        );
      }}
      fields={[
        { name: "student_id", label: "Élève", type: "select", required: true, options: (students.data ?? []).map((s) => ({ value: s.id, label: fullName(s) })) },
        { name: "amount", label: "Montant (FCFA)", type: "number", required: true },
        { name: "type", label: "Type", type: "select", defaultValue: "scolarite", options: Object.entries(PAYMENT_TYPES).map(([v, l]) => ({ value: v, label: l })) },
        { name: "method", label: "Moyen de paiement", type: "select", defaultValue: "especes", options: Object.entries(PAYMENT_METHODS).map(([v, l]) => ({ value: v, label: l })) },
        { name: "date", label: "Date", type: "date", defaultValue: new Date().toISOString().slice(0, 10) },
        { name: "month", label: "Mois concerné" },
        { name: "status", label: "Statut", type: "select", defaultValue: "paye", options: [{ value: "paye", label: "Payé" }, { value: "partiel", label: "Partiel" }, { value: "en_attente", label: "En attente" }] },
        { name: "reference", label: "Référence" },
        { name: "note", label: "Note", type: "textarea", full: true },
      ]}
      columns={[
        { header: "Élève", render: (r) => <span className="font-semibold">{studentById.get(r.student_id) ?? "—"}</span> },
        { header: "Montant", render: (r) => <span className="font-bold">{formatMoney(Number(r.amount))}</span> },
        { header: "Type", render: (r) => PAYMENT_TYPES[r.type] ?? r.type },
        { header: "Moyen", render: (r) => PAYMENT_METHODS[r.method] ?? r.method },
        { header: "Date", render: (r) => r.date },
        { header: "Statut", render: (r) => <Pill tone={r.status === "paye" ? "success" : r.status === "partiel" ? "warning" : "danger"}>{r.status === "paye" ? "Payé" : r.status === "partiel" ? "Partiel" : "En attente"}</Pill> },
      ]}
    />
  );
}
