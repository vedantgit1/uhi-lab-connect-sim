// Small status label. Uses the chip-* classes from globals.css. Server-safe.
import type { ReactNode } from "react";

export type BadgeTone = "ok" | "warn" | "bad" | "info" | "proposal";

export default function Badge({ tone = "info", children, className = "" }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return <span className={`chip-${tone} ${className}`}>{children}</span>;
}
