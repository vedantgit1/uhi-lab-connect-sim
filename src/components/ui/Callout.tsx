// Inline notice with a coloured left rule. Server-safe.
import type { ReactNode } from "react";

type Tone = "info" | "ok" | "warn" | "bad" | "proposal";

const TONE: Record<Tone, string> = {
  info: "border-l-primary bg-primary-tint/50 text-ink",
  ok: "border-l-ok bg-ok-tint text-ink",
  warn: "border-l-accent-ink bg-warn-tint text-ink",
  bad: "border-l-bad bg-bad-tint text-ink",
  proposal: "border-l-proposal bg-proposal-tint text-ink",
};

export default function Callout({
  tone = "info",
  title,
  children,
  role,
  className = "",
  testId,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  role?: "status" | "alert" | "note";
  className?: string;
  testId?: string;
}) {
  return (
    <div role={role} data-testid={testId} className={`rounded-control border-l-4 p-3 text-sm leading-relaxed sm:p-4 sm:text-base ${TONE[tone]} ${className}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? "mt-1" : ""}>{children}</div>}
    </div>
  );
}
