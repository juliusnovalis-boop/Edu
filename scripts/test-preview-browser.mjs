/**
 * TEST NAVIGATEUR DU PREVIEW — EduGabon (phase 1D.5.2-D)
 *
 *   npx playwright install chromium     (une fois)
 *   node scripts/test-preview-browser.mjs [baseUrl]
 *
 * Vérifie le RENDU RÉEL (après exécution JavaScript et hydratation),
 * pas seulement un code HTTP 200 :
 *   • ouverture de la page d'accueil et de la page de connexion ;
 *   • contenu visible après hydratation (pas le seul Splash) ;
 *   • logo / ressources visuelles / CSS / bundles ;
 *   • navigation entre routes SPA et rafraîchissement direct ;
 *   • absence d'écran blanc, d'erreur JavaScript bloquante,
 *     de requête API en erreur inattendue ;
 *   • captures d'écran enregistrées dans .preview/ (ignoré par Git).
 *
 * Aucune écriture : aucune connexion, aucun compte, aucune API d'écriture.
 */
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = process.argv[2] || "http://127.0.0.1:3000";
const OUT = join(process.cwd(), ".preview");
mkdirSync(OUT, { recursive: true });

const consoleErrors = [];
const pageErrors = [];
const badResponses = [];

function expect(cond, label) {
  if (cond) console.log(`  ✓ ${label}`);
  else { console.log(`  ✗ ${label}`); process.exitCode = 1; }
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
page.on("pageerror", (e) => pageErrors.push(e.message));
page.on("response", (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url().replace(BASE, "")}`); });

console.log("══ 1. PAGE D'ACCUEIL ══");
await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(1200); // hydratation
const homeText = (await page.locator("body").innerText()).trim();
expect(homeText.length > 40, `contenu affiché après hydratation (${homeText.length} caractères)`);
expect(!/Chargement d'EduGabon/.test(await page.locator("body").innerHTML()), "le Splash a été remplacé par le rendu réel");
const title = await page.title();
expect(title.includes("EduGabon"), `titre = « ${title} »`);
await page.screenshot({ path: join(OUT, "01-accueil.png"), fullPage: true });

console.log("══ 2. PAGE DE CONNEXION ══");
await page.goto(`${BASE}/auth`, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(1200);
const hasForm = await page.locator("input#signin-id, input[autocomplete='username']").first().isVisible().catch(() => false);
expect(hasForm, "formulaire de connexion visible (rendu après JS)");
const wordmark = await page.locator("text=Gestion scolaire").first().isVisible().catch(() => false);
expect(wordmark, "mot-symbole EduGabon « Gestion scolaire » visible");
await page.screenshot({ path: join(OUT, "02-connexion.png"), fullPage: true });

console.log("══ 3. NAVIGATION SPA + RAFRAÎCHISSEMENT ══");
await page.goto(`${BASE}/auth`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" }); // rafraîchissement direct d'une route protégée
await page.waitForTimeout(1200);
const afterReload = (await page.locator("body").innerText()).trim();
expect(afterReload.length > 20, `route /dashboard rafraîchie sans écran blanc (${afterReload.length} caractères)`);
expect(page.url().includes("/auth"), `redirection vers la connexion sans boucle (url=${page.url()})`);
await page.screenshot({ path: join(OUT, "03-apres-rafraichissement.png"), fullPage: true });

console.log("══ 4. RESSOURCES ET RÉSEAU ══");
const cssCount = await page.locator("link[rel='stylesheet']").count();
expect(cssCount > 0, `${cssCount} feuille(s) CSS liée(s)`);
const logoOk = await page.evaluate(() => {
  const svg = document.querySelector('svg[aria-label="EduGabon"]');
  const img = document.querySelector("img[src*='EduGabon'], img[src*='hero']");
  if (svg) return `SVG en ligne présent (viewBox=${svg.getAttribute("viewBox")})`;
  if (img) return img.complete && img.naturalWidth > 0 ? "image chargée" : "image non chargée";
  return "introuvable";
});
console.log(`  logo EduGabon : ${logoOk}`);
expect(String(logoOk).length > 0 && !String(logoOk).includes("introuvable"), "logo/identité EduGabon présent dans le DOM");

console.log("══ 4bis. PAGE /design (publique, hors espace protégé) ══");
await page.goto(`${BASE}/design`, { waitUntil: "networkidle", timeout: 45000 });
await page.waitForTimeout(1500);
const designText = (await page.locator("body").innerText()).trim();
expect(designText.length > 200, `contenu du dossier de design affiché (${designText.length} caractères)`);
expect(!/Chargement d'EduGabon/.test(await page.locator("body").innerHTML()), "page /design rendue après hydratation");
await page.screenshot({ path: join(OUT, "04-design.png"), fullPage: true });

console.log("══ 5. ERREURS ══");
const blocking = pageErrors.filter((e) => !/ResizeObserver|favicon/i.test(e));
expect(blocking.length === 0, `aucune erreur JavaScript bloquante (${pageErrors.length})`);
const unexpected = badResponses.filter((u) => !/\/api\/auth\/me|\/api\/notifications/.test(u));
expect(unexpected.length === 0, `aucune requête en erreur inattendue (${badResponses.length} détectée(s))`);
if (consoleErrors.length) console.log(`  console.error : ${consoleErrors.length} → ${consoleErrors.slice(0, 3).join(" | ")}`);
else console.log("  console.error : 0");

writeFileSync(join(OUT, "rapport.txt"), [
  `base=${BASE}`,
  `date=${new Date().toISOString()}`,
  `pageerrors=${pageErrors.length}`,
  `console_errors=${consoleErrors.length}`,
  `bad_responses=${JSON.stringify(badResponses)}`,
  `accueil=${homeText.slice(0, 200).replace(/\n/g, " | ")}`,
].join("\n") + "\n", "utf8");
console.log(`\nCaptures : ${OUT}/01-accueil.png, 02-connexion.png, 03-apres-rafraichissement.png`);

await browser.close();
console.log(process.exitCode ? "\nRÉSULTAT : ÉCHEC" : "\nRÉSULTAT : SUCCÈS — le rendu navigateur est réellement affiché");
