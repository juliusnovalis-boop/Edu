/**
 * PROVISIONNEMENT EXPLICITE DU SUPER_ADMIN OFFICIEL — EduGabon (phase 1D.3).
 *
 *   APP_ENV=production node --experimental-strip-types scripts/provision-super-admin.ts
 *   APP_ENV=production node --experimental-strip-types scripts/provision-super-admin.ts --rotate
 *
 * GARDE-FOUS (tous testés) :
 *   1. refuse APP_ENV=demo                        → exit 3
 *   2. vérifie la cible (base, schéma=prod, rôle)  → exit 4
 *   3. exige SUPER_ADMIN_EMAIL + SUPER_ADMIN_PASSWORD (jamais de défaut) → exit 2
 *   4. refuse de créer un second SUPER_ADMIN       → exit 5
 *   5. hachage via hashPassword() existant (scrypt + sel)
 *   6. transaction + acquireAccountLock() (verrou commun, anti-doublon)
 *   7. journalise SANS secret
 *   8. n'écrit AUCUN mot de passe en clair ni dans un fichier
 *
 * Ce script n'est PAS exécuté en phase 1D.3 (interdiction).
 */
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { appUsers } from "../src/db/schema";
import { acquireAccountLock } from "../src/lib/server/account-lock";
import { hashPassword } from "../src/lib/server/security/password";
import { ConfigError, describeTarget, loadConfig, verifyDatabaseTarget } from "../src/lib/server/env-config";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loadDotEnv(): void {
  try {
    const text = readFileSync(new URL("../.env", import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) continue;
      if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    /* configuration fournie par le déploiement */
  }
}

function fail(code: string, message: string): never {
  console.error(`[provision-super-admin] ${code} : ${message}`);
  process.exit(code === "ALREADY_EXISTS" ? 5 : code === "BAD_ENV" ? 3 : code === "BAD_TARGET" ? 4 : 2);
}

async function main(): Promise<void> {
  loadDotEnv();

  let config;
  try {
    config = loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) fail("BAD_ENV", error.message);
    throw error;
  }

  // 1) Jamais en démonstration.
  if (config.appEnv !== "demo") {
    /* ok */
  } else {
    fail("BAD_ENV", "Provisionnement refusé : APP_ENV=demo (le SUPER_ADMIN officiel n'existe que dans prod).");
  }

  // 2) Identifiants obligatoires — aucun repli, aucun défaut.
  const email = (process.env.SUPER_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD ?? "";
  if (!email || !EMAIL_RE.test(email)) fail("MISSING_CREDENTIALS", "SUPER_ADMIN_EMAIL absent ou invalide.");
  if (!password) fail("MISSING_CREDENTIALS", "SUPER_ADMIN_PASSWORD absent.");
  if (password.length < 8) fail("MISSING_CREDENTIALS", "SUPER_ADMIN_PASSWORD trop court (8 caractères minimum).");

  const rotate = process.argv.includes("--rotate");
  const pool = new Pool({ connectionString: config.databaseUrl, max: 2, connectionTimeoutMillis: 10_000 });
  const db = drizzle(pool, { schema: { appUsers } });

  try {
    // 3) Cible réelle vérifiée AVANT toute écriture.
    const report = await verifyDatabaseTarget(config, pool);
    if (!report.ok) fail("BAD_TARGET", report.problems.join(" "));
    if (report.schema !== "prod") fail("BAD_TARGET", `schéma « ${report.schema} » ≠ prod.`);
    if (report.isSuperuser && !config.allowSuperuserDb) fail("BAD_TARGET", "rôle superuser refusé.");

    const result = await db.transaction(async (tx) => {
      await acquireAccountLock(tx);

      const existing = await tx.select().from(appUsers).where(eq(appUsers.login_id, email)).limit(1);
      const current = existing[0];

      if (current && current.role !== "SUPER_ADMIN") {
        return { status: "NOT_SUPER_ADMIN" as const };
      }
      if (current && !rotate) {
        return { status: "ALREADY_EXISTS" as const };
      }

      const hashed = await hashPassword(password);

      if (current) {
        await tx
          .update(appUsers)
          .set({ password_hash: hashed, updated_at: new Date().toISOString() })
          .where(eq(appUsers.id, current.id));
        return { status: "ROTATED" as const, id: current.id };
      }

      const id = `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      await tx.insert(appUsers).values({
        id,
        login_id: email,
        password_hash: hashed,
        full_name: "Super Administrateur",
        email,
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        school_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return { status: "CREATED" as const, id };
    });

    if (result.status === "ALREADY_EXISTS") {
      fail("ALREADY_EXISTS", `Un SUPER_ADMIN existe déjà (${email}) — utilisation de --rotate pour une rotation.`);
    }
    if (result.status === "NOT_SUPER_ADMIN") {
      fail("ALREADY_EXISTS", `Le compte ${email} existe mais n'est pas SUPER_ADMIN — aucune modification effectuée.`);
    }

    // Journalisation SANS secret (jamais le mot de passe ni le hash).
    console.log(
      `[provision-super-admin] ${result.status} · ${describeTarget(config)} · compte=${email}` +
        ("id" in result ? ` id=${result.id}` : ""),
    );
  } finally {
    await pool.end().catch(() => undefined);
  }
}

void main();
