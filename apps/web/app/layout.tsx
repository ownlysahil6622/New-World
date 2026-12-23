import type { Metadata, Viewport } from "next";
import "../../../docs/design/tokens.css";
import "./chat/chat.css";
import "./chat/round4.css";
import { RegisterServiceWorker } from "./pwa";

// The static GitHub Pages build is an installable web app (manifest, icons and service worker
// are written into the export by scripts/build-pages.mjs). The server build stays as it was.
const pwa = process.env.NEXT_PUBLIC_BACKEND === "browser";
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "New World Foods (placeholder)",
  description: "Tell us what you feel like. Two honest options, every rupee shown.",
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
  interactiveWidget: "resizes-content",
  // Follows the phone (decision 0003, item 10): the browser bar matches the light or dark paper.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F1E8" },
    { media: "(prefers-color-scheme: dark)", color: "#14110E" },
  ],
  colorScheme: "light dark",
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
