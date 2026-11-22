"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/lib/store";
import { checkRegistry } from "@/lib/uhi/registry";
import { DISTRICTS, LABS } from "@/lib/uhi/seed";
import { PRIOR_N, WEIGHTS, guardedScore, naiveScore, rankLabs, trustScore } from "@/lib/uhi/trust";
import type { DistrictId } from "@/lib/uhi/types";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const IDS: DistrictId[] = ["nagarpur", "vanpur"];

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">District dashboard</h1>
        <p className="muted">One page for a district officer: is the network live, used and behaving? All numbers are synthetic (last 90 days).</p>
      </div>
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
            <ul className="space-y-2">
              {r.rates.map((x) => (
                <li key={x.label}>
                  <div className="flex justify-between gap-2 text-sm">
                    <span>{x.label}</span>
                    <span className={`font-bold tabular-nums ${x.v < x.target ? "text-red-800" : "text-green-900"}`}>{pct(x.v)}</span>
                  </div>
                  <div className="relative mt-1 h-3 rounded bg-slate-200" aria-hidden="true">
                    <div className={`h-3 rounded ${x.v < x.target ? "bg-red-700" : "bg-teal-700"}`} style={{ width: pct(Math.min(x.v, 1)) }} />
                    <div className="absolute top-[-3px] h-[18px] w-0.5 bg-slate-900" style={{ left: pct(x.target) }} />
                  </div>
                  <p className="text-xs text-slate-700">
                    Target {pct(x.target)} (assumed){x.v < x.target ? " · below target" : ""}
                  </p>
                </li>
              ))}
            </ul>
            {r.id === "vanpur" && (
              <p className="rounded bg-amber-50 p-2 text-sm">
                Coverage gap: Dongri block (991009) has no verified lab within 25 km. Bookings there go through frontline workers.
              </p>
            )}
          </section>
        ))}
      </div>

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
            <tr className="border-b border-slate-300">
              <th className="py-1">Lab</th>
              <th className="hidden sm:table-cell">Type</th>
              <th className="hidden sm:table-cell">District</th>
              <th>Registry</th>
              <th>Trust</th>
            </tr>
          </thead>
          <tbody>
            {LABS.filter((l) => ids.includes(l.districtId)).map((l) => {
              const ok = checkRegistry(l, now).ok;
              const t = trustScore(l);
              return (
                <tr key={l.id} className="border-b border-slate-200">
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
    <div className="rounded-lg bg-slate-100 p-2">
      <dt className="text-xs text-slate-700">{label}</dt>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

const TARGET = "lab-medline";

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
          Lab trust score
        </h2>
        <span className="chip-proposal">our proposal</span>
      </div>
      <p className="rounded-lg bg-slate-100 p-3 font-mono text-sm">
        score = 100 × ({WEIGHTS.accreditation} × accreditation + {WEIGHTS.onTime} × on-time reports + {WEIGHTS.price} × price adherence +{" "}
        {WEIGHTS.complaints} × (1 − complaint rate))
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Accreditation: 1.0 if NABL-accredited, 0.6 if only registry-verified. Unverified labs are not scored because they are never listed.</li>
        <li>On-time: share of reports delivered within the turnaround the lab promised.</li>
        <li>Price adherence: share of bills that matched the accepted quote.</li>
        <li>Complaint rate: grievances per 100 completed bookings, capped at 5 (five or more scores zero).</li>
        <li>Guardrail: labs with fewer than {PRIOR_N} completed bookings are blended toward network averages and marked provisional.</li>
      </ul>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-blue-800">Limits of this score</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>It only sees what flows through the network. Complaints made offline, or to the lab directly, are missed.</li>
          <li>On-time is measured against the lab&apos;s own promise, so a lab can pad its turnaround. That is why turnaround is shown beside the score.</li>
          <li>NABL status is a yes/no proxy. It does not show which tests the accreditation actually covers.</li>
          <li>The weights are a judgement call, not fitted to outcomes. They need testing against real district data before use.</li>
          <li>Blending new labs toward the average protects patients but slows new entrants. The provisional tag is there so patients can see why.</li>
        </ul>
      </details>

      <div className="rounded-lg border-2 border-violet-200 p-3">
        <h3 className="font-bold">Test it: {target.name} buys fake 5-star reviews</h3>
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
          className="mt-1 w-full accent-violet-800"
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
      </div>
    </section>
  );
}

function RankList({ title, rows }: { title: string; rows: ReturnType<typeof rankLabs> }) {
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ol className="mt-1 space-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.lab.id} className={`flex justify-between rounded px-2 py-1 ${r.lab.id === TARGET ? "bg-violet-100 font-bold text-violet-950" : "bg-slate-50"}`}>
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
