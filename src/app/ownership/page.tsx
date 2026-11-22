import PageHeader from "@/components/ui/PageHeader";

export const metadata = { title: "Ownership and accountability" };

type Kind = "read" | "unread" | "proposal";

interface Claim {
  text: string;
  kind: Kind;
  source?: { label: string; href: string };
  note?: string;
}

const GH = { label: "NHA-ABDM/UHI repository (README)", href: "https://github.com/NHA-ABDM/UHI" };
const SPEC = { label: "UHI core API spec, core.yml", href: "https://github.com/NHA-ABDM/UHI/blob/main/specification/core.yml" };
const DPDP = { label: "Digital Personal Data Protection Act, 2023 (India Code)", href: "https://www.indiacode.nic.in/bitstream/123456789/22037/2/a2023-22.pdf" };
const RULES = { label: "DPDP Rules, 2025 (PIB document)", href: "https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf" };
const HDM = { label: "ABDM Health Data Management Policy", href: "https://abdm.gov.in:8081/uploads/health_management_policy_bac9429a79.pdf" };
const GRV = { label: "ABDM grievance portal", href: "https://grievance.abdm.gov.in" };
const UNREAD = "We link the official text, but its site refused automated access from our build environment, so we could not re-read it for this page. Check the text before citing.";

const SECTIONS: { title: string; claims: Claim[] }[] = [
  {
    title: "What exists today",
    claims: [
      { text: "UHI was created by the National Health Authority (NHA) as an open protocol connecting End User Applications (EUAs) with Health Service Provider applications.", kind: "read", source: GH },
      { text: "NHA has been entrusted with designing strategy, building technology infrastructure and implementing the National Digital Health Mission (now ABDM).", kind: "read", source: GH },
      { text: "The published UHI protocol specification is version 0.0.1, an adaptation of Beckn core 0.9.3. The repository lists the UHI Gateway as pre-release and a Network Registry as upcoming.", kind: "read", source: SPEC },
      { text: "In the spec, search is tagged for the gateway, while select, init, confirm and status are tagged for the provider platform only. Our simulation routes them the same way.", kind: "read", source: SPEC },
      { text: "Whether UHI is live for diagnostics bookings today, and on what terms, is something we could not confirm: the UHI sandbox site (uhi.abdm.gov.in) did not load from our environment. We present diagnostics as a proposed first use case, not as something live.", kind: "unread", note: "No source could be read." },
    ],
  },
  {
    title: "Why start with lab tests",
    claims: [
      { text: "Lab tests are standardised, priced per test and booked repeatedly, so they are easier to list and compare on an open network than doctor consultations. That makes them a reasonable first use case for UHI even if general UHI uptake has been slow.", kind: "proposal", note: "This is our argument, not a sourced finding. We did not find published UHI uptake figures we could read from this environment." },
    ],
  },
  {
    title: "Who operates the network after launch",
    claims: [
      { text: "NHA runs the gateway and the participant registry as national infrastructure, the way it built them.", kind: "proposal" },
      { text: "A small UHI diagnostics desk at NHA watches registry failures, quote rejections and blocked data requests across states, and publishes a monthly participant report.", kind: "proposal" },
      { text: "States, or an agency they empanel, host the provider app that small and government labs use from a browser, so no lab has to build an integration.", kind: "proposal" },
    ],
  },
  {
    title: "Who is accountable, centre and state",
    claims: [
      { text: "Centre (NHA): protocol rules, gateway uptime, registry checks, and suspension of any participant that fails them.", kind: "proposal" },
      { text: "State (State Health Agency or the state ABDM nodal officer): onboarding labs onto the network, keeping their registry records current, and acting on district escalations.", kind: "proposal", note: "We did not find a published document assigning UHI-specific duties to states." },
      { text: "Licensing labs is not a network function. It sits with state authorities under clinical-establishment laws where states have adopted them. The simulation assumes the facility registry carries each lab's licence status, and the district escalates rather than licenses.", kind: "unread", note: "Our understanding, not verified against the Clinical Establishments Act or state rules in this build." },
      { text: "District (District Health Officer): reviews the district dashboard monthly, closes coverage gaps such as a block with no lab, and owns grievance escalations.", kind: "proposal" },
      { text: "Frontline workers (ASHAs) who complete an assisted booking receive a fixed incentive per completed test, paid through the existing state incentive system. Without it, assisted booking is unpaid extra work and will not happen.", kind: "proposal" },
    ],
  },
  {
    title: "Who handles grievances",
    claims: [
      { text: "Under the DPDP Act, a Data Fiduciary must give people a way to raise grievances, and people are expected to use it before going to the Data Protection Board (Section 13 in our reading).", kind: "unread", source: DPDP, note: UNREAD },
      { text: "ABDM runs its own grievance portal for ABDM services.", kind: "unread", source: GRV, note: "The portal returned an error when we tried to read its FAQ, so we do not state its process or timelines here." },
      { text: "Lab-booking grievances go first to the lab's named grievance contact (7 days), then to the district (escalation), with closure tracked on the district dashboard against a 30-day target.", kind: "proposal" },
    ],
  },
  {
    title: "Consent and data",
    claims: [
      { text: "Consent under the DPDP Act must be tied to a specified purpose, and a person can withdraw it as easily as they gave it (Section 6 in our reading).", kind: "unread", source: DPDP, note: UNREAD },
      { text: "The DPDP Rules, 2025 were notified in November 2025 with phased commencement. We rely on secondary summaries for this; the official PDF could not be text-extracted in our environment.", kind: "unread", source: RULES, note: "Dates and phases need checking against the gazette." },
      { text: "ABDM's Health Data Management Policy sets consent and data-handling rules for ABDM participants.", kind: "unread", source: HDM, note: UNREAD },
      { text: "Every consent and every data request, allowed or blocked, is written to an audit log the patient can see.", kind: "proposal" },
    ],
  },
  {
    title: "When an officer is transferred",
    claims: [
      { text: "A written office order names the post (for example, District Health Officer) as the UHI nodal officer, rather than the officer by name, so a transfer does not void it.", kind: "proposal" },
      { text: "Handover SOP: the outgoing officer files a one-page handover note within 7 days covering open grievances, labs waiting for onboarding, registry disputes and dashboard targets. The incoming officer acknowledges it in writing.", kind: "proposal" },
      { text: "Dashboard access is tied to the role. It is revoked on the relieving order and granted to the incoming officer on joining, so no shared logins survive a transfer.", kind: "proposal" },
      { text: "If the post is vacant, acting charge passes to a named deputy by the same office order, and the state nodal officer is told within 3 working days.", kind: "proposal" },
    ],
  },
];

const KIND: Record<Kind, { cls: string; label: string }> = {
  read: { cls: "chip-ok", label: "Source (read)" },
  unread: { cls: "chip-warn", label: "Source not re-read" },
  proposal: { cls: "chip-proposal", label: "our proposal" },
};

export default function Page() {
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Governance" title="Who runs it, who answers for it">
        <p className="leading-[1.6]">
          Every line carries a tag. <span className="chip-ok">Source (read)</span> means we read the linked source while building this.{" "}
          <span className="chip-warn">Source not re-read</span> means we link the official text but could not open it from our environment.{" "}
          <span className="chip-proposal">our proposal</span> means it is our design, not an existing rule.
        </p>
      </PageHeader>
      {SECTIONS.map((s) => (
        <section key={s.title} className="card" aria-labelledby={s.title}>
          <h2 id={s.title} className="h2">
            {s.title}
          </h2>
          <ul className="prose-measure mt-3 space-y-4">
            {s.claims.map((c) => (
              <li key={c.text} className="text-base">
                <span className={`${KIND[c.kind].cls} mr-2`}>{KIND[c.kind].label}</span>
                {c.text}
                {c.source && (
                  <>
                    {" "}
                    <a className="link" href={c.source.href} target="_blank" rel="noopener noreferrer">
                      {c.source.label}
                    </a>
                  </>
                )}
                {c.note && <span className="mt-1 block text-sm text-subtle">{c.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
