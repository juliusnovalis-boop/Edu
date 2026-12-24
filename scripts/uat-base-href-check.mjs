// Vérification factuelle des deux modes de déploiement Flutter Web (--base-href).
// Sert le build compilé avec `--base-href=/` (défaut de flutter-ci.yml:101) via HTTP local
// pour vérifier en vrai Chromium :
//   1) `http://127.0.0.1:8090/`          -> attendu 200, 0 asset en échec
//   2) `http://127.0.0.1:8090/flutter/`  -> démontre le comportement si servi sous /flutter/ sans --base-href=/flutter/

import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT_BUILD = process.env.ROOT_BUILD_DIR || "/tmp/flutter-web-root";
const OUT_DIR = process.env.OUT_DIR || "/tmp/flutter-web-ui-uat";
const SHOT_DIR = path.join(OUT_DIR, "screenshots");
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".ico": "image/x-icon",
};

function serveDir(mountPath, filePath) {
  let rel = decodeURIComponent(filePath.split("?")[0]);
  if (mountPath && rel.startsWith(mountPath)) rel = rel.slice(mountPath.length);
  if (!rel || rel === "/") rel = "/index.html";
  const candidate = path.join(ROOT_BUILD, rel.replace(/^\/+/, ""));
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  return null;
}

const server = http.createServer((req, res) => {
  const url = req.url || "/";
  // Mode test contrôlé par en-tête / path :
  //   /root-test/*    → testé sur un second serveur (port 8090) à la racine "/"
  //   /flutter/*      → testé sur un troisième serveur (port 8091) où "/" ne sert PAS les assets Flutter (miroir exact de Nginx DEMO)
  const target = serveDir("", url);
  if (!target) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(target).pipe(res);
});

// Miroir exact de docker/nginx-demo.conf : SEUL /flutter/* sert les fichiers statiques Flutter.
// Toute requête vers /main.dart.js ou /flutter_bootstrap.js à la racine renvoie 404 (côté React en prod/DEMO).
const subpathServer = http.createServer((req, res) => {
  const url = req.url || "/";
  if (!url.startsWith("/flutter/")) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not served here (handled by React backend in Nginx DEMO)");
    return;
  }
  const target = serveDir("/flutter", url);
  if (!target) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(target).pipe(res);
});

await new Promise((resolve) => server.listen(8090, "127.0.0.1", resolve));
await new Promise((resolve) => subpathServer.listen(8091, "127.0.0.1", resolve));

const browser = await chromium.launch({ headless: true });
const out = {};

for (const [key, testUrl] of [
  ["root_slash_with_base_root", "http://127.0.0.1:8090/"],
  ["subpath_flutter_with_base_root", "http://127.0.0.1:8091/flutter/"],
]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const asset404 = [];
  const consoleErrs = [];
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().includes("/api/")) {
      asset404.push(`${r.status()}:${new URL(r.url()).pathname}`);
    }
  });
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrs.push(m.text().slice(0, 180));
  });
  const resp = await page.goto(testUrl, { waitUntil: "networkidle", timeout: 30000 }).catch(() => null);
  await page.waitForTimeout(2500);
  const hasFlutter = await page.evaluate(() => Boolean(document.querySelector("flutter-view, flt-glass-pane, canvas")));
  const baseHref = await page.evaluate(() => document.querySelector("base")?.getAttribute("href") || null);
  await page.screenshot({ path: path.join(SHOT_DIR, `G-${key}.png`) }).catch(() => {});
  out[key] = {
    httpStatus: resp?.status() || null,
    baseHref,
    hasFlutterRoot: hasFlutter,
    nonApiErrorsCount: asset404.length,
    nonApiErrorsSample: asset404.slice(0, 6),
    consoleErrorsCount: consoleErrs.length,
  };
  await ctx.close();
}

await browser.close();
server.close();
subpathServer.close();

fs.writeFileSync(path.join(OUT_DIR, "base-href-report.json"), JSON.stringify(out, null, 2));
console.log("BASE_HREF_REPORT:", JSON.stringify(out));
