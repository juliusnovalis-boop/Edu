import jsPDF from "jspdf";

export type OfficialDocType = "certificat" | "attestation" | "recu";

export interface OfficialDocPayload {
  version: 1;
  docType: OfficialDocType;
  title: string;
  studentName: string;
  birthDate: string | null;
  matricule: string | null;
  className: string | null;
  schoolName: string;
  schoolCity: string | null;
  schoolYear: string;
  directorName: string;
  amount: number | null;
  customText: string | null;
  issuedAt: string;
}

export const OFFICIAL_DOC_TYPES: { value: OfficialDocType; label: string; desc: string }[] = [
  { value: "certificat", label: "Certificat de scolarité", desc: "Atteste qu'un élève est inscrit" },
  { value: "attestation", label: "Attestation de réussite", desc: "Atteste la réussite d'une période" },
  { value: "recu", label: "Reçu de paiement", desc: "Confirme un paiement reçu" },
];

export function parseOfficialDocPayload(raw: string | null | undefined): OfficialDocPayload | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OfficialDocPayload>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== 1 ||
      (parsed.docType !== "certificat" && parsed.docType !== "attestation" && parsed.docType !== "recu") ||
      typeof parsed.studentName !== "string" ||
      !parsed.studentName.trim() ||
      typeof parsed.schoolName !== "string" ||
      !parsed.schoolName.trim() ||
      typeof parsed.schoolYear !== "string" ||
      !parsed.schoolYear.trim()
    ) {
      return null;
    }
    return {
      version: 1,
      docType: parsed.docType,
      title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title : OFFICIAL_DOC_TYPES.find((d) => d.value === parsed.docType)!.label,
      studentName: parsed.studentName,
      birthDate: parsed.birthDate ?? null,
      matricule: parsed.matricule ?? null,
      className: parsed.className ?? null,
      schoolName: parsed.schoolName,
      schoolCity: parsed.schoolCity ?? null,
      schoolYear: parsed.schoolYear,
      directorName: typeof parsed.directorName === "string" && parsed.directorName.trim() ? parsed.directorName : "Le Directeur",
      amount: typeof parsed.amount === "number" && Number.isFinite(parsed.amount) ? parsed.amount : null,
      customText: typeof parsed.customText === "string" ? parsed.customText : null,
      issuedAt: typeof parsed.issuedAt === "string" && parsed.issuedAt.trim() ? parsed.issuedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function buildOfficialDocumentPdf(payload: OfficialDocPayload): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const issuedDate = new Date(payload.issuedAt);
  const formattedDate = Number.isNaN(issuedDate.getTime())
    ? payload.issuedAt
    : issuedDate.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  const schoolSubtitle = payload.schoolCity
    ? `${payload.schoolName} — ${payload.schoolCity}, Gabon`
    : `${payload.schoolName} — Gabon`;

  doc.setFillColor(18, 53, 91);
  doc.rect(0, 0, pageW, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.setFont("helvetica", "bold");
  doc.text(payload.schoolName.toUpperCase(), pageW / 2, 15, { align: "center" });
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text(schoolSubtitle, pageW / 2, 22, { align: "center" });

  let y = 50;
  doc.setTextColor(18, 53, 91);
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text(payload.title.toUpperCase(), pageW / 2, y, { align: "center" });

  doc.setDrawColor(14, 143, 110);
  doc.setLineWidth(0.8);
  doc.line(60, y + 4, pageW - 60, y + 4);

  y += 20;
  doc.setFontSize(12);
  doc.setFont("helvetica", "normal");

  if (payload.docType === "certificat") {
    doc.text(`Je soussigné(e), ${payload.directorName} (${payload.schoolName}), certifie que :`, 25, y);
    y += 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(payload.studentName, pageW / 2, y, { align: "center" });
    y += 10;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    doc.text(`Né(e) le ${payload.birthDate ?? "—"} — Matricule : ${payload.matricule ?? "—"}`, pageW / 2, y, { align: "center" });
    y += 12;
    const intro = `est régulièrement inscrit(e) en classe de ${payload.className ?? "—"} pour l'année scolaire ${payload.schoolYear}.`;
    const introLines = doc.splitTextToSize(intro, pageW - 50) as string[];
    doc.text(introLines, 25, y);
    y += introLines.length * 7 + 4;
    const closingLines = doc.splitTextToSize(
      "En foi de quoi, le présent certificat lui est délivré pour servir et valoir ce que de droit.",
      pageW - 50,
    ) as string[];
    doc.text(closingLines, 25, y);
  } else if (payload.docType === "attestation") {
    doc.text("Il est attesté que l'élève :", 25, y);
    y += 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(payload.studentName, pageW / 2, y, { align: "center" });
    y += 12;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    const bodyLines = doc.splitTextToSize(
      `a suivi avec succès le programme de la classe de ${payload.className ?? "—"} durant l'année scolaire ${payload.schoolYear}.`,
      pageW - 50,
    ) as string[];
    doc.text(bodyLines, 25, y);
    y += bodyLines.length * 7 + 4;
    if (payload.customText && payload.customText.trim()) {
      const customLines = doc.splitTextToSize(payload.customText.trim(), pageW - 50) as string[];
      doc.text(customLines, 25, y);
      y += customLines.length * 7 + 4;
    }
    doc.text("Cette attestation est délivrée à la demande de l'intéressé(e).", 25, y);
  } else {
    const formattedAmount = (payload.amount ?? 0).toLocaleString("fr-FR");
    doc.text(`Reçu de la somme de : ${formattedAmount} FCFA`, 25, y);
    y += 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text(payload.studentName, pageW / 2, y, { align: "center" });
    y += 12;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(12);
    doc.text(`Classe : ${payload.className ?? "—"} — Matricule : ${payload.matricule ?? "—"}`, pageW / 2, y, { align: "center" });
    y += 12;
    doc.text(`Année scolaire : ${payload.schoolYear}`, 25, y);
    y += 10;
    doc.text("Mode de règlement : Espèces / Mobile Money", 25, y);
  }

  y = 240;
  doc.setDrawColor(180, 180, 180);
  doc.line(pageW - 70, y, pageW - 25, y);
  doc.setFontSize(10);
  doc.text(payload.directorName, pageW - 47, y + 6, { align: "center" });

  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text(`Établi le ${formattedDate} — ${payload.schoolName} · Document généré électroniquement`, pageW / 2, 285, { align: "center" });

  const safeSlug = payload.studentName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  const filename = `${payload.docType}-${safeSlug || "document"}.pdf`;
  return { doc, filename };
}
