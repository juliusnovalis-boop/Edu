import { defineConfig } from "drizzle-kit";

/* Cible DEMO — schéma `public`.  Usage : npx drizzle-kit push --config drizzle.config.demo.ts */
const url = process.env.DEMO_DATABASE_URL ?? process.env.DATABASE_URL ?? "";
if (!url) throw new Error("DEMO_DATABASE_URL (ou DATABASE_URL) manquant.");
const separator = url.includes("?") ? "&" : "?";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: { url: `${url}${separator}options=-c%20search_path%3Dpublic` },
});
