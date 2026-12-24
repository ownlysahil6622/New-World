"use client";
// Round 11: our own crash screen, so the framework's default (which has a dark variant) never ships. Light only.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en-IN">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#FAF7F2", color: "#1C1915", fontFamily: "system-ui, sans-serif", colorScheme: "only light" }}>
        <main style={{ padding: 24, textAlign: "center", maxWidth: 360 }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ color: "#4F4840", margin: "0 0 20px" }}>Nothing was ordered or charged.</p>
          <button type="button" onClick={reset} style={{ minHeight: 48, padding: "0 20px", borderRadius: 14, border: 0, background: "#B5532C", color: "#FFFFFF", fontSize: 16, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
