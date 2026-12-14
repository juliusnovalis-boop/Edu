/**
 * DASHBOARD — Orchestrateur des 5 thèmes visuels
 * Lit le thème actif et rend le bon dashboard.
 */
import { useEffect, useState } from "react";
import { readVisualTheme, type VisualTheme } from "../lib/theme-store";
import DashboardAtlas    from "./DashboardAtlas";
import DashboardObsidian from "./DashboardObsidian";
import DashboardCampus   from "./DashboardCampus";
import DashboardAurora   from "./DashboardAurora";
import DashboardTerminal from "./DashboardTerminal";

function useVTheme(): VisualTheme {
  const [t, setT] = useState<VisualTheme>(readVisualTheme);
  useEffect(() => {
    setT(readVisualTheme());
    const sync = () => setT(readVisualTheme());
    window.addEventListener("edusync:visual-theme", sync);
    return () => window.removeEventListener("edusync:visual-theme", sync);
  }, []);
  return t;
}

export default function DashboardPage() {
  const theme = useVTheme();
  if (theme === "obsidian") return <DashboardObsidian />;
  if (theme === "campus")   return <DashboardCampus />;
  if (theme === "aurora")   return <DashboardAurora />;
  if (theme === "terminal") return <DashboardTerminal />;
  return <DashboardAtlas />; // atlas (défaut)
}
