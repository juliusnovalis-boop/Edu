// EduSync Pro — Tests de non-régression SÉCURITÉ (pentest).
// Exécution : npm run test:security  →  node --test scripts/security-regression.test.mjs
//
// Deux familles de tests :
//   A) Logique PURE (modules sans dépendance Next/DB) — testée en Node natif :
//      • CORS (allowlist stricte, jamais '*')  → src/lib/server/security/policy.ts
//      • Extraction IP client (chaîne de proxy) → policy.ts
//      • Rate limiting / anti-brute-force       → src/lib/server/security/rate-limit-core.ts
//   B) Contrats SOURCE statiques (verrouillent les correctifs en place) :
//      • endpoints durcis (login, settings, logout, register, ai/chat, audit, notifications)
//      • en-têtes de sécurité (vercel.json), robots/sitemap/security.txt
//      • version Next stable (pas de canary) + workflow CI + dependabot

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  PRODUCTION_ORIGIN,
  isAllowedOrigin,
  parseAllowedOrigins,
  ipFromForwarded,
} from "../src/lib/server/security/policy.ts";
import {
  LoginRateLimiter,
  hit,
  lockDurationForAttempts,
  LOGIN_EMAIL_LIMIT,
  LOGIN_IP_LIMIT,
  emailBucketKey,
  accountLockKey,
  ipBucketKey,
  normalizeLoginKey,
} from "../src/lib/server/security/rate-limit-core.ts";
import {
  hashPassword,
  verifyPassword,
  isLegacySha256Hash,
  legacySha256,
  satisfiesPasswordPolicy,
  isKnownDefaultPassword,
} from "../src/lib/server/security/password.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const here = (...p) => path.join(ROOT, ...p);
const read = (...p) => fs.readFileSync(here(...p), "utf8");
const exists = (...p) => fs.existsSync(here(...p));

/* ------------------- Store mémoire (pour tests logiques) ------------------ */

function memoryStore() {
  const buckets = new Map();
  const locks = new Map();
  return {
    async ensureSchema() {},
    async getBucket(key) {
      return buckets.get(key);
    },
    async upsertBucket(key, count, windowStartedAtIso) {
      buckets.set(key, { count, window_started_at: windowStartedAtIso });
    },
    async getLock(key) {
      return locks.get(key);
    },
    async upsertLock(key, attempts, lockedUntilIso) {
      locks.set(key, { attempts, locked_until: lockedUntilIso });
    },
    async deleteAll(...keys) {
      for (const k of keys) {
        buckets.delete(k);
        locks.delete(k);
      }
    },
  };
}

const T0 = "2026-09-14T08:00:00.000Z";
const at = (offsetSec, base = T0) => new Date(Date.parse(base) + offsetSec * 1000).toISOString();
/* ===================== PENTEST #2 — CORS restreint ===================== */

test("CORS: origine de production exacte autorisée", () => {
  assert.equal(isAllowedOrigin(PRODUCTION_ORIGIN, false), true);
  assert.equal(isAllowedOrigin(PRODUCTION_ORIGIN, true), true);
});

test("CORS: jamais d'origine sauvage / null / '*'", () => {
  assert.equal(isAllowedOrigin(null, false), false);
  assert.equal(isAllowedOrigin("https://evil.example.com", false), false);
  assert.equal(isAllowedOrigin("https://evil.example.com", true), false);
  // Un origin '*' littéral ne doit jamais passer.
  assert.equal(isAllowedOrigin("*", false), false);
  assert.equal(isAllowedOrigin("https://*.vercel.app", false), false);
});

test("CORS: previews Vercel autorisées en dev uniquement", () => {
  assert.equal(isAllowedOrigin("https://edu-sync-pro-abc123.vercel.app", true), true);
  assert.equal(isAllowedOrigin("https://edu-sync-pro-abc123.vercel.app", false), false);
  // protocole http non accepté
  assert.equal(isAllowedOrigin("http://x.vercel.app", true), false);
});

test("CORS: allowlist explicite CORS_ALLOWED_ORIGINS (refuse jokers et schémas invalides)", () => {
  const parsed = parseAllowedOrigins("https://demo.edugabon.local, *, https://*.evil.com, ftp://x.com, http://localhost:8080/sub");
  assert.deepEqual(parsed, ["https://demo.edugabon.local", "http://localhost:8080"]);
  assert.equal(isAllowedOrigin("https://demo.edugabon.local", false, parsed), true);
  assert.equal(isAllowedOrigin("https://other.example.com", false, parsed), false);
  assert.equal(isAllowedOrigin("*", false, parsed), false);
});

test("Intégrité P0: knowledge POST refuse de simuler un succès et ScannerPage garde la caméra en pause", () => {
  const knowledge = read("src", "app", "api", "knowledge", "route.ts");
  assert.doesNotMatch(knowledge, /Table non disponible, simulation/, "aucun faux succès simulé dans POST /api/knowledge");
  const scanner = read("src", "spa", "pages", "ScannerPage.tsx");
  assert.match(scanner, /const CAMERA_SCANNER_PAUSED = true;/, "caméra QR désactivée dans ScannerPage");
});

/* ===================== PENTEST — Extraction IP cliente ================= */

test("IP: x-forwarded-for → premier élément (origine)", () => {
  assert.equal(ipFromForwarded("1.2.3.4, 10.0.0.1", null), "1.2.3.4");
  assert.equal(ipFromForwarded(" 203.0.113.7 , 10.0.0.1", "172.16.0.2"), "203.0.113.7");
  assert.equal(ipFromForwarded(null, "172.16.0.2"), "172.16.0.2");
  assert.equal(ipFromForwarded(null, null), "unknown");
});

/* ================= PENTEST #1 — Rate limiting / brute-force ============ */

test("Verrouillage progressif: 5→60s, 10→300s, 15→900s, cap", () => {
  assert.equal(lockDurationForAttempts(0), 0);
  assert.equal(lockDurationForAttempts(4), 0);
  assert.equal(lockDurationForAttempts(5), 60);
  assert.equal(lockDurationForAttempts(6), 60);
  assert.equal(lockDurationForAttempts(10), 300);
  assert.equal(lockDurationForAttempts(15), 900);
  assert.equal(lockDurationForAttempts(99), 900);
});

test("Clés de bucket normalisées (email insensible à la casse)", () => {
  assert.equal(normalizeLoginKey("  User@Example.COM "), "user@example.com");
  assert.equal(emailBucketKey("production", "User@X.com"), "login-email:production:user@x.com");
  assert.ok(accountLockKey("production", "u@x.com").startsWith("lock:production:"));
  assert.equal(ipBucketKey("1.2.3.4"), "login-ip:1.2.3.4");
});

test("hit(): fenêtre fixe — limite email 5/15min déclenche 429+Retry-After", async () => {
  const store = memoryStore();
  const limiter = new LoginRateLimiter(store, () => at(0));
  // 5 tentatives OK
  for (let i = 1; i <= 5; i++) {
    const r = await hit(store, emailBucketKey("production", "a@b.com"), LOGIN_EMAIL_LIMIT, at(0));
    assert.equal(r.allowed, true, `essai ${i} doit être autorisé`);
  }
  // 6e → bloqué
  const sixth = await hit(store, emailBucketKey("production", "a@b.com"), LOGIN_EMAIL_LIMIT, at(0));
  assert.equal(sixth.allowed, false);
  assert.ok(sixth.retryAfterSec > 0, "Retry-After > 0");
});

test("LoginRateLimiter.recordLoginAttempt: verrouillé après blocage + reset sur succès", async () => {
  const store = memoryStore();
  const limiter = new LoginRateLimiter(store, () => at(0));
  // 6 échecs consécutifs → verrouillage 1 min (5 échecs)
  for (let i = 0; i < 5; i++) {
    await limiter.recordLoginAttempt("production", "a@b.com", "1.2.3.4");
    await limiter.onLoginFailure("production", "a@b.com");
  }
  const inMemory = await limiter.checkAccountLock("production", "a@b.com");
  assert.equal(inMemory.locked, true);
  assert.ok(inMemory.retryAfterSec > 0);

  // Succès → réinitialisation complète, plus de verrou.
  await limiter.onLoginSuccess("production", "a@b.com", "1.2.3.4");
  const after = await limiter.checkAccountLock("production", "a@b.com");
  assert.equal(after.locked, false);
  const first = await limiter.recordLoginAttempt("production", "a@b.com", "1.2.3.4");
  assert.equal(first.status, "ok");
});

test("LoginRateLimiter: limite IP 10/15min → rate_limited à la 11e tentative", async () => {
  const store = memoryStore();
  const limiter = new LoginRateLimiter(store, () => at(0));
  // email différent mais même IP pour tester la limite IP
  for (let i = 1; i <= 10; i++) {
    const r = await limiter.recordLoginAttempt("production", `u${i}@x.com`, "9.9.9.9");
    assert.equal(r.status, "ok");
  }
  const r11 = await limiter.recordLoginAttempt("production", "u11@x.com", "9.9.9.9");
  assert.equal(r11.status, "rate_limited");
  assert.ok(r11.retryAfterSec > 0);
});

test("fenêtre expirée → le compteur se réinitialise", async () => {
  const store = memoryStore();
  const limiter = new LoginRateLimiter(store, () => at(0));
  for (let i = 0; i < 5; i++) await limiter.recordLoginAttempt("production", "a@b.com", "1.2.3.4");
  const blocked = await limiter.recordLoginAttempt("production", "a@b.com", "1.2.3.4");
  assert.equal(blocked.status, "rate_limited");
  // 16 minutes plus tard : fenêtre passée → de nouveau autorisé.
  const late = await hit(store, emailBucketKey("production", "a@b.com"), LOGIN_EMAIL_LIMIT, at(16 * 60));
  assert.equal(late.allowed, true);
});
/* ============== PENTEST #4 — plus de 500 sur body non-JSON ============= */

test("login : parsing sûr + 415/429 (pas de 500 sur form-urlencoded)", () => {
  const login = read("src/app/api/auth/login/route.ts");
  assert.match(login, /safeParseJson/);
  assert.doesNotMatch(login, /await req\.json\(\)/, "parsing jamais direct");
  assert.match(login, /loginRateLimiter\.recordLoginAttempt/);
  assert.match(login, /"Retry-After"/);
  assert.match(login, /internalErrorResponse/);
});

test("helpers http.ts : 415, erreur JSON générique, pas de fuite de message", () => {
  const http = read("src/lib/server/security/http.ts");
  assert.match(http, /jsonError\(415/);
  assert.match(http, /internalErrorResponse/);
  assert.doesNotMatch(http, /\(error as Error\)\.message/, "ne fuite pas le message brut en 500");
});

/* ========== PENTEST #3 — GET /api/settings protégé (pas de fuite) ======= */

test("settings : GET requiert l'authentification (idem PUT), aucun secret", () => {
  const settings = read("src/app/api/settings/route.ts");
  const beforePut = settings.slice(0, settings.indexOf("export async function PUT"));
  assert.match(beforePut, /requirePermission\(req, PERMISSIONS\.AI_CONFIGURE\)/);
  assert.doesNotMatch(settings, /GEMINI_API_KEY/, "la clé fournisseur ne doit pas apparaître dans la réponse");
});

/* ========== PENTEST #8 — logout sans auth ≠ ok:true ==================== */

test("logout : 204 idempotent si non connecté, jamais 'ok:true' sans session", () => {
  const logout = read("src/app/api/auth/logout/route.ts");
  assert.match(logout, /status: 204/);
  assert.match(logout, /verifySession/);
  const okIdx = logout.indexOf("ok: true");
  assert.ok(okIdx !== -1, "ok:true présent (chemin session trouvée)");
  assert.ok(logout.indexOf("verifySession") < okIdx, "ok:true émis uniquement après vérification de session");
});

/* ========== PENTEST #9 — register démo serveur-only ==================== */

test("register : garde ALLOW_PUBLIC_REGISTRATION (variable serveur, pas de header client)", () => {
  const reg = read("src/app/api/auth/register/route.ts");
  assert.match(reg, /process\.env\.ALLOW_PUBLIC_REGISTRATION/);
  assert.match(reg, /"true"/);
  assert.doesNotMatch(reg, /^.?(x-demo|edusync_env)/m, "ne dépend pas d'un header/cookie client");
});

/* ========== PENTEST #1 — rate limiting sur endpoints sensibles ========= */

test("endpoints sensibles : settings/ai-chat/audit/notifications limités par IP", () => {
  for (const file of [
    "src/app/api/settings/route.ts",
    "src/app/api/ai/chat/route.ts",
    "src/app/api/audit/route.ts",
    "src/app/api/notifications/route.ts",
  ]) {
    const s = read(file);
    assert.match(s, /checkEndpoint/, `${file} : rate limiting par IP présent`);
    assert.match(s, /ensureRateLimitSchema/, `${file} : schéma auto-créé`);
  }
});
/* ========== PENTEST #2/#5 — middleware CORS + en-têtes de sécurité ===== */

test("proxy (middleware Next 16) CORS centralisé (jamais '*')", () => {
  assert.ok(exists("src/proxy.ts"), "src/proxy.ts présent (convention Next 16)");
  const mw = read("src/proxy.ts");
  assert.match(mw, /applyCors/);
  assert.match(mw, /handlePreflight/);
  const cors = read("src/lib/server/security/cors.ts");
  assert.doesNotMatch(cors, /set\("Access-Control-Allow-Origin", "\*"\)/, "aucun wildcard CORS");
});

test("vercel.json : en-têtes de sécurité edge demandés par le pentest", () => {
  const j = JSON.parse(read("vercel.json"));
  const flat = JSON.stringify(j.headers);
  assert.match(flat, /"Content-Security-Policy"/);
  assert.match(flat, /frame-ancestors 'none'/);
  assert.match(flat, /script-src 'self' 'unsafe-inline'/);
  assert.match(flat, /"X-Frame-Options"/);
  assert.match(flat, /"DENY"/);
  assert.match(flat, /"X-Content-Type-Options"/);
  assert.match(flat, /"nosniff"/);
  assert.match(flat, /"Referrer-Policy"/);
  assert.match(flat, /"Permissions-Policy"/);
  assert.match(flat, /camera=\(\),\s*microphone=\(\),\s*geolocation=\(\)/);
  assert.ok(Array.isArray(j.regions) && j.regions.length > 0, "regions explicites");
  assert.doesNotMatch(flat, /Access-Control-Allow-Origin.*\*/);
});

/* ========== PENTEST #6 — robots / sitemap / security.txt =============== */

test("robots.txt : Disallow /api/ + Allow / (jamais /api en Allow)", () => {
  const rx = read("public/robots.txt");
  assert.match(rx, /User-agent: \*/);
  assert.match(rx, /Disallow: \/api\//);
  assert.match(rx, /Allow: \//);
  assert.doesNotMatch(rx, /Allow: \/api/);
});

test("sitemap.xml + security.txt présents", () => {
  assert.match(read("public/sitemap.xml"), /<urlset/);
  assert.match(read("public/.well-known/security.txt"), /Contact:/);
});

/* ============== PENTEST #7 — version Next stable, pas de canary ========= */

test("Next stable (>=16.2.6), jamais de canary en production", () => {
  const pkg = JSON.parse(read("package.json"));
  const v = pkg.dependencies?.next;
  assert.ok(v, "dépendance next présente");
  assert.doesNotMatch(v, /-canary/, "version instable (canary) interdite en production");
  const [maj, min] = String(v).replace(/^[\^~]/, "").split("-")[0].split(".").map(Number);
  assert.ok(maj > 16 || (maj === 16 && min >= 2), `Next doit être >= 16.2.x (obtenu ${v})`);
});

test("CI : job npm-audit + guard anti-canary + dependabot", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /npm-audit/);
  assert.match(ci, /npm audit/);
  assert.match(ci, /-canary/);
  assert.match(ci, /test:security/);
  assert.ok(exists(".github/dependabot.yml"), "dependabot activé");
  assert.match(read(".github/dependabot.yml"), /package-ecosystem: "npm"/);
});
/* ========= PENTEST #2 — F-16 / F-17 / F-18 / F-19 / F-20 / F-22 ======== */

test("F-17 (exécution) : scrypt salé, vérification correcte, migration legacy", async () => {
  const hash = await hashPassword("Correct-Horse-9");
  assert.match(hash, /^scrypt\$/, "format auto-descriptif scrypt$N$r$p$salt$hash");
  assert.notEqual(hash, await hashPassword("Correct-Horse-9"), "sel aléatoire par utilisateur");

  assert.equal((await verifyPassword("Correct-Horse-9", hash)).ok, true);
  assert.equal((await verifyPassword("Correct-Horse-9", hash)).needsRehash, false);
  assert.equal((await verifyPassword("mauvais", hash)).ok, false);

  const legacy = legacySha256("admin26");
  assert.equal(isLegacySha256Hash(legacy), true);
  const migrated = await verifyPassword("admin26", legacy);
  assert.equal(migrated.ok, true, "un compte legacy reste connectable (aucun verrouillage)");
  assert.equal(migrated.needsRehash, true, "le compte legacy doit être ré-haché en scrypt");
  assert.equal((await verifyPassword("autre", legacy)).ok, false);
});

test("F-17 : entrées dégradées \u2192 refus silencieux, jamais d'exception", async () => {
  assert.equal((await verifyPassword("x", null)).ok, false);
  assert.equal((await verifyPassword("x", undefined)).ok, false);
  assert.equal((await verifyPassword("x", "")).ok, false);
  assert.equal((await verifyPassword("x", "scrypt$corrompu")).ok, false);
  assert.equal((await verifyPassword("x", "scrypt$16384$8$1$!!$!!")).ok, false);
  assert.equal((await verifyPassword("x", "hash-inconnu")).ok, false);
});

test("F-17 : politique de mot de passe serveur (8\u2013128) et d\u00e9tection de fuite", () => {
  assert.equal(satisfiesPasswordPolicy("court"), false);
  assert.equal(satisfiesPasswordPolicy("motdepasse"), true);
  assert.equal(satisfiesPasswordPolicy("a".repeat(129)), false);
  assert.equal(isKnownDefaultPassword("admin26"), true, "secret historiquement fuit\u00e9");
  assert.equal(isKnownDefaultPassword("demo2026"), true);
  assert.equal(isKnownDefaultPassword("un-vrai-secret"), false);
});



/* ============ PENTEST #10 — transverse (gitignore, secrets) ============ */

test("secrets : .env* ignoré par git, aucune clé de seme dans src", () => {
  assert.match(read(".gitignore"), /\.env\.\*/);
  const aiSrc = read("src/lib/server/ai.ts");
  assert.doesNotMatch(aiSrc, /AIza[0-9A-Za-z_-]{20}/, "aucune clé Gemini codée en dur");
  assert.doesNotMatch(aiSrc, /sk-or-/, "aucun token OpenRouter codé en dur");
});
test("F-17 : aucune route ne hache plus un mot de passe en sha256 non salé", () => {
  for (const file of [
    "src/app/api/auth/login/route.ts",
    "src/app/api/auth/register/route.ts",
    "src/app/api/auth/users/route.ts",
    "src/app/api/auth/admin-password/route.ts",
  ]) {
    const src = read(file);
    assert.doesNotMatch(src, /password_hash\s*[:=]\s*sha256\(/, `${file} : hachage scrypt attendu`);
    assert.doesNotMatch(src, /sha256\([A-Za-z]+\)\s*!==\s*user\.password_hash/, `${file} : comparaison sha256 supprimée`);
  }
  const login = read("src/app/api/auth/login/route.ts");
  assert.match(login, /verifyPassword\(/, "login : vérification scrypt");
  assert.match(login, /check\.needsRehash/, "login : rehash transparent");
  assert.match(read("src/lib/server/ensure-defaults.ts"), /await hashPassword\(/, "amorçage : scrypt");
});

test("F-16/F-17 : aucun mot de passe par défaut codé en dur dans le dépôt", () => {
  const ensureDefaults = read("src/lib/server/ensure-defaults.ts");
  for (const secret of ["admin26", "demo2026", "teach2026", "stu2026"]) {
    assert.doesNotMatch(ensureDefaults, new RegExp(`"${secret}"`), `secret « ${secret} » toujours en dur`);
  }
  assert.doesNotMatch(read("src/lib/server/auth.ts"), /sha256\("admin26"\)/, "repli admin26 supprimé");
  // Phase 1D.3 : la création du SUPER_ADMIN a été déplacée hors du login.
  // Le refus explicite doit maintenant se trouver dans le script de
  // provisionnement (et la création silencieuse doit avoir disparu).
  assert.match(
    read("scripts/provision-super-admin.ts"),
    /SUPER_ADMIN_PASSWORD absent/,
    "refus explicite si SUPER_ADMIN_PASSWORD non configuré",
  );
  assert.match(
    ensureDefaults,
    /plus JAMAIS créé ici/,
    "création silencieuse du SUPER_ADMIN supprimée du login",
  );
  assert.doesNotMatch(ensureDefaults, /role: ROLES\.SUPER_ADMIN/, "aucun insert SUPER_ADMIN dans ensure-defaults");
  assert.match(ensureDefaults, /SEED_DEMO_ACCOUNTS/, "comptes démo sur opt-in explicite");
});

test("F-18 : le seed exige SYSTEM_MANAGE avant TOUTE écriture", () => {
  const seed = read("src/app/api/seed/route.ts");
  assert.match(seed, /requirePermission\(req, PERMISSIONS\.SYSTEM_MANAGE\)/);
  const gateIndex = seed.indexOf("requirePermission(req, PERMISSIONS.SYSTEM_MANAGE)");
  const firstWriteIndex = seed.indexOf("await wipeTable(");
  assert.ok(
    gateIndex > -1 && firstWriteIndex > -1 && gateIndex < firstWriteIndex,
    "autorisation vérifiée avant wipeTable/insert",
  );
  assert.match(seed, /if \("error" in auth\)/, "401/403 renvoyés sans exécuter le seed");
});

test("F-19 : l'identifiant brut n'est jamais journalisé dans l'audit", () => {
  const login = read("src/app/api/auth/login/route.ts");
  assert.match(login, /identifierFingerprint\(id\)/, "empreinte HMAC au lieu de l'identifiant brut");
  assert.doesNotMatch(login, /actor_id: id,/, "l'identifiant saisi n'est plus écrit tel quel");
  const auth = read("src/lib/server/auth.ts");
  assert.match(auth, /export function identifierFingerprint/);
  assert.match(auth, /createHmac\("sha256"/, "empreinte non réversible (HMAC)");
});

test("F-20 : verify-qr limité en débit, jeton validé, erreur générique", () => {
  const qr = read("src/app/api/verify-qr/[token]/route.ts");
  assert.match(qr, /checkEndpoint/, "rate limiting par IP");
  assert.match(qr, /ensureRateLimitSchema/, "schéma auto-créé");
  assert.match(qr, /SENSITIVE_ENDPOINT_LIMIT/);
  assert.match(qr, /QR_TOKEN_RE/, "validation de forme du jeton avant SQL");
  assert.match(qr, /internalErrorResponse/, "500 générique sans stack trace");
  assert.doesNotMatch(qr, /\(error as Error\)\.message/, "aucune fuite de message d'erreur interne");
  assert.match(qr, /no-store/, "réponse non mise en cache");
});

/* ==== Hygiène — règle .gitignore réellement active (CR parasite) ==== */

test("F-16 : la règle .vercel/ du .gitignore est réellement active", () => {
  // Défaut trouvé en re-pentest : un CR parasite fusionnait « # Vercel » et
  // « .vercel/ » en UNE seule ligne. Comme elle commençait par « # », git la
  // traitait comme un commentaire : la règle n'existait donc pas. Conséquence :
  // .vercel/project.json était committable par un simple `git add -A`, et
  // .vercel/.env.production.local (porteur de secrets) n'était couvert que
  // par ricochet via la règle `.env.*.local`.
  const gi = read(".gitignore");
  assert.match(gi, /^\.vercel\/\s*$/m, "règle .vercel/ présente sur sa propre ligne");
  assert.doesNotMatch(gi, /#\s*Vercel\r?\.vercel\//, "aucun CR ne fusionne le commentaire et la règle");
});

/* ==== PENTEST #2 (re-run) — F-23 : disponibilité (pooler PostgreSQL) ==== */

test("F-23 : les pools PostgreSQL sont bornés (max + timeouts)", () => {
  const db = read("src/db/index.ts");
  assert.match(db, /new Pool\(\{/, "construction du pool");
  assert.match(db, /max:\s*\d+/, "plafond `max` explicite par instance");
  assert.match(db, /idleTimeoutMillis:\s*\d+/, "libération des connexions inactives");
  assert.match(db, /connectionTimeoutMillis:\s*\d+/, "échec rapide au lieu de requêtes suspendues");
  const maxMatch = db.match(/max:\s*(\d+)/);
  assert.ok(maxMatch, "valeur de `max` lisible");
  // Deux pools par instance (production + démo) : le total doit rester sous la
  // capacité du pooler PostgreSQL (mode session, pool_size 15), sinon
  // EMAXCONNSESSION se reproduit et un burst concurrent provoque des 500.
  assert.ok(
    Number(maxMatch[1]) * 2 < 15,
    `max=${maxMatch[1]} × 2 pools doit rester < 15 (capacité du pooler)`,
  );
});

test("F-23 : ensureRateLimitSchema n'exécute plus le DDL à chaque requête", () => {
  const s = read("src/lib/server/security/rate-limit.ts");
  assert.match(s, /let rateLimitSchemaPromise/, "garde single-flight présente");
  assert.match(s, /if \(rateLimitSchemaPromise\) return rateLimitSchemaPromise/, "chemin chaud O(1)");
  assert.doesNotMatch(
    s,
    /export async function ensureRateLimitSchema\(\): Promise<void> \{\s*await postgresRateLimitStore\.ensureSchema\(\);/,
    "plus de CREATE TABLE sur chaque requête",
  );
});

test("F-23 : verify-qr répond 503 (fail-closed) si le limiteur est indisponible", () => {
  const qr = read("src/app/api/verify-qr/[token]/route.ts");
  assert.match(qr, /catch \(limiterError\)/, "bloc de garde dédié autour du limiteur");
  assert.match(qr, /status: 503/, "503 Service Unavailable au lieu d'un 500 opaque");
  assert.match(qr, /limiteur indisponible/, "cause journalisée côté serveur");
  assert.match(qr, /Retry-After/, "backoff explicite pour les clients");
  assert.match(qr, /checkEndpoint/, "le limiteur reste traversé (fail-closed, F-20 préservé)");
});

test("F-22 : le paramètre limit est borné (route ET moteur)", () => {
  const route = read("src/app/api/data/[table]/route.ts");
  assert.match(route, /const MAX_LIST_LIMIT = 500/, "plafond d'API explicite");
  assert.match(route, /Math\.min\(Math\.max\(Math\.trunc\(rawLimit\), 1\), MAX_LIST_LIMIT\)/);
  const data = read("src/lib/server/data.ts");
  assert.match(data, /const LIST_HARD_CAP = 5000/, "plafond dur du moteur de données");
  assert.doesNotMatch(data, /Math\.min\(Number\(limit\) \|\| 2000, 10000\)/, "ancien plafond 10000 supprimé");
});

test("F-7 : plus de repli « return rows » global (deny by default)", () => {
  const data = read("src/lib/server/data.ts");
  assert.match(data, /if \(!actor\) return \[\];/, "aucun acteur → aucune donnée");
  assert.doesNotMatch(data, /if \(!actor\) return rows;/, "ancien repli permissif supprimé");
  assert.doesNotMatch(data, /if \(table !== "students" && table !== "classes"\) return rows;/, "repli TEACHER supprimé");
  assert.match(data, /OWNER_COLUMNS\[table\]/, "propriété de ligne appliquée en LECTURE");
  assert.match(data, /requiredPermission\(table, "read"\) === null/, "repli borné par la matrice");
});

test("F-7 : matrice d'autorisation deny-by-default + anti-IDOR", () => {
  const policy = read("src/lib/server/data-policy.ts");
  assert.match(policy, /export const TABLE_POLICY/);
  assert.match(policy, /export const OWNER_COLUMNS/);
  assert.match(policy, /export function canWriteRow/);
  assert.match(policy, /roleRank\(actorRole\) >= roleRank\(ROLES\.ADMIN\)/);
  const list = read("src/app/api/data/[table]/route.ts");
  assert.match(list, /requiredPermission\(t, "read"\)/);
  assert.match(list, /requiredPermission\(t, "create"\)/);
  const one = read("src/app/api/data/[table]/[id]/route.ts");
  assert.match(one, /requiredPermission\(t, op\)/);
  assert.match(one, /canWriteRow/, "contrôle de propriété avant update/delete");
  assert.match(one, /if \(table === "students" \|\| table === "teachers"\)/, "tables gérées par route dédiée refusées");
});

test("F-16 : .env non suivi par git et ignoré (aucun secret dans le dépôt)", () => {
  assert.match(read(".gitignore"), /\.env/, ".gitignore couvre .env");
  const tracked = execFileSync("git", ["ls-files"], { cwd: ROOT, encoding: "utf8" })
    .split(/\r?\n/)
    .filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"));
  assert.deepEqual(tracked, [], `fichiers .env encore suivis par git : ${tracked.join(", ")}`);
});

test("LOT1 ANO-02/ANO-04 : messages bulk interdit, recipient_type strict, sender_name forcé serveur", () => {
  const src = read("src/app/api/data/[table]/route.ts");
  assert.match(src, /if \(isBulk\)[\s\S]{0,120}if \(t === "messages"\)/, "bulk refusé pour messages");
  assert.match(src, /ALLOWED_RECIPIENT_TYPES = new Set\(\["student", "teacher", "parent"\]\)/, "liste blanche recipient_type");
  assert.match(src, /if \(!ALLOWED_RECIPIENT_TYPES\.has\(recipientType\)\)/, "rejet recipient_type arbitraire");
  assert.match(src, /const verifiedSender = String\(u\[0\]\?\.full_name/, "sender_name résolu depuis la session serveur");
  assert.match(src, /sender_name: verifiedSender, status: "unread"/, "sender_name et status forcés serveur");
});

test("LOT1 ANO-06 : students/directory valide l'existence et le school_id de class_id", () => {
  const src = read("src/app/api/students/directory/route.ts");
  assert.match(src, /from\(classes\)/, "vérification existence de la classe");
  assert.match(src, /cls\.school_id !== targetSchoolId/, "contrôle isolation school_id de class_id");
  assert.match(src, /db\.transaction\(async \(tx\)/, "vérification et création transactionnelles");
});

test("LOT1 ANO-15 : documents/generate autorise parent lié multi-écoles et bloque class_id arbitraire", () => {
  const src = read("src/app/api/documents/generate/route.ts");
  assert.match(src, /if \(isParent\)[\s\S]{0,420}parentStudentLinks/, "vérification du lien parent avant school_id");
  assert.match(src, /if \(!student && class_id\)[\s\S]{0,160}if \(isStudent \|\| isParent\)/, "class_id seul refusé pour STUDENT et PARENT");
  assert.match(src, /authorizedStudentSchoolId/, "établissement et année dérivés de l'élève autorisé");
});

test("LOT1 ANO-22 : QR expires_at vérifié, core/status minimal, limit audit validé", () => {
  const scan = read("src/app/api/qr/attendance/scan/route.ts");
  assert.match(scan, /if \(qr\.expires_at\)/, "contrôle d'expiration qr_codes.expires_at");
  const status = read("src/app/api/core/status/route.ts");
  assert.doesNotMatch(status, /failing-demo|failingDemoModule/, "module fictif défaillant supprimé");
  assert.doesNotMatch(status, /eventTrace|providers\.all/, "détails internes non exposés publiquement");
  const audit = read("src/app/api/audit/route.ts");
  assert.match(audit, /\/\\d\+\$|\^\\d\+\$/, "validation stricte entier limit");
  assert.match(audit, /parsedLimit < 1 \|\| parsedLimit > 500/, "bornes 1..500 appliquées");
});

test("LOT2 ANO-05/ANO-17 : établissement obligatoire pour ADMIN, cohérence fiches & register sans legacy", () => {
  const users = read("src/app/api/auth/users/route.ts");
  assert.match(users, /if \(!requestedSchoolId\)[\s\S]{0,260}ROLES\.ADMIN/, "school_id obligatoire à la création ADMIN");
  assert.match(users, /if \(effectiveRole === ROLES\.ADMIN && !nextSchoolId\)/, "ADMIN ne peut pas devenir sans établissement");
  assert.match(users, /mismatchedStudent/, "conflit détecté si fiche élève incohérente");
  assert.match(users, /mismatchedTeacher/, "conflit détecté si fiche enseignant incohérente");
  assert.match(users, /mismatchedLink/, "conflit détecté si lien parent-enfant incohérent");

  const register = read("src/app/api/auth/register/route.ts");
  assert.doesNotMatch(register, /school_id:\s*"est-libreville"/, "établissement legacy est-libreville supprimé");
  assert.match(register, /establishmentExists\(targetSchoolId\)/, "vérification existence établissement à l'inscription");
});

test("LOT2 ANO-09 : politique mot de passe 8-128, route self-service & confirmation RESET_DEMO", () => {
  const settings = read("src/spa/pages/SettingsPage.tsx");
  assert.match(settings, /PASSWORD_MIN_LENGTH = 8/, "min mot de passe aligné à 8");
  assert.match(settings, /PASSWORD_MAX_LENGTH = 128/, "max mot de passe aligné à 128");
  assert.doesNotMatch(settings, /pwd\.length < 6 \|\| pwd\.length > 32/, "ancien contrôle 6-32 supprimé");
  assert.match(settings, /\/api\/seed\?reset=1&confirm=RESET_DEMO/, "confirm=RESET_DEMO envoyé après confirmation");
  assert.match(settings, /if \(canConfigureAi\)/, "fetch /api/settings protégé par permission");
  assert.match(settings, /if \(canReadAudit && isSuperAdmin\)/, "fetch /api/ai/catalog réservé au SUPER_ADMIN");

  const pwdRoute = read("src/app/api/auth/password/route.ts");
  assert.match(pwdRoute, /verifyPassword\(current/, "vérification du mot de passe actuel");
  assert.match(pwdRoute, /satisfiesPasswordPolicy\(next\)/, "politique 8-128 appliquée côté serveur");
  assert.match(pwdRoute, /hashPassword\(next\)/, "hachage scrypt");
  assert.match(pwdRoute, /revokeUserSessions\(/, "rotation de session après changement");
});

test("LOT2 ANO-12 : actions CRUD masquées selon les permissions RBAC", () => {
  const crud = read("src/spa/components/CrudPage.tsx");
  assert.match(crud, /TABLE_WRITE_PERMISSION/, "mapping RBAC côté UI présent");
  assert.match(crud, /\{canEdit && \(/, "bouton modifier conditionné");
  assert.match(crud, /\{canDelete && \(/, "bouton supprimer conditionné");
  assert.match(crud, /students:\s*null/, "students interdit en écriture générique");
  assert.match(crud, /teachers:\s*null/, "teachers interdit en écriture générique");

  const imp = read("src/spa/components/ImportExport.tsx");
  assert.match(imp, /\{canImport && \(/, "import CSV conditionné à la permission d'écriture");
});

test("LOT2 ANO-16 : les 6 appels fetch bruts de Knowledge/BookViewer/Tools utilisent apiFetch", () => {
  for (const file of [
    "src/spa/pages/KnowledgePage.tsx",
    "src/spa/pages/ToolsPage.tsx",
    "src/spa/components/KnowledgeBookViewer.tsx",
  ]) {
    const src = read(file);
    assert.doesNotMatch(src, /(?<!api)fetch\s*\(\s*["'`]\/api\//, `${file} : aucun fetch brut vers /api/`);
    assert.match(src, /apiFetch\(/, `${file} : utilise apiFetch`);
  }
});

test("LOT3 ANO-01 : filtrage SQL par rôle avant LIMIT/OFFSET et pagination stable", () => {
  const data = read("src/lib/server/data.ts");
  assert.match(data, /export async function buildActorSqlFilter\(/, "buildActorSqlFilter présent");
  assert.match(data, /\.offset\(safeOffset\)/, "OFFSET appliqué en SQL");
  assert.match(data, /extraWhere/, "filtre SQL par rôle transmis à listRows");
  const route = read("src/app/api/data/[table]/route.ts");
  assert.match(route, /buildActorSqlFilter\(t, actor, requestedSchool\)/, "filtrage SQL invoqué avant listRows");
  assert.match(route, /X-Pagination-Has-More/, "en-tête hasMore de pagination explicite");
  assert.match(route, /MAX_LIST_LIMIT = 500/, "plafond dur de sécurité conservé");
});

test("LOT3 ANO-03 : routes dédiées PUT/DELETE logique pour élèves et enseignants", () => {
  const stu = read("src/app/api/students/directory/route.ts");
  assert.match(stu, /export async function PUT\(/, "students/directory PUT présent");
  assert.match(stu, /export async function DELETE\(/, "students/directory DELETE logique présent");
  assert.match(stu, /logical_delete:\s*true/, "désactivation logique élève");
  const tch = read("src/app/api/teachers/directory/route.ts");
  assert.match(tch, /export async function PUT\(/, "teachers/directory PUT présent");
  assert.match(tch, /export async function DELETE\(/, "teachers/directory DELETE logique présent");
  assert.match(tch, /status:\s*"inactif"/, "désactivation logique enseignant");
  const generic = read("src/app/api/data/[table]/[id]/route.ts");
  assert.match(generic, /table === "students" \|\| table === "teachers"/, "politique générique toujours verrouillée");
});

test("LOT3 ANO-11/ANO-14 : erreurs API affichées et TeacherAssignmentsModal vérifie res.ok", () => {
  for (const file of [
    "src/spa/components/CrudPage.tsx",
    "src/spa/pages/RankingPage.tsx",
    "src/spa/pages/ReportsPage.tsx",
    "src/spa/pages/TimetablePage.tsx",
    "src/spa/pages/DocumentsPage.tsx",
  ]) {
    const src = read(file);
    assert.match(src, /isError/, `${file} distingue l'erreur de la liste vide`);
    assert.match(src, /Réessayer/, `${file} propose un bouton de réessai`);
  }
  const modal = read("src/spa/components/TeacherAssignmentsModal.tsx");
  assert.match(modal, /fetchJsonChecked/, "vérification res.ok sur toutes les requêtes");
  assert.match(modal, /isError/, "affichage des erreurs dans TeacherAssignmentsModal");
});

test("LOT3 ANO-19 : résolution dynamique de l'année scolaire active", () => {
  const hook = read("src/spa/lib/useActiveSchoolYear.ts");
  assert.match(hook, /y\.status === "ACTIVE" && y\.school_id === schoolId/, "priorité année active par établissement");
  const ranking = read("src/spa/pages/RankingPage.tsx");
  assert.doesNotMatch(ranking, /SCHOOL_YEAR/, "RankingPage n'utilise plus SCHOOL_YEAR en dur");
  const intake = read("src/spa/pages/IntakePage.tsx");
  assert.doesNotMatch(intake, /school_year:\s*"2026-2027"/, "IntakePage n'impose plus 2026-2027");
  const sidebar = read("src/spa/components/AppSidebar.tsx");
  assert.doesNotMatch(sidebar, /2026—2027/, "AppSidebar n'affiche plus 2026—2027 en dur");
});

test("LOT4 ANO-07 : AttendancePage vérifie res.ok, gère les échecs partiels et préserve les saisies", () => {
  const src = read("src/spa/pages/AttendancePage.tsx");
  assert.match(src, /if \(!res\.ok\)/, "vérification explicite de res.ok sur chaque PUT/POST");
  assert.match(src, /savedIds\.includes|for \(const id of savedIds\) delete next\[id\]/, "ne retire que les lignes réellement enregistrées");
  assert.match(src, /failures\.length === 0/, "succès affiché uniquement si zéro échec");
  assert.match(src, /attendance\.manage/, "contrôle RBAC UI attendance.manage");
  assert.match(src, /Réessayer/, "état d'erreur avec nouvelle tentative");
});

test("LOT4 ANO-19 : les 8 modules restants réutilisent useActiveSchoolYear sans SCHOOL_YEAR en dur", () => {
  const pages = [
    "src/spa/pages/BulletinsPage.tsx",
    "src/spa/pages/DocumentStudioPage.tsx",
    "src/spa/pages/PaymentsPage.tsx",
    "src/spa/pages/StudentCardsPage.tsx",
    "src/spa/pages/OcrGradesPage.tsx",
    "src/spa/pages/ClassesPage.tsx",
    "src/spa/pages/GradesPage.tsx",
    "src/spa/pages/EstablishmentsPage.tsx",
  ];
  for (const file of pages) {
    const src = read(file);
    assert.match(src, /useActiveSchoolYear/, `${file} doit réutiliser useActiveSchoolYear`);
    assert.doesNotMatch(src, /\bSCHOOL_YEAR\b/, `${file} ne doit plus utiliser SCHOOL_YEAR`);
  }
  const types = read("src/spa/lib/types.ts");
  assert.match(types, /export const SCHOOL_YEAR/, "SCHOOL_YEAR conservé dans types.ts");
});

test("LOT4 ANO-20 : timetable valide horaires/jours et sérialise les conflits classe/enseignant", () => {
  const helper = read("src/lib/server/timetable.ts");
  assert.match(helper, /pg_advisory_xact_lock/, "protection transactionnelle anti-course");
  assert.match(helper, /DAY_LABELS = \["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"\]/, "jours alignés sur DAYS (1..6)");
  assert.match(helper, /startTime >= endTime/, "validation start_time < end_time");
  assert.match(helper, /status:\s*409/, "retour HTTP 409 Conflict");
  assert.match(helper, /ne\(courseSessions\.id, excludeId\)/, "exclusion du cours courant sur PUT");
  const postRoute = read("src/app/api/data/[table]/route.ts");
  assert.match(postRoute, /createCourseSessionAtomic/, "POST course_sessions passe par le helper atomique");
  const putRoute = read("src/app/api/data/[table]/[id]/route.ts");
  assert.match(putRoute, /updateCourseSessionAtomic/, "PUT course_sessions passe par le helper atomique");
  const ui = read("src/spa/pages/TimetablePage.tsx");
  assert.match(ui, /Modifier le cours/, "édition de cours présente dans l'interface");
  assert.match(ui, /res\.status === 409/, "affichage explicite des conflits 409");
});

test("LOT4 ANO-23B : OcrGradesPage distingue OCR réel et simulation DEMO avec confirmation", () => {
  const src = read("src/spa/pages/OcrGradesPage.tsx");
  assert.match(src, /session\?\.environment === "demo"/, "simulation réservée à l'environnement demo");
  assert.match(src, /Simuler \(démo\)/, "bouton libellé explicitement démo");
  assert.match(src, /SIMULATION DE DÉMONSTRATION — Notes fictives/, "bandeau d'avertissement explicite");
  assert.match(src, /confirmSimOpen/, "confirmation obligatoire avant import simulé");
  assert.match(src, /grades\.create/, "contrôle RBAC grades.create");
  assert.match(src, /if \(!r\.ok\)/, "vérification res.ok sur GET /api/ocr");
});

test("LOT4 ANO-23C : DocumentStudio et DocumentsPage offrent aperçu/téléchargement PDF et archivage structuré", () => {
  const studio = read("src/spa/pages/DocumentStudioPage.tsx");
  assert.match(studio, /output\("bloburl"\)/, "aperçu PDF réel via bloburl");
  assert.match(studio, /data:\s*JSON\.stringify\(currentPayload\)/, "métadonnées structurées persistées dans digital_documents.data");
  assert.match(studio, /if \(!res\.ok\)/, "archivage vérifié avant confirmation et téléchargement");
  const lib = read("src/spa/pages/DocumentsPage.tsx");
  assert.match(lib, /parseOfficialDocPayload/, "reconstruction PDF depuis digital_documents.data");
  assert.match(lib, /Fichier non archivé — régénérez depuis le Document Studio/, "message honnête pour les anciens documents");
});

test("LOT5 ANO-21 : dépendance xlsx retirée, parseur CSV/TSV natif et refus explicite .xls/.xlsx/.txt/autres", () => {
  const pkg = read("package.json");
  assert.doesNotMatch(pkg, /"xlsx"\s*:/, "xlsx doit être retiré de package.json");
  const intake = read("src/spa/pages/IntakePage.tsx");
  assert.doesNotMatch(intake, /from\s+["']xlsx["']/, "aucun import xlsx dans IntakePage");
  assert.match(intake, /validateDelimitedImportFile/, "validation stricte d'extension avant lecture");
  assert.match(intake, /decodeAndValidateDelimitedBytes/, "décodage UTF-8 strict et rejet binaire");
  assert.doesNotMatch(intake, /\.txt/, "les fichiers .txt ne sont plus autorisés dans IntakePage");
  assert.match(intake, /accept="\.csv,\.tsv,text\/csv,text\/tab-separated-values"/, "attribut accept exact");
  const valIdx = intake.indexOf("validateDelimitedImportFile(f)");
  const readIdx = intake.indexOf("f.arrayBuffer()");
  assert.ok(valIdx > 0 && readIdx > valIdx, "le contrôle d'extension précède toute lecture du fichier");
  const csv = read("src/spa/lib/csv.ts");
  assert.match(csv, /Format non pris en charge\. Veuillez convertir votre fichier Excel en CSV UTF-8 ou TSV\./, "message de refus exact");
  assert.match(csv, /isBinarySignature/, "détection des signatures binaires (Excel renommé / PDF / NUL)");
  const registry = read("src/spa/lib/tools-registry.ts");
  assert.match(registry, /dépendance xlsx vulnérable retirée/, "tools-registry documente le retrait de xlsx");
});

test("LOT5 ANO-19 résiduel : StudentsPage utilise useActiveSchoolYear sans fallback SCHOOL_YEAR", () => {
  const src = read("src/spa/pages/StudentsPage.tsx");
  assert.match(src, /useActiveSchoolYear/, "StudentsPage consomme l'année scolaire active");
  assert.doesNotMatch(src, /\bSCHOOL_YEAR\b/, "plus de fallback SCHOOL_YEAR codé en dur dans StudentsPage");
  const types = read("src/spa/lib/types.ts");
  assert.match(types, /export const SCHOOL_YEAR\b/, "export SCHOOL_YEAR préservé dans types.ts");
});

test("LOT5 ANO-22 résiduel : les 13 routes API ne retournent plus (error as Error).message en réponse HTTP", () => {
  const routes = [
    "src/app/api/auth/admin-password/route.ts",
    "src/app/api/auth/users/route.ts",
    "src/app/api/students/directory/route.ts",
    "src/app/api/teachers/directory/route.ts",
    "src/app/api/data/[table]/route.ts",
    "src/app/api/data/[table]/[id]/route.ts",
    "src/app/api/ai/route.ts",
    "src/app/api/ai/audit/route.ts",
    "src/app/api/ai/health/route.ts",
    "src/app/api/ai/usage/route.ts",
    "src/app/api/ocr/route.ts",
    "src/app/api/transcribe/route.ts",
    "src/app/api/seed/route.ts",
  ];
  for (const r of routes) {
    const src = read(r);
    assert.doesNotMatch(
      src,
      /NextResponse\.json\([^)]*\(error as Error\)\.message/,
      `${r} ne doit pas exposer (error as Error).message`,
    );
    assert.match(src, /console\.error\(|logSafeError\(/, `${r} doit journaliser l'erreur côté serveur`);
  }
});

test("LOT5 CSV export : ImportExport neutralise l'injection de formules tableur (CWE-1236)", () => {
  const csv = read("src/spa/lib/csv.ts");
  assert.match(csv, /export function sanitizeCsvCell/, "sanitizeCsvCell exportée");
  assert.match(csv, /export function buildSafeCsv/, "buildSafeCsv exportée");
  assert.match(csv, /\[=\+\\-@\]/, "détection des préfixes =, +, -, @");
  const ie = read("src/spa/components/ImportExport.tsx");
  assert.match(ie, /buildSafeCsv/, "ImportExport utilise buildSafeCsv pour l'export");
  assert.match(ie, /parseDelimitedText/, "ImportExport utilise parseDelimitedText pour l'import");
});

test("LOT6A ANO-24 : ImportExport valide extension et signature binaire avant lecture", () => {
  const ie = read("src/spa/components/ImportExport.tsx");
  assert.match(ie, /validateDelimitedImportFile/, "validation par liste blanche dans ImportExport");
  assert.match(ie, /decodeAndValidateDelimitedBytes/, "validation binaire et UTF-8 strict dans ImportExport");
  assert.doesNotMatch(ie, /file\.text\(\)/, "plus de lecture brute file.text() dans ImportExport");
  const valIdx = ie.indexOf("validateDelimitedImportFile(file)");
  const readIdx = ie.indexOf("file.arrayBuffer()");
  assert.ok(valIdx > 0 && readIdx > valIdx, "contrôle d'extension exécuté avant arrayBuffer()");
  assert.match(ie, /accept="\.csv,\.tsv,text\/csv,text\/tab-separated-values"/, "attribut accept aligné sur CSV/TSV");
});

test("LOT6A csvToExcelHtml : neutralise les formules Excel (CWE-1236) et échappe le HTML", () => {
  const tt = read("src/spa/lib/table-tools.ts");
  assert.match(tt, /sanitizeCsvCell/, "csvToExcelHtml neutralise les formules via sanitizeCsvCell");
  assert.match(tt, /escapeHtmlCell/, "csvToExcelHtml échappe le HTML complet");
  assert.match(tt, /&quot;/, "échappement des guillemets doubles");
  assert.match(tt, /&#39;/, "échappement des apostrophes");
  assert.match(tt, /mso-number-format/, "format texte Excel appliqué aux cellules neutralisées");
  assert.match(tt, /stripUtf8Bom/, "suppression du BOM UTF-8");
});

test("LOT6A ANO-22 : ai-gateway et tokenin-provider ne propagent pas les messages bruts fournisseur", () => {
  const gw = read("src/lib/server/ai-gateway.ts");
  assert.doesNotMatch(gw, /new AiGatewayError\([^)]*err\.message/, "ai-gateway ne propage plus err.message brut");
  assert.doesNotMatch(gw, /\(err as Error\)\.message\.slice/, "ai-gateway ne propage plus les erreurs Gemini brutes");
  const tok = read("src/lib/server/providers/tokenin-provider.ts");
  assert.doesNotMatch(tok, /new TokeninProviderError\([^)]*data\.error\.message/, "tokenin-provider ne propage plus data.error.message");
  const tools = read("src/app/api/tools/[tool]/route.ts");
  assert.match(tools, /429/, "codes métier 429 préservés dans tools/[tool]");
  assert.match(tools, /400/, "codes métier 400 préservés dans tools/[tool]");
});

test("LOT6A ANO-19 : documents/generate, students/bulk et auth.tsx sans année scolaire codée en dur", () => {
  const docGen = read("src/app/api/documents/generate/route.ts");
  assert.doesNotMatch(docGen, /2026-2027/, "aucun fallback 2026-2027 dans documents/generate");
  assert.match(docGen, /getStrictActiveSchoolYear/, "documents/generate utilise getStrictActiveSchoolYear");
  assert.doesNotMatch(docGen, /getActiveSchoolYear\(/, "documents/generate n'utilise plus le helper permissif getActiveSchoolYear");
  const bulk = read("src/app/api/students/bulk/route.ts");
  assert.doesNotMatch(bulk, /2026-2027/, "aucun fallback 2026-2027 dans students/bulk");
  assert.match(bulk, /validateActiveSchoolYearForSchool/, "students/bulk valide strictement dans academic_years");
  assert.doesNotMatch(bulk, /getActiveSchoolYear\(/, "students/bulk n'utilise plus le helper permissif getActiveSchoolYear");
  const auth = read("src/spa/lib/auth.tsx");
  assert.doesNotMatch(auth, /school_year:\s*"2025-2026"/, "DEFAULT_ESTABLISHMENT ne simule plus 2025-2026");
  const types = read("src/spa/lib/types.ts");
  assert.match(types, /export const SCHOOL_YEAR\b/, "export SCHOOL_YEAR préservé dans types.ts");
});

test("ANO-19 strict : academic-year.ts interdit tout repli global ou establishments.school_year", () => {
  const ay = read("src/lib/server/academic-year.ts").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  assert.doesNotMatch(ay, /\bestablishments\b/, "aucun repli vers establishments.school_year dans le code");
  assert.doesNotMatch(ay, /isNull\(academicYears\.school_id\)/, "aucun repli vers une année globale school_id IS NULL");
  assert.match(ay, /status,\s*"ACTIVE"/, "filtre strict sur status ACTIVE");
  assert.match(ay, /status:\s*409/, "HTTP 409 pour année fermée ou inactive");
  assert.match(ay, /status:\s*403/, "HTTP 403 pour année d'un autre établissement");
  assert.match(ay, /status:\s*400/, "HTTP 400 pour année absente ou inexistante");
  const qr = read("src/lib/server/qr.ts");
  assert.match(qr, /export async function getActiveSchoolYear/, "getActiveSchoolYear QR laissé intact");
});

test("ANO-19 strict : students/bulk verrouille les 4 modes d'écriture, SUPER_ADMIN et previous_school_year", () => {
  const bulk = read("src/app/api/students/bulk/route.ts");
  for (const m of ["reconcile_apply", "import", "promote_apply", "promote"]) {
    assert.match(bulk, new RegExp(`mode === "${m}"`), `mode ${m} inclus dans requiresSchoolYear`);
  }
  assert.match(bulk, /Établissement cible requis/, "SUPER_ADMIN sans établissement cible refusé (400)");
  assert.match(bulk, /Établissement cible non autorisé/, "ADMIN ciblant une autre école refusé (403)");
  assert.match(bulk, /previous_school_year:\s*previousSchoolYear/, "previous_school_year ne recopie plus schoolYear");
  assert.match(bulk, /studentYear !== schoolYear/, "vérification que previous_school_year diffère de schoolYear");
});

test("ANO-19 strict : documents/generate refuse 409 sans année active et verrouille extra par liste blanche", () => {
  const docGen = read("src/app/api/documents/generate/route.ts");
  assert.match(docGen, /status:\s*409/, "HTTP 409 si aucune année scolaire active");
  assert.match(docGen, /Aucune année scolaire active n'est configurée pour cet établissement\./, "message 409 exact");
  assert.doesNotMatch(docGen, /select\(\)\.from\(establishments\)\.limit\(1\)/, "SUPER_ADMIN ne sélectionne plus arbitrairement le 1er établissement");
  assert.match(docGen, /ALLOWED_EXTRA_KEYS/, "liste blanche stricte pour extra");
  for (const reserved of ['"annee"', '"annee_scolaire"', '"school_year"', '"year"', '"annee_active"', '"eleve"', '"classe"', '"matricule"', '"parent"', '"moyenne"']) {
    assert.ok(docGen.includes(`${reserved}:`), `variable officielle ${reserved} construite côté serveur`);
  }
});

test("LOT6A EstablishmentsPage : gère isError, bouton Réessayer et état vide distinct", () => {
  const est = read("src/spa/pages/EstablishmentsPage.tsx");
  assert.match(est, /provinces\.isError/, "état d'erreur géré pour les provinces");
  assert.match(est, /provinces\.refetch\(\)/, "bouton Réessayer relié à refetch()");
  assert.match(est, /Aucune province enregistrée/, "état vide distingué de la panne API");
});

test("ANO-PF-04 : core/status utilise un singleton mis en cache sans fuite interne", () => {
  const status = read("src/app/api/core/status/route.ts");
  assert.match(status, /let kernelPromise:\s*Promise<Kernel> \| null = null;/, "promesse singleton déclarée");
  assert.match(status, /getBootedKernel\(\)/, "GET réutilise getBootedKernel()");
  assert.match(status, /kernelPromise = null;/, "réinitialisation en cas d'échec transitoire de boot");
  assert.match(status, /"Cache-Control":\s*"no-store"/, "Cache-Control no-store conservé");
});

test("ANO-PF-05 : csrfOk durci sur Origin null/invalide, Sec-Fetch-Site et Referer", () => {
  const auth = read("src/lib/server/auth.ts");
  const start = auth.indexOf("export function csrfOk(");
  assert.ok(start !== -1, "csrfOk exporté");
  const body = auth.slice(start, start + 1500);
  assert.match(body, /trimmed === "null"\) return false/, "Origin: null refusé");
  assert.match(body, /catch\s*\{\s*return false;/, "URL Origin/Referer invalide refusée");
  assert.match(body, /secFetchSite === "cross-site"\) return false/, "Sec-Fetch-Site: cross-site refusé");
  assert.match(body, /const referer = req\.headers\.get\("referer"\)/, "Referer vérifié quand Origin absent");
  assert.match(body, /secFetchSite === "same-site"\) return false/, "Sec-Fetch-Site: same-site sans Origin/Referer refusé");
});

test("ANO-PF-06 : DashboardAtlas distingue chargement, erreur et données vides", () => {
  const dash = read("src/spa/pages/DashboardAtlas.tsx");
  assert.match(dash, /hasDataError/, "détection globale d'erreur sur les sources du tableau de bord");
  assert.match(dash, /loading=\{attendance\.isLoading\} error=\{attendance\.isError\}/, "KPI présence différencie chargement/erreur");
  assert.match(dash, /loading=\{grades\.isLoading\} error=\{grades\.isError\}/, "KPI notes différencie chargement/erreur");
  assert.match(dash, /payments\.isLoading/, "carte recettes différencie chargement");
  assert.match(dash, /payments\.isError/, "carte recettes différencie erreur");
  assert.match(dash, /students\.isError/, "liste meilleurs élèves différencie erreur");
  assert.match(dash, /role="alert"/, "bandeau d'alerte accessible si une source échoue");
});

test("ANO-PF-07 : /api/ai/catalog strictement réservé au SUPER_ADMIN", () => {
  const route = read("src/app/api/ai/catalog/route.ts");
  assert.match(route, /if \(guard\.ctx\.role !== "SUPER_ADMIN"\)/, "route catalogue limitée à SUPER_ADMIN");
  assert.doesNotMatch(route, /\["ADMIN",\s*"SUPER_ADMIN"\]\.includes/, "ADMIN retiré du catalogue global");
  const settings = read("src/spa/pages/SettingsPage.tsx");
  assert.match(settings, /session\?\.role === "SUPER_ADMIN" && <AiProviderCatalogCard \/>/, "carte catalogue masquée hors SUPER_ADMIN");
  const card = read("src/spa/components/AiProviderCatalogCard.tsx");
  assert.match(card, /session\?\.role === "SUPER_ADMIN" && can\("audit\.read"\)/, "composant catalogue doublement gardé");
});

test("ANO-PF-08 : routes IA utilisent logSafeError (aucun message/secret brut dans les logs)", () => {
  const safeLog = read("src/lib/server/security/safe-log.ts");
  assert.match(safeLog, /export function logSafeError/, "helper logSafeError présent");
  assert.doesNotMatch(safeLog, /error\.message|error\.stack/, "aucun message ni stack brut journalisé");
  for (const file of [
    "src/app/api/ai/catalog/route.ts",
    "src/app/api/ai/audit/route.ts",
    "src/app/api/ai/health/route.ts",
    "src/app/api/ai/route.ts",
    "src/app/api/ai/usage/route.ts",
    "src/app/api/ocr/route.ts",
    "src/app/api/transcribe/route.ts",
    "src/app/api/tools/[tool]/route.ts",
  ]) {
    const src = read(file);
    assert.match(src, /logSafeError\(/, `${file} : utilise logSafeError`);
    assert.doesNotMatch(src, /console\.error\(/, `${file} : plus de console.error brut`);
  }
});

test("ANO-PF-02/03 : script check-migrations.mjs présent et strictement lecture seule", () => {
  const script = read("scripts/check-migrations.mjs");
  assert.match(script, /MISSING_DRIZZLE_JOURNAL/, "détecte l'absence de _journal.json");
  assert.match(script, /SCHEMA_SQL_CONSTRAINT_DRIFT/, "détecte la dérive des contraintes schema.ts vs SQL");
  const dbSection = script.slice(script.indexOf("async function runDbReadOnlyChecks()"));
  assert.ok(dbSection.length > 0, "section runDbReadOnlyChecks présente");
  assert.doesNotMatch(dbSection, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE)\s+/i, "aucune écriture SQL dans runDbReadOnlyChecks");
});

test("Migration 0003 : public.students strict et demo.students gardé par to_regclass", () => {
  const m3 = read("drizzle/0003_students_user_id.sql");
  assert.match(m3, /ALTER TABLE "public"\."students" ADD COLUMN IF NOT EXISTS "user_id" text;/, "public.students exigé explicitement");
  assert.match(m3, /to_regclass\('demo\.students'\) IS NOT NULL/, "demo.students protégé par to_regclass()");
  assert.doesNotMatch(m3, /^\s*ALTER TABLE "demo"\."students"/m, "plus d'ALTER TABLE non gardé sur demo.students");
});

test("Schéma Drizzle : 6/9 contraintes natives sans schéma codé en dur + 3 SQL-managed vérifiées strictement par schéma", () => {
  const schema = read("src/db/schema.ts");
  for (const name of [
    "students_user_id_unique",
    "teacher_establishment_assignments_unique",
    "receipts_unique",
    "qr_codes_token_uniq",
    "attendance_sessions_qr_token_uniq",
    "attendance_qr_records_session_student_uniq",
  ]) {
    assert.ok(schema.includes(`"${name}"`), `contrainte/index ${name} présent dans schema.ts`);
  }
  // Aucune FK Drizzle vers pgTable ne doit forcer REFERENCES "public"."app_users" en prod.
  assert.doesNotMatch(schema, /\bforeignKey\s*\(/, "plus de foreignKey() Drizzle qualifié en schéma public");
  for (const sqlManaged of [
    "students_user_id_fk",
    "teachers_user_id_fk",
    "teacher_class_assignments_unique",
  ]) {
    assert.ok(schema.includes(sqlManaged), `contrainte/index SQL-managed ${sqlManaged} documenté dans schema.ts`);
  }
  const checker = read("scripts/check-migrations.mjs");
  assert.match(checker, /sn\.nspname = \$1/, "check-migrations.mjs --db filtre strictement pg_constraint par schéma");
  assert.match(checker, /tn\.nspname <> \$1/, "check-migrations.mjs --db détecte les FK croisées");
  assert.match(checker, /indnullsnotdistinct/, "check-migrations.mjs --db vérifie NULLS NOT DISTINCT");
});

test("Migrations 0000 et 0002 : isolation stricte par schéma et absence de dépendance obligatoire à demo", () => {
  const m0 = read("drizzle/0000_unify_access.sql");
  const scopedMatches = m0.match(/connamespace\s*=\s*\(SELECT oid FROM pg_namespace WHERE nspname = current_schema\(\)\)/g) || [];
  assert.equal(scopedMatches.length, 3, "les 3 vérifications pg_constraint de 0000 sont scopées à current_schema()");
  const m2 = read("drizzle/0002_knowledge_resources.sql");
  assert.ok(m2.includes("\nCREATE TABLE IF NOT EXISTS \"knowledge_resources\""), "0002 a de vrais sauts de ligne exécutables");
  assert.match(m2, /current_schema\(\) = 'public'\s+AND EXISTS \(SELECT 1 FROM pg_namespace WHERE nspname = 'demo'\)/, "0002 garde la copie demo à DEMO uniquement");
  assert.doesNotMatch(m2, /^\s*CREATE TABLE IF NOT EXISTS "demo"\./m, "aucune création non gardée dans le schéma demo");
});

test("Migrations 0004 et 0009 : isolation stricte du schéma courant et réparation Knowledge idempotente", () => {
  const m4 = read("drizzle/0004_multi_etablissements.sql");
  assert.doesNotMatch(m4, /ON "public"\./, "0004 ne cible plus \"public\". en dur");
  assert.doesNotMatch(m4, /DROP INDEX IF EXISTS "public"\./, "0004 ne supprime plus d'index dans \"public\". en dur");
  assert.match(m4, /format\('DROP INDEX IF EXISTS %I\.%I', current_schema\(\), 'teacher_class_assignments_unique'\)/, "DROP INDEX scopé à current_schema()");
  const m9 = read("drizzle/0009_repair_knowledge_tables.sql");
  assert.match(m9, /ERRCODE = '3F000'/, "0009 échoue explicitement si current_schema() est NULL");
  assert.match(m9, /ERRCODE = '42P01'/, "0009 échoue explicitement si app_users/establishments manquent");
  assert.doesNotMatch(m9, /"demo"\.|"public"\./, "0009 ne dépend ni de demo ni de public");
  const checker = read("scripts/check-migrations.mjs");
  assert.match(checker, /indisvalid/, "check-migrations.mjs vérifie indisvalid");
  assert.match(checker, /indisready/, "check-migrations.mjs vérifie indisready");
  assert.match(checker, /convalidated/, "check-migrations.mjs vérifie convalidated");
});


