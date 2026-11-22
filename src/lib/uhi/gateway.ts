// UHI gateway + provider simulator. Pure functions: same input, same output.
// Routing follows the UHI core spec: `search` goes through the gateway, which
// broadcasts it to registered providers; select/init/confirm/status go directly
// from the seeker app (EUA) to the chosen provider app (HSPA).
//
// Every id (log/audit ids, message_id, transaction_id, order and quote ids) comes
// from a PRNG seeded with the request (see rng.ts), so a run can be replayed exactly.
import { computeFlags } from "./flags";
import { canTransition, checkQuote, TRANSITIONS } from "./machine";
import { checkRegistry } from "./registry";
import { idSource, type IdSource } from "./rng";
import { isDispatchAction, parseBody, UhiUnknownActionError, UhiValidationError, type DispatchAction, type ParsedBody } from "./schemas";
import { DISTRICTS, DOCTOR, LABS, TESTS, labById, pincodeInfo } from "./seed";
import { trustScore } from "./trust";
import type {
  Action,
  AuditEntry,
  Booking,
  Consent,
  Context,
  Envelope,
  FulfillmentType,
  HealthRecord,
  Lab,
  LogEntry,
  LogStatus,
  Offer,
  OrderStatus,
  PaymentMode,
  PriceOverrides,
  Quote,
  ScenarioId,
  ScenarioResult,
  TestCode,
} from "./types";

export const SEEKER = "Seeker app (EUA)";
export const GATEWAY = "UHI Gateway";
export const REGISTRY = "Facility Registry (mock HFR)";
export const CONSENT_MGR = "Consent manager (mock)";
export const PHR = "Patient health record";
export const QUOTE_TTL_MIN = 15;
export const DOMAIN = "nic2004:85110"; // domain code used in the spec's examples

/** One engine call: a clock that ticks forward per log line and an id stream seeded from the request. */
class Run {
  private t: number;
  private ids: IdSource;
  constructor(now: Date | string, ...seed: (string | number | boolean | undefined | null)[]) {
    this.t = new Date(now).getTime();
    this.ids = idSource(...seed);
  }
  tick(ms = 180) {
    this.t += ms;
    return new Date(this.t).toISOString();
  }
  rid(prefix: string) {
    return this.ids.rid(prefix);
  }
  uuid() {
    return this.ids.uuid();
  }
  context(action: Action, txn: string, ts: string, lab?: Lab): Context {
    return {
      domain: DOMAIN,
      country: "IND",
      city: "std:999",
      action,
      core_version: "0.0.1",
      consumer_id: "seeker.uhi-lab-connect.sim",
      consumer_uri: "https://seeker.uhi-lab-connect.sim/uhi",
      ...(lab ? { provider_id: `${lab.id}.hspa.sim`, provider_uri: `https://${lab.id}.hspa.sim/uhi` } : {}),
      transaction_id: txn,
      message_id: this.uuid(),
      timestamp: ts,
      ttl: "PT30S",
    };
  }
  entry(at: string, from: string, to: string, action: string, plain: string, status: LogStatus, payload?: unknown, tag?: string): LogEntry {
    return { id: this.rid("log"), at, from, to, action, plain, status, payload, tag };
  }
  audit(at: string, actor: string, action: AuditEntry["action"], detail: string): AuditEntry {
    return { id: this.rid("aud"), at, actor, action, detail };
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10;

export const priceOf = (lab: Lab, test: TestCode, overrides?: PriceOverrides) =>
  overrides?.[lab.id]?.[test] ?? lab.tests[test]?.price ?? 0;

const fulfilLabel = (f: FulfillmentType) => (f === "home" ? "home sample collection" : "walk-in");
const priceLabel = (lab: Lab, price: number) =>
  price === 0 && lab.freeUnderPublicScheme ? "free (public facility, ₹0)" : `₹${price}`;
const payLabel = (mode: PaymentMode) => (mode === "upi" ? "UPI (simulated)" : "pay at sample collection (simulated)");

function toOffer(lab: Lab, test: TestCode, f: FulfillmentType, km: number, overrides?: PriceOverrides): Offer {
  const t = trustScore(lab);
  return {
    labId: lab.id,
    labName: lab.name,
    kind: lab.kind,
    nabl: lab.nabl,
    hfrId: lab.hfr.id ?? "",
    test,
    price: priceOf(lab, test, overrides),
    tatHours: lab.tests[test]!.tatHours,
    distanceKm: km,
    trust: t.score,
    provisional: t.provisional,
    fulfillment: f,
  };
}

// ---------------- search / on_search ----------------

export interface SearchReq {
  test: TestCode;
  pincode: string;
  fulfillment: FulfillmentType;
  now: string;
  transactionId?: string;
  priceOverrides?: PriceOverrides;
  tag?: string;
}

export interface SearchRes {
  transactionId: string;
  offers: Offer[];
  filtered: { labId: string; labName: string; reason: string }[];
  coldStart: { nearest: Offer[] } | null;
  log: LogEntry[];
  error?: string;
}

export function search(req: SearchReq): SearchRes {
  const run = new Run(req.now, "search", req.now, req.test, req.pincode, req.fulfillment, req.transactionId, req.tag);
  const txn = req.transactionId ?? run.uuid();
  const log: LogEntry[] = [];
  const pin = pincodeInfo(req.pincode);
  const short = TESTS[req.test]?.short ?? req.test;

  if (!pin) {
    log.push(
      run.entry(run.tick(), GATEWAY, SEEKER, "NACK", `Pincode ${req.pincode} is not in the simulated districts.`, "error", undefined, req.tag),
    );
    return { transactionId: txn, offers: [], filtered: [], coldStart: null, log, error: "UNKNOWN_PINCODE" };
  }
  const district = DISTRICTS[pin.districtId];

  const searchMsg: Envelope = {
    context: run.context("search", txn, run.tick(0)),
    message: {
      intent: {
        category: { descriptor: { name: "Diagnostics" } },
        item: { descriptor: { name: short } },
        fulfillment: {
          type: req.fulfillment === "home" ? "Home sample collection" : "Walk-in",
          end: { location: { address: { area_code: req.pincode } } },
        },
      },
    },
  };
  log.push(
    run.entry(
      searchMsg.context.timestamp,
      SEEKER,
      GATEWAY,
      "search",
      `Seeker app asked the gateway: "Who offers ${short} (${fulfilLabel(req.fulfillment)}) near ${req.pincode}?"`,
      "ok",
      searchMsg,
      req.tag,
    ),
  );
  log.push(
    run.entry(run.tick(), GATEWAY, SEEKER, "ACK", "Gateway acknowledged (ACK). Answers will come back as on_search callbacks.", "info", { message: { ack: { status: "ACK" } } }, req.tag),
  );

  const districtLabs = LABS.filter((l) => l.districtId === district.id);
  log.push(
    run.entry(run.tick(), GATEWAY, REGISTRY, "registry lookup", `Gateway checked all ${districtLabs.length} labs in ${district.name} against the facility registry before forwarding.`, "info", undefined, req.tag),
  );

  const filtered: SearchRes["filtered"] = [];
  const verified: Lab[] = [];
  for (const lab of districtLabs) {
    const r = checkRegistry(lab, new Date(req.now));
    if (r.ok) verified.push(lab);
    else {
      filtered.push({ labId: lab.id, labName: lab.name, reason: r.reason });
      log.push(run.entry(run.tick(), REGISTRY, GATEWAY, "blocked", `${lab.name} left out: ${r.reason}. It never receives the request.`, "blocked", { labId: lab.id, registry: lab.hfr }, req.tag));
    }
  }
  log.push(
    run.entry(run.tick(), GATEWAY, `${verified.length} verified labs`, "search (broadcast)", `Gateway forwarded the search to ${verified.length} verified labs: ${verified.map((l) => l.name).join(", ")}.`, "ok", { ...searchMsg, context: { ...searchMsg.context, message_id: run.uuid() } }, req.tag),
  );

  const offers: Offer[] = [];
  let silent = 0;
  for (const lab of verified) {
    const km = dist(pin, lab);
    const serves =
      !!lab.tests[req.test] && km <= district.radiusKm && (req.fulfillment === "walkin" || lab.homeCollection);
    if (!serves) {
      silent++;
      continue;
    }
    const offer = toOffer(lab, req.test, req.fulfillment, km, req.priceOverrides);
    offers.push(offer);
    const onSearch: Envelope = {
      context: run.context("on_search", txn, run.tick(), lab),
      message: {
        catalog: {
          descriptor: { name: lab.name },
          providers: [
            {
              id: lab.id,
              descriptor: { name: lab.name },
              tags: { hfr_id: lab.hfr.id, nabl: lab.nabl, ...(lab.freeUnderPublicScheme ? { free_under_public_scheme: true } : {}) },
              items: [
                {
                  id: `${lab.id}-${req.test}`,
                  descriptor: { name: short },
                  price: { currency: "INR", value: String(offer.price) },
                  tags: { turnaround_hours: offer.tatHours },
                },
              ],
            },
          ],
        },
      },
    };
    log.push(
      run.entry(onSearch.context.timestamp, lab.name, SEEKER, "on_search", `${lab.name} replied via the gateway (on_search): ${short} ${priceLabel(lab, offer.price)}, report in ${offer.tatHours} h, ${km} km away.`, "ok", onSearch, req.tag),
    );
  }
  if (silent > 0) {
    log.push(run.entry(run.tick(), GATEWAY, SEEKER, "info", `${silent} verified lab(s) had no matching offer (test not offered, too far, or no home collection).`, "info", undefined, req.tag));
  }

  let coldStart: SearchRes["coldStart"] = null;
  if (offers.length === 0) {
    const nearest = verified
      .filter((l) => !!l.tests[req.test] && (req.fulfillment === "walkin" || l.homeCollection))
      .map((l) => toOffer(l, req.test, req.fulfillment, dist(pin, l), req.priceOverrides))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 2);
    coldStart = { nearest };
    log.push(
      run.entry(run.tick(), GATEWAY, SEEKER, "info", `No verified lab serves ${req.pincode} within ${district.radiusKm} km. The seeker app offers assisted booking instead of an empty page.`, "blocked", undefined, req.tag),
    );
  }

  offers.sort((a, b) => b.trust - a.trust || a.price - b.price);
  return { transactionId: txn, offers, filtered, coldStart, log };
}

// ---------------- select / on_select ----------------

export interface SelectReq {
  transactionId: string;
  labId: string;
  test: TestCode;
  now: string;
  priceOverrides?: PriceOverrides;
  tag?: string;
}

export function select(req: SelectReq): { quote?: Quote; log: LogEntry[]; error?: string } {
  const run = new Run(req.now, "select", req.now, req.transactionId, req.labId, req.test, req.tag);
  const lab = labById(req.labId);
  const log: LogEntry[] = [];
  if (!lab || !lab.tests[req.test]) return { log, error: "UNKNOWN_ITEM" };
  const reg = checkRegistry(lab, new Date(req.now));
  if (!reg.ok) {
    log.push(run.entry(run.tick(), REGISTRY, SEEKER, "blocked", `${lab.name} cannot take bookings: ${reg.reason}.`, "blocked", undefined, req.tag));
    return { log, error: "PROVIDER_NOT_VERIFIED" };
  }
  const short = TESTS[req.test].short;
  const sel: Envelope = {
    context: run.context("select", req.transactionId, run.tick(0), lab),
    message: { order: { provider: { id: lab.id }, items: [{ id: `${lab.id}-${req.test}` }] } },
  };
  log.push(run.entry(sel.context.timestamp, SEEKER, lab.name, "select", `Seeker app sent select straight to ${lab.name} (not through the gateway) for ${short}.`, "ok", sel, req.tag));

  const issued = run.tick();
  const price = priceOf(lab, req.test, req.priceOverrides);
  const quote: Quote = {
    quoteId: run.rid("QT"),
    transactionId: req.transactionId,
    labId: lab.id,
    labName: lab.name,
    test: req.test,
    price,
    currency: "INR",
    issuedAt: issued,
    ttl: `PT${QUOTE_TTL_MIN}M`,
    validUntil: new Date(new Date(issued).getTime() + QUOTE_TTL_MIN * 60_000).toISOString(),
  };
  const onSel: Envelope = {
    context: run.context("on_select", req.transactionId, issued, lab),
    message: {
      order: {
        provider: { id: lab.id },
        items: [{ id: `${lab.id}-${req.test}` }],
        quote: { id: quote.quoteId, price: { currency: "INR", value: String(price) }, breakup: [{ title: short, price: { currency: "INR", value: String(price) } }], ttl: quote.ttl },
      },
    },
  };
  log.push(run.entry(issued, lab.name, SEEKER, "on_select", `${lab.name} sent a quote (on_select): ${priceLabel(lab, price)}, held for ${QUOTE_TTL_MIN} minutes (ttl ${quote.ttl}).`, "ok", onSel, req.tag));
  return { quote, log };
}

// ---------------- init / on_init ----------------

export interface InitReq {
  quote: Quote;
  slot: string;
  fulfillment: FulfillmentType;
  /** Defaults to "collection" (pay at sample collection). */
  paymentMode?: PaymentMode;
  now: string;
  tag?: string;
}

export function init(req: InitReq): { payment: { uri: string; amount: number; mode: PaymentMode }; log: LogEntry[] } {
  const run = new Run(req.now, "init", req.now, req.quote.quoteId, req.quote.transactionId, req.slot, req.fulfillment, req.paymentMode, req.tag);
  const lab = labById(req.quote.labId)!;
  const mode: PaymentMode = req.paymentMode ?? "collection";
  const log: LogEntry[] = [];
  const msg: Envelope = {
    context: run.context("init", req.quote.transactionId, run.tick(0), lab),
    message: {
      order: {
        provider: { id: lab.id },
        items: [{ id: `${lab.id}-${req.quote.test}` }],
        fulfillment: { type: req.fulfillment === "home" ? "Home sample collection" : "Walk-in", start: { time: { label: req.slot } } },
        billing: { name: "Demo Patient (synthetic)" },
      },
    },
  };
  log.push(run.entry(msg.context.timestamp, SEEKER, lab.name, "init", `Seeker app sent init: slot "${req.slot}", ${fulfilLabel(req.fulfillment)}.`, "ok", msg, req.tag));
  const payment = { uri: `payto://upi/${lab.id}@sim`, amount: req.quote.price, mode };
  const onInit: Envelope = {
    context: run.context("on_init", req.quote.transactionId, run.tick(), lab),
    message: {
      order: {
        payment: {
          uri: payment.uri,
          tl_method: "payto",
          type: mode === "upi" ? "ON-ORDER" : "ON-FULFILLMENT",
          params: { amount: String(payment.amount), currency: "INR", transaction_id: req.quote.transactionId },
        },
        quote: { price: { currency: "INR", value: String(req.quote.price) }, ttl: req.quote.ttl },
      },
    },
  };
  const terms = payment.amount === 0 ? "nothing to pay (free at this public facility)" : `₹${payment.amount}, ${payLabel(mode)}`;
  log.push(run.entry(onInit.context.timestamp, lab.name, SEEKER, "on_init", `${lab.name} held the slot and sent payment terms (on_init): ${terms}.`, "ok", onInit, req.tag));
  return { payment, log };
}

// ---------------- confirm / on_confirm ----------------

export interface ConfirmReq {
  quote: Quote;
  slot: string;
  fulfillment: FulfillmentType;
  patient: string;
  assistedBy?: string;
  now: string;
  /** Amount the lab tries to bill. Defaults to the quoted price. */
  billedAmount?: number;
  /** Quote ids already confirmed in this session. A quote can be used once. */
  usedQuoteIds?: string[];
  /** Defaults to "collection" (pay at sample collection). */
  paymentMode?: PaymentMode;
  tag?: string;
}

export type ConfirmCode = "QUOTE_EXPIRED" | "PRICE_MISMATCH" | "PROVIDER_NOT_VERIFIED" | "QUOTE_ALREADY_USED";

export function confirm(req: ConfirmReq): { ok: boolean; code?: ConfirmCode; booking?: Booking; log: LogEntry[] } {
  const run = new Run(req.now, "confirm", req.now, req.quote.quoteId, req.quote.transactionId, req.patient, req.slot, req.billedAmount, req.paymentMode, req.tag);
  const lab = labById(req.quote.labId)!;
  const log: LogEntry[] = [];
  const billed = req.billedAmount ?? req.quote.price;
  const mode: PaymentMode = req.paymentMode ?? "collection";
  const msg: Envelope = {
    context: run.context("confirm", req.quote.transactionId, run.tick(0), lab),
    message: {
      order: {
        provider: { id: lab.id },
        quote: { id: req.quote.quoteId, price: { currency: "INR", value: String(req.quote.price) }, ttl: req.quote.ttl },
        payment: {
          type: mode === "upi" ? "ON-ORDER" : "ON-FULFILLMENT",
          status: mode === "upi" ? "PAID" : "NOT-PAID",
          params: { amount: String(billed), currency: "INR", transaction_id: req.quote.transactionId },
        },
      },
    },
  };
  log.push(run.entry(msg.context.timestamp, SEEKER, lab.name, "confirm", `Seeker app sent confirm with the accepted quote (${priceLabel(lab, req.quote.price)}). Payment: ${payLabel(mode)}.`, "ok", msg, req.tag));

  const now = new Date(req.now);
  const nack = (to: string, code: ConfirmCode, plain: string) => {
    // The seeker app (EUA) enforces these checks before paying: confirm goes directly to the lab, not via the gateway.
    void to;
    log.push(run.entry(run.tick(), SEEKER, lab.name, "NACK", plain, "blocked", { error: { type: "DOMAIN-ERROR", code }, labId: lab.id, quoteId: req.quote.quoteId }, req.tag));
    return { ok: false, code, log };
  };
  const quoteState = checkQuote(req.quote, now, req.usedQuoteIds);
  if (quoteState === "QUOTE_ALREADY_USED") {
    return nack(SEEKER, "QUOTE_ALREADY_USED", `Rejected: quote ${req.quote.quoteId} was already used for a booking. One quote, one booking, so the same payment cannot be taken twice.`);
  }
  if (quoteState === "QUOTE_EXPIRED") {
    return nack(SEEKER, "QUOTE_EXPIRED", `Rejected: the quote expired at ${req.quote.validUntil.slice(11, 16)} UTC (ttl ${req.quote.ttl}). A fresh quote is needed, so no one pays a price they did not see.`);
  }
  if (billed !== req.quote.price) {
    return nack(lab.name, "PRICE_MISMATCH", `Rejected: ${lab.name} tried to bill ₹${billed} against an accepted quote of ₹${req.quote.price}.`);
  }
  const reg = checkRegistry(lab, now);
  if (!reg.ok) {
    log.push(run.entry(run.tick(), REGISTRY, SEEKER, "blocked", `Rejected: ${reg.reason}.`, "blocked", { labId: lab.id }, req.tag));
    return { ok: false, code: "PROVIDER_NOT_VERIFIED", log };
  }
  const booking: Booking = {
    orderId: run.rid("SIM-ORD"),
    transactionId: req.quote.transactionId,
    labId: lab.id,
    labName: lab.name,
    test: req.quote.test,
    price: req.quote.price,
    fulfillment: req.fulfillment,
    slot: req.slot,
    patient: req.patient,
    assistedBy: req.assistedBy,
    paymentMode: mode,
    status: "CONFIRMED",
    createdAt: req.now,
  };
  const onConfirm: Envelope = {
    context: run.context("on_confirm", req.quote.transactionId, run.tick(), lab),
    message: { order: { id: booking.orderId, state: "CONFIRMED", provider: { id: lab.id } } },
  };
  log.push(run.entry(onConfirm.context.timestamp, lab.name, SEEKER, "on_confirm", `${lab.name} confirmed order ${booking.orderId} (on_confirm). Payment: ${payLabel(mode)}.`, "ok", onConfirm, req.tag));
  return { ok: true, booking, log };
}

// ---------------- status / on_status ----------------

const STATUS_TEXT: Record<OrderStatus, string> = {
  CONFIRMED: "has the booking",
  ACCEPTED: "accepted the booking",
  DECLINED: "declined the booking; any payment is refunded (simulated)",
  SAMPLE_COLLECTED: "collected the sample",
  REPORT_READY: "says the report is ready. The lab links it to the patient's ABHA-linked health record",
};

export interface StatusReq {
  booking: Booking;
  next: OrderStatus;
  now: string;
  askedBySeeker?: boolean;
  tag?: string;
}

/**
 * Moves an order to `next`. An illegal transition (see machine.ts) returns a single
 * "blocked" entry whose payload carries `{ error: { code: "ILLEGAL_TRANSITION" } }`.
 */
export function status(req: StatusReq): LogEntry[] {
  const run = new Run(req.now, "status", req.now, req.booking.orderId, req.booking.status, req.next, req.askedBySeeker, req.tag);
  const lab = labById(req.booking.labId)!;
  const from = req.booking.status;
  if (!canTransition(from, req.next)) {
    const allowed = TRANSITIONS[from];
    const why = allowed.length
      ? `Allowed next: ${allowed.join(" or ")}.`
      : `${from} is a final state, so no further updates are accepted.`;
    return [
      run.entry(
        run.tick(0),
        GATEWAY,
        lab.name,
        "blocked",
        `Rejected: order ${req.booking.orderId} cannot move from ${from} to ${req.next}. ${why}`,
        "blocked",
        { error: { type: "DOMAIN-ERROR", code: "ILLEGAL_TRANSITION" }, orderId: req.booking.orderId, from, to: req.next },
        req.tag,
      ),
    ];
  }
  const log: LogEntry[] = [];
  if (req.askedBySeeker) {
    const s: Envelope = { context: run.context("status", req.booking.transactionId, run.tick(0), lab), message: { order_id: req.booking.orderId } };
    log.push(run.entry(s.context.timestamp, SEEKER, lab.name, "status", `Seeker app asked ${lab.name} for the status of ${req.booking.orderId}.`, "ok", s, req.tag));
  }
  const on: Envelope = {
    context: run.context("on_status", req.booking.transactionId, run.tick(), lab),
    message: { order: { id: req.booking.orderId, state: req.next } },
  };
  log.push(run.entry(on.context.timestamp, lab.name, SEEKER, "on_status", `${lab.name} ${STATUS_TEXT[req.next]} (on_status: ${req.next}).`, "ok", on, req.tag));
  return log;
}

// ---------------- report linking, consent and data access ----------------
//
// ABDM roles: the lab is the health information provider (HIP) for its own report;
// a doctor or anyone else who wants to see it is a health information user (HIU).
// Linking needs no consent prompt. Viewing by an HIU needs the patient's consent.

const REPORT_VALUES: Record<TestCode, HealthRecord["values"]> = {
  CBC: [
    { name: "Haemoglobin", value: "12.8 g/dL", range: "12.0–15.5" },
    { name: "WBC", value: "7,200 /µL", range: "4,000–11,000" },
    { name: "Platelets", value: "2.6 lakh /µL", range: "1.5–4.5 lakh" },
  ],
  HBA1C: [{ name: "HbA1c", value: "6.1 %", range: "below 5.7 normal; 5.7–6.4 prediabetes" }],
  THYROID: [
    { name: "TSH", value: "3.1 µIU/mL", range: "0.4–4.0" },
    { name: "Free T4", value: "1.2 ng/dL", range: "0.8–1.8" },
  ],
  LIPID: [
    { name: "Total cholesterol", value: "182 mg/dL", range: "below 200" },
    { name: "LDL", value: "108 mg/dL", range: "below 130" },
  ],
  FBS: [{ name: "Fasting glucose", value: "96 mg/dL", range: "70–99" }],
};

/**
 * The lab (HIP) links the report to the patient's ABHA-linked record.
 * ASSUMPTION: as in ABDM's HIP-initiated linking, a lab linking a report it produced
 * for the patient's own booking needs no consent prompt; consent is asked only when
 * someone else (an HIU) requests the record. The patient is notified via the audit log.
 */
export function linkReport(req: { booking: Booking; now: string; tag?: string }): { record: HealthRecord; audit: AuditEntry[]; log: LogEntry[] } {
  const run = new Run(req.now, "link", req.now, req.booking.orderId, req.tag);
  const lab = labById(req.booking.labId);
  const labName = lab?.name ?? req.booking.labName;
  const short = TESTS[req.booking.test].short;
  const at = run.tick(0);
  const record: HealthRecord = {
    id: run.rid("REC"),
    orderId: req.booking.orderId,
    labId: req.booking.labId,
    labName,
    test: req.booking.test,
    receivedAt: at,
    values: REPORT_VALUES[req.booking.test],
  };
  return {
    record,
    audit: [
      run.audit(at, labName, "REPORT_LINKED", `${labName} linked the ${short} report for ${req.booking.orderId} to your ABHA-linked health record. Only you can see it until you give someone consent.`),
    ],
    log: [
      run.entry(at, labName, PHR, "report linked", `${labName} (the health information provider) linked the ${short} report for ${req.booking.orderId} to the patient's ABHA-linked record. No consent prompt is needed for the lab's own report; a doctor who wants to see it must ask for consent.`, "ok", { recordId: record.id, orderId: req.booking.orderId, labId: req.booking.labId }, req.tag),
    ],
  };
}

/** The patient (or a frontline worker for them) lets a requester (HIU) view one linked record. */
export function grantConsent(req: {
  record: HealthRecord;
  requesterId: string;
  requesterName: string;
  durationDays: number;
  now: string;
  assistedBy?: string;
  tag?: string;
}): { consent: Consent; audit: AuditEntry[]; log: LogEntry[] } {
  const run = new Run(req.now, "consent", req.now, req.record.id, req.requesterId, req.durationDays, req.assistedBy, req.tag);
  const short = TESTS[req.record.test].short;
  const grantedAt = run.tick(0);
  const consent: Consent = {
    id: run.rid("CNS"),
    requesterId: req.requesterId,
    requesterName: req.requesterName,
    purpose: `View your ${short} report for a follow-up consultation`,
    dataType: "DiagnosticReport",
    orderId: req.record.orderId,
    recordId: req.record.id,
    grantedAt,
    expiresAt: new Date(new Date(grantedAt).getTime() + req.durationDays * 86_400_000).toISOString(),
    status: "active",
    assistedBy: req.assistedBy,
  };
  const actor = req.assistedBy ? `Frontline worker ${req.assistedBy} for the patient` : "Patient";
  const audit: AuditEntry[] = [
    run.audit(grantedAt, actor, "CONSENT_GRANTED", `Consent ${consent.id}: ${req.requesterName} may view the ${short} report from ${req.record.labName} for ${req.durationDays} days, for a follow-up consultation.`),
  ];
  const log: LogEntry[] = [
    run.entry(grantedAt, req.requesterName, CONSENT_MGR, "consent request", `${req.requesterName} (health information user) asked the consent manager to view the patient's ${short} report, purpose "${consent.purpose}". The patient approves or denies it in their health-record app.`, "info", { requester: req.requesterId, purpose: consent.purpose, recordId: req.record.id }, req.tag),
    run.entry(grantedAt, CONSENT_MGR, req.requesterName, "consent", `Consent manager recorded consent ${consent.id}: ${req.requesterName} may view the ${short} report (purpose "${consent.purpose}"), valid ${req.durationDays} days, revocable any time.`, "ok", consent, req.tag),
    run.entry(grantedAt, req.record.labName, req.requesterName, "data shared", `${req.record.labName} (health information provider) shared the ${short} report with ${req.requesterName} under consent ${consent.id}.`, "ok", { consentId: consent.id, recordId: req.record.id }, req.tag),
  ];
  return { consent, audit, log };
}

export function denyConsent(req: { record: HealthRecord; requesterName: string; now: string }): AuditEntry {
  const run = new Run(req.now, "deny", req.now, req.record.id, req.requesterName);
  return run.audit(req.now, "Patient", "CONSENT_DENIED", `Declined: ${req.requesterName} may not view the ${TESTS[req.record.test].short} report. It stays in your record, visible only to you.`);
}

export function revokeConsent(c: Consent, now: string): { consent: Consent; audit: AuditEntry } {
  const run = new Run(now, "revoke", now, c.id);
  return {
    consent: { ...c, status: "revoked" },
    audit: run.audit(now, "Patient", "CONSENT_REVOKED", `Consent ${c.id} for ${c.requesterName} revoked. Further requests under it will be blocked.`),
  };
}

export function requestAccess(req: {
  requesterId: string;
  requesterName: string;
  dataType: string;
  consents: Consent[];
  now: string;
  tag?: string;
  /** When given, the consent must cover this record. */
  recordId?: string;
}): { allowed: boolean; audit: AuditEntry; log: LogEntry } {
  const run = new Run(req.now, "access", req.now, req.requesterId, req.dataType, req.recordId, req.consents.map((c) => `${c.id}:${c.status}`).join(","), req.tag);
  const now = new Date(req.now);
  const match = req.consents.find(
    (c) =>
      c.requesterId === req.requesterId &&
      c.dataType === req.dataType &&
      c.status === "active" &&
      new Date(c.expiresAt) > now &&
      (req.recordId === undefined || c.recordId === req.recordId),
  );
  if (match) {
    return {
      allowed: true,
      audit: run.audit(req.now, req.requesterName, "DATA_SHARED", `Access allowed under consent ${match.id}.`),
      log: run.entry(req.now, CONSENT_MGR, req.requesterName, "access check", `${req.requesterName} asked for the patient's ${req.dataType}. Allowed under consent ${match.id}.`, "ok", { consentId: match.id, recordId: match.recordId }, req.tag),
    };
  }
  return {
    allowed: false,
    audit: run.audit(req.now, req.requesterName, "ACCESS_BLOCKED", `${req.requesterName} asked for the patient's ${req.dataType} without an active consent. Blocked.`),
    log: run.entry(req.now, CONSENT_MGR, req.requesterName, "blocked", `${req.requesterName} asked for the patient's ${req.dataType}. No active consent covers this request, so it was blocked and written to the audit log.`, "blocked", { requesterId: req.requesterId, dataType: req.dataType, recordId: req.recordId }, req.tag),
  };
}

/** An HIU (e.g. the doctor) asks to view one linked record. Same check as requestAccess, scoped to the record. */
export function requestRecord(req: {
  record: HealthRecord;
  requesterId: string;
  requesterName: string;
  consents: Consent[];
  now: string;
  tag?: string;
}): { allowed: boolean; audit: AuditEntry; log: LogEntry } {
  return requestAccess({ ...req, dataType: "DiagnosticReport", recordId: req.record.id });
}

// ---------------- scenarios ----------------

export function runScenario(id: ScenarioId, nowIso: string): ScenarioResult {
  const tag = `scenario:${id}`;
  if (id === "fraud") {
    const run = new Run(nowIso, "scenario", id, nowIso);
    const lab = labById("lab-cheapcheck")!;
    const reg = checkRegistry(lab, new Date(nowIso));
    const log: LogEntry[] = [
      run.entry(run.tick(0), lab.name, GATEWAY, "on_search", `${lab.name} tried to list HbA1c at ₹199 (on_search), well below other private labs.`, "info", { provider: lab.id, price: 199 }, tag),
      run.entry(run.tick(), GATEWAY, REGISTRY, "registry lookup", `Gateway checked ${lab.name} against the facility registry.`, "info", undefined, tag),
      run.entry(run.tick(), REGISTRY, GATEWAY, "blocked", `${lab.name} failed: ${reg.reason}. Listing dropped; no seeker sees it.`, "blocked", { registry: lab.hfr }, tag),
    ];
    const s = search({ test: "HBA1C", pincode: "990002", fulfillment: "home", now: run.tick(), tag });
    const shown = s.offers.some((o) => o.labId === lab.id);
    return {
      id,
      title: "Fraud: expired licence",
      wrong: `${lab.name}, whose licence expired on 31 Aug 2026, tries to list cheap tests. Patients drawn by the low price would get reports from an unlicensed lab.`,
      weDo: "The gateway checks the facility registry on every message, not only at sign-up. A failed check means the lab's messages are dropped and the attempt is logged. Re-checking on every message is our proposal.",
      outcome: shown
        ? `Failed: ${lab.name} appeared in results.`
        : `Blocked. ${lab.name} is not among the ${s.offers.length} labs a patient near 990002 sees for HbA1c.`,
      outcomeOk: !shown,
      link: { href: "/seeker", label: "Try the same search in the seeker app" },
      log: [...log, ...s.log],
      audit: [],
    };
  }
  if (id === "coldstart") {
    const s = search({ test: "HBA1C", pincode: "991009", fulfillment: "home", now: nowIso, tag });
    const n = s.coldStart?.nearest[0];
    return {
      id,
      title: "Cold start: no labs nearby",
      wrong: "Block D in Vanpur has no verified lab within 25 km. An empty results page sends the patient back to informal options or a long, unplanned trip.",
      weDo: "The seeker app switches to assisted booking: a frontline worker books with the patient's consent, the nearest lab with home collection does a sample run, and the district dashboard flags the gap for onboarding. This fallback is our proposal.",
      outcome: `${s.offers.length} labs in range.${n ? ` Nearest option: ${n.labName}, ${n.distanceKm} km, home collection.` : ""}`,
      outcomeOk: s.offers.length === 0 && !!s.coldStart,
      link: { href: "/seeker?pincode=991009", label: "Open the assisted booking fallback" },
      log: s.log,
      audit: [],
    };
  }
  if (id === "pricegaming") {
    const run = new Run(nowIso, "scenario", id, nowIso);
    const lab = labById("lab-orbit")!;
    const t0 = new Date(nowIso);
    const txn = run.uuid();
    const sel = select({ transactionId: txn, labId: lab.id, test: "HBA1C", now: t0.toISOString(), tag });
    const quote = sel.quote!;
    const later = new Date(t0.getTime() + 20 * 60_000).toISOString();
    const raised: PriceOverrides = { [lab.id]: { HBA1C: 650 } };
    const c1 = confirm({ quote, slot: "Tomorrow 7:00–8:00", fulfillment: "home", patient: "Demo Patient (synthetic)", now: later, tag });
    const sel2 = select({ transactionId: txn, labId: lab.id, test: "HBA1C", now: later, priceOverrides: raised, tag });
    const c2 = confirm({
      quote: { ...sel2.quote!, price: quote.price },
      slot: "Tomorrow 7:00–8:00",
      fulfillment: "home",
      patient: "Demo Patient (synthetic)",
      now: new Date(new Date(later).getTime() + 60_000).toISOString(),
      billedAmount: 650,
      tag,
    });
    const note = run.entry(later, lab.name, GATEWAY, "price change", `${lab.name} raised its HbA1c price from ₹${quote.price} to ₹650 after quoting.`, "info", undefined, tag);
    return {
      id,
      title: "Price gaming: stale quote",
      wrong: `${lab.name} quotes ₹${quote.price} for HbA1c, then raises its price to ₹650. It either wants out of the old quote or wants to bill the higher amount anyway.`,
      weDo: "Every quote carries a ttl (the spec's Quotation.ttl field). Confirm is rejected if the quote has expired, so the patient gets a fresh quote and sees the new price before paying. It is also rejected if the billed amount differs from the accepted quote. Both rejection rules are our proposal.",
      outcome: `Stale quote: ${c1.code ?? "accepted (unexpected)"}. Overbilling: ${c2.code ?? "accepted (unexpected)"}.`,
      outcomeOk: c1.code === "QUOTE_EXPIRED" && c2.code === "PRICE_MISMATCH",
      log: [...sel.log, note, ...c1.log, ...sel2.log, ...c2.log],
      audit: [],
    };
  }
  // privacy: the patient's report from one lab is linked and shared only with their doctor.
  // Another lab asks for it and is refused.
  const run = new Run(nowIso, "scenario", id, nowIso);
  const home = labById("lab-tulsi")!;
  const snooper = labById("lab-orbit")!;
  const t0 = new Date(nowIso).getTime();
  const at = (s: number) => new Date(t0 + s * 1000).toISOString();
  const booking: Booking = {
    orderId: run.rid("SIM-ORD"),
    transactionId: run.uuid(),
    labId: home.id,
    labName: home.name,
    test: "HBA1C",
    price: priceOf(home, "HBA1C"),
    fulfillment: "home",
    slot: "Yesterday 7:00–8:00",
    patient: "Demo Patient (synthetic)",
    paymentMode: "collection",
    status: "REPORT_READY",
    createdAt: at(0),
  };
  const linked = linkReport({ booking, now: at(0), tag });
  const g = grantConsent({ record: linked.record, requesterId: DOCTOR.id, requesterName: DOCTOR.name, durationDays: 7, now: at(1), tag });
  const r = requestAccess({ requesterId: snooper.id, requesterName: snooper.name, dataType: "DiagnosticReport", consents: [g.consent], now: at(2), tag, recordId: linked.record.id });
  return {
    id: "privacy",
    title: "Privacy: no consent",
    wrong: `${snooper.name} asks for a patient's HbA1c report done at ${home.name}, perhaps to sell follow-up tests. The patient shared it only with their doctor.`,
    weDo: "The lab that did the test links the report to the patient's record. Anyone else, a doctor or another lab, needs an active, unexpired consent for that record and purpose. No match means no data, and the attempt goes into the audit log the patient can see.",
    outcome: r.allowed ? "Failed: data was shared." : `Blocked. ${snooper.name} got nothing and the attempt was written to the audit log.`,
    outcomeOk: !r.allowed,
    link: { href: "/seeker", label: "See the audit log in the health record" },
    log: [...linked.log, ...g.log, r.log],
    audit: [...linked.audit, ...g.audit, r.audit],
  };
}

// ---------------- dispatcher shared by the API route and the offline fallback ----------------

function parsed<A extends DispatchAction>(action: A, body: unknown): ParsedBody<A> {
  const r = parseBody(action, body);
  if (!r.ok) throw new UhiValidationError(r.issues);
  return r.data;
}

/**
 * Validates `body` against the action's zod schema, then runs the engine.
 * Throws UhiUnknownActionError or UhiValidationError (no input values in either).
 */
export function dispatch(action: string, body: Record<string, unknown>): unknown {
  if (!isDispatchAction(action)) throw new UhiUnknownActionError();
  switch (action) {
    case "search":
      return search(parsed("search", body));
    case "select":
      return select(parsed("select", body));
    case "init":
      return init(parsed("init", body));
    case "confirm":
      return confirm(parsed("confirm", body));
    case "status":
      return status(parsed("status", body));
    case "scenario": {
      const b = parsed("scenario", body);
      return runScenario(b.id, b.now);
    }
    case "flags":
      return computeFlags(new Date(parsed("flags", body).now));
    case "link":
      return linkReport(parsed("link", body));
  }
}
