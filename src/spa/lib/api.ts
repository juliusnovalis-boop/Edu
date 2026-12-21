/**
 * Client API centralisé pour EduGabon.
 *
 * En mode WEB (Next.js), les appels sont relatifs (`/api/...`) et servis par
 * le même serveur. En mode MOBILE (Capacitor/Android), le frontend est servi
 * depuis un WebView local et doit pointer vers le backend distant.
 *
 * La base URL est résolue dans cet ordre :
 *   1. Variable d'environnement `NEXT_PUBLIC_API_URL` (build web)
 *   2. Variable globale `window.EDUSYNC_API_URL` (injectée par Capacitor)
 *   3. Chaîne vide → appels relatifs (mode web par défaut)
 */

export const API_BASE_URL: string = resolveBaseUrl();

function resolveBaseUrl(): string {
  if (typeof window !== "undefined") {
    const injected = (window as unknown as { EDUSYNC_API_URL?: string }).EDUSYNC_API_URL;
    if (injected) return injected.replace(/\/$/, "");
  }
  const env = process.env.NEXT_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, "");
  return "";
}

/** Prépare une URL API absolue ou relative selon le contexte. */
export function apiUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${clean}`;
}

const DEMO_TOKEN_KEY = "edusync.demo.token";
let inMemoryDemoToken: string | null = null;

/**
 * Jeton Bearer de session **DEMO uniquement** (repli pour les iframes
 * cross-site comme le Live Preview Arena où Chrome bloque les cookies
 * `SameSite=Lax`). Jamais utilisé ni persisté lorsque `environment !== "demo"`.
 * Stocké en mémoire + `sessionStorage` (limité à l'onglet, effacé au logout).
 */
export function setDemoBearerToken(token: string | null): void {
  inMemoryDemoToken = token;
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.sessionStorage.setItem(DEMO_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(DEMO_TOKEN_KEY);
    }
  } catch {
    /* sessionStorage indisponible */
  }
}

export function getDemoBearerToken(): string | null {
  if (inMemoryDemoToken) return inMemoryDemoToken;
  if (typeof window === "undefined") return null;
  try {
    const stored = window.sessionStorage.getItem(DEMO_TOKEN_KEY);
    if (stored) {
      inMemoryDemoToken = stored;
      return stored;
    }
  } catch {
    /* sessionStorage indisponible */
  }
  return null;
}

export function clearDemoBearerToken(): void {
  setDemoBearerToken(null);
}

const DEMO_TOKEN_HEADER = "X-EduSync-Demo-Token";

/** fetch() vers l'API avec la bonne base URL, cookies inclus et jeton démo si actif. */
export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = getDemoBearerToken();
  const headers = new Headers(init?.headers ?? undefined);
  if (token) {
    if (!headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (!headers.has(DEMO_TOKEN_HEADER)) {
      headers.set(DEMO_TOKEN_HEADER, token);
    }
  }
  const nextInit: RequestInit = {
    ...init,
    credentials: init?.credentials ?? "include",
    headers,
  };
  if (typeof input === "string") {
    return fetch(apiUrl(input), nextInit);
  }
  return fetch(input, nextInit);
}