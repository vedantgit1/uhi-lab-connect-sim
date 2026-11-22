import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";

export const metadata = { title: "Deck map" };

const SLIDES: { n: number; title: string; points: { claim: string; screens: [string, string][] }[] }[] = [
  {
    n: 1,
    title: "Problem and market",
    points: [
      {
        claim: "The same test costs very different amounts across labs, and patients cannot compare them.",
        screens: [["/seeker", "Seeker: HbA1c ranges from free (public lab) to ₹550 (chain) near 990001, all on one screen"]],
      },
      {
        claim: "Unlicensed or lapsed labs can compete on price (illustrated with synthetic data).",
        screens: [["/gateway", "Gateway: registry check and the fraud scenario"]],
      },
      {
        claim: "Some rural blocks have no lab nearby (illustrated with synthetic data).",
        screens: [
          ["/admin", "District dashboard: Vanpur coverage gap and lower turnaround adherence"],
          ["/gateway", "Gateway: cold-start scenario"],
        ],
      },
    ],
  },
  {
    n: 2,
    title: "Use case flow",
    points: [
      {
        claim: "One booking from search to health record in under a minute.",
        screens: [
          ["/tour", "Tour: the full flow, auto-played"],
          ["/seeker", "Seeker: do it yourself (sign-in, compare, quote, UPI, status, consent, record)"],
        ],
      },
      {
        claim: "Separate seeker and provider apps talking through an open protocol.",
        screens: [
          ["/gateway", "Gateway: every search, on_search, select, init, confirm and status message, in plain words"],
          ["/provider/small-lab", "Small-lab console: the provider side of the same booking"],
        ],
      },
      {
        claim: "The patient controls where the report goes.",
        screens: [["/seeker", "Seeker: consent screen, revoke button and audit log"]],
      },
    ],
  },
  {
    n: 3,
    title: "Adoption",
    points: [
      {
        claim: "Small labs join without integration work.",
        screens: [["/provider/small-lab", "Small-lab console: How a lab joins tab"]],
      },
      {
        claim: "Patients without smartphones are not left out.",
        screens: [["/seeker", "Seeker: assisted booking at sign-in, Basic phone (USSD/SMS) tab, Hindi/Marathi and large text"]],
      },
      {
        claim: "Someone is accountable after launch.",
        screens: [
          ["/ownership", "Ownership: centre, state and district roles, grievances, officer handover"],
          ["/admin", "District dashboard and the service record score, with its gaming test"],
        ],
      },
    ],
  },
];

export default function Page() {
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="For reviewers" title="Deck map">
        Which screen demonstrates each slide of the three-slide brief.
      </PageHeader>
      {SLIDES.map((s) => (
        <section key={s.n} className="card" aria-labelledby={`slide-${s.n}`}>
          <h2 id={`slide-${s.n}`} className="h2">
            Slide {s.n}: {s.title}
          </h2>
          <ul className="prose-measure mt-3 space-y-4">
            {s.points.map((p) => (
              <li key={p.claim}>
                <p className="font-semibold">{p.claim}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-base">
                  {p.screens.map(([href, label]) => (
                    <li key={label}>
                      <Link className="link" href={href}>
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
