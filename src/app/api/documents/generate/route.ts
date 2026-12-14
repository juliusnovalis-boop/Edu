import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import { academicYears, appUsers, classes, documentTemplates, establishments, parentStudentLinks, students } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * MOTEUR DE GÉNÉRATION DOCUMENTAIRE
 *
 * POST { template_id, student_id?, class_id?, extra? }
 *  → remplit les emplacements réservés du modèle avec les données
 *    réelles (établissement, élève, parent, classe, année scolaire,
 *    date) et renvoie un HTML imprimable au format A4, avec les
 *    emplacements logo / signature / cachet / QR Code.
 *
 * Confidentialité : un modèle marqué confidentiel exige documents.manage.
 */

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (whole, key: string) => {
    const k = key.toLowerCase();
    return k in vars ? vars[k] : whole;
  });
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "documents.read");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const body = await safeParseJson<{ template_id?: string; student_id?: string; class_id?: string; extra?: Record<string, string> }>(req);
  if (!body.ok) return body.response;
  const { template_id, student_id, class_id } = body.data ?? {};
  if (!template_id) return NextResponse.json({ error: "Modèle requis." }, { status: 400 });

  try {
    const tplRows = await db.select().from(documentTemplates).where(eq(documentTemplates.id, String(template_id))).limit(1);
    const tpl = tplRows[0];
    if (!tpl) return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });
    if (tpl.confidential && !actor.actor.permissions.includes("documents.manage")) {
      return NextResponse.json({ error: "Document confidentiel : permission refusée." }, { status: 403 });
    }

    const [establishment] = await db.select().from(establishments).limit(1);
    const [year] = await db.select().from(academicYears).limit(1);

    let student: Record<string, unknown> | null = null;
    let klass: Record<string, unknown> | null = null;
    let parentName = "";
    let parentPhone = "";

    if (student_id) {
      const rows = await db.select().from(students).where(eq(students.id, String(student_id))).limit(1);
      student = (rows[0] as Record<string, unknown>) ?? null;
      if (student) {
        parentName = String(student.parent_name ?? "");
        parentPhone = String(student.parent_phone ?? "");
        const links = await db.select().from(parentStudentLinks).where(eq(parentStudentLinks.student_id, String(student_id))).limit(1);
        if (links.length) {
          const parents = await db.select().from(appUsers).where(eq(appUsers.id, links[0].parent_user_id)).limit(1);
          if (parents.length) parentName = parents[0].full_name ?? parentName;
        }
        if (student.class_id) {
          const c = await db.select().from(classes).where(eq(classes.id, String(student.class_id))).limit(1);
          klass = (c[0] as Record<string, unknown>) ?? null;
        }
      }
    }
    if (!klass && class_id) {
      const c = await db.select().from(classes).where(eq(classes.id, String(class_id))).limit(1);
      klass = (c[0] as Record<string, unknown>) ?? null;
      if (klass) {
        const effectif = await db.select({ id: students.id }).from(students).where(eq(students.class_id, String(class_id)));
        (klass as Record<string, unknown>).effectif = effectif.length;
      }
    }

    const now = new Date();
    const vars: Record<string, string> = {
      "etablissement.nom": String(establishment?.name ?? "Établissement"),
      "etablissement.ville": String(establishment?.city ?? ""),
      "etablissement.adresse": String(establishment?.address ?? ""),
      "etablissement.telephone": String(establishment?.phone ?? ""),
      "etablissement.email": String(establishment?.email ?? ""),
      "etablissement.directeur": String(establishment?.director_name ?? ""),
      "eleve.nom": String(student?.last_name ?? ""),
      "eleve.prenom": String(student?.first_name ?? ""),
      "eleve.nom_complet": `${String(student?.last_name ?? "")} ${String(student?.first_name ?? "")}`.trim(),
      "eleve.date_naissance": String(student?.birth_date ?? ""),
      "eleve.matricule": String(student?.matricule ?? ""),
      "eleve.sexe": String(student?.gender ?? "") === "F" ? "Féminin" : "Masculin",
      "parent.nom": parentName,
      "parent.telephone": parentPhone,
      "classe.nom": String(klass?.name ?? ""),
      "classe.niveau": String(klass?.level ?? ""),
      "classe.effectif": String(klass?.effectif ?? ""),
      "annee_scolaire": String(year?.name ?? "2026-2027"),
      "date": now.toISOString().slice(0, 10),
      "date_longue": now.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
      logo: `<img src="/brand/EduGabon-logo.svg" alt="" style="height:54px" />`,
      signature: `<span style="display:inline-block;min-width:190px;border-bottom:1px solid #12355B;text-align:center;padding-bottom:26px">Signature</span>`,
      cachet: `<span style="display:inline-block;width:118px;height:118px;border:2px solid #0E8F6E;border-radius:50%;color:#0E8F6E;font:700 10px/1.2 'Helvetica Neue',Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;display:flex;align-items:center;justify-content:center;text-align:center;opacity:.85">Cachet<br/>de l'établissement</span>`,
      qr: "",
    };

    // QR de vérification du document (lecture hors ligne du code).
    if (student?.matricule) {
      try {
        const payload = JSON.stringify({ t: tpl.kind, m: student.matricule, d: now.toISOString().slice(0, 10) });
        const dataUrl = await QRCode.toDataURL(payload, { width: 132, margin: 1, color: { dark: "#12355B", light: "#FFFFFF" } });
        vars.qr = `<img src="${dataUrl}" alt="QR" style="width:110px;height:110px" />`;
      } catch {
        vars.qr = `<span style="display:inline-block;width:110px;height:110px;border:1px dashed #12355B"></span>`;
      }
    }
    if (!vars.qr) vars.qr = `<span style="display:inline-block;width:110px;height:110px;border:1px dashed #12355B"></span>`;

    const bodyHtml = tpl.content
      ? fill(tpl.content, vars).replace(/\n/g, "<br/>")
      : `<p style="color:#5B6B84">Modèle fichier : ${esc(tpl.file_name ?? "")}. Ce fichier fait foi ; les données ci-dessous sont celles de l'élève sélectionné.</p>
         <ul><li>Élève : <strong>${esc(vars["eleve.nom_complet"])}</strong></li>
         <li>Matricule : <strong>${esc(vars["eleve.matricule"])}</strong></li>
         <li>Classe : <strong>${esc(vars["classe.nom"])}</strong></li>
         <li>Parent : <strong>${esc(vars["parent.nom"])}</strong> (${esc(vars["parent.telephone"])})</li></ul>`;

    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8" />
<title>${esc(tpl.name)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #F7F3EA; color: #12355B;
         font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; }
  .sheet { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 18mm;
           background: #fff; border: 1px solid rgba(18,53,91,.14); }
  header { display: flex; justify-content: space-between; align-items: flex-start;
           gap: 24px; border-bottom: 2px solid #12355B; padding-bottom: 12px; }
  .school { text-align: right; font-size: 12px; line-height: 1.6; }
  h1 { font-size: 22px; font-weight: 800; letter-spacing: -.02em; margin: 22px 0 4px; text-align: center; }
  .kicker { font-size: 10px; letter-spacing: .24em; text-transform: uppercase;
            text-align: center; color: #0E8F6E; font-weight: 700; }
  .content { margin-top: 22px; font-size: 13.5px; line-height: 1.75; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
  th, td { border: 1px solid rgba(18,53,91,.2); padding: 7px 9px; text-align: left; }
  th { background: #F7F3EA; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; }
  footer { margin-top: 40px; display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; }
  .stamp { font-size: 11px; opacity: .75; }
</style></head><body><div class="sheet">
  <header>
    <div>${vars.logo}</div>
    <div class="school">
      <strong>${esc(vars["etablissement.nom"])}</strong><br/>
      ${esc(vars["etablissement.ville"])} · ${esc(vars["etablissement.adresse"])}<br/>
      ${esc(vars["etablissement.telephone"])}<br/>
      Année scolaire ${esc(vars["annee_scolaire"])}
    </div>
  </header>
  <div class="kicker">${esc(tpl.kind)}</div>
  <h1>${esc(tpl.name)}</h1>
  <div class="content">${bodyHtml}</div>
  <footer>
    <div>${vars.cachet}<div class="stamp">Fait le ${esc(vars.date_longue)}</div></div>
    <div style="text-align:center">${vars.qr}<div class="stamp">Vérification</div></div>
    <div style="text-align:center">${vars.signature}<div class="stamp">Direction</div></div>
  </footer>
</div></body></html>`;

    return NextResponse.json({
      ok: true,
      html,
      title: tpl.name,
      has_file: Boolean(tpl.file_data),
      file_name: tpl.file_name,
      file_data: tpl.file_data,
      meta: {
        etablissement: vars["etablissement.nom"],
        eleve: vars["eleve.nom_complet"],
        classe: vars["classe.nom"],
        annee: vars["annee_scolaire"],
        date: vars.date,
      },
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
