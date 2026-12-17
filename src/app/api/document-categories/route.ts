import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentCategories } from "@/db/schema";
import { requirePermission } from "@/lib/server/auth";
import { internalErrorResponse, safeParseJson } from "@/lib/server/security";

export const dynamic = "force-dynamic";

/** Catégories documentaires personnalisées de l'établissement. */

export async function GET(req: NextRequest) {
  const actor = await requirePermission(req, "documents.read");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  try {
    const rows = await db.select().from(documentCategories).orderBy(asc(documentCategories.name));
    return NextResponse.json({ rows });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  const actor = await requirePermission(req, "documents.manage");
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: actor.status });
  const body = await safeParseJson<{ name?: string; code?: string; description?: string }>(req);
  if (!body.ok) return body.response;
  const name = String(body.data?.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "Nom de catégorie requis." }, { status: 400 });
  try {
    const now = new Date().toISOString();
    const [row] = await db
      .insert(documentCategories)
      .values({
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        code: body.data?.code ? String(body.data.code).trim().toUpperCase() : null,
        description: body.data?.description ? String(body.data.description) : null,
        school_id: null,
        created_at: now,
      })
      .returning();
    return NextResponse.json({ ok: true, row }, { status: 201 });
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
    await db.delete(documentCategories).where(eq(documentCategories.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

