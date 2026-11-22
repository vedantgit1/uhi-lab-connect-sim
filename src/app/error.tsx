"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";

// Renders inside the root layout, so the header and its Simulation badge stay visible.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  useEffect(() => {
    console.warn("Simulation screen failed to render", digest ?? (error instanceof Error ? error.message : error));
  }, [error, digest]);

  return (
    <div className="mx-auto max-w-xl space-y-4 py-8" role="alert">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="h1">This screen could not load</h1>
      <p className="muted">
        The simulation hit an error. Nothing real was affected: every lab, patient and payment here is synthetic. Try again, or start from the tour.
      </p>
      {digest && (
        <p className="text-sm text-subtle">
          Reference: <code className="font-mono">{digest}</code>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => retry()}>
          Try again
        </button>
        <Link href="/tour" className="btn-secondary">
          Go to the tour
        </Link>
      </div>
    </div>
  );
}
