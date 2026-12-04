import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/spectral/300.css";
import "@fontsource/spectral/400.css";
import "@fontsource/spectral/500.css";
import "@fontsource/spectral/600.css";
import "@fontsource/spectral/400-italic.css";
import "@fontsource/spectral/500-italic.css";
import "@fontsource-variable/source-sans-3/index.css";
import "@/styles/museum.css";
import "@/styles/portal.css";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { AnnouncerProvider } from "@/features/shared/Announcer";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PageTransition } from "@/components/PageTransition";
import { VoiceReader } from "@/features/voice/VoiceReader";

export const metadata: Metadata = {
  title: { default: "Les Gardiens du Futur — portail des contributeurs du musée", template: "%s · Les Gardiens du Futur" },
  description: "Devenez Gardien du Futur : contribuez au musée des réussites de l'Humanité (2006–2046). Demande d'accréditation suivie en temps réel.",
};
export const viewport: Viewport = { themeColor: "#0d0d22", colorScheme: "dark", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <AnnouncerProvider>
          <AuthProvider>
            <SiteHeader />
            <main id="contenu" tabIndex={-1}><PageTransition>{children}</PageTransition></main>
            <SiteFooter />
            <VoiceReader />
          </AuthProvider>
        </AnnouncerProvider>
      </body>
    </html>
  );
}
