"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { uhi } from "@/lib/client";
import { DICTS } from "@/lib/i18n";
import { addAudit, addLog, patchSeeker, setState, updateBooking, useApp } from "@/lib/store";
import type { SearchRes } from "@/lib/uhi/gateway";

const Ussd = dynamic(() => import("@/components/Ussd"), { ssr: false, loading: () => <p className="muted">Loading…</p> });
const engine = () => import("@/lib/uhi/gateway");
import { DEMO_USER, PINCODES, TESTS, TEST_CODES } from "@/lib/uhi/seed";
import type { Booking, LogEntry, Offer, OrderStatus, Quote, TestCode } from "@/lib/uhi/types";

const nowIso = () => new Date().toISOString();
const STEPS = ["signin", "search", "results", "slot", "pay", "booked", "consent", "record"] as const;
const STEP_LABEL: Record<(typeof STEPS)[number], string> = {
  signin: "Sign in",
  search: "Search",
  results: "Compare",
  slot: "Slot",
  pay: "Pay",
  booked: "Status",
  consent: "Consent",
  record: "Record",
};

type SortKey = "trust" | "price" | "tat" | "distance";

export default function Seeker() {
  const app = useApp();
  const t = DICTS[app.lang];
  const sk = app.seeker;
  const [tab, setTab] = useState<"app" | "phone">("app");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Deep link from the cold-start scenario: /seeker?pincode=991009
  useEffect(() => {
    const pin = new URLSearchParams(window.location.search).get("pincode");
    if (pin && PINCODES.some((p) => p.code === pin)) patchSeeker({ pincode: pin });
  }, []);

  const go = (step: (typeof STEPS)[number]) => {
    setError(null);
    patchSeeker({ step });
    requestAnimationFrame(() => document.getElementById("step-heading")?.focus());
  };

  const booking = app.bookings.find((b) => b.orderId === sk.orderId);
  const stepIdx = STEPS.indexOf(sk.step);

  return (
    <div lang={app.lang} className="space-y-4">
      <div>
        <h1 className="h1">Seeker app</h1>
        <p className="muted">A patient-side app (EUA in UHI terms) that finds and books lab tests from any verified lab on the network.</p>
      </div>

      <div role="tablist" aria-label="Device" className="flex gap-2">
        {(["app", "phone"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={tab === k ? "btn" : "btn-secondary"}
          >
            {k === "app" ? t.appTab : t.phoneTab}
          </button>
        ))}
      </div>

      {tab === "phone" ? (
        <Ussd />
      ) : (
        <>
          <ol aria-label="Booking steps" className="flex flex-wrap gap-1 text-xs">
            {STEPS.map((s, i) => (
              <li
                key={s}
                aria-current={i === stepIdx ? "step" : undefined}
                className={`rounded-full px-2 py-1 font-semibold ${
                  i === stepIdx ? "bg-teal-800 text-white" : i < stepIdx ? "bg-teal-100 text-teal-950" : "bg-slate-200 text-slate-800"
                }`}
              >
                {i + 1}. {STEP_LABEL[s]}
              </li>
            ))}
          </ol>

          {error && (
            <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
              {error}
            </p>
          )}

          <section className="card" aria-labelledby="step-heading">
            {sk.step === "signin" && <SignIn t={t} onDone={() => go("search")} setError={setError} />}

            {sk.step === "search" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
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
                  setBusy(false);
                  go("results");
                }}
                className="space-y-3"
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
                    {t.pincode} <span className="font-normal text-slate-700">(synthetic)</span>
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
                  <div className="mt-1 flex flex-wrap gap-4">
                    {(["home", "walkin"] as const).map((f) => (
                      <label key={f} className="flex min-h-11 items-center gap-2">
                        <input type="radio" name="ful" className="h-5 w-5" checked={sk.fulfillment === f} onChange={() => patchSeeker({ fulfillment: f })} />
                        {f === "home" ? t.home : t.walkin}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button className="btn w-full sm:w-auto" disabled={busy} data-testid="search-btn">
                  {busy ? "…" : t.search}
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
                  setBusy(true);
                  const r = await uhi<{ quote?: Quote; log: LogEntry[]; error?: string }>("select", {
                    transactionId: sk.transactionId,
                    labId: o.labId,
                    test: o.test,
                    now: nowIso(),
                    priceOverrides: app.priceOverrides,
                  });
                  addLog(r.log);
                  setBusy(false);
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
                busy={busy}
                onBack={() => go("results")}
                onNext={async (slot) => {
                  setBusy(true);
                  const r = await uhi<{ log: LogEntry[] }>("init", { quote: sk.quote, slot, fulfillment: sk.fulfillment, now: nowIso() });
                  addLog(r.log);
                  setBusy(false);
                  patchSeeker({ slot });
                  go("pay");
                }}
              />
            )}

            {sk.step === "pay" && sk.quote && (
              <div className="space-y-3">
                <StepHeading>Mock UPI payment</StepHeading>
                <div className="mx-auto max-w-sm rounded-2xl border-2 border-slate-300 bg-slate-50 p-4 text-center">
                  <p className="text-xs font-bold uppercase tracking-wide text-amber-900">Simulated UPI · no money moves</p>
                  <p className="mt-2 text-sm">Paying</p>
                  <p className="text-lg font-bold">{sk.quote.labName}</p>
                  <p className="text-sm text-slate-700">{sk.quote.labId}@sim</p>
                  <p className="my-3 text-4xl font-extrabold tabular-nums">₹{sk.quote.price}</p>
                  <p className="text-sm">
                    {TESTS[sk.quote.test].short} · {sk.slot}
                  </p>
                  <p className="mt-2 text-xs text-slate-700">No UPI PIN is asked for. This is a demo.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary" onClick={() => go("slot")}>
                    {t.back}
                  </button>
                  <button
                    type="button"
                    className="btn grow"
                    disabled={busy}
                    data-testid="pay-btn"
                    onClick={async () => {
                      setBusy(true);
                      const r = await uhi<{ ok: boolean; code?: string; booking?: Booking; log: LogEntry[] }>("confirm", {
                        quote: sk.quote,
                        slot: sk.slot,
                        fulfillment: sk.fulfillment,
                        patient: app.assisted?.patientName ?? app.user?.name ?? DEMO_USER.name,
                        assistedBy: app.assisted?.workerId,
                        now: nowIso(),
                      });
                      addLog(r.log);
                      setBusy(false);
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
                    {busy ? "…" : `${t.pay} ₹${sk.quote.price}`}
                  </button>
                </div>
              </div>
            )}

            {sk.step === "booked" && booking && <BookedStep t={t} booking={booking} onConsent={() => go("consent")} />}

            {sk.step === "consent" && booking && (
              <ConsentStep
                t={t}
                booking={booking}
                assisted={app.assisted}
                onAllow={async (days) => {
                  const g = (await engine()).grantConsent({ booking, durationDays: days, now: nowIso(), assistedBy: app.assisted?.workerId });
                  setState((s) => ({ ...s, consents: [...s.consents, g.consent], records: [...s.records, g.record] }));
                  addAudit(g.audit);
                  addLog(g.log);
                  go("record");
                }}
                onDeny={async () => {
                  addAudit([(await engine()).denyConsent({ booking, now: nowIso() })]);
                  go("record");
                }}
              />
            )}

            {sk.step === "record" && <RecordStep t={t} onNew={() => go("search")} />}

            {(sk.step === "booked" || sk.step === "consent") && !booking && (
              <div>
                <p>No active booking found.</p>
                <button className="btn mt-2" type="button" onClick={() => go("search")}>
                  {t.newSearch}
                </button>
              </div>
            )}
          </section>

          {sk.step !== "signin" && sk.step !== "record" && (
            <p className="text-sm">
              <button type="button" className="link" onClick={() => go("record")}>
                {t.record}
              </button>{" "}
              · <Link className="link" href="/gateway">See every message on the gateway</Link>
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
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\S+@\S+$/.test(abha)) return setError("Enter an ABHA address like demo.user@sim.");
        if (!/^\d{6}$/.test(otp)) return setError("The simulated code has 6 digits.");
        if (assisted && !verbal) return setError("Assisted booking needs the patient's verbal consent first.");
        const at = nowIso();
        setState((s) => ({
          ...s,
          user: { abha, name: DEMO_USER.name },
          assisted: assisted ? { workerId, patientName: patient } : null,
        }));
        addAudit([
          { id: `aud-${Date.now()}`, at, actor: assisted ? `Frontline worker ${workerId}` : "Patient", action: "SIGN_IN", detail: `Signed in with ABHA address ${abha} (simulated).` },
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
        <input id="abha" className="field" value={abha} onChange={(e) => setAbha(e.target.value)} autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="otp">
          {t.otp}
        </label>
        <input id="otp" className="field" inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} aria-describedby="otp-hint" autoComplete="off" />
        <p id="otp-hint" className="mt-1 text-xs text-slate-700">
          {t.otpHint} (123456)
        </p>
      </div>
      <label className="flex min-h-11 items-start gap-2">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={assisted} onChange={(e) => setAssisted(e.target.checked)} data-testid="assisted-toggle" />
        <span>{t.assisted}</span>
      </label>
      {assisted && (
        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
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
          <label className="flex min-h-11 items-start gap-2">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={verbal} onChange={(e) => setVerbal(e.target.checked)} />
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
  busy: boolean;
  onChoose: (o: Offer) => void;
  onBack: () => void;
}) {
  const [sort, setSort] = useState<SortKey>("trust");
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
      <div className="space-y-3" data-testid="cold-start">
        <StepHeading>No verified lab serves this pincode yet</StepHeading>
        <p>
          Nobody on the network covers this area today. Instead of an empty page, the app offers an assisted route (our proposal): a frontline worker
          books for the patient and the nearest lab with home collection sends a sample run. The district dashboard counts this as a coverage gap.
        </p>
        {coldStart && coldStart.length > 0 && (
          <ul className="space-y-2">
            {coldStart.map((o) => (
              <li key={o.labId} className="rounded-lg border border-slate-300 p-3">
                <p className="font-semibold">{o.labName}</p>
                <p className="text-sm">
                  {o.distanceKm} km away (outside the usual range) · ₹{o.price} · report in {o.tatHours} h
                </p>
                <button type="button" className="btn mt-2" disabled={busy} onClick={() => onChoose(o)}>
                  Request a home sample run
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
    <div className="space-y-3">
      <StepHeading>{t.results}</StepHeading>
      {filteredCount > 0 && (
        <p className="rounded-lg bg-slate-100 p-2 text-sm">
          {filteredCount} lab(s) in this district were left out by the registry check.{" "}
          <Link className="link" href="/gateway">
            Why?
          </Link>
        </p>
      )}
      <div className="flex items-center gap-2">
        <label htmlFor="sort" className="label">
          {t.sortBy}
        </label>
        <select id="sort" className="field !mt-0 w-auto" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="trust">{t.trust}</option>
          <option value="price">{t.price}</option>
          <option value="tat">{t.tat}</option>
          <option value="distance">{t.distance}</option>
        </select>
      </div>
      <ul className="space-y-2" data-testid="offers">
        {sorted.map((o) => (
          <li key={o.labId} className="rounded-lg border border-slate-300 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold">{o.labName}</p>
              <span className="chip-info">{o.kind === "small" ? "Small lab" : o.kind === "chain" ? "Chain" : "Government"}</span>
              {o.nabl ? <span className="chip-ok">NABL accredited</span> : <span className="chip-warn">Not NABL</span>}
              <span className="chip-ok">Registry verified</span>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-slate-700">{t.price}</dt>
                <dd className="text-lg font-bold">₹{o.price}</dd>
              </div>
              <div>
                <dt className="text-slate-700">{t.tat}</dt>
                <dd className="font-semibold">
                  {o.tatHours} {t.hours}
                </dd>
              </div>
              <div>
                <dt className="text-slate-700">{t.distance}</dt>
                <dd className="font-semibold">
                  {o.distanceKm} {t.km}
                </dd>
              </div>
              <div>
                <dt className="text-slate-700">
                  {t.trust}{" "}
                  <Link href="/admin#trust" className="link text-xs">
                    how?
                  </Link>
                </dt>
                <dd className="font-semibold">
                  {o.trust}/100 {o.provisional && <span className="chip-warn">provisional</span>}
                </dd>
              </div>
            </dl>
            <button type="button" className="btn mt-2 w-full sm:w-auto" disabled={busy} onClick={() => onChoose(o)} data-testid={`choose-${o.labId}`}>
              {t.choose}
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
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onNext(slot);
      }}
    >
      <StepHeading>{t.slotTitle}</StepHeading>
      <div className="rounded-lg bg-teal-50 p-3 text-sm">
        <p className="font-semibold">
          {quote.labName} · {TESTS[quote.test].short} · ₹{quote.price}
        </p>
        <p>
          {t.quoteHeld} (until {until}). The quote&apos;s <code>ttl</code> is {quote.ttl}; after that the lab must quote again.
        </p>
      </div>
      <fieldset>
        <legend className="label">{fulfillment === "home" ? "Home collection window" : "Walk-in time"}</legend>
        <div className="mt-1 space-y-1">
          {slots.map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="slot" className="h-5 w-5" checked={slot === s} onChange={() => setSlot(s)} />
              {s}
            </label>
          ))}
        </div>
      </fieldset>
      {fulfillment === "home" && <p className="text-sm text-slate-700">Address: synthetic address on file for the demo patient.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" onClick={onBack}>
          {t.back}
        </button>
        <button className="btn grow" disabled={busy} data-testid="to-pay-btn">
          {t.toPay}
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

function BookedStep({ t, booking, onConsent }: { t: T; booking: Booking; onConsent: () => void }) {
  const [busy, setBusy] = useState(false);
  const idx = FLOW.indexOf(booking.status);
  const next = idx >= 0 && idx < FLOW.length - 1 ? FLOW[idx + 1] : null;
  return (
    <div className="space-y-3">
      <StepHeading>{t.booked}</StepHeading>
      <p className="text-sm">
        Order <strong>{booking.orderId}</strong> · {booking.labName} · {TESTS[booking.test].short} · ₹{booking.price} · {booking.slot}
        {booking.assistedBy && <> · booked by {booking.assistedBy}</>}
      </p>
      {booking.status === "DECLINED" ? (
        <p className="rounded bg-red-50 p-2 text-red-900">The lab declined this booking. In a real network the payment would be refunded.</p>
      ) : (
        <ol className="space-y-1" aria-label="Order status">
          {FLOW.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span aria-hidden="true" className={`h-3 w-3 rounded-full ${i <= idx ? "bg-teal-700" : "bg-slate-300"}`} />
              <span className={i <= idx ? "font-semibold" : "text-slate-700"}>{FLOW_LABEL[s]}</span>
              {i === idx && <span className="sr-only">(current)</span>}
            </li>
          ))}
        </ol>
      )}
      {next && (
        <div className="rounded-lg bg-slate-100 p-3 text-sm">
          <p>
            In real life the lab does this. Do it from the{" "}
            <Link className="link" href="/provider/small-lab">
              small-lab console
            </Link>{" "}
            {booking.labId !== "lab-sai" && "(it shows Sai Pathology Clinic's bookings) "}or simulate it here:
          </p>
          <button
            type="button"
            className="btn mt-2"
            disabled={busy}
            data-testid="advance-status"
            onClick={async () => {
              setBusy(true);
              const log = await uhi<LogEntry[]>("status", { booking, next, now: nowIso(), askedBySeeker: true });
              addLog(log);
              updateBooking(booking.orderId, { status: next });
              setBusy(false);
            }}
          >
            Simulate: {FLOW_LABEL[next].toLowerCase()}
          </button>
        </div>
      )}
      {booking.status === "REPORT_READY" && (
        <button type="button" className="btn" onClick={onConsent} data-testid="review-consent">
          {t.consentTitle}
        </button>
      )}
    </div>
  );
}

function ConsentStep({
  t,
  booking,
  assisted,
  onAllow,
  onDeny,
}: {
  t: T;
  booking: Booking;
  assisted: { workerId: string; patientName: string } | null;
  onAllow: (days: number) => void | Promise<void>;
  onDeny: () => void | Promise<void>;
}) {
  const [days, setDays] = useState(30);
  return (
    <div className="space-y-3" data-testid="consent-screen">
      <StepHeading>{t.consentTitle}</StepHeading>
      {assisted && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm">
          Read this aloud to {assisted.patientName}. Their answer is recorded with worker ID {assisted.workerId}.
        </p>
      )}
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="font-semibold">Who is asking</dt>
          <dd>{booking.labName}</dd>
        </div>
        <div>
          <dt className="font-semibold">What data</dt>
          <dd>
            Your {TESTS[booking.test].name} report from order {booking.orderId}. Nothing else.
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Purpose</dt>
          <dd>Store the report in your health record so you, and doctors you choose, can see it later.</dd>
        </div>
        <div>
          <dt className="font-semibold">
            <label htmlFor="dur">How long</label>
          </dt>
          <dd>
            <select id="dur" className="field" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={30}>30 days</option>
              <option value={180}>6 months</option>
              <option value={365}>1 year</option>
            </select>
          </dd>
        </div>
        <div>
          <dt className="font-semibold">Your choice</dt>
          <dd>
            Saying no does not cancel your test; the lab still gives you the report directly. You can revoke this consent at any time from your health
            record, and every use of it is written to an audit log you can see.
          </dd>
        </div>
      </dl>
      <p className="text-xs text-slate-700">
        Modelled on consent principles in India&apos;s Digital Personal Data Protection Act, 2023 (specific purpose, clear notice, easy withdrawal). The
        screen wording is ours, not legal text.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" onClick={onDeny}>
          {t.deny}
        </button>
        <button type="button" className="btn grow" onClick={() => onAllow(days)} data-testid="allow-consent">
          {t.allow}
        </button>
      </div>
    </div>
  );
}

function RecordStep({ t, onNew }: { t: T; onNew: () => void }) {
  const app = useApp();
  return (
    <div className="space-y-4" data-testid="health-record">
      <StepHeading>{t.record}</StepHeading>
      {app.records.length === 0 ? (
        <p className="muted">No reports yet.</p>
      ) : (
        <ul className="space-y-2">
          {app.records.map((r) => (
            <li key={r.id} className="rounded-lg border border-teal-300 bg-teal-50 p-3">
              <p className="font-bold">
                {TESTS[r.test].name} · {r.labName}
              </p>
              <p className="text-xs font-bold uppercase text-amber-900">Synthetic result, not a real report</p>
              <table className="mt-1 w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="font-semibold">Test</th>
                    <th className="font-semibold">Value</th>
                    <th className="font-semibold">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {r.values.map((v) => (
                    <tr key={v.name}>
                      <td>{v.name}</td>
                      <td className="font-semibold">{v.value}</td>
                      <td>{v.range}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </li>
          ))}
        </ul>
      )}

      <div>
        <h3 className="font-bold">Consents</h3>
        {app.consents.length === 0 ? (
          <p className="muted">None given.</p>
        ) : (
          <ul className="mt-1 space-y-2">
            {app.consents.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-300 p-2 text-sm">
                <span className={c.status === "active" ? "chip-ok" : "chip-bad"}>{c.status}</span>
                <span>
                  {c.requesterName}: {c.purpose}. Until {c.expiresAt.slice(0, 10)}.
                </span>
                {c.status === "active" && (
                  <button
                    type="button"
                    className="btn-danger ml-auto"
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
        <button
          type="button"
          className="btn-secondary mt-2"
          onClick={async () => {
            const r = (await engine()).requestAccess({ requesterId: "lab-carelink", requesterName: "CareLink Diagnostics", dataType: "DiagnosticReport", consents: app.consents, now: nowIso() });
            addAudit([r.audit]);
            addLog([r.log]);
          }}
        >
          Test it: another lab asks for this report
        </button>
      </div>

      <div>
        <h3 className="font-bold">{t.audit}</h3>
        {app.audit.length === 0 ? (
          <p className="muted">Empty.</p>
        ) : (
          <ul className="mt-1 divide-y divide-slate-200 text-sm" data-testid="audit-log">
            {[...app.audit].reverse().map((a) => (
              <li key={a.id} className="py-1.5">
                <span className={a.action === "ACCESS_BLOCKED" || a.action === "CONSENT_REVOKED" ? "chip-bad" : "chip-info"}>{a.action}</span>{" "}
                <time className="tabular-nums text-slate-700" dateTime={a.at}>
                  {a.at.slice(11, 16)}
                </time>{" "}
                <strong>{a.actor}</strong>: {a.detail}
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="button" className="btn" onClick={onNew}>
        {t.newSearch}
      </button>
    </div>
  );
}
