import { sql, type SQL } from "drizzle-orm";

/* ══════════════════════════════════════════════════════════════════
 *  VERROU COMMUN DE CRÉATION DE COMPTES — Phase 1C.2
 *
 *  Toutes les routes capables de créer un compte (individuellement ou
 *  en masse) passent par ce verrou AVANT toute sélection « login
 *  existe-t-il ? » : deux créations simultanées sont sérialisées et ne
 *  peuvent plus produire le même `login_id`.
 *
 *  · `pg_advisory_xact_lock(bigint)` — clé unique « EDUGABON » ;
 *  · libéré automatiquement au COMMIT comme au ROLLBACK (aucun verrou
 *    orphelin possible) ;
 *  · AUCUNE contrainte ni index SQL (aucune migration) ;
 *  · ne change rien au comportement en l'absence de concurrence.
 *
 *  Routes concernées : /api/auth/users (création individuelle),
 *  /api/students/bulk (import massif + réconciliation).
 * ══════════════════════════════════════════════════════════════════
 */

/** 0x4544554741424F4E = « EDUGABON » — même valeur que la réconciliation. */
export const ACCOUNT_LOCK_KEY = 4_544_554_741_424_948;

type Lockable = { execute: (query: SQL) => Promise<unknown> };

/**
 * Acquiert le verrou transactionnel commun. DOIT être appelé dans le
 * premier temps d'une transaction Drizzle (`db.transaction`).
 */
export async function acquireAccountLock(tx: Lockable): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${ACCOUNT_LOCK_KEY})`);
}
