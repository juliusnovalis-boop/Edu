export type VisualTheme = "atlas";

export const VISUAL_THEMES = [
  {
    id: "atlas" as const,
    label: "EduGabon",
    tagline: "Identité officielle — Gestion scolaire",
    colors: ["#12355B", "#0E8F6E", "#F4C542", "#F7F3EA"] as [string, string, string, string],
  },
];

const KEY = "edusync-visual-theme";
const EV = "edusync:visual-theme";

export function applyVisualTheme(_id: VisualTheme = "atlas") {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.vtheme = "atlas";
  try { localStorage.setItem(KEY, "atlas"); } catch { /* stockage indisponible */ }
  window.dispatchEvent(new CustomEvent(EV, { detail: "atlas" }));
}

export function readVisualTheme(): VisualTheme {
  return "atlas";
}
