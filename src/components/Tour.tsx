"use client";
// 60-second guided walkthrough. It runs one real booking through the same
// simulation engine, then reveals it step by step.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { setState } from "@/lib/store";
import { confirm, grantConsent, init, search, select, status } from "@/lib/uhi/gateway";
import { TESTS } from "@/lib/uhi/seed";
import type { LogEntry } from "@/lib/uhi/types";

const TAG = "tour";

function buildRun() {
  const t0 = new Date();
  let ms = t0.getTime();
  const at = () => new Date((ms += 4000)).toISOString();
  const s = search({ test: "HBA1C", pincode: "990001", fulfillment: "home", now: at(), tag: TAG });
  const offer = s.offers.find((o) => o.labId === "lab-sai")!;
  const sel = select({ transactionId: s.transactionId, labId: offer.labId, test: "HBA1C", now: at(), tag: TAG });
  const quote = sel.quote!;
  const slot = "Tomorrow 7:00–8:00";
  const ini = init({ quote, slot, fulfillment: "home", now: at(), tag: TAG });
  const con = confirm({ quote, slot, fulfillment: "home", patient: "Demo Patient (synthetic)", now: at(), tag: TAG });
  const booking = con.booking!;
  const labLog = [
    ...status({ booking, next: "ACCEPTED", now: at(), tag: TAG }),
    ...status({ booking, next: "SAMPLE_COLLECTED", now: at(), tag: TAG }),
    ...status({ booking, next: "REPORT_READY", now: at(), tag: TAG }),
  ];
  const g = grantConsent({ booking: { ...booking, status: "REPORT_READY" }, durationDays: 30, now: at(), tag: TAG });
  const searchLog = s.log.filter((e) => e.action === "search" || e.action === "ACK");
  const registryLog = s.log.filter((e) => e.action === "registry lookup" || e.action === "blocked" || e.action === "search (broadcast)");
  const onSearchLog = s.log.filter((e) => e.action === "on_search" || e.action === "info");
  return { s, offer, quote, booking, g, searchLog, registryLog, onSearchLog, selLog: sel.log, payLog: [...ini.log, ...con.log], labLog };
}

type Run = ReturnType<typeof buildRun>;

interface Step {
  title: string;
  caption: (r: Run) => string;
  href: string;
  screen: string;
  log: (r: Run) => LogEntry[];
  panel: (r: Run) => React.ReactNode;
}

const STEPS: Step[] = [
  {
    title: "The patient",
    caption: () => "A woman in Nagarpur needs an HbA1c test. She signs in to a seeker app with a mock ABHA address. No real ID is used anywhere.",
    href: "/seeker",
    screen: "Seeker",
    log: () => [],
    panel: () => <Line k="ABHA address" v="demo.user@sim (synthetic)" />,
  },
  {
    title: "One search, many labs",
    caption: () => "Her app sends one search to the UHI gateway instead of calling each lab separately.",
    href: "/gateway",
    screen: "Gateway",
    log: (r) => r.searchLog,
    panel: (r) => <Msgs entries={r.searchLog} />,
  },
  {
    title: "Registry check",
    caption: (r) => `Before forwarding, the gateway checks every lab against the facility registry. ${r.s.filtered.length} labs are dropped: ${r.s.filtered.map((f) => f.labName).join(" and ")}.`,
    href: "/gateway",
    screen: "Gateway",
    log: (r) => r.registryLog,
    panel: (r) => <Msgs entries={r.registryLog} />,
  },
  {
    title: "Compare",
    caption: (r) => `${r.s.offers.length} verified labs reply. She compares price, turnaround, NABL status, distance and trust score.`,
    href: "/seeker",
    screen: "Seeker",
    log: (r) => r.onSearchLog,
    panel: (r) => (
      <ul className="space-y-1 text-sm">
        {r.s.offers.map((o) => (
          <li key={o.labId} className={`flex flex-wrap justify-between gap-x-2 rounded px-2 py-1 ${o.labId === "lab-sai" ? "bg-teal-100 font-semibold" : "bg-slate-50"}`}>
            <span>{o.labName}</span>
            <span className="tabular-nums">
              ₹{o.price} · {o.tatHours}h · {o.distanceKm}km · trust {o.trust}
            </span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    title: "Quote",
    caption: (r) => `She picks ${r.offer.labName}, a small lab. Her app talks to it directly now. It quotes ₹${r.quote.price}, held for 15 minutes.`,
    href: "/seeker",
    screen: "Seeker",
    log: (r) => r.selLog,
    panel: (r) => <Msgs entries={r.selLog} />,
  },
  {
    title: "Slot and payment",
    caption: (r) => `She picks a home-collection slot and pays ₹${r.quote.price} on a mock UPI screen. The lab confirms order ${r.booking.orderId}.`,
    href: "/seeker",
    screen: "Seeker",
    log: (r) => r.payLog,
    panel: (r) => <Msgs entries={r.payLog} />,
  },
  {
    title: "The lab's side",
    caption: () => "On a plain web console, the small lab accepts the booking, collects the sample and uploads the report. It needed no integration work.",
    href: "/provider/small-lab",
    screen: "Small lab",
    log: (r) => r.labLog,
    panel: (r) => <Msgs entries={r.labLog} />,
  },
  {
    title: "Consent",
    caption: () => "Before the report moves, she sees who wants it, for what purpose and for how long. She can revoke it later.",
    href: "/seeker",
    screen: "Seeker",
    log: (r) => r.g.log.slice(0, 1),
    panel: (r) => (
      <div className="space-y-1 text-sm">
        <Line k="Who" v={r.g.consent.requesterName} />
        <Line k="Purpose" v={r.g.consent.purpose} />
        <Line k="Valid until" v={r.g.consent.expiresAt.slice(0, 10)} />
        <Line k="Revoke" v="Any time, from her health record" />
      </div>
    ),
  },
  {
    title: "Health record",
    caption: () => "The report lands in her health record. Every consent and data access is written to an audit log she can read.",
    href: "/seeker",
    screen: "Seeker",
    log: (r) => r.g.log.slice(1),
    panel: (r) => (
      <div className="space-y-1 text-sm">
        <p className="font-semibold">
          {TESTS[r.g.record.test].name}: {r.g.record.values[0].value}
        </p>
        <p className="text-xs font-bold uppercase text-amber-900">Synthetic result</p>
        {r.g.audit.map((a) => (
          <p key={a.id}>
            <span className="chip-info">{a.action}</span> {a.detail}
          </p>
        ))}
      </div>
    ),
  },
  {
    title: "The district view",
    caption: () => "The district officer sees which labs are live, how bookings convert, and where coverage is missing, like a rural block with no lab.",
    href: "/admin",
    screen: "District",
    log: () => [],
    panel: () => (
      <div className="space-y-1 text-sm">
        <Line k="Nagarpur" v="6 of 8 labs live · 93% bookings completed" />
        <Line k="Vanpur" v="2 of 3 labs live · coverage gap in Dongri block" />
      </div>
    ),
  },
];

function Line({ k, v }: { k: string; v: string }) {
  return (
    <p>
      <span className="font-semibold">{k}:</span> {v}
    </p>
  );
}

function Msgs({ entries }: { entries: LogEntry[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {entries.slice(0, 5).map((e) => (
        <li key={e.id} className="rounded bg-slate-50 px-2 py-1">
          <code className="mr-1 rounded bg-slate-200 px-1 text-xs">{e.action}</code>
          {e.plain}
        </li>
      ))}
      {entries.length > 5 && <li className="text-xs text-slate-700">+{entries.length - 5} more on the Gateway screen</li>}
    </ul>
  );
}

export default function Tour() {
  const [run, setRun] = useState<Run | null>(null);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [done, setDone] = useState(false);
  const [stepMs, setStepMs] = useState(6000);
  const logged = useRef(new Set<number>());
  const boxRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    // Build the run after mount (it uses the clock and random IDs, so it must not render on the server).
    const id = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("speed") === "fast") setStepMs(500);
      // Start each tour with a clean set of tour messages on the gateway log.
      setState((s) => ({ ...s, log: s.log.filter((e) => e.tag !== TAG) }));
      setRun(buildRun());
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const reveal = useCallback(
    (n: number) => {
      if (!run || logged.current.has(n)) return;
      logged.current.add(n);
      const entries = STEPS[n].log(run);
      if (entries.length) setState((s) => ({ ...s, log: [...s.log, ...entries].slice(-300) }));
    },
    [run],
  );

  useEffect(() => {
    reveal(i);
  }, [i, reveal]);

  useEffect(() => {
    if (!run || !playing || done || !inView) return;
    const id = window.setTimeout(() => {
      if (i >= STEPS.length - 1) {
        setDone(true);
        setPlaying(false);
      } else setI(i + 1);
    }, stepMs);
    return () => window.clearTimeout(id);
  }, [i, playing, done, stepMs, run, inView]);

  const step = STEPS[i];
  const restart = () => {
    logged.current.clear();
    setState((s) => ({ ...s, log: s.log.filter((e) => e.tag !== TAG) }));
    setDone(false);
    setI(0);
    setPlaying(true);
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">See it end to end</p>
        <h2 id="tour" className="font-display mt-2 scroll-mt-28 text-3xl font-semibold text-slate-950 sm:text-4xl">
          Guided tour: one lab booking over UHI
        </h2>
        <p className="muted mt-1">About 60 seconds. No login. It starts when you scroll here, and every step links to the screen that does it for real.</p>
      </div>

      <section ref={boxRef} className="card space-y-3" aria-roledescription="slideshow" aria-label="Tour">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold">
            Step {i + 1} of {STEPS.length}: {step.title}
          </span>
          <span className="text-slate-700">{done ? "Finished" : !playing ? "Paused" : inView ? "Playing" : "Starts when visible"}</span>
        </div>
        <div className="h-2 w-full rounded bg-slate-200" aria-hidden="true">
          <div className="h-2 rounded bg-teal-700 transition-[width] duration-500" style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} />
        </div>
        <p className="min-h-[4.5rem] text-lg font-medium leading-snug" aria-live="polite" data-testid="tour-caption">
          {run ? step.caption(run) : "Loading the simulation…"}
        </p>
        <div className="min-h-32 rounded-lg border border-slate-200 p-2">{run && step.panel(run)}</div>
        <Link href={step.href} className="link inline-block">
          Open this screen: {step.screen} →
        </Link>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0}>
            Back
          </button>
          {done ? (
            <button type="button" className="btn" onClick={restart}>
              Replay
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => setPlaying((p) => !p)} aria-pressed={!playing}>
              {playing ? "Pause" : "Play"}
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              if (i >= STEPS.length - 1) {
                setDone(true);
                setPlaying(false);
              } else setI(i + 1);
            }}
          >
            Next
          </button>
        </div>
        {done && (
          <p role="status" className="rounded-lg bg-green-50 p-3 font-semibold text-green-900" data-testid="tour-done">
            Tour complete. Try it yourself on the Seeker screen, or run the four failure scenarios on the Gateway.
          </p>
        )}
      </section>

      <nav aria-label="All screens" className="card">
        <h2 className="h2">Screens</h2>
        <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          {[
            ["/seeker", "Seeker app: search, compare, book, consent, health record"],
            ["/gateway", "Gateway: live message log, registry check, failure scenarios"],
            ["/provider/small-lab", "Small-lab console: accept bookings, set prices, upload reports"],
            ["/admin", "District dashboard and trust-score test"],
            ["/ownership", "Who runs and answers for the network"],
            ["/about", "Why it is designed this way"],
            ["/map", "Which screen backs which slide"],
          ].map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="link">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
