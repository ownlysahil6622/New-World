import type { Metadata, Viewport } from "next";
import "../../../docs/design/tokens.css";
import "./chat/chat.css";

export const metadata: Metadata = {
  title: "New World Foods (placeholder)",
  description: "Tell us what you feel like. Two honest options, every rupee shown.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
