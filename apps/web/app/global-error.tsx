"use client";
// Round 11: our own crash screen, so the framework's default (which has a dark variant) never ships. Light only.
// Round 33 fix: "Try again" reloads the page. A page left open across a new version asks for files the new version
// renamed; redrawing it fails the same way, a reload gets the new version. A missing file reloads once on its own.
const STALE = /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;
export default function GlobalError({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  if (typeof window !== "undefined" && STALE.test(`${error?.name} ${error?.message}`)) {
    try {
      if (!sessionStorage.getItem("nw-reloaded")) {
        sessionStorage.setItem("nw-reloaded", "1");
        window.location.reload();
      }
    } catch {
      // storage blocked: the button still reloads
    }
  }
  return (
    <html lang="en-IN">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#FAF8F6", color: "#1C1915", fontFamily: "var(--nw-font, Figtree), system-ui, sans-serif", letterSpacing: "-0.02em", colorScheme: "only light" }}>
        <main style={{ padding: 24, textAlign: "center", maxWidth: 360 }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ color: "#4F4840", margin: "0 0 20px" }}>Nothing was ordered or charged.</p>
          <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 48, padding: "0 20px", borderRadius: 14, border: 0, background: "#C2366F", color: "#FFFFFF", fontSize: 16, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
