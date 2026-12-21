import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { appUsers } from "@/db/schema";
import { assertTable, countRows, wipeTable, bulkInsert, type TableName } from "@/lib/server/data";
import { buildSeedData, SEED_TABLES } from "@/lib/server/seed-data";
import { ensureAppDefaults } from "@/lib/server/ensure-defaults";
import { requirePermission } from "@/lib/server/auth";
import { PERMISSIONS } from "@/lib/server/rbac";
import { logAudit, AUDIT_ACTIONS } from "@/lib/server/audit";
import { bindRequestEnvironment } from "@/lib/server/environment";
import { getConfig } from "@/lib/server/env-config";
import { assertDatabaseTarget } from "@/db";
import { internalErrorResponse } from "@/lib/server/security";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const url = new URL(req.url);

  /* ── GARDE 1 : le seed est EXCLUSIVEMENT réservé à l'espace DEMO ──
   * La décision vient de la configuration serveur (APP_ENV), jamais d'un
   * cookie, d'un en-tête ou d'un chemin : ces derniers ne peuvent plus
   * choisir la base. Toute tentative en production est refusée AVANT
   * toute écriture. */
  const config = getConfig();
  if (config.appEnv !== "demo") {
    return NextResponse.json(
      { error: "Seed refusé : opération réservée à l'environnement de démonstration." },
      { status: 403 },
    );
  }

  /* ── GARDE 2 : la connexion doit réellement viser le schéma DEMO ── */
  try {
    const target = await assertDatabaseTarget();
    if (target.schema !== "public") {
      return NextResponse.json(
        { error: `Seed refusé : schéma cible « ${target.schema} » inattendu (attendu : public).` },
        { status: 403 },
      );
    }
  } catch (error) {
    return internalErrorResponse(error);
  }

  bindRequestEnvironment(req);
  const reset = url.searchParams.get("reset") === "1";
  /* ── GARDE 3 : le reset destructeur exige une confirmation explicite ── */
  if (reset && url.searchParams.get("confirm") !== "RESET_DEMO") {
    return NextResponse.json(
      { error: "Reset refusé : ajoutez confirm=RESET_DEMO pour confirmer la destruction du jeu de démonstration." },
      { status: 400 },
    );
  }

  /**
   * F-18 (pentest #2) : TOUTE exécution du seed écrit des données → la
   * permission SYSTEM_MANAGE est OBLIGATOIRE sur tous les chemins (reset ou
   * non), quels que soient les query params, headers ou l'environnement.
   * Un anonyme reçoit 401 ; un authentifié sans SYSTEM_MANAGE reçoit 403.
   */
  const auth = await requirePermission(req, PERMISSIONS.SYSTEM_MANAGE);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  await logAudit({
    actor_id: auth.actor.userId,
    actor_role: auth.actor.role,
    action: reset ? AUDIT_ACTIONS.SEED_RESET : "SEED_APPLIED",
    target_id: config.appEnv,
  });

  try {
    if (reset) {
      for (const table of SEED_TABLES) {
        await wipeTable(assertTable(table));
      }
      await db.delete(appUsers);
    }

    await ensureAppDefaults();

    const data = buildSeedData();
    const inserted: Record<string, number> = {};
    for (const table of SEED_TABLES) {
      const t = assertTable(table) as TableName;
      const count = await countRows(t);
      if (count === 0 && data[table]?.length) {
        await bulkInsert(t, data[table]);
        inserted[table] = data[table].length;
      } else {
        inserted[table] = 0;
      }
    }

    return NextResponse.json({ ok: true, reset, inserted });
  } catch (error) {
    console.error("[seed]", error);
    return NextResponse.json({ error: "Erreur interne lors de l'initialisation." }, { status: 500 });
  }
}
