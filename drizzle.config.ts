import { defineConfig } from "drizzle-kit";

/* ══════════════════════════════════════════════════════════════════
 *  Configuration Drizzle PAR DÉFAUT — cible pilotée par la configuration
 *  serveur (jamais d'identifiant codé en dur dans le dépôt).
 *
 *  APP_ENV=demo       → schéma public  (voir drizzle.config.demo.ts)
 *  APP_ENV=production → schéma prod     (voir drizzle.prod.config.ts)
 *
 *  Aucun mot de passe dans ce fichier : DATABASE_URL vient de l'environnement
 *  du déploiement ou du fichier .env local (jamais versionné).
 * ══════════════════════════════════════════════════════════════════
 */

const url = process.env.DATABASE_URL ?? "";
if (!url) {
  throw new Error("DATABASE_URL manquant : exportez-le avant de lancer drizzle-kit.");
}

const appEnv = (process.env.APP_ENV ?? "demo").trim().toLowerCase();
const schema = appEnv === "production" ? "prod" : "public";
const separator = url.includes("?") ? "&" : "?";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: {
    // Cible explicite : le schéma dérive de APP_ENV (aucun repli silencieux).
    url: `${url}${separator}options=-c%20search_path%3D${schema}`,
  },
});
