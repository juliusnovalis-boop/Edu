/* ══════════════════════════════════════════════════════════
 *  THEME STORE — 5 thèmes visuels complets
 *  Chaque thème = une structure de page différente
 * ══════════════════════════════════════════════════════════ */

export type VisualTheme = "atlas";

export const VISUAL_THEMES: Array<{
  id: VisualTheme;
  label: string;
  tagline: string;
  colors: [string, string, string];
}> = [
  { id: "atlas", label: "Papier", tagline: "Institutionnel & clair — la référence EduGabon", colors: ["#F7F3EA", "#12355B", "#F4C542"] },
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
