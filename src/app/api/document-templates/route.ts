import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { documentTemplates, documentTemplateVersions } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/**
 * CENTRE ADMINISTRATIF DOCUMENTAIRE — modèles de référence.
 *
 * GET    ?versions=<id>   → historique des versions d'un modèle
 * GET    ?include=archived&category_id=… → liste
 * POST                          → dépôt d'un modèle (version 1)
 * PUT                           → modification / remplacement / archivage
 *                                 (crée automatiquement une version)
 * DELETE ?id=…                  → suppression
 *
 * Confidentialité : un modèle `confidential` n'est listé/lisible que
 * avec `documents.manage` (permission stricte).
 */

const MAX_FILE = 2_500_000;
const KINDS = ["BULLETIN", "CONVOCATION", "EXCLUSION", "CARTE_ELEVE", "CERTIFICAT", "ATTESTATION", "DISCIPLINAIRE", "AUTRE"];

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET(req: NextRequest) {
  const actor = await requirePermission(req, "documents.read");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  try {
    const url = new URL(req.url);
    const versionOf = url.searchParams.get("versions");
    const canSeeConfidential = actor.actor.permissions.includes("documents.manage");
    const isSuper = actor.actor.role === "SUPER_ADMIN";
    if (versionOf) {
      const parentRows = await db
        .select({
          id: documentTemplates.id,
          confidential: documentTemplates.confidential,
          school_id: documentTemplates.school_id,
        })
        .from(documentTemplates)
        .where(eq(documentTemplates.id, versionOf))
        .limit(1);
      if (!parentRows.length) {
        return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });
      }
      if (!isSuper && parentRows[0].school_id && parentRows[0].school_id !== actor.actor.schoolId) {
        return NextResponse.json({ error: "Accès refusé : modèle d'un autre établissement." }, { status: 403 });
      }
      if (parentRows[0].confidential && !canSeeConfidential) {
        return NextResponse.json({ error: "Document confidentiel : permission refusée." }, { status: 403 });
      }
      const rows = await db
        .select()
        .from(documentTemplateVersions)
        .where(eq(documentTemplateVersions.template_id, versionOf))
        .orderBy(desc(documentTemplateVersions.version));
      return NextResponse.json({ rows });
    }

    const includeArchived = url.searchParams.get("include") === "archived";
    const categoryId = url.searchParams.get("category_id");
    const kindFilter = url.searchParams.get("kind")?.trim().toUpperCase();

    const conds = [];
    if (!includeArchived) conds.push(eq(documentTemplates.archived, false));
    if (categoryId) conds.push(eq(documentTemplates.category_id, categoryId));
    if (kindFilter && KINDS.includes(kindFilter)) conds.push(eq(documentTemplates.kind, kindFilter));
    if (!canSeeConfidential) conds.push(eq(documentTemplates.confidential, false));
    // Isolation multi-établissement tout en conservant les modèles globaux (school_id NULL).
    if (!isSuper) {
      if (actor.actor.schoolId) {
        conds.push(or(isNull(documentTemplates.school_id), eq(documentTemplates.school_id, actor.actor.schoolId)));
      } else {
        conds.push(isNull(documentTemplates.school_id));
      }
    }

    const rows = await db
      .select()
      .from(documentTemplates)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(documentTemplates.created_at));

    return NextResponse.json({ rows, can_see_confidential: canSeeConfidential });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "documents.manage");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const body = await safeParseJson<Record<string, unknown>>(req);
  if (!body.ok) return body.response;
  const d = body.data ?? {};

  const kind = String(d.kind ?? "AUTRE").toUpperCase();
  const name = String(d.name ?? "").trim();
  if (!KINDS.includes(kind)) return NextResponse.json({ error: "Type de document inconnu." }, { status: 400 });
  if (!name) return NextResponse.json({ error: "Le nom du modèle est requis." }, { status: 400 });

  const fileData = d.file_data ? String(d.file_data) : null;
  if (fileData && fileData.length > MAX_FILE) {
    return NextResponse.json({ error: "Fichier trop volumineux (2 Mo maximum)." }, { status: 413 });
  }
  if (!fileData && !String(d.content ?? "").trim()) {
    return NextResponse.json({ error: "Déposez un fichier ou saisissez un contenu de référence." }, { status: 400 });
  }

  try {
    const isSuper = actor.actor.role === "SUPER_ADMIN";
    if (!isSuper && !actor.actor.schoolId) {
      return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
    }
    const targetSchoolId = isSuper ? (d.school_id ? String(d.school_id).trim() : null) : actor.actor.schoolId;
    const now = new Date().toISOString();
    const isDefault = Boolean(d.is_default);
    if (isDefault) {
      const schoolScope = targetSchoolId ? eq(documentTemplates.school_id, targetSchoolId) : isNull(documentTemplates.school_id);
      await db
        .update(documentTemplates)
        .set({ is_default: false, updated_at: now })
        .where(and(eq(documentTemplates.kind, kind), schoolScope));
    }
    const [row] = await db
      .insert(documentTemplates)
      .values({
        id: newId(),
        kind,
        category_id: d.category_id ? String(d.category_id) : null,
        name,
        description: d.description ? String(d.description) : null,
        version: 1,
        archived: false,
        confidential: Boolean(d.confidential),
        file_name: d.file_name ? String(d.file_name) : null,
        file_type: d.file_type ? String(d.file_type) : null,
        file_data: fileData,
        content: String(d.content ?? "") || null,
        is_default: isDefault,
        school_id: targetSchoolId,
        created_by: actor.actor.userId,
        created_at: now,
        updated_at: now,
      })
      .returning();
    return NextResponse.json({ ok: true, row }, { status: 201 });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function PUT(req: NextRequest) {
  const actor = await requirePermission(req, "documents.manage");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });

  const body = await safeParseJson<Record<string, unknown>>(req);
  if (!body.ok) return body.response;
  const d = body.data ?? {};
  const id = String(d.id ?? "");
  if (!id) return NextResponse.json({ error: "Identifiant requis." }, { status: 400 });

  try {
    const existing = await db.select().from(documentTemplates).where(eq(documentTemplates.id, id)).limit(1);
    const current = existing[0];
    if (!current) return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });

    const isSuper = actor.actor.role === "SUPER_ADMIN";
    if (!isSuper && (!actor.actor.schoolId || current.school_id !== actor.actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : modèle hors de votre établissement." }, { status: 403 });
    }

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { updated_at: now };
    let bumped = false;

    const nextName = d.name !== undefined ? String(d.name).trim() : undefined;
    const nextContent = d.content !== undefined ? String(d.content) : undefined;
    const nextFile = d.file_data !== undefined ? (d.file_data ? String(d.file_data) : null) : undefined;
    const nextDescription = d.description !== undefined ? String(d.description) : undefined;

    if (nextName) patch.name = nextName;
    if (nextDescription !== undefined) patch.description = nextDescription || null;
    if (nextContent !== undefined && nextContent !== (current.content ?? "")) {
      patch.content = nextContent || null;
      bumped = true;
    }
    if (nextFile !== undefined && nextFile !== (current.file_data ?? "")) {
      patch.file_data = nextFile;
      patch.file_name = d.file_name !== undefined ? String(d.file_name) : current.file_name;
      patch.file_type = d.file_type !== undefined ? String(d.file_type) : current.file_type;
      bumped = true;
    }
    if (d.archived !== undefined) patch.archived = Boolean(d.archived);
    if (d.confidential !== undefined) patch.confidential = Boolean(d.confidential);
    if (d.category_id !== undefined) patch.category_id = d.category_id ? String(d.category_id) : null;
    if (d.is_default === true) {
      patch.is_default = true;
      const schoolScope = current.school_id ? eq(documentTemplates.school_id, current.school_id) : isNull(documentTemplates.school_id);
      await db
        .update(documentTemplates)
        .set({ is_default: false, updated_at: now })
        .where(and(eq(documentTemplates.kind, current.kind), ne(documentTemplates.id, id), schoolScope));
    } else if (d.is_default === false) {
      patch.is_default = false;
    }

    const nextVersion = bumped ? (current.version ?? 1) + 1 : (current.version ?? 1);
    patch.version = nextVersion;

    if (bumped) {
      await db.insert(documentTemplateVersions).values({
        id: newId(),
        template_id: id,
        version: current.version ?? 1,
        name: current.name,
        description: current.description,
        file_name: current.file_name,
        file_type: current.file_type,
        file_data: current.file_data,
        content: current.content,
        note: String(d.note ?? "Remplacement du modèle"),
        created_by: actor.actor.userId,
        created_at: now,
      });
    }

    const [row] = await db.update(documentTemplates).set(patch).where(eq(documentTemplates.id, id)).returning();
    return NextResponse.json({ ok: true, row, version: nextVersion, versioned: bumped });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function DELETE(req: NextRequest) {
  const actor = await requirePermission(req, "documents.manage");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Identifiant requis." }, { status: 400 });
    const existing = await db.select({ id: documentTemplates.id, school_id: documentTemplates.school_id }).from(documentTemplates).where(eq(documentTemplates.id, id)).limit(1);
    if (!existing.length) return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });
    const isSuper = actor.actor.role === "SUPER_ADMIN";
    if (!isSuper && (!actor.actor.schoolId || existing[0].school_id !== actor.actor.schoolId)) {
      return NextResponse.json({ error: "Accès refusé : modèle hors de votre établissement." }, { status: 403 });
    }
    await db.delete(documentTemplateVersions).where(eq(documentTemplateVersions.template_id, id));
    await db.delete(documentTemplates).where(eq(documentTemplates.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return internalErrorResponse(error);
  }
}
