"use client";
import { useEffect, useMemo, useState } from "react";
import Callout from "@/components/ui/Callout";
import PageHeader from "@/components/ui/PageHeader";
import { useApp } from "@/lib/store";
import { computeFlags, type Flag } from "@/lib/uhi/flags";
import { checkRegistry } from "@/lib/uhi/registry";
import { DISTRICTS, LABS, pincodeInfo } from "@/lib/uhi/seed";
import { PRIOR_N, WEIGHTS, guardedScore, naiveScore, rankLabs, trustScore } from "@/lib/uhi/trust";
import type { DistrictId } from "@/lib/uhi/types";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const IDS: DistrictId[] = ["nagarpur", "vanpur"];
// Green at or above target, amber within 10 points below it, red further below.
const band = (v: number, target: number) => (v >= target ? "ok" : v >= target - 0.1 ? "near" : "below");
const BAND = {
  ok: { text: "text-ok", bar: "bg-primary", note: "" },
  near: { text: "text-warn", bar: "bg-accent", note: " · just below target" },
  below: { text: "text-bad", bar: "bg-bad", note: " · below target" },
} as const;
const FLAG_KIND: Record<Flag["kind"], string> = {
  PRICE_SPIKE: "Well above district median (informational, no price mandate)",
  REPEAT_VIOLATION: "Repeated quote violations",
  LICENCE_EXPIRING: "Licence expiring",
};

export default function Admin() {
  const app = useApp();
  const [d, setD] = useState<DistrictId | "all">("all");
  const now = useMemo(() => new Date(), []);
  const ids = d === "all" ? IDS : [d];

  const rows = ids.map((id) => {
    const dist = DISTRICTS[id];
    const labs = LABS.filter((l) => l.districtId === id);
    const live = labs.filter((l) => checkRegistry(l, now).ok).length;
    const s = dist.stats;
    return {
      id,
      name: dist.name,
      live,
      total: labs.length,
      searches: s.searches,
      bookings: s.bookings,
      rates: [
        { label: "Completion rate (bookings completed)", v: s.completed / s.bookings, target: 0.9 },
        { label: "Report-to-record rate (reports reaching the health record)", v: s.reportsToRecord / s.completed, target: 0.8 },
        { label: "Price adherence (bill matched quote)", v: s.priceAdherence, target: 0.95 },
        { label: "Turnaround adherence (report on time)", v: s.tatAdherence, target: 0.85 },
        { label: "Grievances closed within 30 days", v: s.grievancesClosed30d / s.grievancesOpened, target: 0.9 },
      ],
      grievances: `${s.grievancesClosed30d} of ${s.grievancesOpened}`,
    };
  });

  const sessionBookings = app.bookings.filter((b) => !b.orderId.includes("DEMO")).length;
  const flags = useMemo(() => computeFlags(new Date(), { log: app.log, priceOverrides: app.priceOverrides }), [app.log, app.priceOverrides]);
  const gap = pincodeInfo("991009");

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="District officer" title="District dashboard">
        One page for a district officer: is the network live, used and behaving? All numbers are synthetic (last 90 days).
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="district" className="label">
          District
        </label>
        <select id="district" className="field !mt-0 w-auto" value={d} onChange={(e) => setD(e.target.value as DistrictId | "all")}>
          <option value="all">Both districts</option>
          <option value="nagarpur">Nagarpur (urban)</option>
          <option value="vanpur">Vanpur (rural)</option>
        </select>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((r) => (
          <section key={r.id} className="card space-y-3" aria-labelledby={`d-${r.id}`}>
            <h2 id={`d-${r.id}`} className="h2">
              {r.name}
            </h2>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <Tile label="Verified labs live" value={`${r.live}/${r.total}`} />
              <Tile label="Searches" value={r.searches.toLocaleString("en-IN")} />
              <Tile label="Bookings" value={r.bookings.toLocaleString("en-IN")} />
            </dl>
            <ul className="space-y-3">
              {r.rates.map((x) => {
                const b = BAND[band(x.v, x.target)];
                return (
                  <li key={x.label}>
                    <div className="flex justify-between gap-3 text-sm">
                      <span>{x.label}</span>
                      <span className={`font-bold tabular-nums ${b.text}`}>{pct(x.v)}</span>
                    </div>
                    <div className="relative mt-1 h-3 rounded-full bg-border" aria-hidden="true">
                      <div className={`h-3 rounded-full ${b.bar}`} style={{ width: pct(Math.min(x.v, 1)) }} />
                      <div className="absolute top-[-3px] h-[18px] w-0.5 bg-ink" style={{ left: pct(x.target) }} />
                    </div>
                    <p className="text-sm text-subtle">
                      Target {pct(x.target)} (assumed){b.note}
                    </p>
                  </li>
                );
              })}
            </ul>
            {r.id === "vanpur" && gap && (
              <Callout tone="warn">
                Coverage gap: {gap.area.replace(/\s*\(.*\)$/, "")} ({gap.code}) has no verified lab within 25 km. Bookings there go through frontline
                workers.
              </Callout>
            )}
          </section>
        ))}
      </div>

      <Legend />

      <FlagsPanel flags={flags} />

      <section className="card text-sm" aria-label="This session">
        <h2 className="h2">This browser session</h2>
        <p>
          Searches: {app.searches} · Bookings: {sessionBookings} · Reports in health record: {app.records.length} · Consents: {app.consents.length} ·
          Blocked data requests: {app.audit.filter((a) => a.action === "ACCESS_BLOCKED").length}
        </p>
      </section>

      <section className="card overflow-x-auto" aria-labelledby="labs-h">
        <h2 id="labs-h" className="h2">
          Labs and registry status
        </h2>
        <table className="mt-2 w-full text-left text-sm">
          <thead>
            <tr className="border-b border-input text-subtle">
              <th className="py-1">Lab</th>
              <th className="hidden sm:table-cell">Type</th>
              <th className="hidden sm:table-cell">District</th>
              <th>Registry</th>
              <th>Service record</th>
            </tr>
          </thead>
          <tbody>
            {LABS.filter((l) => ids.includes(l.districtId)).map((l) => {
              const ok = checkRegistry(l, now).ok;
              const t = trustScore(l);
              return (
                <tr key={l.id} className="border-b border-border">
                  <td className="py-1.5 font-semibold">{l.name}</td>
                  <td className="hidden sm:table-cell">{l.kind}</td>
                  <td className="hidden sm:table-cell">{DISTRICTS[l.districtId].name.split(" ")[0]}</td>
                  <td>
                    <span className={ok ? "chip-ok" : "chip-bad"}>{ok ? "live" : l.hfr.status}</span>
                  </td>
                  <td className="tabular-nums">{ok ? `${t.score}${t.provisional ? " (provisional)" : ""}` : "not listed"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <TrustSection />
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control bg-bg p-2">
      <dt className="text-sm leading-tight text-subtle">{label}</dt>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

const TARGET = "lab-pinecone";

function TrustSection() {
  const [fake, setFake] = useState(0);
  const labs = useMemo(() => LABS.filter((l) => l.districtId === "nagarpur" && checkRegistry(l, new Date()).ok), []);
  const naive = rankLabs(labs, (l) => naiveScore(l, l.id === TARGET ? fake : 0));
  const guarded = rankLabs(labs, (l) => guardedScore(l, l.id === TARGET ? fake : 0));
  const target = labs.find((l) => l.id === TARGET)!;

  return (
    <section id="trust" className="card space-y-3" aria-labelledby="trust-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="trust-h" className="h2">
          Service record score (our proposal)
        </h2>
        <span className="chip-proposal">our proposal</span>
      </div>
      <p className="text-base text-muted">Built from facts the network itself records about each lab. NABL accreditation is shown as a separate badge, not scored, so free public labs are not ranked down for lacking it. Patients see this as &ldquo;Service record&rdquo; on the results list.</p>
      <p className="overflow-x-auto rounded-control bg-bg p-3 font-mono text-sm">
        score = 100 × ({WEIGHTS.onTime} × on-time reports + {WEIGHTS.price} × price adherence + {WEIGHTS.complaints} × (1 − complaint rate))
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Unverified labs are not scored because they are never listed.</li>
        <li>On-time: share of reports delivered within the turnaround the lab promised.</li>
        <li>Price adherence: share of bills that matched the accepted quote.</li>
        <li>Complaint rate: grievances per 100 completed bookings, capped at 5 (five or more scores zero).</li>
        <li>Guardrail: labs with fewer than {PRIOR_N} completed bookings are blended toward network averages and marked provisional.</li>
      </ul>
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-link">Limits of this score</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>It only sees what flows through the network. Complaints made offline, or to the lab directly, are missed.</li>
          <li>On-time is measured against the lab&apos;s own promise, so a lab can pad its turnaround. That is why turnaround is shown beside the score.</li>
          <li>Leaving NABL out of the score means a patient has to look at the badge separately. We chose that over ranking public labs last.</li>
          <li>The weights are a judgement call, not fitted to outcomes. They need testing against real district data before use.</li>
          <li>Blending new labs toward the average protects patients but slows new entrants. The provisional tag is there so patients can see why.</li>
        </ul>
      </details>

      <GamingTest>
        <h3 className="sr-only">Test it: {target.name} buys fake 5-star reviews</h3>
        <label htmlFor="fake" className="label mt-2">
          Fake reviews added: <span className="tabular-nums">{fake}</span>
        </label>
        <input
          id="fake"
          type="range"
          min={0}
          max={400}
          step={20}
          value={fake}
          onChange={(e) => setFake(Number(e.target.value))}
          className="mt-1 h-11 w-full accent-proposal"
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <RankList title="Naive ranking: 60% star rating, every review counts" rows={naive} />
          <RankList title="Guarded ranking: reviews count only with a completed UHI transaction_id, max 10% weight" rows={guarded} />
        </div>
        <p className="mt-2 text-sm">
          Under the naive formula the lab climbs from #{rankLabs(labs, (l) => naiveScore(l, 0)).find((r) => r.lab.id === TARGET)!.rank} to #
          {naive.find((r) => r.lab.id === TARGET)!.rank}. Under the guarded formula it stays at #{guarded.find((r) => r.lab.id === TARGET)!.rank}: fake
          reviews have no matching transaction in the gateway log, so they are dropped. The naive list also puts the new lab with 8 perfect reviews near
          the top, which the guarded list avoids.
        </p>
      </GamingTest>
    </section>
  );
}

function RankList({ title, rows }: { title: string; rows: ReturnType<typeof rankLabs> }) {
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ol className="mt-1 space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.lab.id} className={`flex justify-between gap-2 rounded-md px-2 py-1 ${r.lab.id === TARGET ? "bg-proposal-tint font-bold text-proposal" : "bg-bg"}`}>
            <span>
              #{r.rank} {r.lab.name}
            </span>
            <span className="tabular-nums">{r.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// The gaming test is long; it starts open on desktop (or when linked to with #trust), closed on phones.
function GamingTest({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (window.matchMedia("(min-width: 768px)").matches || window.location.hash === "#trust") setOpen(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-control border border-proposal/30 bg-surface">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 font-bold">Test it: a lab buys fake 5-star reviews</summary>
      <div className="border-t border-proposal/20 p-3">{children}</div>
    </details>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted" aria-label="How to read the bars">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="relative inline-block h-3 w-6 rounded-full bg-border">
          <span className="absolute top-[-3px] left-1/2 h-[18px] w-0.5 bg-ink" />
        </span>
        Black line: target
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-3 w-6 rounded-full bg-primary" /> At or above target
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-3 w-6 rounded-full bg-accent" /> Within 10 points
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-3 w-6 rounded-full bg-bad" /> More than 10 points below
      </span>
    </div>
  );
}

function FlagsPanel({ flags }: { flags: Flag[] }) {
  return (
    <section className="card space-y-3" aria-labelledby="flags-h">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="flags-h" className="h2">
          Flags for review
        </h2>
        <span className="chip-info tabular-nums">{flags.length}</span>
        <span className="chip-proposal">our proposal · rule-based, no AI</span>
      </div>
      <p className="text-base text-muted">
        Each flag comes from a fixed rule, shown with it. A flag asks the officer to look; it does not act on its own.
      </p>
      {flags.length === 0 ? (
        <p className="muted">No flags right now.</p>
      ) : (
        <ul className="divide-y divide-border rounded-control border border-border">
          {flags.map((f) => (
            <li key={f.id} className="space-y-1 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={f.kind === "PRICE_SPIKE" ? "chip-info" : f.kind === "LICENCE_EXPIRING" ? "chip-warn" : "chip-bad"}>{FLAG_KIND[f.kind] ?? f.kind}</span>
                <span className="font-semibold">{f.labName}</span>
              </div>
              <p className="text-base">{f.detail}</p>
              <p className="text-sm text-subtle">
                <span className="font-semibold">Rule:</span> {f.rule}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
