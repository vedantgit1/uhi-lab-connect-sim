"use client";
// 60-second guided walkthrough. It runs one real booking through the same
// simulation engine, then reveals it step by step. The engine is loaded lazily
// after mount; step 1 renders on the server without it.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { setState } from "@/lib/store";
import type { LogEntry } from "@/lib/uhi/types";

const TAG = "tour";
const tagged = (entries: LogEntry[]) => entries.map((e) => ({ ...e, tag: TAG }));
const rupees = (n: number) => (n === 0 ? "Free" : `₹${n}`);

async function buildRun() {
  const [g, seed, reg] = await Promise.all([import("@/lib/uhi/gateway"), import("@/lib/uhi/seed"), import("@/lib/uhi/registry")]);
  const liveIn = (d: string) => {
    const labs = seed.LABS.filter((l) => l.districtId === d);
    return `${labs.filter((l) => reg.checkRegistry(l, t0).ok).length} of ${labs.length} labs live`;
  };
  const t0 = new Date();
  let ms = t0.getTime();
  const at = () => new Date((ms += 4000)).toISOString();
  const s = g.search({ test: "HBA1C", pincode: "990001", fulfillment: "home", now: at(), tag: TAG });
  const offer = s.offers.find((o) => o.labId === "lab-tulsi") ?? s.offers[0];
  const sel = g.select({ transactionId: s.transactionId, labId: offer.labId, test: "HBA1C", now: at(), tag: TAG });
  const quote = sel.quote!;
  const slot = "Tomorrow 7:00–8:00";
  const ini = g.init({ quote, slot, fulfillment: "home", now: at(), tag: TAG });
  const con = g.confirm({ quote, slot, fulfillment: "home", patient: "Demo Patient (synthetic)", paymentMode: "collection", now: at(), tag: TAG });
  const booking = con.booking!;
  const labLog = [
    // Each status call passes the booking in its previous state, as the order state machine requires.
    ...g.status({ booking: { ...booking, status: "CONFIRMED" }, next: "ACCEPTED", now: at(), tag: TAG }),
    ...g.status({ booking: { ...booking, status: "ACCEPTED" }, next: "SAMPLE_COLLECTED", now: at(), tag: TAG }),
    ...g.status({ booking: { ...booking, status: "SAMPLE_COLLECTED" }, next: "REPORT_READY", now: at(), tag: TAG }),
  ];
  const link = g.linkReport({ booking: { ...booking, status: "REPORT_READY" }, now: at() });
  const doc = seed.DOCTOR;
  const grant = g.grantConsent({ record: link.record, requesterId: doc.id, requesterName: doc.name, durationDays: 30, now: at() });
  const searchLog = s.log.filter((e) => e.action === "search" || e.action === "ACK");
  const registryLog = s.log.filter((e) => e.action === "registry lookup" || e.action === "blocked" || e.action === "search (broadcast)");
  const onSearchLog = s.log.filter((e) => e.action === "on_search" || e.action === "info");
  return {
    s,
    offer,
    quote,
    booking,
    link: { ...link, log: tagged(link.log) },
    grant: { ...grant, log: tagged(grant.log) },
    testName: seed.TESTS[link.record.test].name,
    searchLog,
    registryLog,
    onSearchLog,
    selLog: sel.log,
    payLog: [...ini.log, ...con.log],
    labLog,
    liveNag: liveIn("nagarpur"),
    liveVan: liveIn("vanpur"),
    blockD: seed.PINCODES.find((p) => p.code === "991009")?.area ?? "one rural block",
  };
}

type Run = Awaited<ReturnType<typeof buildRun>>;

interface Step {
  title: string;
  caption: (r: Run) => string;
  href: string;
  screen: string;
  log: (r: Run) => LogEntry[];
  panel: (r: Run) => React.ReactNode;
  static?: boolean; // renders without the engine
}

const STEPS: Step[] = [
  {
    title: "The patient",
    caption: () => "A woman in Nagarpur needs an HbA1c test. She signs in to a seeker app with a mock ABHA address. No real ID is used anywhere.",
    href: "/seeker",
    screen: "Book a test",
    log: () => [],
    panel: () => <Line k="ABHA address" v="demo.user@sim (synthetic)" />,
    static: true,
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
    caption: (r) =>
      `Before forwarding, the gateway checks every lab against the facility registry. ${r.s.filtered.length} labs are dropped: ${r.s.filtered.map((f) => f.labName).join(" and ")}.`,
    href: "/gateway",
    screen: "Gateway",
    log: (r) => r.registryLog,
    panel: (r) => <Msgs entries={r.registryLog} />,
  },
  {
    title: "Compare",
    caption: (r) => `${r.s.offers.length} verified labs reply. She compares price, turnaround, NABL status, distance and service record.`,
    href: "/seeker",
    screen: "Book a test",
    log: (r) => r.onSearchLog,
    panel: (r) => (
      <ul className="space-y-1 text-sm">
        {[...r.s.offers]
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .map((o) => (
            <li
              key={o.labId}
              className={`flex flex-wrap justify-between gap-x-3 rounded-md px-2 py-1.5 ${o.labId === r.offer.labId ? "bg-primary-tint font-semibold" : "bg-bg"}`}
            >
              <span>{o.labName}</span>
              <span className="tabular-nums">
                <strong>{rupees(o.price)}</strong> · {o.tatHours} h · {o.distanceKm} km
              </span>
            </li>
          ))}
      </ul>
    ),
  },
  {
    title: "Quote",
    caption: (r) => `She picks ${r.offer.labName}, a small lab. Her app talks to it directly now. It quotes ${rupees(r.quote.price)}, held for 15 minutes.`,
    href: "/seeker",
    screen: "Book a test",
    log: (r) => r.selLog,
    panel: (r) => <Msgs entries={r.selLog} />,
  },
  {
    title: "Slot and payment",
    caption: (r) =>
      `She picks a home-collection slot and will pay ${rupees(r.quote.price)} at sample collection (simulated). The lab confirms order ${r.booking.orderId}.`,
    href: "/seeker",
    screen: "Book a test",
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
    title: "Report linked",
    caption: () => "The lab links the report to her health record. No one else can see it yet.",
    href: "/seeker",
    screen: "Book a test",
    log: (r) => r.link.log,
    panel: (r) => (
      <div className="space-y-1 text-sm">
        <p className="font-semibold">
          {r.testName}: {r.link.record.values[0]?.value}
        </p>
        <p className="font-semibold text-warn">Synthetic result</p>
        <Line k="Linked by" v={r.link.record.labName} />
        <Line k="Who can see it" v="Only her" />
      </div>
    ),
  },
  {
    title: "Doctor asks, she decides",
    caption: () =>
      "When her doctor asks to see it, she gets a consent request: who, why, how long. She can revoke it later. Every access is logged.",
    href: "/seeker",
    screen: "Book a test",
    log: (r) => r.grant.log,
    panel: (r) => (
      <div className="space-y-1 text-sm">
        <Line k="Who" v={r.grant.consent.requesterName} />
        <Line k="Why" v={r.grant.consent.purpose} />
        <Line k="Until" v={r.grant.consent.expiresAt.slice(0, 10)} />
        <Line k="Revoke" v="Any time, from her health record" />
        {r.grant.audit.slice(0, 2).map((a) => (
          <p key={a.id}>
            <span className="chip-info">{a.action}</span> {a.detail}
          </p>
        ))}
      </div>
    ),
  },
  {
    title: "The district view",
    caption: (r) =>
      `The district officer sees which labs are live, how bookings convert, and where coverage is missing, like ${r.blockD.replace(/\s*\(.*\)$/, "")}, which has no lab.`,
    href: "/admin",
    screen: "District",
    log: () => [],
    panel: (r) => (
      <div className="space-y-1 text-sm">
        <Line k="Nagarpur" v={`${r.liveNag} · 93% of bookings completed (synthetic)`} />
        <Line k="Vanpur" v={`${r.liveVan} · coverage gap in ${r.blockD.replace(/\s*\(.*\)$/, "")}`} />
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
        <li key={e.id} className="rounded-md bg-bg px-2 py-1.5">
          <code className="mr-1 rounded bg-border px-1 font-mono text-sm">{e.action}</code>
          {e.plain}
        </li>
      ))}
      {entries.length > 5 && <li className="text-subtle">+{entries.length - 5} more on the Gateway screen</li>}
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
    // Build the run after mount: it uses the clock and IDs, so it must not render on the server.
    let alive = true;
    const fast = new URLSearchParams(window.location.search).get("speed") === "fast";
    buildRun().then((r) => {
      if (!alive) return;
      if (fast) setStepMs(500);
      // Start each tour with a clean set of tour messages on the gateway log.
      setState((s) => ({ ...s, log: s.log.filter((e) => e.tag !== TAG) }));
      setRun(r);
    });
    return () => {
      alive = false;
    };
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
  const ready = run !== null || step.static;
  const restart = () => {
    logged.current.clear();
    setState((s) => ({ ...s, log: s.log.filter((e) => e.tag !== TAG) }));
    setDone(false);
    setI(0);
    setPlaying(true);
  };
  const next = () => {
    if (i >= STEPS.length - 1) {
      setDone(true);
      setPlaying(false);
    } else setI(i + 1);
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">See it end to end</p>
        <h2 id="tour" className="mt-1 scroll-mt-32 text-2xl leading-tight font-bold tracking-[-0.02em] text-ink sm:text-3xl">
          Guided tour: one lab booking over UHI
        </h2>
        <p className="muted mt-1">About 60 seconds, no login. It starts when you scroll here, and every step links to the screen that does it for real.</p>
      </div>

      <section ref={boxRef} className="card space-y-4" aria-roledescription="slideshow" aria-label="Tour">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
          <span className="font-semibold">
            Step {i + 1} of {STEPS.length} · {step.title}
          </span>
          <span className="text-subtle">{done ? "Finished" : !playing ? "Paused" : inView ? "Playing" : "Starts when visible"}</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-border" aria-hidden="true">
          <div className="h-2 rounded-full bg-primary transition-[width] duration-[320ms] ease-standard" style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} />
        </div>
        <p className="min-h-[5.5rem] text-lg leading-snug font-medium sm:min-h-[4.5rem]" aria-live="polite" data-testid="tour-caption">
          {ready ? step.caption(run as Run) : "Loading the simulation…"}
        </p>
        <div className="rounded-control border border-border p-3">{ready && step.panel(run as Run)}</div>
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
          <button type="button" className="btn-secondary" onClick={next} disabled={!run}>
            Next
          </button>
        </div>
        {done && (
          <p role="status" className="rounded-control border-l-4 border-ok bg-ok-tint p-3 font-semibold text-ok" data-testid="tour-done">
            Tour complete. Try it yourself on the Book a test screen, or run the four failure scenarios on the Gateway.
          </p>
        )}
      </section>
    </div>
  );
}
