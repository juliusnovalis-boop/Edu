import { AsyncLocalStorage } from "node:async_hooks";
import type { NextRequest } from "next/server";
import { ConfigError, getConfig, type AppEnvironment } from "./env-config";

export type { AppEnvironment };
export { ConfigError };

/* ══════════════════════════════════════════════════════════════════
 *  ENVIRONNEMENT APPLICATIF — source unique : la configuration serveur
 *
 *  AVANT (phase 1D) : l'environnement était CHOISI par la requête
 *    cookie `edusync_env` → en-tête `x-edusync-env` → chemin `/demo`
 *    → défaut « production ». Une requête sans indication écrivait donc
 *    dans le schéma `public` : c'est la cause de l'incident de comptes.
 *
 *  MAINTENANT (phase 1D.3) :
 *    • `getActiveEnvironment()` = APP_ENV du DÉPLOIEMENT (jamais la requête) ;
 *    • `bindEnvironment()` REFUSE tout environnement ≠ configuration ;
 *    • `detectEnvironment()` ne sert qu'à la navigation / à l'affichage
 *      de l'interface — il n'a aucun pouvoir sur la base ni sur le schéma ;
 *    • un jeton de session émis par un AUTRE environnement est rejeté.
 * ══════════════════════════════════════════════════════════════════
 */

const storage = new AsyncLocalStorage<AppEnvironment>();

/** Environnement actif = configuration du déploiement (jamais une requête). */
export function getActiveEnvironment(): AppEnvironment {
  return getConfig().appEnv;
}

/** Vrai uniquement sur le déploiement de démonstration. */
export function isDemo(): boolean {
  return getActiveEnvironment() === "demo";
}

/**
 * Lie l'environnement au contexte de la requête.
 * REFUSE tout environnement différent de la configuration : un appelant
 * qui tenterait de basculer vers l'autre espace provoque une erreur
 * explicite au lieu d'une écriture silencieuse dans le mauvais schéma.
 */
export function bindEnvironment(env: AppEnvironment): AppEnvironment {
  const configured = getActiveEnvironment();
  if (env !== configured) {
    throw new ConfigError(
      "ENV_MISMATCH",
      `Environnement « ${env} » refusé : ce déploiement est configuré « ${configured} ».`,
    );
  }
  storage.enterWith(configured);
  return configured;
}

/**
 * Détection UI **uniquement** (navigation, affichage, choix du libellé).
 * N'a AUCUN pouvoir sur la base ni sur le schéma cible.
 */
export function detectEnvironment(req: NextRequest): AppEnvironment | null {
  const cookie = req.cookies.get("edusync_env")?.value?.trim().toLowerCase();
  if (cookie === "demo" || cookie === "production") return cookie;
  const header = req.headers.get("x-edusync-env")?.trim().toLowerCase();
  if (header === "demo" || header === "production") return header;
  try {
    const path = new URL(req.url).pathname;
    if (path === "/demo" || path.startsWith("/demo/")) return "demo";
  } catch {
    /* URL invalide → aucune déclaration */
  }
  return null;
}

/**
 * Environnement résolu pour une route : **toujours la configuration**.
 * Une déclaration de requête (cookie / en-tête / chemin) est ignorée pour
 * le choix de la base — elle ne sert qu'à l'interface.
 */
export function resolveEnvironment(_req: NextRequest): AppEnvironment {
  return getActiveEnvironment();
}

/** Liaison de contexte pour une route : environnement du déploiement. */
export function bindRequestEnvironment(_req: NextRequest): AppEnvironment {
  return bindEnvironment(getActiveEnvironment());
}

/**
 * Vérification d'un jeton de session : l'environnement du jeton DOIT
 * correspondre à celui du déploiement. Un jeton de l'autre environnement
 * est refusé (sessions strictement indépendantes entre DEMO et PRODUCTION).
 */
export function authorizeTokenEnvironment(
  _req: NextRequest,
  tokenEnv: string | null | undefined,
): AppEnvironment | null {
  const env: AppEnvironment = tokenEnv === "demo" ? "demo" : "production";
  return env === getActiveEnvironment() ? env : null;
}
