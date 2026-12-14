import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "EduGabon — Gestion scolaire",
    template: "%s · EduGabon",
  },
  description:
    "EduGabon — plateforme de gestion scolaire : élèves, enseignants, classes, notes, présences, bulletins, paiements et documents administratifs.",
  applicationName: "EduGabon",
  keywords: ["EduGabon", "gestion scolaire", "Gabon", "établissement scolaire"],
  icons: {
    icon: [
      { url: "/brand/EduGabon-icon.svg", type: "image/svg+xml" },
      { url: "/brand/EduGabon-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/brand/EduGabon-icon-1024.png", sizes: "1024x1024", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#12355B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="antialiased">
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{localStorage.setItem("edusync-theme","registre");localStorage.setItem("edusync-visual-theme","atlas");}catch(e){}document.documentElement.setAttribute("data-theme","registre");document.documentElement.setAttribute("data-vtheme","atlas");',
          }}
        />
        {children}
      </body>
    </html>
  );
}
