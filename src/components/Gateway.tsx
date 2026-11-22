"use client";
import Link from "next/link";
import { useState } from "react";
import MessageLog from "@/components/MessageLog";
import PageHeader from "@/components/ui/PageHeader";
import Spinner from "@/components/ui/Spinner";
import { uhi } from "@/lib/client";
import { addAudit, addLog, setState, useApp } from "@/lib/store";
import { checkRegistry } from "@/lib/uhi/registry";
import { LABS } from "@/lib/uhi/seed";
import type { ScenarioId, ScenarioResult } from "@/lib/uhi/types";

const SCENARIOS: { id: ScenarioId; tag: string; line: string }[] = [
  { id: "fraud", tag: "Fraud", line: "A lab with an expired licence tries to list a cheap test." },
  { id: "coldstart", tag: "Cold start", line: "A rural block has no verified lab within 25 km." },
  { id: "pricegaming", tag: "Price gaming", line: "A lab raises its price after the quote has expired." },
  { id: "privacy", tag: "Privacy", line: "Someone asks for a report without the patient's consent." },
];

export default function Gateway() {
  const { log } = useApp();
  const [result, setResult] = useState<ScenarioResult | null>(null);
  const [busy, setBusy] = useState<ScenarioId | null>(null);
  const now = new Date();

  async function run(id: ScenarioId) {
    setBusy(id);
    const r = await uhi<ScenarioResult>("scenario", { id, now: new Date().toISOString() });
    addLog(r.log);
    if (r.audit.length) addAudit(r.audit);
    setResult(r);
    setBusy(null);
    requestAnimationFrame(() => document.getElementById("scenario-result")?.focus());
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Network view" title="UHI gateway simulator">
        <p>
          The gateway receives a seeker app&apos;s <code>search</code>, checks each lab against the facility registry, and
          broadcasts it only to verified labs. After that, <code>select</code>, <code>init</code>, <code>confirm</code>{" "}
          and <code>status</code> go directly between the seeker app and the chosen lab. Every message below is shown
          in plain words, with the raw message one tap away.
        </p>
      </PageHeader>

      <section aria-labelledby="sc-h" className="card">
        <h2 id="sc-h" className="h2">
          What can go wrong
        </h2>
        <p className="muted">Each button runs the real simulation engine and adds its messages to the log.</p>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SCENARIOS.map((s) => (
            <li key={s.id} className="flex flex-col gap-3 rounded-control border border-border bg-surface p-4 shadow-sm">
              <div>
                <p className="eyebrow">{s.tag}</p>
                <p className="mt-1 text-base text-ink">{s.line}</p>
              </div>
              <button
                type="button"
                className="btn mt-auto w-full sm:w-auto sm:self-start"
                onClick={() => run(s.id)}
                disabled={busy !== null}
                aria-busy={busy === s.id}
                data-testid={`scenario-${s.id}`}
              >
                {busy === s.id ? <Spinner label="Running" /> : <>Run<span className="sr-only">: {s.tag}</span></>}
              </button>
            </li>
          ))}
        </ul>
        {result && (
          <div id="scenario-result" tabIndex={-1} className="mt-4 rounded-control border border-input bg-bg p-4" aria-live="polite" data-testid="scenario-result">
            <h3 className="font-bold">{result.title}</h3>
            <dl className="mt-2 space-y-3 text-base">
              <div>
                <dt className="font-semibold text-bad">What goes wrong</dt>
                <dd>{result.wrong}</dd>
              </div>
              <div>
                <dt className="font-semibold text-ok">What we do</dt>
                <dd>{result.weDo}</dd>
              </div>
              <div>
                <dt className="font-semibold">Result</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <span className={result.outcomeOk ? "chip-ok" : "chip-bad"}>{result.outcomeOk ? "Guardrail held" : "Guardrail failed"}</span>
                  <span data-testid="scenario-outcome">{result.outcome}</span>
                </dd>
              </div>
            </dl>
            {result.link && (
              <Link className="link mt-2 inline-block" href={result.link.href}>
                {result.link.label}
              </Link>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="reg-h" className="card">
        <h2 id="reg-h" className="h2">
          Facility registry check (mock HFR)
        </h2>
        <p className="muted">Only labs that pass are routed. The others never appear to patients.</p>
        <ul className="mt-2 divide-y divide-border">
          {LABS.map((l) => {
            const r = checkRegistry(l, now);
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className={r.ok ? "chip-ok" : "chip-bad"}>{r.ok ? "Verified" : "Filtered"}</span>
                <span className="font-semibold">{l.name}</span>
                <span className="text-subtle">{r.ok ? l.hfr.id : r.reason}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="log-h">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="log-h" className="h2">
            Live message log
          </h2>
          <span className="chip-info">{log.length}</span>
          <button type="button" className="btn-secondary ml-auto" onClick={() => setState((s) => ({ ...s, log: [] }))}>
            Clear log
          </button>
        </div>
        <p className="muted mb-2">Messages from the seeker app, the small-lab console, the tour and the scenarios, newest first.</p>
        <MessageLog entries={log} empty="Nothing yet. Run a scenario above, or book a test on the Seeker screen." />
      </section>
    </div>
  );
}
