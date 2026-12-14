import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";

/*
 * Polices auto-hébergées par next/font (fichiers woff2 livrés avec le
 * build) : aucune requête externe au démarrage, aucun FOUT, aucune
 * dépendance réseau côté navigateur.
 *
 * Identité EduGabon (EduGabon-brand-kit.zip) : « Helvetica Neue, Helvetica,
 * Arial » est la famille de référence — Archivo (grotesque variable jusqu'à
 * 900) sert de repli universel et porte les titres en 800.
 */
const archivo = Archivo({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-archivo",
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
    default: "EduGabon — Gestion scolaire",
    template: "%s · EduGabon",
  },
  description:
    "EduGabon, plateforme de gestion scolaire au Gabon : élèves, enseignants, classes, notes, présences, bulletins, paiements, emplois du temps, QR codes, documents PDF et analyse IA.",
  applicationName: "EduGabon",
  keywords: [
    "gestion scolaire",
    "registre",
    "bulletin de notes",
    "écolier",
    "Gabon",
    "établissement",
    "EduGabon",
    "Gestion scolaire",
  ],
  icons: {
    icon: [
      { url: "/brand/EduGabon-icon.svg", type: "image/svg+xml" },
      { url: "/brand/EduGabon-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/brand/EduGabon-icon-512.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#12355B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={`${archivo.variable} ${jetbrains.variable}`}>
      <body className="antialiased">
        {/* Thème appliqué avant peinture : aucun clignotement. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{document.documentElement.setAttribute("data-theme","registre");document.documentElement.setAttribute("data-vtheme","atlas");}catch(e){document.documentElement.setAttribute("data-vtheme","atlas");}',
          }}
        />
        {children}
      </body>
    </html>
  );
}
