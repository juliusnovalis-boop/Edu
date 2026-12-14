import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Archivo, Fraunces, JetBrains_Mono } from "next/font/google";
import "./globals.css";

/*
 * Polices auto-hébergées par next/font (fichiers woff2 livrés avec le
 * build) : aucune requête externe au démarrage, aucun FOUT, aucune
 * dépendance réseau côté navigateur.
 */
const archivo = Archivo({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-archivo",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "EduSync Pro — Registre scolaire",
    template: "%s · EduSync Pro",
  },
  description:
    "Plateforme de gestion scolaire : élèves, enseignants, classes, notes, présences, bulletins, paiements, emplois du temps, QR codes, documents PDF et analyse IA.",
  applicationName: "EduSync Pro",
  keywords: [
    "gestion scolaire",
    "registre",
    "bulletin de notes",
    "écolier",
    "Gabon",
    "établissement",
    "EduSync Pro",
  ],
};

export const viewport: Viewport = {
  themeColor: "#16302a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${archivo.variable} ${fraunces.variable} ${jetbrains.variable}`}
    >
      <body className="antialiased">
        {/* Thème appliqué avant peinture : aucun clignotement. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{var t=localStorage.getItem("edusync-theme");if(t){document.documentElement.setAttribute("data-theme",t);}var v=localStorage.getItem("edusync-visual-theme");if(v){document.documentElement.setAttribute("data-vtheme",v);}else{document.documentElement.setAttribute("data-vtheme","atlas");}}catch(e){document.documentElement.setAttribute("data-vtheme","atlas");}',
          }}
        />
        {children}
      </body>
    </html>
  );
}
