import { pool } from "@/db";
import {
  LoginRateLimiter,
  type BucketRow,
  type LockRow,
  type RateLimitStore,
} from "./rate-limit-core";

/**
 * Store de rate limiting PostgreSQL (persistant, serverless-safe).
 *
 * Le moteur pure (tests, clés, policy, classes) vit dans `./rate-limit-core` ;
 * ici on branche la persistance réelle (PostgreSQL, la couche persistante déjà
 * en place). Les tables ne sont JAMAIS créées ici : leur création appartient à
 * la migration explicite scripts/sql/05_rate_limit_tables.sql (phase 1D.3),
 * car les rôles applicatifs n'ont plus le privilège CREATE.
 */

export * from "./rate-limit-core";

/**
 * Tables de limitation — VÉRIFICATION uniquement, JAMAIS de création.
 *
 * Phase 1D.3 : les rôles applicatifs n'ont plus le privilège CREATE.
 * Les tables `rate_limit_buckets` et `account_lock` sont créées par une
 * migration explicite (scripts/sql/05_rate_limit_tables.sql), exécutée
 * avec le rôle migrateur / propriétaire. Ici on constate leur présence
 * et on échoue explicitement si elles manquent — aucune migration
 * implicite au premier appel API.
 */
const REQUIRED_TABLES = ["rate_limit_buckets", "account_lock"] as const;

class PostgresRateLimitStore implements RateLimitStore {
  /** Constat de disponibilité (sans DDL) : les tables doivent exister. */
  async ensureSchema(): Promise<void> {
    for (const table of REQUIRED_TABLES) {
      const { rows } = await pool.query<{ present: string | null }>(
        `SELECT to_regclass($1) AS present`,
        [table],
      );
      if (!rows[0]?.present) {
        throw new Error(
          `Table « ${table} » absente du schéma cible — migration explicite requise ` +
            `(scripts/sql/05_rate_limit_tables.sql).`,
        );
      }
    }
  }

  async getBucket(key: string): Promise<BucketRow | undefined> {
    const { rows } = await pool.query<BucketRow>(
      "SELECT count, window_started_at FROM rate_limit_buckets WHERE key = $1",
      [key],
    );
    return rows[0];
  }

  async upsertBucket(key: string, count: number, windowStartedAtIso: string): Promise<void> {
    await pool.query(
      `INSERT INTO rate_limit_buckets (key, count, window_started_at, updated_at)
       VALUES ($1, $2, $3, $3)
       ON CONFLICT (key) DO UPDATE
         SET count = $2, window_started_at = $3, updated_at = $3`,
      [key, count, windowStartedAtIso],
    );
  }

  async getLock(key: string): Promise<LockRow | undefined> {
    const { rows } = await pool.query<LockRow>(
      "SELECT attempts, locked_until FROM account_lock WHERE key = $1",
      [key],
    );
    return rows[0];
  }

  async upsertLock(key: string, attempts: number, lockedUntilIso: string): Promise<void> {
    await pool.query(
      `INSERT INTO account_lock (key, attempts, locked_until, updated_at)
       VALUES ($1, $2, $3, $3)
       ON CONFLICT (key) DO UPDATE
         SET attempts = $2, locked_until = $3, updated_at = $3`,
      [key, attempts, lockedUntilIso],
    );
  }

  async deleteAll(...keys: string[]): Promise<void> {
    for (const key of keys) {
      await pool.query("DELETE FROM rate_limit_buckets WHERE key = $1", [key]);
      await pool.query("DELETE FROM account_lock WHERE key = $1", [key]);
    }
  }
}

/** Store singleton PostgreSQL (produit). */
export const postgresRateLimitStore: RateLimitStore = new PostgresRateLimitStore();

/**
 * DISPONIBILITÉ DES TABLES — AUCUN DDL (phase 1D.3).
 *
 * AVANT : `ensureRateLimitSchema()` lançait une création de table
 * (`IF NOT EXISTS`) à chaque requête des endpoints durcis. Cela exigeait le privilège CREATE
 * pour l'application (impossible avec les rôles edugabon_*_app) et
 * multipliait les allers-retours derrière un pooler à capacité bornée
 * (F-23 : burst sur /api/verify-qr → saturation → HTTP 500 en cascade).
 *
 * MAINTENANT : la fonction constate uniquement la PRÉSENCE des deux tables
 * (`to_regclass`) et échoue explicitement si elles manquent. La création
 * appartient à la migration explicite `scripts/sql/05_rate_limit_tables.sql`,
 * exécutée avec le rôle migrateur / propriétaire de l'espace cible.
 *
 * Single-flight conservé : la première requête effectue le constat, les
 * suivantes partagent la même Promise (O(1)) ; un échec réinitialise le
 * garde afin de permettre une nouvelle tentative.
 */
let rateLimitSchemaPromise: Promise<void> | null = null;

export async function ensureRateLimitSchema(): Promise<void> {
  if (rateLimitSchemaPromise) return rateLimitSchemaPromise;
  rateLimitSchemaPromise = postgresRateLimitStore.ensureSchema().catch((e: unknown) => {
    rateLimitSchemaPromise = null;
    throw e;
  });
  return rateLimitSchemaPromise;
}

/** Instance de production (store PostgreSQL persistant). */
export const loginRateLimiter = new LoginRateLimiter(postgresRateLimitStore);