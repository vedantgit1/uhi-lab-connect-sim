"use client";
import { istTime } from "@/lib/time";
import type { LogEntry } from "@/lib/uhi/types";

const STATUS: Record<LogEntry["status"], { cls: string; label: string }> = {
  ok: { cls: "chip-ok", label: "OK" },
  info: { cls: "chip-info", label: "Info" },
  blocked: { cls: "chip-bad", label: "Blocked" },
  error: { cls: "chip-bad", label: "Error" },
};

export default function MessageLog({ entries, empty, max = 80 }: { entries: LogEntry[]; empty?: string; max?: number }) {
  const shown = entries.slice(-max).reverse();
  if (shown.length === 0) return <p className="muted">{empty ?? "No messages yet."}</p>;
  return (
    <ol className="space-y-2" aria-label="Message log, newest first">
      {shown.map((e) => (
        <li key={e.id} className="rounded-control border border-border bg-surface p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-subtle">
            <span className={STATUS[e.status].cls}>{STATUS[e.status].label}</span>
            <code className="rounded bg-bg px-1.5 py-0.5 font-mono text-ink">{e.action}</code>
            <span>
              {e.from} → {e.to}
            </span>
            <time className="ml-auto tabular-nums" dateTime={e.at}>
              {istTime(e.at, true)}
            </time>
          </div>
          <p className="mt-1 text-base text-ink">{e.plain}</p>
          {e.payload !== undefined && (
            <details className="mt-1">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-link">Show the message</summary>
              <pre className="mt-1 max-h-72 overflow-auto rounded-control bg-ink p-3 font-mono text-sm leading-snug text-[#f1f5f9]">
                {JSON.stringify(e.payload, null, 2)}
              </pre>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}
