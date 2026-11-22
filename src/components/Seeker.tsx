"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Callout from "@/components/ui/Callout";
import PageHeader from "@/components/ui/PageHeader";
import Spinner from "@/components/ui/Spinner";
import Stepper from "@/components/ui/Stepper";
import { uhi } from "@/lib/client";
import { DICTS } from "@/lib/i18n";
import { addAudit, addLog, patchSeeker, setState, updateBooking, useApp, type SeekerStep } from "@/lib/store";
import type { SearchRes } from "@/lib/uhi/gateway";
import { DEMO_USER, DOCTOR, PINCODES, SMALL_LAB_ID, TESTS, TEST_CODES, labById } from "@/lib/uhi/seed";
import type { Booking, Consent, HealthRecord, LogEntry, Offer, OrderStatus, Quote, TestCode } from "@/lib/uhi/types";

const Ussd = dynamic(() => import("@/components/Ussd"), { ssr: false, loading: () => <Spinner label="Loading the basic-phone menu" /> });
const engine = () => import("@/lib/uhi/gateway");

const nowIso = () => new Date().toISOString();
const rupees = (n: number) => (n === 0 ? "Free" : `₹${n}`);
const DOC_SHORT = DOCTOR.name.split(" (")[0];

// Display order of the booking journey. The report is linked to the record
// first; consent comes only when a doctor asks to see it.
const STEPS: SeekerStep[] = ["signin", "search", "results", "slot", "pay", "booked", "record", "consent"];
const STEP_LABEL: Record<SeekerStep, string> = {
  signin: "Sign in",
  search: "Search",
  results: "Compare",
  slot: "Slot",
  pay: "Pay",
  booked: "Status",
  record: "Record",
  consent: "Consent",
};

type SortKey = "distance" | "price" | "tat" | "trust";
type PaymentMode = "collection" | "upi";

/** A record is "decided" once the doctor's request has been allowed or declined. */
function doctorDecision(rec: HealthRecord, consents: Consent[], audit: { action: string; at: string }[]) {
  if (consents.some((c) => c.requesterId === DOCTOR.id && (c.orderId ?? rec.orderId) === rec.orderId)) return "allowed";
  if (audit.some((a) => a.action === "CONSENT_DENIED" && a.at >= rec.receivedAt)) return "declined";
  return null;
}

export default function Seeker() {
  const app = useApp();
  const t = DICTS[app.lang];
  const sk = app.seeker;
  const [tab, setTab] = useState<"app" | "phone">("app");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payMode, setPayMode] = useState<PaymentMode>("collection");
  const linking = useRef(new Set<string>());

  // Deep link from the cold-start scenario: /seeker?pincode=991009
  useEffect(() => {
    const pin = new URLSearchParams(window.location.search).get("pincode");
    if (pin && PINCODES.some((p) => p.code === pin)) patchSeeker({ pincode: pin });
  }, []);

  const go = (step: SeekerStep) => {
    setError(null);
    patchSeeker({ step });
    requestAnimationFrame(() => document.getElementById("step-heading")?.focus());
  };

  const booking = app.bookings.find((b) => b.orderId === sk.orderId);
  const stepIdx = STEPS.indexOf(sk.step);

  // When the report is ready, the lab (the health information provider) links it
  // to the patient's record. No consent prompt: nobody else can see it yet.
  const needsLink = booking?.status === "REPORT_READY" && !app.records.some((r) => r.orderId === booking.orderId);
  useEffect(() => {
    if (!booking || !needsLink || linking.current.has(booking.orderId)) return;
    linking.current.add(booking.orderId);
    engine().then((g) => {
      const r = g.linkReport({ booking, now: nowIso() });
      setState((s) => ({ ...s, records: [...s.records, r.record] }));
      addAudit(r.audit);
      addLog(r.log);
    });
  }, [booking, needsLink]);

  const pending = [...app.records].reverse().find((r) => doctorDecision(r, app.consents, app.audit) === null);

  return (
    <div lang={app.lang} className="space-y-5">
      <PageHeader eyebrow="Seeker app (EUA in UHI terms)" title="Book a lab test">
        Find and book a test from any verified lab on the network. Synthetic data: nothing here is a real lab, patient or payment.
      </PageHeader>

      <div role="tablist" aria-label="Device" className="grid min-h-11 grid-cols-2 gap-1 rounded-control border border-input bg-surface p-1 sm:inline-grid sm:min-w-[28rem]">
        {(["app", "phone"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-9 rounded-[9px] px-2 text-sm leading-tight font-semibold transition-colors duration-[120ms] ${
              tab === k ? "bg-primary text-white shadow-sm" : "text-ink hover:bg-bg"
            }`}
          >
            {k === "app" ? t.appTab : t.phoneTab}
          </button>
        ))}
      </div>

      {tab === "phone" ? (
        <Ussd />
      ) : (
        <>
          <Stepper steps={STEPS.map((s) => STEP_LABEL[s])} current={stepIdx} label="Booking steps" />

          {error && (
            <Callout tone="bad" role="alert">
              {error}
            </Callout>
          )}

          <section className="card" aria-labelledby="step-heading">
            {sk.step === "signin" && <SignIn t={t} onDone={() => go("search")} setError={setError} />}

            {sk.step === "search" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy("search");
                  const r = await uhi<SearchRes>("search", {
                    test: sk.test,
                    pincode: sk.pincode,
                    fulfillment: sk.fulfillment,
                    now: nowIso(),
                    priceOverrides: app.priceOverrides,
                  });
                  addLog(r.log);
                  setState((s) => ({ ...s, searches: s.searches + 1 }));
                  patchSeeker({
                    transactionId: r.transactionId,
                    offers: r.offers,
                    filteredCount: r.filtered.length,
                    coldStart: r.coldStart?.nearest ?? null,
                  });
                  setBusy(null);
                  go("results");
                }}
                className="space-y-4"
              >
                <StepHeading>{t.searchTitle}</StepHeading>
                <div>
                  <label className="label" htmlFor="test">
                    {t.test}
                  </label>
                  <select id="test" className="field" value={sk.test} onChange={(e) => patchSeeker({ test: e.target.value as TestCode })}>
                    {TEST_CODES.map((c) => (
                      <option key={c} value={c}>
                        {TESTS[c].name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="pin">
                    {t.pincode} <span className="font-normal text-subtle">(simulated)</span>
                  </label>
                  <select id="pin" className="field" value={sk.pincode} onChange={(e) => patchSeeker({ pincode: e.target.value })}>
                    {PINCODES.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} · {p.area} · {p.districtId === "nagarpur" ? "Nagarpur (urban)" : "Vanpur (rural)"}
                      </option>
                    ))}
                  </select>
                </div>
                <fieldset>
                  <legend className="label">How</legend>
                  <div className="mt-1 flex flex-wrap gap-x-6">
                    {(["home", "walkin"] as const).map((f) => (
                      <label key={f} className="flex min-h-11 items-center gap-2">
                        <input type="radio" name="ful" className="h-5 w-5 accent-primary" checked={sk.fulfillment === f} onChange={() => patchSeeker({ fulfillment: f })} />
                        {f === "home" ? t.home : t.walkin}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button className="btn w-full sm:w-auto" disabled={busy !== null} aria-busy={busy === "search"} data-testid="search-btn">
                  {busy === "search" ? <Spinner label="Searching labs" /> : t.search}
                </button>
              </form>
            )}

            {sk.step === "results" && (
              <Results
                t={t}
                offers={sk.offers}
                filteredCount={sk.filteredCount}
                coldStart={sk.coldStart}
                busy={busy}
                onBack={() => go("search")}
                onChoose={async (o) => {
                  setBusy(`choose-${o.labId}`);
                  const r = await uhi<{ quote?: Quote; log: LogEntry[]; error?: string }>("select", {
                    transactionId: sk.transactionId,
                    labId: o.labId,
                    test: o.test,
                    now: nowIso(),
                    priceOverrides: app.priceOverrides,
                  });
                  addLog(r.log);
                  setBusy(null);
                  if (!r.quote) return setError(`Could not get a quote: ${r.error}`);
                  patchSeeker({ quote: r.quote });
                  go("slot");
                }}
              />
            )}

            {sk.step === "slot" && sk.quote && (
              <SlotStep
                t={t}
                quote={sk.quote}
                fulfillment={sk.fulfillment}
                busy={busy === "slot"}
                onBack={() => go("results")}
                onNext={async (slot) => {
                  setBusy("slot");
                  const r = await uhi<{ log: LogEntry[] }>("init", { quote: sk.quote, slot, fulfillment: sk.fulfillment, now: nowIso() });
                  addLog(r.log);
                  setBusy(null);
                  patchSeeker({ slot });
                  go("pay");
                }}
              />
            )}

            {sk.step === "pay" && sk.quote && (
              <div className="space-y-4">
                <StepHeading>Confirm and pay</StepHeading>
                {sk.quote.price === 0 ? (
                  <Callout tone="ok" title="Free at public facility">
                    {sk.quote.labName} does this test at no charge. Nothing to pay.
                  </Callout>
                ) : (
                  <fieldset>
                    <legend className="label">How will you pay {rupees(sk.quote.price)}?</legend>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {(
                        [
                          ["collection", "Pay at sample collection", "Pay the collector or the lab desk. Nothing is paid now."],
                          ["upi", "UPI (simulated)", "A mock UPI screen. No money moves and no PIN is asked for."],
                        ] as const
                      ).map(([k, title, hint]) => (
                        <label
                          key={k}
                          className={`flex cursor-pointer items-start gap-3 rounded-control border p-3 ${payMode === k ? "border-primary bg-primary-tint/40 ring-1 ring-primary" : "border-input"}`}
                        >
                          <input type="radio" name="paymode" className="mt-0.5 h-5 w-5 accent-primary" checked={payMode === k} onChange={() => setPayMode(k)} />
                          <span>
                            <span className="block font-semibold">{title}</span>
                            <span className="block text-sm text-muted">{hint}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {payMode === "upi" && sk.quote.price > 0 && (
                  <div className="mx-auto max-w-sm rounded-card border border-input bg-bg p-4 text-center">
                    <p className="text-sm font-bold tracking-wide text-warn uppercase">Simulated UPI · no money moves</p>
                    <p className="mt-2 text-sm">Paying</p>
                    <p className="text-lg font-bold">{sk.quote.labName}</p>
                    <p className="text-sm text-subtle">{sk.quote.labId}@sim</p>
                    <p className="my-3 text-4xl font-bold tabular-nums">₹{sk.quote.price}</p>
                    <p className="text-sm">
                      {TESTS[sk.quote.test].short} · {sk.slot}
                    </p>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary" onClick={() => go("slot")}>
                    {t.back}
                  </button>
                  <button
                    type="button"
                    className="btn grow"
                    disabled={busy !== null}
                    aria-busy={busy === "pay"}
                    data-testid="pay-btn"
                    onClick={async () => {
                      setBusy("pay");
                      const mode: PaymentMode = sk.quote!.price === 0 ? "collection" : payMode;
                      const r = await uhi<{ ok: boolean; code?: string; booking?: Booking; log: LogEntry[] }>("confirm", {
                        quote: sk.quote,
                        slot: sk.slot,
                        fulfillment: sk.fulfillment,
                        patient: app.assisted?.patientName ?? app.user?.name ?? DEMO_USER.name,
                        assistedBy: app.assisted?.workerId,
                        paymentMode: mode,
                        now: nowIso(),
                      });
                      addLog(r.log);
                      setBusy(null);
                      if (!r.ok || !r.booking) {
                        setError(
                          r.code === "QUOTE_EXPIRED"
                            ? "The price hold ran out. Please choose the lab again to get a fresh quote."
                            : `Booking was rejected (${r.code}).`,
                        );
                        return;
                      }
                      setState((s) => ({ ...s, bookings: [...s.bookings, r.booking!] }));
                      patchSeeker({ orderId: r.booking.orderId });
                      go("booked");
                    }}
                  >
                    {busy === "pay" ? (
                      <Spinner label="Confirming booking" />
                    ) : payMode === "upi" && sk.quote.price > 0 ? (
                      `${t.pay} ₹${sk.quote.price}`
                    ) : (
                      "Confirm booking"
                    )}
                  </button>
                </div>
              </div>
            )}

            {sk.step === "booked" && booking && <BookedStep t={t} booking={booking} onRecord={() => go("record")} />}

            {sk.step === "record" && (
              <RecordStep t={t} pending={pending} linking={needsLink} onReview={() => go("consent")} onNew={() => go("search")} />
            )}

            {sk.step === "consent" &&
              (pending ? (
                <ConsentStep
                  t={t}
                  record={pending}
                  assisted={app.assisted}
                  onAllow={async (days) => {
                    const g = (await engine()).grantConsent({
                      record: pending,
                      requesterId: DOCTOR.id,
                      requesterName: DOCTOR.name,
                      durationDays: days,
                      now: nowIso(),
                      assistedBy: app.assisted?.workerId,
                    });
                    setState((s) => ({ ...s, consents: [...s.consents, g.consent] }));
                    addAudit(g.audit);
                    addLog(g.log);
                    go("record");
                  }}
                  onDeny={async () => {
                    addAudit([(await engine()).denyConsent({ record: pending, requesterName: DOCTOR.name, now: nowIso() })]);
                    go("record");
                  }}
                />
              ) : (
                <div className="space-y-3">
                  <StepHeading>No open requests</StepHeading>
                  <p className="muted">There is no request waiting for your answer.</p>
                  <button className="btn" type="button" onClick={() => go("record")}>
                    {t.record}
                  </button>
                </div>
              ))}

            {sk.step === "booked" && !booking && (
              <div className="space-y-3">
                <p>No active booking found.</p>
                <button className="btn" type="button" onClick={() => go("search")}>
                  {t.newSearch}
                </button>
              </div>
            )}
          </section>

          {sk.step !== "signin" && sk.step !== "record" && (
            <p className="text-base">
              <button type="button" className="link" onClick={() => go("record")}>
                {t.record}
              </button>{" "}
              ·{" "}
              <Link className="link" href="/gateway">
                See every message on the gateway
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}

function StepHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 id="step-heading" tabIndex={-1} className="h2 outline-none">
      {children}
    </h2>
  );
}

type T = (typeof DICTS)["en"];

function SignIn({ t, onDone, setError }: { t: T; onDone: () => void; setError: (e: string | null) => void }) {
  const [abha, setAbha] = useState(DEMO_USER.abha);
  const [otp, setOtp] = useState("123456");
  const [assisted, setAssisted] = useState(false);
  const [workerId, setWorkerId] = useState("SIM-ASHA-0421");
  const [patient, setPatient] = useState("Sunita (synthetic)");
  const [verbal, setVerbal] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^[a-z0-9._-]+@sim$/i.test(abha.trim())) return setError("Use a synthetic ABHA address ending in @sim, like demo.user@sim. Real addresses are not accepted.");
        if (!/^\d{6}$/.test(otp)) return setError("The simulated code has 6 digits.");
        if (assisted && !verbal) return setError("Assisted booking needs the patient's verbal consent first.");
        const at = nowIso();
        setState((s) => ({
          ...s,
          user: { abha: abha.trim(), name: DEMO_USER.name },
          assisted: assisted ? { workerId, patientName: patient } : null,
        }));
        addAudit([
          { id: `aud-${Date.now()}`, at, actor: assisted ? `Frontline worker ${workerId}` : "Patient", action: "SIGN_IN", detail: `Signed in with ABHA address ${abha.trim()} (simulated).` },
          ...(assisted
            ? [{ id: `aud-${Date.now()}-a`, at, actor: `Frontline worker ${workerId}`, action: "ASSISTED_CONSENT" as const, detail: `Recorded verbal consent from ${patient} to book a test and handle the report on their behalf.` }]
            : []),
        ]);
        onDone();
      }}
    >
      <StepHeading>{t.signinTitle}</StepHeading>
      <div>
        <label className="label" htmlFor="abha">
          {t.abha}
        </label>
        <input
          id="abha"
          className="field"
          value={abha}
          onChange={(e) => setAbha(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          pattern="[A-Za-z0-9._\-]+@sim"
          aria-describedby="abha-hint"
        />
        <p id="abha-hint" className="mt-1 text-sm text-subtle">
          Synthetic addresses only: must end in <code className="font-mono">@sim</code>.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="otp">
          {t.otp}
        </label>
        <input id="otp" className="field" inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} aria-describedby="otp-hint" autoComplete="off" />
        <p id="otp-hint" className="mt-1 text-sm text-subtle">
          {t.otpHint} (123456)
        </p>
      </div>
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 accent-primary" checked={assisted} onChange={(e) => setAssisted(e.target.checked)} data-testid="assisted-toggle" />
        <span>{t.assisted}</span>
      </label>
      {assisted && (
        <div className="space-y-3 rounded-control border-l-4 border-accent-ink bg-warn-tint p-3">
          <p className="text-sm">
            Assisted booking: an ASHA or other frontline worker books for a patient without a smartphone. Their worker ID is attached to every step in
            the audit log.
          </p>
          <div>
            <label className="label" htmlFor="wid">
              {t.workerId}
            </label>
            <input id="wid" className="field" value={workerId} onChange={(e) => setWorkerId(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pname">
              {t.patientName}
            </label>
            <input id="pname" className="field" value={patient} onChange={(e) => setPatient(e.target.value)} />
          </div>
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-0.5 h-5 w-5 accent-primary" checked={verbal} onChange={(e) => setVerbal(e.target.checked)} />
            <span>{t.verbalConsent}</span>
          </label>
        </div>
      )}
      <button className="btn w-full sm:w-auto" data-testid="signin-btn">
        {t.signin}
      </button>
    </form>
  );
}

const KIND_LABEL = { small: "Small lab", chain: "Chain", government: "Public" } as const;

function Price({ price, size = "lg" }: { price: number; size?: "lg" | "md" }) {
  if (price === 0)
    return (
      <span className="text-right leading-tight">
        <span className={`block font-bold text-ok ${size === "lg" ? "text-2xl" : "text-lg"}`}>Free</span>
        <span className="block text-sm text-muted">public facility</span>
      </span>
    );
  return <span className={`font-bold tabular-nums text-ink ${size === "lg" ? "text-2xl" : "text-lg"}`}>₹{price}</span>;
}

function Results({
  t,
  offers,
  filteredCount,
  coldStart,
  busy,
  onChoose,
  onBack,
}: {
  t: T;
  offers: Offer[];
  filteredCount: number;
  coldStart: Offer[] | null;
  busy: string | null;
  onChoose: (o: Offer) => void;
  onBack: () => void;
}) {
  const [sort, setSort] = useState<SortKey>("distance");
  const sorted = useMemo(() => {
    const c = [...offers];
    const f: Record<SortKey, (a: Offer, b: Offer) => number> = {
      trust: (a, b) => b.trust - a.trust,
      price: (a, b) => a.price - b.price,
      tat: (a, b) => a.tatHours - b.tatHours,
      distance: (a, b) => a.distanceKm - b.distanceKm,
    };
    return c.sort(f[sort]);
  }, [offers, sort]);

  if (offers.length === 0) {
    return (
      <div className="space-y-4" data-testid="cold-start">
        <StepHeading>No verified lab serves this pincode yet</StepHeading>
        <p>
          Nobody on the network covers this area today. Instead of an empty page, the app offers an assisted route (our proposal): a frontline worker
          books for the patient and the nearest lab with home collection sends a sample run. The district dashboard counts this as a coverage gap.
        </p>
        {coldStart && coldStart.length > 0 && (
          <ul className="space-y-2">
            {coldStart.map((o) => (
              <li key={o.labId} className="rounded-control border border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold">{o.labName}</p>
                  <Price price={o.price} size="md" />
                </div>
                <p className="text-sm text-muted">
                  {o.distanceKm} km away (outside the usual range) · report in {o.tatHours} h
                </p>
                <button type="button" className="btn mt-3" disabled={busy !== null} onClick={() => onChoose(o)}>
                  {busy === `choose-${o.labId}` ? <Spinner label="Requesting" /> : "Request a home sample run"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm">
          No smartphone? The <strong>Basic phone</strong> tab shows the SMS/USSD route. A frontline worker can tick &ldquo;{t.assisted}&rdquo; at sign-in.
        </p>
        <button type="button" className="btn-secondary" onClick={onBack}>
          {t.back}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <StepHeading>{t.results}</StepHeading>
      {filteredCount > 0 && (
        <Callout tone="info">
          {filteredCount} lab(s) in this district were left out by the registry check.{" "}
          <Link className="link" href="/gateway">
            Why?
          </Link>
        </Callout>
      )}
      <div className="flex items-center gap-3">
        <label htmlFor="sort" className="label shrink-0">
          {t.sortBy}
        </label>
        <select id="sort" className="field !mt-0 w-auto" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="distance">{t.distance}</option>
          <option value="price">{t.price}</option>
          <option value="tat">{t.tat}</option>
          <option value="trust">Service record</option>
        </select>
      </div>
      <ul className="space-y-3" data-testid="offers">
        {sorted.map((o) => (
          <li key={o.labId} className="rounded-control border border-border bg-surface p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg leading-snug font-bold">{o.labName}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <span className="chip-info">{KIND_LABEL[o.kind]}</span>
                  {o.nabl ? <span className="chip-ok">NABL</span> : <span className="chip-warn">Not NABL</span>}
                  <span className="chip-ok">Registry ✓</span>
                </div>
              </div>
              <Price price={o.price} />
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-sm">
              <div>
                <dt className="text-subtle">{t.tat}</dt>
                <dd className="font-semibold">
                  {o.tatHours} {t.hours}
                </dd>
              </div>
              <div>
                <dt className="text-subtle">{t.distance}</dt>
                <dd className="font-semibold">
                  {o.distanceKm} {t.km}
                </dd>
              </div>
              <div>
                <dt className="text-subtle">
                  Service record{" "}
                  <Link href="/admin#trust" className="link">
                    how?
                  </Link>
                </dt>
                <dd className="font-semibold">
                  {o.trust}/100 {o.provisional && <span className="chip-warn">new</span>}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              className="btn mt-3 w-full sm:w-auto"
              disabled={busy !== null}
              aria-busy={busy === `choose-${o.labId}`}
              onClick={() => onChoose(o)}
              data-testid={`choose-${o.labId}`}
            >
              {busy === `choose-${o.labId}` ? <Spinner label="Getting a quote" /> : `${t.choose}: ${o.labName}`}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-secondary" onClick={onBack}>
        {t.back}
      </button>
    </div>
  );
}

function SlotStep({ t, quote, fulfillment, busy, onNext, onBack }: { t: T; quote: Quote; fulfillment: "home" | "walkin"; busy: boolean; onNext: (s: string) => void; onBack: () => void }) {
  const slots = fulfillment === "home" ? ["Tomorrow 7:00–8:00", "Tomorrow 8:00–9:00", "Tomorrow 10:00–11:00"] : ["Tomorrow 8:00", "Tomorrow 9:30", "Tomorrow 11:00"];
  const [slot, setSlot] = useState(slots[0]);
  const until = new Date(quote.validUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onNext(slot);
      }}
    >
      <StepHeading>{t.slotTitle}</StepHeading>
      <Callout tone="info" title={`${quote.labName} · ${TESTS[quote.test].short} · ${rupees(quote.price)}`}>
        {t.quoteHeld} (until {until}). The quote&apos;s <code className="font-mono">ttl</code> is {quote.ttl}; after that the lab must quote again.
      </Callout>
      <fieldset>
        <legend className="label">{fulfillment === "home" ? "Home collection window" : "Walk-in time"}</legend>
        <div className="mt-1 space-y-1">
          {slots.map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-3">
              <input type="radio" name="slot" className="h-5 w-5 accent-primary" checked={slot === s} onChange={() => setSlot(s)} />
              {s}
            </label>
          ))}
        </div>
      </fieldset>
      {fulfillment === "home" && <p className="text-sm text-subtle">Address: synthetic address on file for the demo patient.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" onClick={onBack}>
          {t.back}
        </button>
        <button className="btn grow" disabled={busy} aria-busy={busy} data-testid="to-pay-btn">
          {busy ? <Spinner label="Holding your slot" /> : t.toPay}
        </button>
      </div>
    </form>
  );
}

const FLOW: OrderStatus[] = ["CONFIRMED", "ACCEPTED", "SAMPLE_COLLECTED", "REPORT_READY"];
const FLOW_LABEL: Record<OrderStatus, string> = {
  CONFIRMED: "Booked",
  ACCEPTED: "Lab accepted",
  DECLINED: "Lab declined",
  SAMPLE_COLLECTED: "Sample collected",
  REPORT_READY: "Report ready",
};

function BookedStep({ t, booking, onRecord }: { t: T; booking: Booking; onRecord: () => void }) {
  const [busy, setBusy] = useState(false);
  const idx = FLOW.indexOf(booking.status);
  const next = idx >= 0 && idx < FLOW.length - 1 ? FLOW[idx + 1] : null;
  const pay = booking.price === 0 ? "free at public facility" : booking.paymentMode === "upi" ? `₹${booking.price} paid by UPI (simulated)` : `₹${booking.price}, pay at collection`;
  return (
    <div className="space-y-4">
      <StepHeading>{t.booked}</StepHeading>
      <p className="text-base">
        Order <strong className="font-mono">{booking.orderId}</strong> · {booking.labName} · {TESTS[booking.test].short} · {pay} · {booking.slot}
        {booking.assistedBy && <> · booked by {booking.assistedBy}</>}
      </p>
      {booking.status === "DECLINED" ? (
        <Callout tone="bad">The lab declined this booking. Nothing was charged; in a real network any prepayment would be refunded.</Callout>
      ) : (
        <ol className="space-y-2" aria-label="Order status">
          {FLOW.map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold ${i <= idx ? "bg-primary text-white" : "border border-input text-subtle"}`}
              >
                {i < idx ? "✓" : i + 1}
              </span>
              <span className={i <= idx ? "font-semibold" : "text-subtle"}>{FLOW_LABEL[s]}</span>
              {i === idx && <span className="sr-only">(current)</span>}
            </li>
          ))}
        </ol>
      )}
      {next && (
        <div className="rounded-control bg-bg p-3 text-sm">
          <p>
            In real life the lab does this. Do it from the{" "}
            <Link className="link" href="/provider/small-lab">
              small-lab console
            </Link>{" "}
            {booking.labId !== SMALL_LAB_ID && `(it shows ${labById(SMALL_LAB_ID)?.name}'s bookings) `}or simulate it here:
          </p>
          <button
            type="button"
            className="btn mt-3"
            disabled={busy}
            aria-busy={busy}
            data-testid="advance-status"
            onClick={async () => {
              setBusy(true);
              const log = await uhi<LogEntry[]>("status", { booking, next, now: nowIso(), askedBySeeker: true });
              addLog(log);
              updateBooking(booking.orderId, { status: next });
              setBusy(false);
              if (next === "REPORT_READY") onRecord();
            }}
          >
            {busy ? <Spinner label="Updating status" /> : `Simulate: ${FLOW_LABEL[next].toLowerCase()}`}
          </button>
        </div>
      )}
      {booking.status === "REPORT_READY" && (
        <button type="button" className="btn" onClick={onRecord}>
          Open my health record
        </button>
      )}
    </div>
  );
}

function ConsentStep({
  t,
  record,
  assisted,
  onAllow,
  onDeny,
}: {
  t: T;
  record: HealthRecord;
  assisted: { workerId: string; patientName: string } | null;
  onAllow: (days: number) => void | Promise<void>;
  onDeny: () => void | Promise<void>;
}) {
  const [days, setDays] = useState(30);
  return (
    <div className="space-y-4" data-testid="consent-screen">
      <p className="eyebrow">Consent request</p>
      <StepHeading>{DOC_SHORT} wants to see your report</StepHeading>
      {assisted && (
        <Callout tone="warn">
          Read this aloud to {assisted.patientName}. Their answer is recorded with worker ID {assisted.workerId}.
        </Callout>
      )}
      <dl className="divide-y divide-border rounded-control border border-border text-base">
        <Row k="Who is asking">{DOCTOR.name}</Row>
        <Row k="What data">
          Your {TESTS[record.test].name} report from order {record.orderId}, linked by {record.labName}. Nothing else.
        </Row>
        <Row k="Purpose">To review the result and advise you on treatment.</Row>
        <Row k={<label htmlFor="dur">How long</label>}>
          <select id="dur" className="field !mt-0" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={30}>30 days</option>
            <option value={180}>6 months</option>
            <option value={365}>1 year</option>
          </select>
        </Row>
        <Row k="Your choice">
          Saying no does not affect your test or your copy of the report. You can revoke this consent at any time from your health record, and every
          access under it is written to an audit log you can see.
        </Row>
      </dl>
      <p className="text-sm text-subtle">
        Modelled on consent principles in India&apos;s Digital Personal Data Protection Act, 2023 (specific purpose, clear notice, easy withdrawal). The
        screen wording is ours, not legal text.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" onClick={onDeny} data-testid="deny-consent">
          {t.deny}
        </button>
        <button type="button" className="btn grow" onClick={() => onAllow(days)} data-testid="allow-consent">
          {t.allow}
        </button>
      </div>
    </div>
  );
}

function Row({ k, children }: { k: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="font-semibold">{k}</dt>
      <dd className="text-muted">{children}</dd>
    </div>
  );
}

function RecordStep({ t, pending, linking, onReview, onNew }: { t: T; pending?: HealthRecord; linking: boolean; onReview: () => void; onNew: () => void }) {
  const app = useApp();
  const otherLab = labById("lab-carelink");
  return (
    <div className="space-y-6" data-testid="health-record">
      <StepHeading>{t.record}</StepHeading>
      {linking && <Spinner label="The lab is linking your report" />}
      {app.records.length === 0 && !linking ? (
        <p className="muted">No reports yet.</p>
      ) : (
        <ul className="space-y-3">
          {app.records.map((r) => (
            <li key={r.id} className="rounded-control border border-border border-l-4 border-l-primary bg-surface p-4">
              <p className="text-lg font-bold">{TESTS[r.test].name}</p>
              <p className="text-sm text-muted">
                Linked by {r.labName} · {r.receivedAt.slice(0, 10)} · visible only to you unless you share it
              </p>
              <p className="mt-1 text-sm font-bold text-warn">Synthetic result, not a real report</p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[18rem] text-left text-sm">
                  <thead className="text-subtle">
                    <tr>
                      <th className="py-1 pr-3 font-semibold">Test</th>
                      <th className="py-1 pr-3 font-semibold">Value</th>
                      <th className="py-1 font-semibold">Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.values.map((v) => (
                      <tr key={v.name} className="border-t border-border">
                        <td className="py-1.5 pr-3">{v.name}</td>
                        <td className="py-1.5 pr-3 font-semibold">{v.value}</td>
                        <td className="py-1.5">{v.range}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pending && (
        <div className="rounded-control border border-accent-ink/40 bg-warn-tint p-4">
          <p className="eyebrow">New request</p>
          <p className="mt-1 text-lg font-bold">{DOC_SHORT} requests to view this report</p>
          <p className="mt-1 text-sm text-muted">
            {DOCTOR.name} · {TESTS[pending.test].short} report from order {pending.orderId}
          </p>
          <button type="button" className="btn mt-3" onClick={onReview} data-testid="review-consent">
            Review the request
          </button>
        </div>
      )}

      <section aria-labelledby="consents-h">
        <h3 id="consents-h" className="text-lg font-bold">
          Who can see your reports
        </h3>
        {app.consents.length === 0 ? (
          <p className="muted">Nobody but you. No consents given.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {app.consents.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-border p-3 text-sm">
                <span className={c.status === "active" ? "chip-ok" : "chip-bad"}>{c.status}</span>
                <span className="min-w-0 grow">
                  <strong>{c.requesterName}</strong>: {c.purpose}. Until {c.expiresAt.slice(0, 10)}.
                </span>
                {c.status === "active" && (
                  <button
                    type="button"
                    className="btn-danger"
                    data-testid="revoke-consent"
                    onClick={async () => {
                      const r = (await engine()).revokeConsent(c, nowIso());
                      setState((s) => ({ ...s, consents: s.consents.map((x) => (x.id === c.id ? r.consent : x)) }));
                      addAudit([r.audit]);
                    }}
                  >
                    {t.revoke}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {app.consents.some((c) => c.requesterId === DOCTOR.id) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                const r = (await engine()).requestAccess({ requesterId: DOCTOR.id, requesterName: DOCTOR.name, dataType: "DiagnosticReport", consents: app.consents, now: nowIso() });
                addAudit([r.audit]);
                addLog([r.log]);
              }}
            >
              Simulate: {DOC_SHORT} opens the report
            </button>
          )}
          {otherLab && (
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                const r = (await engine()).requestAccess({ requesterId: otherLab.id, requesterName: otherLab.name, dataType: "DiagnosticReport", consents: app.consents, now: nowIso() });
                addAudit([r.audit]);
                addLog([r.log]);
              }}
            >
              Test it: another lab asks for this report
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="audit-h">
        <h3 id="audit-h" className="text-lg font-bold">
          {t.audit}
        </h3>
        {app.audit.length === 0 ? (
          <p className="muted">Empty.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm" data-testid="audit-log">
            {[...app.audit].reverse().map((a) => (
              <li key={a.id} className="py-2">
                <span className={a.action === "ACCESS_BLOCKED" || a.action === "CONSENT_REVOKED" ? "chip-bad" : "chip-info"}>{a.action}</span>{" "}
                <time className="text-subtle tabular-nums" dateTime={a.at}>
                  {a.at.slice(11, 16)}
                </time>{" "}
                <strong>{a.actor}</strong>: {a.detail}
              </li>
            ))}
          </ul>
        )}
      </section>
      <button type="button" className="btn" onClick={onNew}>
        {t.newSearch}
      </button>
    </div>
  );
}
