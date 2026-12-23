import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "New World Foods (placeholder)",
  description: "Tell us what you feel like. Two honest options, every rupee shown.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#075E54",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>{children}</body>
    </html>
  );
}
