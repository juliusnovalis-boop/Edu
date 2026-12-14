import { defineConfig } from "drizzle-kit";

/* Cible PRODUCTION — schéma `prod`.
   Usage : APP_ENV=production npx drizzle-kit push --config drizzle.prod.config.ts
   Le rôle utilisé doit être edugabon_prod_migrator (jamais l'application). */
const url = process.env.DATABASE_URL ?? "";
if (!url) throw new Error("DATABASE_URL manquant.");
const separator = url.includes("?") ? "&" : "?";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: { url: `${url}${separator}options=-c%20search_path%3Dprod` },
});
