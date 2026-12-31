import type { Metadata, Viewport } from "next";
// Round 11 (docs/design/round11-light-spec.md): one light theme. Tokens first.
// Round 37 (Sahil): one typeface everywhere, Figtree (SIL OFL 1.1). next/font downloads it at build time and
// serves the woff2 files from our own site, so the app never calls Google Fonts at runtime (offline, no leaks).
// Variable font: the whole wght axis (the app uses 400-720), upright and italic.
import { Figtree } from "next/font/google";
import "../../../docs/design/tokens-2030.css";
import "./chat/chat.css";
import { RegisterServiceWorker } from "./pwa";

const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--nw-figtree",
});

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
    appleWebApp: { capable: true, title: "New World", statusBarStyle: "default" },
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
  // Light only: the phone's dark setting changes nothing. The browser bar matches the porcelain page.
  themeColor: "#FAF8F6",
  colorScheme: "only light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={figtree.variable}>
      <body>
        {children}
        {pwa && <RegisterServiceWorker path={`${base}/sw.js`} scope={`${base}/`} versionUrl={`${base}/version.json`} />}
      </body>
    </html>
  );
}
