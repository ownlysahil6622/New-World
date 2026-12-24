import type { Metadata, Viewport } from "next";
// Ember (docs/design/2030-visual-direction.md): tokens first, then the self-hosted variable font
// (Bricolage Grotesque, SIL OFL 1.1; weight and optical-size axes), then the screens.
import "../../../docs/design/tokens-2030.css";
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "./chat/chat.css";
import { RegisterServiceWorker } from "./pwa";

// The static GitHub Pages build is an installable web app (manifest, icons and service worker
// are written into the export by scripts/build-pages.mjs). The server build stays as it was.
const pwa = process.env.NEXT_PUBLIC_BACKEND === "browser";
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "New World Foods (placeholder)",
  description: "Tell us what you feel like. Your best pick and a short ranked list, every rupee shown.",
  ...(pwa && {
    applicationName: "New World",
    manifest: `${base}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: "New World", statusBarStyle: "black-translucent" },
    icons: {
      icon: [
        { url: `${base}/icons/icon-192.png`, sizes: "192x192", type: "image/png" },
        { url: `${base}/icons/icon-512.png`, sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: `${base}/icons/apple-touch-icon.png`, sizes: "180x180" }],
    },
    formatDetection: { telephone: false },
  }),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android lifts fixed bars above the keyboard by itself; iOS uses visualViewport (chat/orb.tsx).
  interactiveWidget: "resizes-content",
  // Night is the default; Day follows the phone. The browser bar matches the page.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F0E8" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0908" },
  ],
  colorScheme: "dark light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        {children}
        {pwa && <RegisterServiceWorker path={`${base}/sw.js`} scope={`${base}/`} />}
      </body>
    </html>
  );
}
