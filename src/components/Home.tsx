// Homepage sections shown above the guided tour on /tour (which "/" redirects to).
// Server component: no client JS. All motion is CSS and stops under reduced motion.
import Link from "next/link";

const LABS = [
  { y: 34, name: "Sai Pathology · small", ok: true },
  { y: 92, name: "CareLink · chain", ok: true },
  { y: 150, name: "District Hospital · govt", ok: true },
  { y: 208, name: "QuickTest · licence expired", ok: false },
];

function NetworkMap() {
  return (
    <svg
      viewBox="0 0 360 240"
      className="h-auto w-full"
      role="img"
      aria-label="Diagram: the patient's app sends one search to the UHI gateway. The gateway checks the facility registry, forwards the search to three verified labs, and cuts off a lab whose licence has expired."
    >
      <defs>
        <radialGradient id="glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f5b83d" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#f5b83d" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* patient -> gateway */}
      <path d="M58 121 L160 121" className="net-line" />
      <path d="M58 121 L160 121" className="net-packet" style={{ animationDelay: "0s" }} />

      {/* gateway -> registry */}
      <path d="M182 140 L182 196" className="net-line net-line-dim" />
      <path d="M182 140 L182 196" className="net-packet net-packet-amber" style={{ animationDelay: "0.9s" }} />

      {/* gateway -> labs */}
      {LABS.map((l, i) => (
        <g key={l.name}>
          <path d={`M204 121 C 240 121, 240 ${l.y}, 268 ${l.y}`} className={l.ok ? "net-line" : "net-line net-line-cut"} />
          {l.ok && <path d={`M204 121 C 240 121, 240 ${l.y}, 268 ${l.y}`} className="net-packet" style={{ animationDelay: `${1.6 + i * 0.25}s` }} />}
        </g>
      ))}

      {/* patient node */}
      <g>
        <rect x="14" y="99" width="44" height="44" rx="12" className="net-node" />
        <rect x="29" y="108" width="14" height="24" rx="3" fill="none" stroke="#f5b83d" strokeWidth="2" />
        <text x="36" y="160" textAnchor="middle" className="net-label">Patient app</text>
      </g>

      {/* gateway node */}
      <circle cx="182" cy="121" r="44" fill="url(#glow)" className="net-glow" />
      <circle cx="182" cy="121" r="22" className="net-node" />
      <text x="182" y="125" textAnchor="middle" className="net-label net-label-strong">UHI</text>
      <text x="182" y="88" textAnchor="middle" className="net-label">Gateway</text>

      {/* registry */}
      <g>
        <path d="M182 196 l14 6 v10 c0 9 -6 15 -14 18 c-8 -3 -14 -9 -14 -18 v-10 z" className="net-node" />
        <path d="M176 212 l4 4 l8 -8" fill="none" stroke="#f5b83d" strokeWidth="2" strokeLinecap="round" />
        <text x="164" y="216" textAnchor="end" className="net-label">Registry check</text>
      </g>

      {/* labs */}
      {LABS.map((l) => (
        <g key={l.name}>
          <circle cx="276" cy={l.y} r="8" className={l.ok ? "net-node net-lab" : "net-node net-lab-bad"} />
          {!l.ok && <path d={`M271 ${l.y - 5} l10 10 M281 ${l.y - 5} l-10 10`} stroke="#fda4af" strokeWidth="2" />}
          <text x="276" y={l.y + 20} textAnchor="middle" className={l.ok ? "net-label" : "net-label net-label-bad"}>
            {l.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

const STEPS = [
  { msg: "search", title: "Ask once", body: "The patient's app sends one request to the UHI gateway, not to forty lab websites." },
  { msg: "registry", title: "Filter the unsafe", body: "The gateway checks every lab against the facility registry before forwarding. Lapsed licences never reach a patient." },
  { msg: "on_select", title: "Lock the price", body: "The chosen lab quotes a price that holds for 15 minutes. After that it must re-quote, and it can never bill more than the quote." },
  { msg: "consent", title: "Patient decides", body: "The report moves to the health record only with consent: who, what, why, how long. Revocable, and every access is logged." },
];

const GUARDS = [
  { tag: "Fraud", line: "Expired-licence lab tries to list at ₹199.", fix: "Registry check drops it on every message." },
  { tag: "Cold start", line: "A rural block has no lab within 25 km.", fix: "Assisted booking through a frontline worker." },
  { tag: "Price gaming", line: "Lab raises its price after quoting.", fix: "Stale quote rejected; overbilling rejected." },
  { tag: "Privacy", line: "A lab asks for a report it has no consent for.", fix: "Blocked, and shown in the patient's audit log." },
];

const PEOPLE = [
  { who: "The patient", what: "Compares price, turnaround, NABL status, distance and a trust score, then books in Hindi, Marathi or English, on a smartphone or a basic phone.", href: "/seeker", cta: "Book a test" },
  { who: "The small lab", what: "Joins from a browser with no integration work: accepts bookings, sets prices and uploads reports.", href: "/provider/small-lab", cta: "Open the lab console" },
  { who: "The district officer", what: "Sees which labs are live, how bookings convert, where coverage is missing and how fast grievances close.", href: "/admin", cta: "Open the dashboard" },
];

export default function Home() {
  return (
    <div className="full-bleed -mt-4">
      {/* HERO */}
      <section className="hero relative overflow-hidden px-4 pb-14 pt-10 text-white sm:pb-20 sm:pt-16" aria-labelledby="hero-h">
        <div className="hero-grid" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="reveal-up font-mono text-xs uppercase tracking-[0.2em] text-amber-200" style={{ animationDelay: "0.05s" }}>
              Unified Health Interface · lab tests · a working simulation
            </p>
            <h1 id="hero-h" className="reveal-up font-display mt-4 text-[2.6rem] font-semibold leading-[1.02] tracking-tight sm:text-6xl" style={{ animationDelay: "0.15s" }}>
              Any verified lab.
              <br />
              One open network.
              <br />
              <em className="text-amber-300">The patient</em> holds the keys.
            </h1>
            <p className="reveal-up mt-5 max-w-xl text-lg leading-relaxed text-teal-50" style={{ animationDelay: "0.3s" }}>
              UHI Lab Connect shows how India&apos;s Unified Health Interface could let anyone find, compare and book a lab test from any verified
              lab, small or large, and decide where the report goes.
            </p>
            <div className="reveal-up mt-7 flex flex-wrap gap-3" style={{ animationDelay: "0.45s" }}>
              <a href="#tour" className="cta-primary">
                Watch the 60-second tour <span aria-hidden="true">↓</span>
              </a>
              <Link href="/seeker" className="cta-ghost">
                Book a test yourself
              </Link>
            </div>
            <dl className="reveal mt-9 grid max-w-md grid-cols-4 gap-3 border-t border-white/15 pt-5" style={{ animationDelay: "0.6s" }}>
              {[
                ["10", "UHI message types"],
                ["4", "failure drills"],
                ["3", "languages"],
                ["0", "real data"],
              ].map(([n, l]) => (
                <div key={l}>
                  <dt className="sr-only">{l}</dt>
                  <dd className="font-display text-3xl font-semibold text-amber-300">{n}</dd>
                  <dd aria-hidden="true" className="text-xs leading-tight text-teal-100">
                    {l}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="reveal rounded-3xl border border-white/10 bg-white/[0.04] p-3 shadow-2xl backdrop-blur-sm sm:p-5" style={{ animationDelay: "0.35s" }}>
            <NetworkMap />
            <p className="mt-2 text-center font-mono text-[11px] text-teal-100">live routing · search broadcast · registry filter</p>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-16 px-4 py-14 sm:space-y-24 sm:py-20">
        {/* PROBLEM */}
        <section aria-labelledby="prob-h">
          <p className="eyebrow">The problem</p>
          <h2 id="prob-h" className="font-display mt-2 max-w-2xl text-3xl font-semibold leading-tight text-slate-950 sm:text-4xl">
            A lab test is easy to need and hard to buy well.
          </h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            {[
              ["₹100–₹550", "for the same HbA1c test near one pincode, with no single place to compare."],
              ["2 of 8", "labs in our urban district fail a registry check, and the cheapest is one of them."],
              ["0 labs", "within 25 km of one rural block, so an empty search page is a dead end."],
            ].map(([n, t]) => (
              <div key={n} className="stat-card">
                <p className="font-display text-4xl font-semibold text-teal-900">{n}</p>
                <p className="mt-2 text-slate-800">{t}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-700">Figures from the synthetic districts in this simulation, chosen to show patterns. They are not survey data.</p>
        </section>

        {/* HOW */}
        <section aria-labelledby="how-h">
          <p className="eyebrow">How it works</p>
          <h2 id="how-h" className="font-display mt-2 max-w-2xl text-3xl font-semibold leading-tight text-slate-950 sm:text-4xl">
            Four moves, each one a rule the network enforces.
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.msg} className="step-card">
                <div className="flex items-center justify-between">
                  <span className="font-display text-5xl font-semibold text-amber-500/90">{i + 1}</span>
                  <code className="rounded-md bg-teal-950 px-2 py-0.5 font-mono text-xs text-teal-100">{s.msg}</code>
                </div>
                <h3 className="mt-3 text-lg font-bold text-slate-950">{s.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-800">{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm">
            <Link href="/gateway" className="link">
              Watch every message in plain words on the gateway →
            </Link>
          </p>
        </section>

        {/* GUARDRAILS */}
        <section aria-labelledby="guard-h" className="guard-band -mx-4 rounded-none px-4 py-12 text-white sm:mx-0 sm:rounded-3xl sm:px-10">
          <p className="eyebrow eyebrow-dark">Built to fail safely</p>
          <h2 id="guard-h" className="font-display mt-2 max-w-2xl text-3xl font-semibold leading-tight sm:text-4xl">
            We broke it on purpose, four ways.
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {GUARDS.map((g) => (
              <li key={g.tag} className="guard-card">
                <span className="font-mono text-xs uppercase tracking-widest text-amber-300">{g.tag}</span>
                <p className="mt-2 text-teal-50">{g.line}</p>
                <p className="mt-2 flex items-start gap-2 font-semibold text-white">
                  <span aria-hidden="true" className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                  {g.fix}
                </p>
              </li>
            ))}
          </ul>
          <Link href="/gateway" className="cta-primary mt-8">
            Run the four scenarios
          </Link>
        </section>

        {/* PEOPLE */}
        <section aria-labelledby="ppl-h">
          <p className="eyebrow">One network, three people</p>
          <h2 id="ppl-h" className="font-display mt-2 max-w-2xl text-3xl font-semibold leading-tight text-slate-950 sm:text-4xl">
            Every side of the booking is a screen you can use.
          </h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {PEOPLE.map((p) => (
              <Link key={p.who} href={p.href} className="person-card group">
                <h3 className="font-display text-2xl font-semibold text-slate-950">{p.who}</h3>
                <p className="mt-2 grow text-slate-800">{p.what}</p>
                <span className="mt-4 font-semibold text-teal-800">
                  {p.cta} <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
                </span>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-sm text-slate-800">
            Also:{" "}
            <Link href="/ownership" className="link">
              who runs and answers for it
            </Link>{" "}
            ·{" "}
            <Link href="/admin#trust" className="link">
              the trust score, and how we tried to game it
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
