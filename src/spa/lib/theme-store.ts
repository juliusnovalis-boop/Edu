/* ══════════════════════════════════════════════════════════
 *  THEME STORE — 5 thèmes visuels complets
 *  Chaque thème = une structure de page différente
 * ══════════════════════════════════════════════════════════ */

export type VisualTheme = "atlas" | "obsidian" | "campus" | "aurora" | "terminal";

export const VISUAL_THEMES: Array<{
  id: VisualTheme;
  label: string;
  tagline: string;
  colors: [string, string, string];
}> = [
  { id: "atlas",    label: "Atlas",    tagline: "Institutionnel & clair",       colors: ["#FFFFFF", "#1E3A6E", "#E05A2B"] },
  { id: "obsidian", label: "Obsidian", tagline: "Dark premium & data-dense",    colors: ["#0D1117", "#58A6FF", "#3FB950"] },
  { id: "campus",   label: "Campus",   tagline: "Académique & chaleureux",      colors: ["#F0FDF4", "#166534", "#F59E0B"] },
  { id: "aurora",   label: "Aurora",   tagline: "SaaS moderne & glassmorphism", colors: ["#0F0C29", "#7C3AED", "#06B6D4"] },
  { id: "terminal", label: "Terminal", tagline: "Monitoring & monospace",       colors: ["#0A0A0A", "#00FF41", "#FF6B35"] },
];

const KEY = "edusync-visual-theme";
const EV  = "edusync:visual-theme";

export function applyVisualTheme(id: VisualTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.vtheme = id;
  try { localStorage.setItem(KEY, id); } catch { /* noop */ }
  window.dispatchEvent(new CustomEvent(EV, { detail: id }));
}

export function readVisualTheme(): VisualTheme {
  if (typeof document === "undefined") return "atlas";
  const attr = document.documentElement.dataset.vtheme as VisualTheme | undefined;
  if (attr) return attr;
  try {
    const s = localStorage.getItem(KEY) as VisualTheme | null;
    if (s && VISUAL_THEMES.some(t => t.id === s)) return s;
  } catch { /* noop */ }
  return "atlas";
}
