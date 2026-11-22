// Homepage for /tour (which "/" redirects to). Server component: no client JS.
// Order: hero, then the guided tour (passed in as children), then outcomes,
// what it is built on, guardrails and the people it serves.
import Link from "next/link";
import type { ReactNode } from "react";
import { LABS, labById } from "@/lib/uhi/seed";
import { checkRegistry } from "@/lib/uhi/registry";

const URBAN = LABS.filter((l) => l.districtId === "nagarpur");
const URBAN_FAILING = URBAN.filter((l) => !checkRegistry(l, new Date()).ok).length;

const MAP_LABS = [
  { id: "lab-tulsi", y: 40, kind: "small lab", ok: true },
  { id: "lab-orbit", y: 104, kind: "chain", ok: true },
  { id: "lab-dh", y: 168, kind: "public lab", ok: true },
  { id: "lab-cheapcheck", y: 232, kind: "licence expired", ok: false },
].map((l) => ({ ...l, name: (labById(l.id)?.name ?? l.id).split(",")[0] }));

function NetworkMap() {
  return (
    <svg
      viewBox="0 0 620 290"
      width="620"
      height="290"
      className="mx-auto h-auto w-full max-w-[620px]"
      role="img"
      aria-label="Diagram: the patient's app sends one search to the UHI gateway. The gateway checks the facility registry, forwards the search to three verified labs, and cuts off a lab whose licence has expired."
    >
      {/* patient -> gateway */}
      <path d="M88 136 L176 136" className="net-line" />
      <path d="M88 136 L176 136" className="net-packet" />

      {/* gateway -> registry */}
      <path d="M200 160 L200 212" className="net-line net-line-dim" />
      <path d="M200 160 L200 212" className="net-packet net-packet-amber" style={{ animationDelay: "0.9s" }} />

      {/* gateway -> labs */}
      {MAP_LABS.map((l, i) => (
        <g key={l.id}>
          <path d={`M224 136 C 262 136, 262 ${l.y}, 300 ${l.y}`} className={l.ok ? "net-line" : "net-line net-line-cut"} />
          {l.ok && <path d={`M224 136 C 262 136, 262 ${l.y}, 300 ${l.y}`} className="net-packet" style={{ animationDelay: `${1.6 + i * 0.25}s` }} />}
        </g>
      ))}

      {/* patient */}
      <rect x="40" y="112" width="48" height="48" rx="12" className="net-node" />
      <rect x="56" y="122" width="16" height="28" rx="3" fill="none" stroke="#F5B83D" strokeWidth="2" />
      <text x="64" y="186" textAnchor="middle" className="net-label">
        Patient app
      </text>

      {/* gateway */}
      <circle cx="200" cy="136" r="24" className="net-node" />
      <text x="200" y="141" textAnchor="middle" className="net-label net-label-strong">
        UHI
      </text>
      <text x="200" y="98" textAnchor="middle" className="net-label">
        Gateway
      </text>

      {/* registry */}
      <path d="M200 212 l16 7 v12 c0 10 -7 17 -16 20 c-9 -3 -16 -10 -16 -20 v-12 z" className="net-node" />
      <path d="M193 231 l5 5 l9 -9" fill="none" stroke="#F5B83D" strokeWidth="2" strokeLinecap="round" />
      <text x="200" y="280" textAnchor="middle" className="net-label">
        Registry check
      </text>

      {/* labs */}
      {MAP_LABS.map((l) => (
        <g key={l.id}>
          <circle cx="310" cy={l.y} r="9" className={l.ok ? "net-node net-lab" : "net-node net-lab-bad"} />
          {!l.ok && <path d={`M305 ${l.y - 5} l10 10 M315 ${l.y - 5} l-10 10`} stroke="#FECACA" strokeWidth="2" />}
          <text x="328" y={l.y - 2} className={l.ok ? "net-label net-label-strong" : "net-label net-label-strong net-label-bad"}>
            {l.name}
          </text>
          <text x="328" y={l.y + 19} className={l.ok ? "net-label" : "net-label net-label-bad"}>
            {l.kind}
          </text>
        </g>
      ))}
    </svg>
  );
}

const STATS = [
  { n: "Free–₹550", t: "HbA1c near one pincode, public lab vs chain" },
  { n: `${URBAN_FAILING} of ${URBAN.length}`, t: "urban labs fail the registry check" },
  { n: "0 labs", t: "within 25 km of one rural block" },
];

const BUILT_ON = [
  "ABHA (patient ID)",
  "Health Facility Registry",
  "ABDM consent manager",
  "NABL accreditation",
  "UHI open protocol (spec v0.0.1, gateway pre-release)",
];

const GUARDS = [
  { tag: "Fraud", line: "A lab with an expired licence tries to list at ₹199.", fix: "The gateway checks the registry at search, and the seeker app re-checks the lab before confirming." },
  { tag: "Cold start", line: "A rural block has no lab within 25 km.", fix: "Assisted booking through a frontline worker." },
  { tag: "Price gaming", line: "A lab raises its price after quoting.", fix: "Stale quotes and overbilling are rejected." },
  { tag: "Privacy", line: "Someone asks for a report without consent.", fix: "Blocked, and shown in the patient's audit log." },
];

const PEOPLE = [
  {
    who: "The patient",
    what: "Compares price, turnaround, NABL status, distance and service record, then books in Hindi, Marathi or English, on a smartphone or a basic phone.",
    extra: "Frontline worker (ASHA): books for a patient without a smartphone, after recording verbal consent. Her worker ID is logged at every step.",
    href: "/seeker",
    cta: "Book a test",
  },
  {
    who: "The small lab",
    what: "Joins from a browser with no integration work: accepts bookings, sets prices and links reports to the patient's record.",
    href: "/provider/small-lab",
    cta: "Open the lab console",
  },
  {
    who: "The district officer",
    what: "Sees which labs are live, how bookings convert, where coverage is missing, and rule-based flags on prices and licences.",
    href: "/admin",
    cta: "Open the dashboard",
  },
];

function SectionHead({ id, eyebrow, title }: { id: string; eyebrow: string; title: string }) {
  return (
    <>
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id} className="mt-1 max-w-2xl text-2xl leading-tight font-bold tracking-[-0.02em] text-ink sm:text-3xl">
        {title}
      </h2>
    </>
  );
}

export default function Home({ children }: { children?: ReactNode }) {
  return (
    <div className="-mt-6">
      {/* HERO */}
      <section className="full-bleed bg-primary px-4 pt-8 pb-10 text-white sm:pt-14 sm:pb-16" aria-labelledby="hero-h">
        <div className="mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_540px]">
          <div>
            <p className="text-sm font-semibold tracking-wide text-accent uppercase">A working simulation of India&apos;s Unified Health Interface</p>
            <h1 id="hero-h" className="mt-3 text-[1.875rem] leading-[1.15] font-bold tracking-[-0.02em] sm:text-5xl sm:leading-[1.08] lg:text-[2.75rem]">
              Book a lab test from any verified lab, over India&apos;s open health network.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-primary-tint sm:text-lg">
              Search once, compare price and turnaround across registry-checked labs, and decide who may see the report.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <a href="#tour" className="btn-accent whitespace-nowrap">
                Watch the 60-second tour <span aria-hidden="true">↓</span>
              </a>
              <Link href="/seeker" className="btn-ghost-light whitespace-nowrap">
                Book a test yourself
              </Link>
            </div>
            <p className="mt-5 flex items-center gap-2 text-sm font-semibold text-white">
              <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 rounded-full bg-accent" />
              Simulation · synthetic data · not an NHA product
            </p>
          </div>
          <figure className="hidden rounded-card border border-white/15 bg-primary-hover p-4 md:block">
            <NetworkMap />
            <figcaption className="mt-2 text-center text-sm text-primary-tint">One search, a registry filter, verified labs only</figcaption>
          </figure>
        </div>
      </section>

      {/* TOUR */}
      <div className="mx-auto max-w-5xl pt-8 sm:pt-12">{children}</div>

      <div className="mx-auto max-w-5xl space-y-14 pt-14 sm:space-y-20 sm:pt-20">
        {/* OUTCOMES */}
        <section aria-labelledby="out-h">
          <SectionHead id="out-h" eyebrow="What the simulation shows" title="Prices, licences and coverage vary, and patients cannot see it." />
          <dl className="mt-6 grid gap-4 sm:grid-cols-3">
            {STATS.map((s) => (
              <div key={s.n} className="rounded-card border border-border border-l-4 border-l-accent bg-surface p-5 shadow-sm">
                <dt className="sr-only">{s.t}</dt>
                <dd className="text-3xl font-bold tracking-[-0.02em] text-primary tabular-nums">{s.n}</dd>
                <dd className="mt-1 text-base text-muted">{s.t}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-subtle">Figures come from the synthetic districts in this simulation, chosen to show patterns. They are not survey data.</p>
        </section>

        {/* BUILT ON */}
        <section aria-labelledby="built-h">
          <SectionHead id="built-h" eyebrow="ABDM building blocks" title="Built on what already exists" />
          <ul className="mt-5 flex flex-wrap gap-2">
            {BUILT_ON.map((b) => (
              <li key={b} className="rounded-control border border-border bg-surface px-3 py-2 text-sm font-semibold text-ink shadow-sm">
                {b}
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-muted">
            Diagnostics is framed here as a proposed first use case for UHI. The registry, consent manager and gateway in this demo are mocks of the
            real systems.
          </p>
        </section>

        {/* GUARDRAILS */}
        <section aria-labelledby="guard-h">
          <SectionHead id="guard-h" eyebrow="Failure scenarios" title="Four ways a lab network fails, and the rule that catches each" />
          <ul className="mt-6 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface shadow-sm">
            {GUARDS.map((g) => (
              <li key={g.tag}>
                <Link href="/gateway" className="group grid gap-1 p-4 hover:bg-bg sm:grid-cols-[9rem_1fr_1fr_auto] sm:items-center sm:gap-4">
                  <span className="text-sm font-bold tracking-wide text-accent-ink uppercase">{g.tag}</span>
                  <span className="text-base text-muted">{g.line}</span>
                  <span className="flex items-start gap-2 text-base font-semibold text-ink">
                    <span aria-hidden="true" className="mt-0.5 text-ok">
                      ✓
                    </span>
                    {g.fix}
                  </span>
                  <span aria-hidden="true" className="hidden text-link transition-transform duration-[120ms] group-hover:translate-x-1 sm:block">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3">
            <Link href="/gateway" className="link">
              Run the four scenarios on the gateway
            </Link>
          </p>
        </section>

        {/* PEOPLE */}
        <section aria-labelledby="ppl-h">
          <SectionHead id="ppl-h" eyebrow="Who uses it" title="Each side of the booking has its own screen" />
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {PEOPLE.map((p) => (
              <Link
                key={p.who}
                href={p.href}
                className="group flex flex-col rounded-card border border-border bg-surface p-5 shadow-sm transition-shadow duration-[200ms] hover:border-primary hover:shadow-md"
              >
                <h3 className="text-xl font-bold tracking-[-0.01em] text-ink">{p.who}</h3>
                <p className="mt-2 text-base leading-relaxed text-muted">{p.what}</p>
                {p.extra && <p className="mt-3 border-l-4 border-accent pl-3 text-sm leading-relaxed text-muted">{p.extra}</p>}
                <span className="mt-auto pt-4 font-semibold text-primary">
                  {p.cta}{" "}
                  <span aria-hidden="true" className="inline-block transition-transform duration-[120ms] group-hover:translate-x-1">
                    →
                  </span>
                </span>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-base text-muted">
            Also:{" "}
            <Link href="/ownership" className="link">
              who runs and answers for it
            </Link>{" "}
            ·{" "}
            <Link href="/admin#trust" className="link">
              the service record score, and how we tried to game it
            </Link>{" "}
            ·{" "}
            <Link href="/map" className="link">
              which screen backs which slide
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
