import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono } from "next/font/google";
import "./globals.css";

/* Typographie de marque : Helvetica Neue, Helvetica, Arial, sans-serif.
 * JetBrains Mono reste auto-hébergée uniquement pour les données tabulaires.
 */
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
      { url: "/brand/EduGabon-icon-1024.png", sizes: "1024x1024", type: "image/png" },
    ],
    apple: "/brand/EduGabon-icon-1024.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#12355B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" className={`${jetbrains.variable}`}>
      <body
        className="antialiased"
        style={{
          backgroundColor: "#F7F3EA",
          backgroundImage: 'url("/images/paper-texture.jpg?v=3")',
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundAttachment: "scroll",
        }}
      >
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
