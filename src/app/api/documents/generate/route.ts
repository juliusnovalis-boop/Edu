import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import {
  appUsers,
  attendance,
  classes,
  documentTemplates,
  establishments,
  grades,
  parentStudentLinks,
  students,
  subjects,
  teacherClassAssignments,
  teachers,
} from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { getStrictActiveSchoolYear } from "@/lib/server/academic-year";
import { ROLES } from "@/lib/server/rbac";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * MOTEUR DE GÉNÉRATION DOCUMENTAIRE
 *
 * POST { template_id, student_id?, class_id?, term?, extra? }
 *  → remplit les emplacements réservés du modèle avec les données
 *    réelles (établissement, année scolaire active, élève, parent, classe,
 *    notes, coefficients, moyennes, rang, appréciations, absences, date)
 *    et renvoie un HTML imprimable au format A4, avec logo / signature /
 *    cachet / QR Code.
 *
 * Sécurité :
 *  - Un modèle confidentiel exige `documents.manage`.
 *  - Anti-IDOR strict sur `student_id` :
 *      • STUDENT → lui-même uniquement ;
 *      • PARENT  → enfant lié via `parent_student_links` uniquement ;
 *      • TEACHER → élève inscrit dans l'une de ses classes affectées ;
 *      • ADMIN / SUPER_ADMIN → autorisé.
 *  - Échappement HTML systématique de toutes les données dynamiques.
 *  - Aucun modèle personnalisé d'établissement n'est jamais écrasé.
 */

const TERM_LABELS: Record<string, string> = {
  T1: "Trimestre 1",
  T2: "Trimestre 2",
  T3: "Trimestre 3",
  P1: "Palier 1",
  P2: "Palier 2",
  P3: "Palier 3",
  P4: "Palier 4",
  P5: "Palier 5",
  all: "Année complète",
};

function mentionFor(avg: number): string {
  if (avg >= 16) return "Très bien";
  if (avg >= 14) return "Bien";
  if (avg >= 12) return "Assez bien";
  if (avg >= 10) return "Passable";
  return "Insuffisant";
}

function gradeTo20(value: unknown, maxValue: unknown): number {
  const v = Number(value ?? 0);
  const m = Number(maxValue ?? 20) || 20;
  if (!Number.isFinite(v)) return 0;
  return (v / m) * 20;
}

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const RAW_HTML_KEYS = new Set([
  "logo",
  "signature",
  "cachet",
  "qr",
  "bulletin.tableau",
  "bulletin.lignes",
]);

/**
 * Liste blanche stricte des clés libres que le client peut transmettre dans `extra`.
 * Toute variable officielle (année scolaire, élève, classe, établissement, notes, QR, etc.)
 * est exclusivement construite côté serveur et ne peut jamais être injectée ou surchargée.
 */
const ALLOWED_EXTRA_KEYS = new Set([
  "motif",
  "objet",
  "observations",
  "observation",
  "commentaire",
  "commentaires",
  "destinataire",
  "reference",
  "lieu",
  "message",
  "periode_texte",
  "heure_rdv",
  "date_rdv",
]);

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-z0-9_.]+)\s*\}\}/gi, (whole, key: string) => {
    const k = key.toLowerCase();
    if (!(k in vars)) return whole;
    return RAW_HTML_KEYS.has(k) ? vars[k] : esc(vars[k]);
  });
}

type BulletinSummary = {
  term: string;
  termLabel: string;
  lines: {
    subjectName: string;
    count: number;
    moyenne: number;
    coefficient: number;
    points: number;
    appreciation: string;
  }[];
  totalNotes: number;
  totalCoef: number;
  totalPoints: number;
  generalAvg: number;
  rank: number;
  totalRanked: number;
  mention: string;
  absences: number;
  retards: number;
  tableHtml: string;
  appreciationsSummary: string;
};

async function computeBulletinData(
  studentRow: Record<string, unknown>,
  term: string,
): Promise<BulletinSummary> {
  const sid = String(studentRow.id ?? "");
  const classId = studentRow.class_id ? String(studentRow.class_id) : "";
  const schoolId = studentRow.school_id ? String(studentRow.school_id) : null;
  const safeTerm = TERM_LABELS[term] ? term : "T1";

  const [allSubjects, studentGrades, attendanceRows] = await Promise.all([
    schoolId ? db.select().from(subjects).where(eq(subjects.school_id, schoolId)) : db.select().from(subjects),
    db.select().from(grades).where(eq(grades.student_id, sid)),
    db.select({ status: attendance.status }).from(attendance).where(eq(attendance.student_id, sid)),
  ]);

  const subjectById = new Map(allSubjects.map((s) => [s.id, s]));
  const ownTermGrades =
    safeTerm === "all" ? studentGrades : studentGrades.filter((g) => String(g.term ?? "") === safeTerm);

  const lines: BulletinSummary["lines"] = [];
  for (const subj of allSubjects) {
    const sg = ownTermGrades.filter((g) => g.subject_id === subj.id);
    if (!sg.length) continue;
    const avg = sg.reduce((acc, g) => acc + gradeTo20(g.value, g.max_value), 0) / sg.length;
    const coef = Number(subj.coefficient ?? 1) || 1;
    const app = sg.find((g) => g.appreciation && String(g.appreciation).trim())?.appreciation ?? "";
    lines.push({
      subjectName: subj.name ?? "Matière",
      count: sg.length,
      moyenne: avg,
      coefficient: coef,
      points: avg * coef,
      appreciation: app ? String(app) : mentionFor(avg),
    });
  }
  lines.sort((a, b) => a.subjectName.localeCompare(b.subjectName, "fr"));

  const totalNotes = lines.reduce((s, l) => s + l.count, 0);
  const totalCoef = lines.reduce((s, l) => s + l.coefficient, 0);
  const totalPoints = lines.reduce((s, l) => s + l.points, 0);
  const generalAvg = totalCoef > 0 ? totalPoints / totalCoef : 0;

  // Classement dans la même classe à partir des vraies notes.
  let rank = 0;
  let totalRanked = 0;
  if (classId) {
    const peers = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.class_id, classId));
    const peerIds = peers.map((p) => p.id);
    if (peerIds.length) {
      const peerGrades = await db
        .select()
        .from(grades)
        .where(inArray(grades.student_id, peerIds));
      const peerTermGrades =
        safeTerm === "all" ? peerGrades : peerGrades.filter((g) => String(g.term ?? "") === safeTerm);

      const scores: { id: string; avg: number }[] = [];
      for (const pid of peerIds) {
        const pg = peerTermGrades.filter((g) => g.student_id === pid);
        if (!pg.length) continue;
        let pts = 0;
        let coefs = 0;
        const grouped = new Map<string, typeof pg>();
        for (const g of pg) {
          const list = grouped.get(g.subject_id ?? "") ?? [];
          list.push(g);
          grouped.set(g.subject_id ?? "", list);
        }
        for (const [subjId, list] of grouped.entries()) {
          const subj = subjectById.get(subjId);
          if (!subj) continue;
          const m = list.reduce((a, g) => a + gradeTo20(g.value, g.max_value), 0) / list.length;
          const c = Number(subj.coefficient ?? 1) || 1;
          pts += m * c;
          coefs += c;
        }
        if (coefs > 0) scores.push({ id: pid, avg: pts / coefs });
      }
      scores.sort((a, b) => b.avg - a.avg);
      totalRanked = scores.length;
      const idx = scores.findIndex((s) => s.id === sid);
      rank = idx >= 0 ? idx + 1 : 0;
    }
  }

  const absences = attendanceRows.filter((a) => String(a.status ?? "").toLowerCase() === "absent").length;
  const retards = attendanceRows.filter((a) => String(a.status ?? "").toLowerCase() === "retard").length;

  const tableHtml = lines.length
    ? `<table>
        <thead>
          <tr>
            <th>Matière</th>
            <th style="text-align:center">Notes</th>
            <th style="text-align:center">Moyenne /20</th>
            <th style="text-align:center">Coef.</th>
            <th style="text-align:center">Points</th>
            <th>Appréciation</th>
          </tr>
        </thead>
        <tbody>
          ${lines
            .map(
              (l) => `<tr>
            <td><strong>${esc(l.subjectName)}</strong></td>
            <td style="text-align:center">${l.count}</td>
            <td style="text-align:center"><strong>${l.moyenne.toFixed(2)}</strong></td>
            <td style="text-align:center">${l.coefficient}</td>
            <td style="text-align:center">${l.points.toFixed(2)}</td>
            <td>${esc(l.appreciation)}</td>
          </tr>`,
            )
            .join("")}
        </tbody>
        <tfoot>
          <tr style="background:#F7F3EA;font-weight:700">
            <td>MOYENNE GÉNÉRALE</td>
            <td style="text-align:center">${totalNotes}</td>
            <td style="text-align:center">${generalAvg.toFixed(2)}</td>
            <td style="text-align:center">${totalCoef}</td>
            <td style="text-align:center">${totalPoints.toFixed(2)}</td>
            <td>${esc(mentionFor(generalAvg))}</td>
          </tr>
        </tfoot>
      </table>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:14px;font-size:12px">
        <div style="flex:1;min-width:130px;padding:10px 12px;border:1px solid rgba(18,53,91,.18);background:#F7F3EA">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#5B6B84">Moyenne générale</div>
          <div style="font-size:18px;font-weight:800;color:#12355B">${generalAvg.toFixed(2)} / 20</div>
        </div>
        <div style="flex:1;min-width:130px;padding:10px 12px;border:1px solid rgba(18,53,91,.18);background:#F7F3EA">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#5B6B84">Rang</div>
          <div style="font-size:18px;font-weight:800;color:#12355B">${rank > 0 ? `${rank === 1 ? "1er" : `${rank}e`} / ${totalRanked}` : "—"}</div>
        </div>
        <div style="flex:1;min-width:130px;padding:10px 12px;border:1px solid rgba(18,53,91,.18);background:#F7F3EA">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#5B6B84">Mention</div>
          <div style="font-size:16px;font-weight:800;color:#0E8F6E">${esc(mentionFor(generalAvg))}</div>
        </div>
        <div style="flex:1;min-width:130px;padding:10px 12px;border:1px solid rgba(18,53,91,.18);background:#F7F3EA">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#5B6B84">Assiduité</div>
          <div style="font-size:13px;font-weight:700;color:#12355B">${absences} abs. · ${retards} ret.</div>
        </div>
      </div>`
    : `<p style="color:#5B6B84;font-style:italic">Aucune note enregistrée pour ${esc(TERM_LABELS[safeTerm] ?? safeTerm)}.</p>`;

  const appreciationsSummary = lines.map((l) => `${l.subjectName} : ${l.appreciation}`).join(" | ");

  return {
    term: safeTerm,
    termLabel: TERM_LABELS[safeTerm] ?? safeTerm,
    lines,
    totalNotes,
    totalCoef,
    totalPoints,
    generalAvg,
    rank,
    totalRanked,
    mention: lines.length ? mentionFor(generalAvg) : "—",
    absences,
    retards,
    tableHtml,
    appreciationsSummary,
  };
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "documents.read");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const body = await safeParseJson<{
    template_id?: string;
    student_id?: string;
    class_id?: string;
    school_id?: string;
    term?: string;
    extra?: Record<string, string>;
  }>(req);
  if (!body.ok) return body.response;
  const { template_id, student_id, class_id, school_id: bodySchoolId, term, extra } = body.data ?? {};
  if (!template_id) return NextResponse.json({ error: "Modèle requis." }, { status: 400 });

  try {
    const tplRows = await db.select().from(documentTemplates).where(eq(documentTemplates.id, String(template_id))).limit(1);
    const tpl = tplRows[0];
    if (!tpl) return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });
    const isSuper = actor.actor.role === ROLES.SUPER_ADMIN;
    const isParent = actor.actor.role === ROLES.PARENT;
    const isStudent = actor.actor.role === ROLES.STUDENT;
    if (tpl.confidential && !actor.actor.permissions.includes("documents.manage")) {
      return NextResponse.json({ error: "Document confidentiel : permission refusée." }, { status: 403 });
    }

    let student: Record<string, unknown> | null = null;
    let klass: Record<string, unknown> | null = null;
    let parentName = "";
    let parentPhone = "";

    if (student_id) {
      const sid = String(student_id);
      const rows = await db.select().from(students).where(eq(students.id, sid)).limit(1);
      student = (rows[0] as Record<string, unknown>) ?? null;
      if (!student) {
        return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
      }
      // Contrôle anti-IDOR strict :
      //  • PARENT  → enfant légitimement lié via parent_student_links (multi-écoles autorisé) ;
      //  • STUDENT → sa propre fiche dans son établissement ;
      //  • TEACHER → élève inscrit dans ses classes affectées du même établissement ;
      //  • ADMIN   → élève de son établissement.
      if (isParent) {
        const ownLink = await db
          .select({ id: parentStudentLinks.id })
          .from(parentStudentLinks)
          .where(and(eq(parentStudentLinks.student_id, sid), eq(parentStudentLinks.parent_user_id, actor.actor.userId)))
          .limit(1);
        if (!ownLink.length) {
          return NextResponse.json({ error: "Accès refusé à ce dossier élève." }, { status: 403 });
        }
      } else if (!isSuper && (!actor.actor.schoolId || String(student.school_id ?? "") !== actor.actor.schoolId)) {
        return NextResponse.json({ error: "Accès refusé : élève hors de votre établissement." }, { status: 403 });
      }
      if (isStudent && String(student.user_id ?? "") !== actor.actor.userId) {
        return NextResponse.json({ error: "Accès refusé à ce dossier élève." }, { status: 403 });
      }
      if (actor.actor.role === ROLES.TEACHER) {
        const prof = await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.user_id, actor.actor.userId)).limit(1);
        if (!prof.length) {
          return NextResponse.json({ error: "Accès refusé : profil enseignant introuvable." }, { status: 403 });
        }
        const assigned = await db
          .select({ class_id: teacherClassAssignments.class_id })
          .from(teacherClassAssignments)
          .where(eq(teacherClassAssignments.teacher_id, prof[0].id));
        const allowedClasses = new Set(assigned.map((a) => String(a.class_id ?? "")).filter(Boolean));
        if (!student.class_id || !allowedClasses.has(String(student.class_id))) {
          return NextResponse.json({ error: "Accès refusé : élève hors de vos classes affectées." }, { status: 403 });
        }
      }

      parentName = String(student.parent_name ?? "");
      parentPhone = String(student.parent_phone ?? "");
      const links = await db.select().from(parentStudentLinks).where(eq(parentStudentLinks.student_id, sid)).limit(1);
      if (links.length) {
        const parents = await db.select().from(appUsers).where(eq(appUsers.id, links[0].parent_user_id)).limit(1);
        if (parents.length) parentName = parents[0].full_name ?? parentName;
      }
      if (student.class_id) {
        const c = await db.select().from(classes).where(eq(classes.id, String(student.class_id))).limit(1);
        klass = (c[0] as Record<string, unknown>) ?? null;
        if (klass) {
          const effectif = await db.select({ id: students.id }).from(students).where(eq(students.class_id, String(student.class_id)));
          klass.effectif = effectif.length;
        }
      }
    }

    // Vérification du modèle après résolution éventuelle d'un enfant lié (parent multi-écoles légitime).
    const authorizedStudentSchoolId = student?.school_id ? String(student.school_id) : null;
    if (!isSuper && tpl.school_id) {
      const allowedTemplateSchool =
        tpl.school_id === actor.actor.schoolId ||
        (isParent && authorizedStudentSchoolId !== null && tpl.school_id === authorizedStudentSchoolId);
      if (!allowedTemplateSchool) {
        return NextResponse.json({ error: "Accès refusé : modèle d'un autre établissement." }, { status: 403 });
      }
    }

    // Pour STUDENT et PARENT, ne jamais faire confiance à un class_id fourni seul par le client.
    if (!student && class_id) {
      if (isStudent || isParent) {
        return NextResponse.json(
          { error: "Accès refusé : veuillez sélectionner un dossier élève autorisé." },
          { status: 403 },
        );
      }
      const c = await db.select().from(classes).where(eq(classes.id, String(class_id))).limit(1);
      klass = (c[0] as Record<string, unknown>) ?? null;
      if (klass && !isSuper && (!actor.actor.schoolId || String(klass.school_id ?? "") !== actor.actor.schoolId)) {
        return NextResponse.json({ error: "Accès refusé : classe hors de votre établissement." }, { status: 403 });
      }
      if (klass && actor.actor.role === ROLES.TEACHER) {
        const prof = await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.user_id, actor.actor.userId)).limit(1);
        if (!prof.length) {
          return NextResponse.json({ error: "Accès refusé : profil enseignant introuvable." }, { status: 403 });
        }
        const assigned = await db
          .select({ class_id: teacherClassAssignments.class_id })
          .from(teacherClassAssignments)
          .where(eq(teacherClassAssignments.teacher_id, prof[0].id));
        const allowedClasses = new Set(assigned.map((a) => String(a.class_id ?? "")).filter(Boolean));
        if (!allowedClasses.has(String(class_id))) {
          return NextResponse.json({ error: "Accès refusé : classe hors de vos classes affectées." }, { status: 403 });
        }
      }
      if (klass) {
        const effectif = await db.select({ id: students.id }).from(students).where(eq(students.class_id, String(class_id)));
        klass.effectif = effectif.length;
      }
    }

    const requestedSchoolId = bodySchoolId ? String(bodySchoolId).trim() : null;
    if (!isSuper && requestedSchoolId && requestedSchoolId !== actor.actor.schoolId && !(isParent && authorizedStudentSchoolId === requestedSchoolId)) {
      return NextResponse.json({ error: "Accès refusé : établissement non autorisé." }, { status: 403 });
    }

    const effectiveSchoolId =
      authorizedStudentSchoolId ??
      (klass?.school_id ? String(klass.school_id) : null) ??
      (isSuper ? requestedSchoolId : actor.actor.schoolId) ??
      null;

    if (!effectiveSchoolId) {
      return NextResponse.json(
        { error: "Établissement cible requis pour générer ce document." },
        { status: 400 },
      );
    }

    // Cohérence entre le modèle et l'établissement résolu.
    if (tpl.school_id && tpl.school_id !== effectiveSchoolId) {
      return NextResponse.json(
        { error: "Accès refusé : modèle d'un autre établissement." },
        { status: 403 },
      );
    }

    const establishmentRows = await db
      .select()
      .from(establishments)
      .where(eq(establishments.id, effectiveSchoolId))
      .limit(1);
    const establishment = establishmentRows[0] ?? null;
    if (!establishment) {
      return NextResponse.json({ error: "Établissement introuvable." }, { status: 400 });
    }

    // Résolution STRICTE de l'année scolaire active :
    // exclusivement `academic_years` WHERE school_id = effectiveSchoolId AND status = 'ACTIVE'.
    const activeSchoolYear = await getStrictActiveSchoolYear(effectiveSchoolId);
    if (!activeSchoolYear) {
      return NextResponse.json(
        { error: "Aucune année scolaire active n'est configurée pour cet établissement." },
        { status: 409 },
      );
    }

    const requestedTerm = String(term ?? extra?.term ?? "T1");
    const bulletin = student ? await computeBulletinData(student, requestedTerm) : null;

    const studentFullName = `${String(student?.last_name ?? "")} ${String(student?.first_name ?? "")}`.trim();
    const className = String(klass?.name ?? "");
    const studentMatricule = String(student?.matricule ?? "");
    const avgDisplay = bulletin ? bulletin.generalAvg.toFixed(2) : "—";

    const now = new Date();
    const vars: Record<string, string> = {
      "etablissement.nom": String(establishment.name ?? "Établissement"),
      "etablissement.ville": String(establishment.city ?? ""),
      "etablissement.adresse": String(establishment.address ?? ""),
      "etablissement.telephone": String(establishment.phone ?? ""),
      "etablissement.email": String(establishment.email ?? ""),
      "etablissement.directeur": String(establishment.director_name ?? ""),
      "eleve": studentFullName,
      "eleve.nom": String(student?.last_name ?? ""),
      "eleve.prenom": String(student?.first_name ?? ""),
      "eleve.nom_complet": studentFullName,
      "eleve.date_naissance": String(student?.birth_date ?? ""),
      "eleve.matricule": studentMatricule,
      "matricule": studentMatricule,
      "eleve.sexe": String(student?.gender ?? "") === "F" ? "Féminin" : "Masculin",
      "eleve.absences": bulletin ? String(bulletin.absences) : "0",
      "eleve.retards": bulletin ? String(bulletin.retards) : "0",
      "parent": parentName,
      "parent.nom": parentName,
      "parent.telephone": parentPhone,
      "classe": className,
      "classe.nom": className,
      "classe.niveau": String(klass?.level ?? ""),
      "classe.effectif": String(klass?.effectif ?? ""),
      // Toutes les représentations de l'année scolaire sont strictement construites côté serveur.
      "annee_scolaire": activeSchoolYear,
      "annee": activeSchoolYear,
      "school_year": activeSchoolYear,
      "year": activeSchoolYear,
      "annee_active": activeSchoolYear,
      "date": now.toISOString().slice(0, 10),
      "date_longue": now.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
      // Variables dynamiques de bulletin (calculées côté serveur depuis la base réelle).
      "bulletin.periode": bulletin?.termLabel ?? (TERM_LABELS[requestedTerm] ?? requestedTerm),
      "bulletin.moyenne": avgDisplay,
      "moyenne": avgDisplay,
      "bulletin.moyenne_generale": bulletin ? `${avgDisplay}/20` : "—",
      "bulletin.rang": bulletin && bulletin.rank > 0 ? (bulletin.rank === 1 ? "1er" : `${bulletin.rank}e`) : "—",
      "bulletin.effectif": bulletin ? String(bulletin.totalRanked) : "—",
      "bulletin.rang_complet": bulletin && bulletin.rank > 0 ? `${bulletin.rank === 1 ? "1er" : `${bulletin.rank}e`} / ${bulletin.totalRanked}` : "—",
      "bulletin.mention": bulletin?.mention ?? "—",
      "bulletin.total_points": bulletin ? bulletin.totalPoints.toFixed(2) : "0.00",
      "bulletin.total_coefficients": bulletin ? String(bulletin.totalCoef) : "0",
      "bulletin.nb_notes": bulletin ? String(bulletin.totalNotes) : "0",
      "bulletin.appreciations": bulletin?.appreciationsSummary ?? "",
      "bulletin.absences": bulletin ? String(bulletin.absences) : "0",
      "bulletin.retards": bulletin ? String(bulletin.retards) : "0",
      "bulletin.tableau": bulletin?.tableHtml ?? "",
      "bulletin.lignes": bulletin?.tableHtml ?? "",
      logo: `<img src="/brand/EduGabon-logo.svg" alt="" style="height:54px" />`,
      signature: `<span style="display:inline-block;min-width:190px;border-bottom:1px solid #12355B;text-align:center;padding-bottom:26px">Signature</span>`,
      cachet: `<span style="display:inline-flex;width:118px;height:118px;border:2px solid #0E8F6E;border-radius:50%;color:#0E8F6E;font:700 10px/1.2 'Helvetica Neue',Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;align-items:center;justify-content:center;text-align:center;opacity:.85">Cachet<br/>de l'établissement</span>`,
      qr: "",
    };

    if (extra && typeof extra === "object") {
      for (const [k, v] of Object.entries(extra)) {
        const key = String(k).toLowerCase();
        if (ALLOWED_EXTRA_KEYS.has(key) && !(key in vars)) {
          vars[key] = String(v ?? "");
        }
      }
    }

    // QR de vérification du document (lecture hors ligne du code).
    if (student?.matricule) {
      try {
        const payload = JSON.stringify({
          t: tpl.kind,
          m: student.matricule,
          p: bulletin?.term ?? undefined,
          d: now.toISOString().slice(0, 10),
        });
        const dataUrl = await QRCode.toDataURL(payload, { width: 132, margin: 1, color: { dark: "#12355B", light: "#FFFFFF" } });
        vars.qr = `<img src="${dataUrl}" alt="QR" style="width:110px;height:110px" />`;
      } catch {
        vars.qr = `<span style="display:inline-block;width:110px;height:110px;border:1px dashed #12355B"></span>`;
      }
    }
    if (!vars.qr) vars.qr = `<span style="display:inline-block;width:110px;height:110px;border:1px dashed #12355B"></span>`;

    const hasTablePlaceholder =
      Boolean(tpl.content) && /\{\{\s*bulletin\.(tableau|lignes)\s*\}\}/i.test(String(tpl.content));

    let bodyHtml = "";
    if (tpl.content) {
      bodyHtml = fill(tpl.content, vars).replace(/\n/g, "<br/>");
      // Préserve intégralement le texte personnalisé de l'établissement tout en joignant le tableau réel pour les BULLETIN sans placeholder.
      if (tpl.kind === "BULLETIN" && bulletin && !hasTablePlaceholder) {
        bodyHtml += `<div style="margin-top:18px">${bulletin.tableHtml}</div>`;
      }
    } else if (tpl.kind === "BULLETIN" && bulletin) {
      bodyHtml = `<p style="color:#5B6B84">Modèle de référence : <strong>${esc(tpl.file_name ?? tpl.name)}</strong> — Élève : <strong>${esc(vars["eleve.nom_complet"])}</strong> · Classe : <strong>${esc(vars["classe.nom"])}</strong> · Période : <strong>${esc(bulletin.termLabel)}</strong></p>${bulletin.tableHtml}`;
    } else {
      bodyHtml = `<p style="color:#5B6B84">Modèle fichier : ${esc(tpl.file_name ?? "")}. Ce fichier fait foi ; les données ci-dessous sont celles de l'élève sélectionné.</p>
         <ul><li>Élève : <strong>${esc(vars["eleve.nom_complet"])}</strong></li>
         <li>Matricule : <strong>${esc(vars["eleve.matricule"])}</strong></li>
         <li>Classe : <strong>${esc(vars["classe.nom"])}</strong></li>
         <li>Parent : <strong>${esc(vars["parent.nom"])}</strong> (${esc(vars["parent.telephone"])})</li></ul>`;
    }

    const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8" />
<title>${esc(tpl.name)}${bulletin ? ` — ${esc(vars["eleve.nom_complet"])}` : ""}</title>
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
  .student-meta { margin-top: 16px; padding: 10px 14px; border: 1px solid rgba(18,53,91,.16);
                  background: #F7F3EA; display: flex; justify-content: space-between; gap: 16px; font-size: 12.5px; }
  .content { margin-top: 20px; font-size: 13.5px; line-height: 1.75; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12.5px; }
  th, td { border: 1px solid rgba(18,53,91,.2); padding: 7px 9px; text-align: left; }
  th { background: #F7F3EA; font-size: 10px; letter-spacing: .14em; text-transform: uppercase; }
  footer { margin-top: 40px; display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; }
  .stamp { font-size: 11px; opacity: .75; }
  @media print { body { background: #fff; } .sheet { margin: 0; border: none; width: auto; min-height: auto; } }
</style></head><body><div class="sheet">
  <header>
    <div>${vars.logo}</div>
    <div class="school">
      <strong>${esc(vars["etablissement.nom"])}</strong><br/>
      ${esc(vars["etablissement.ville"])}${vars["etablissement.adresse"] ? ` · ${esc(vars["etablissement.adresse"])}` : ""}<br/>
      ${esc(vars["etablissement.telephone"])}${vars["etablissement.telephone"] ? "<br/>" : ""}
      Année scolaire ${esc(vars["annee_scolaire"])}
    </div>
  </header>
  <div class="kicker">${esc(tpl.kind)}${bulletin ? ` · ${esc(bulletin.termLabel)}` : ""}</div>
  <h1>${esc(tpl.name)}</h1>
  ${
    student
      ? `<div class="student-meta">
           <div><strong>${esc(vars["eleve.nom_complet"])}</strong><br/>Matricule : ${esc(vars["eleve.matricule"] || "—")}</div>
           <div style="text-align:right">Classe : <strong>${esc(vars["classe.nom"] || "—")}</strong>${vars["classe.niveau"] ? ` (${esc(vars["classe.niveau"])})` : ""}<br/>Effectif : ${esc(vars["classe.effectif"] || "—")}</div>
         </div>`
      : ""
  }
  <div class="content">${bodyHtml}</div>
  <footer>
    <div>${vars.cachet}<div class="stamp">Fait le ${esc(vars.date_longue)}</div></div>
    <div style="text-align:center">${vars.qr}<div class="stamp">Vérification</div></div>
    <div style="text-align:center">${vars.signature}<div class="stamp">${esc(vars["etablissement.directeur"] || "Direction")}</div></div>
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
        periode: bulletin?.termLabel ?? null,
        moyenne: bulletin ? Number(bulletin.generalAvg.toFixed(2)) : null,
        rang: bulletin?.rank ?? null,
        effectif: bulletin?.totalRanked ?? null,
        absences: bulletin?.absences ?? null,
        retards: bulletin?.retards ?? null,
        date: vars.date,
      },
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
