"use client"; // Error boundaries must be Client Components

// Replaces the root layout when it fails, so it brings its own document and
// inline styles (global CSS is not guaranteed here).
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#F8FAFC", color: "#0F172A", fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", fontSize: 16, lineHeight: 1.6 }}>
        <title>Something went wrong · UHI Lab Connect (simulation)</title>
        <header style={{ background: "#0F4C47", color: "#fff", padding: "14px 16px", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <strong>UHI Lab Connect</strong>
          <span data-testid="sim-badge" style={{ background: "#F5B83D", color: "#0F172A", borderRadius: 6, padding: "2px 8px", fontSize: 14, fontWeight: 700 }}>
            Simulation
          </span>
        </header>
        <main style={{ maxWidth: 560, margin: "0 auto", padding: "32px 16px" }} role="alert">
          <h1 style={{ fontSize: 28, lineHeight: 1.2, letterSpacing: "-0.02em", margin: "0 0 8px" }}>The simulation could not load</h1>
          <p style={{ color: "#334155", margin: "0 0 16px" }}>Nothing real was affected: all data here is synthetic. Try again, or reload the tour.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ minHeight: 44, padding: "8px 16px", borderRadius: 12, border: 0, background: "#0F4C47", color: "#fff", fontWeight: 600, fontSize: 16, cursor: "pointer" }}
          >
            Try again
          </button>{" "}
          <a href="/tour" style={{ color: "#1D4ED8", fontWeight: 600, marginLeft: 12 }}>
            Go to the tour
          </a>
        </main>
      </body>
    </html>
  );
}
