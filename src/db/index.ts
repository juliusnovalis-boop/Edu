import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import {
  ConfigError,
  describeTarget,
  getConfig,
  verifyDatabaseTarget,
  type TargetReport,
} from "@/lib/server/env-config";

/* ══════════════════════════════════════════════════════════════════
 *  COUCHE D'ACCÈS AUX DONNÉES — UNE base, UN schéma, UN pool
 *
 *  Phase 1D.3 : l'isolation DEMO / PRODUCTION n'est plus portée par un
 *  second pool ni par le `search_path` choisi à la requête, mais par la
 *  CONFIGURATION DU DÉPLOIEMENT :
 *
 *    APP_ENV=demo       → DATABASE_URL = rôle edugabon_demo_app, schéma public
 *    APP_ENV=production → DATABASE_URL = rôle edugabon_prod_app, schéma prod
 *
 *  • un seul pool par processus (aucune connexion superuser partagée) ;
 *  • le `search_path` est posé en DOUBLE (défaut du rôle + options de la
 *    connexion) : aucune requête ne peut contourner le schéma cible ;
 *  • la cible réelle (base, rôle, schéma) est VÉRIFIÉE avant usage et
 *    toute incohérence est fatale (ConfigError) ;
 *  • plus aucune migration implicite : `ensureDemoSchema()` (copie
 *    automatique des tables) et le DDL de création de tables ont disparu.
 *
 *  Le schéma TypeScript partagé (`./schema`) est IDENTIQUE pour les deux
 *  environnements : seules les données et les comptes diffèrent.
 * ══════════════════════════════════════════════════════════════════
 */

type DrizzleDb = NodePgDatabase<typeof schema>;

let poolInstance: Pool | null = null;
let dbInstance: DrizzleDb | null = null;
let targetCheck: Promise<TargetReport> | null = null;

function createPool(): Pool {
  // ConfigError si APP_ENV / DATABASE_URL absents ou invalides — aucun repli.
  const config = getConfig();
  return new Pool({
    connectionString: config.databaseUrl,
    // Double sécurité : le rôle est déjà limité à son schéma, le
    // search_path explicite empêche toute résolution vers un autre schéma.
    options: `-c search_path=${config.expectedSchema}`,
    max: 4,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
}

function getPool(): Pool {
  if (!poolInstance) poolInstance = createPool();
  return poolInstance;
}

function getDb(): DrizzleDb {
  if (!dbInstance) dbInstance = drizzle(getPool(), { schema });
  return dbInstance;
}

/**
 * Pool unique du déploiement, créé à la première utilisation.
 * Proxy paresseux : `next build` ne déclenche aucune connexion, alors
 * qu'au démarrage le premier accès valide la configuration.
 */
export const pool: Pool = new Proxy({} as Pool, {
  get(_target, prop) {
    const instance = getPool();
    const value = (instance as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(instance) : value;
  },
});

/**
 * Vérifie UNE fois par processus que la connexion cible correspond à
 * l'environnement configuré (base, schéma, rôle, absence de superuser).
 * Échec → `ConfigError` → la requête échoue (aucune écriture aveugle).
 */
export function assertDatabaseTarget(): Promise<TargetReport> {
  if (!targetCheck) {
    targetCheck = verifyDatabaseTarget(getConfig(), getPool())
      .then((report) => {
        if (!report.ok) {
          targetCheck = null;
          throw new ConfigError(
            "DB_TARGET_MISMATCH",
            `Cible PostgreSQL incohérente — ${report.problems.join(" ")}`,
          );
        }
        return report;
      })
      .catch((error: unknown) => {
        targetCheck = null;
        throw error;
      });
  }
  return targetCheck;
}

/** Réinitialise la vérification — réservé aux tests. */
export function resetDatabaseTargetCheck(): void {
  targetCheck = null;
}

/**
 * Mandataire `db` : toutes les opérations existantes (`db.select()`,
 * `db.insert()`…) fonctionnent à l'identique et ciblent le schéma du
 * déploiement. Aucun appelant ne choisit plus un pool.
 */
export const db = new Proxy({} as DrizzleDb, {
  get(_target, prop) {
    const instance = getDb();
    const value = (instance as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(instance) : value;
  },
}) as DrizzleDb;

/** Description sûre de la cible (pour les journaux, sans secret). */
export function describeDatabaseTarget(): string {
  return describeTarget(getConfig());
}
