"use client";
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
        <li key={e.id} className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
            <span className={STATUS[e.status].cls}>{STATUS[e.status].label}</span>
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900">{e.action}</code>
            <span>
              {e.from} → {e.to}
            </span>
            <time className="ml-auto tabular-nums" dateTime={e.at}>
              {e.at.slice(11, 19)}
            </time>
          </div>
          <p className="mt-1 text-sm text-slate-900">{e.plain}</p>
          {e.payload !== undefined && (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs font-semibold text-blue-800">Show the message</summary>
              <pre className="mt-1 max-h-64 overflow-auto rounded bg-slate-900 p-2 text-[11px] leading-snug text-slate-100">
                {JSON.stringify(e.payload, null, 2)}
              </pre>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}
