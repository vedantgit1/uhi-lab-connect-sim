// UHI gateway + provider simulator. Pure functions: same input, same routing.
// Routing follows the UHI core spec: `search` goes through the gateway, which
// broadcasts it to registered providers; select/init/confirm/status go directly
// from the seeker app (EUA) to the chosen provider app (HSPA).
import { checkRegistry } from "./registry";
import { DISTRICTS, LABS, TESTS, labById, pincodeInfo } from "./seed";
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

const rid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
const uuid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : rid("msg");

/** Gives each log line a slightly later timestamp so the order reads naturally. */
class Clock {
  private t: number;
  constructor(now: Date | string) {
    this.t = new Date(now).getTime();
  }
  tick(ms = 180) {
    this.t += ms;
    return new Date(this.t).toISOString();
  }
}

function context(action: Action, txn: string, ts: string, lab?: Lab): Context {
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
    message_id: uuid(),
    timestamp: ts,
    ttl: "PT30S",
  };
}

function entry(
  at: string,
  from: string,
  to: string,
  action: string,
  plain: string,
  status: LogStatus,
  payload?: unknown,
  tag?: string,
): LogEntry {
  return { id: rid("log"), at, from, to, action, plain, status, payload, tag };
}

function audit(at: string, actor: string, action: AuditEntry["action"], detail: string): AuditEntry {
  return { id: rid("aud"), at, actor, action, detail };
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.round(Math.hypot(a.x - b.x, a.y - b.y) * 10) / 10;

export const priceOf = (lab: Lab, test: TestCode, overrides?: PriceOverrides) =>
  overrides?.[lab.id]?.[test] ?? lab.tests[test]?.price ?? 0;

const fulfilLabel = (f: FulfillmentType) => (f === "home" ? "home sample collection" : "walk-in");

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
  const clock = new Clock(req.now);
  const txn = req.transactionId ?? uuid();
  const log: LogEntry[] = [];
  const pin = pincodeInfo(req.pincode);
  const short = TESTS[req.test]?.short ?? req.test;

  if (!pin) {
    log.push(
      entry(clock.tick(), GATEWAY, SEEKER, "NACK", `Pincode ${req.pincode} is not in the simulated districts.`, "error", undefined, req.tag),
    );
    return { transactionId: txn, offers: [], filtered: [], coldStart: null, log, error: "UNKNOWN_PINCODE" };
  }
  const district = DISTRICTS[pin.districtId];

  const searchMsg: Envelope = {
    context: context("search", txn, clock.tick(0)),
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
    entry(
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
    entry(clock.tick(), GATEWAY, SEEKER, "ACK", "Gateway acknowledged (ACK). Answers will come back as on_search callbacks.", "info", { message: { ack: { status: "ACK" } } }, req.tag),
  );

  const districtLabs = LABS.filter((l) => l.districtId === district.id);
  log.push(
    entry(clock.tick(), GATEWAY, REGISTRY, "registry lookup", `Gateway checked all ${districtLabs.length} labs in ${district.name} against the facility registry before forwarding.`, "info", undefined, req.tag),
  );

  const filtered: SearchRes["filtered"] = [];
  const verified: Lab[] = [];
  for (const lab of districtLabs) {
    const r = checkRegistry(lab, new Date(req.now));
    if (r.ok) verified.push(lab);
    else {
      filtered.push({ labId: lab.id, labName: lab.name, reason: r.reason });
      log.push(entry(clock.tick(), REGISTRY, GATEWAY, "blocked", `${lab.name} left out: ${r.reason}. It never receives the request.`, "blocked", { labId: lab.id, registry: lab.hfr }, req.tag));
    }
  }
  log.push(
    entry(clock.tick(), GATEWAY, `${verified.length} verified labs`, "search (broadcast)", `Gateway forwarded the search to ${verified.length} verified labs: ${verified.map((l) => l.name).join(", ")}.`, "ok", { ...searchMsg, context: { ...searchMsg.context, message_id: uuid() } }, req.tag),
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
      context: context("on_search", txn, clock.tick(), lab),
      message: {
        catalog: {
          descriptor: { name: lab.name },
          providers: [
            {
              id: lab.id,
              descriptor: { name: lab.name },
              tags: { hfr_id: lab.hfr.id, nabl: lab.nabl },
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
      entry(onSearch.context.timestamp, lab.name, SEEKER, "on_search", `${lab.name} replied via the gateway (on_search): ${short} for ₹${offer.price}, report in ${offer.tatHours} h, ${km} km away.`, "ok", onSearch, req.tag),
    );
  }
  if (silent > 0) {
    log.push(entry(clock.tick(), GATEWAY, SEEKER, "info", `${silent} verified lab(s) had no matching offer (test not offered, too far, or no home collection).`, "info", undefined, req.tag));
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
      entry(clock.tick(), GATEWAY, SEEKER, "info", `No verified lab serves ${req.pincode} within ${district.radiusKm} km. The seeker app offers assisted booking instead of an empty page.`, "blocked", undefined, req.tag),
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
  const clock = new Clock(req.now);
  const lab = labById(req.labId);
  const log: LogEntry[] = [];
  if (!lab || !lab.tests[req.test]) return { log, error: "UNKNOWN_ITEM" };
  const reg = checkRegistry(lab, new Date(req.now));
  if (!reg.ok) {
    log.push(entry(clock.tick(), REGISTRY, SEEKER, "blocked", `${lab.name} cannot take bookings: ${reg.reason}.`, "blocked", undefined, req.tag));
    return { log, error: "PROVIDER_NOT_VERIFIED" };
  }
  const short = TESTS[req.test].short;
  const sel: Envelope = {
    context: context("select", req.transactionId, clock.tick(0), lab),
    message: { order: { provider: { id: lab.id }, items: [{ id: `${lab.id}-${req.test}` }] } },
  };
  log.push(entry(sel.context.timestamp, SEEKER, lab.name, "select", `Seeker app sent select straight to ${lab.name} (not through the gateway) for ${short}.`, "ok", sel, req.tag));

  const issued = clock.tick();
  const price = priceOf(lab, req.test, req.priceOverrides);
  const quote: Quote = {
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
    context: context("on_select", req.transactionId, issued, lab),
    message: {
      order: {
        provider: { id: lab.id },
        items: [{ id: `${lab.id}-${req.test}` }],
        quote: { price: { currency: "INR", value: String(price) }, breakup: [{ title: short, price: { currency: "INR", value: String(price) } }], ttl: quote.ttl },
      },
    },
  };
  log.push(entry(issued, lab.name, SEEKER, "on_select", `${lab.name} sent a quote (on_select): ₹${price}, held for ${QUOTE_TTL_MIN} minutes (ttl ${quote.ttl}).`, "ok", onSel, req.tag));
  return { quote, log };
}

// ---------------- init / on_init ----------------

export interface InitReq {
  quote: Quote;
  slot: string;
  fulfillment: FulfillmentType;
  now: string;
  tag?: string;
}

export function init(req: InitReq): { payment: { uri: string; amount: number }; log: LogEntry[] } {
  const clock = new Clock(req.now);
  const lab = labById(req.quote.labId)!;
  const log: LogEntry[] = [];
  const msg: Envelope = {
    context: context("init", req.quote.transactionId, clock.tick(0), lab),
    message: {
      order: {
        provider: { id: lab.id },
        items: [{ id: `${lab.id}-${req.quote.test}` }],
        fulfillment: { type: req.fulfillment === "home" ? "Home sample collection" : "Walk-in", start: { time: { label: req.slot } } },
        billing: { name: "Demo Patient (synthetic)" },
      },
    },
  };
  log.push(entry(msg.context.timestamp, SEEKER, lab.name, "init", `Seeker app sent init: slot "${req.slot}", ${fulfilLabel(req.fulfillment)}.`, "ok", msg, req.tag));
  const payment = { uri: `payto://upi/${lab.id}@sim`, amount: req.quote.price };
  const onInit: Envelope = {
    context: context("on_init", req.quote.transactionId, clock.tick(), lab),
    message: {
      order: {
        payment: { uri: payment.uri, tl_method: "payto", type: "ON-ORDER", params: { amount: String(payment.amount), currency: "INR", transaction_id: req.quote.transactionId } },
        quote: { price: { currency: "INR", value: String(req.quote.price) }, ttl: req.quote.ttl },
      },
    },
  };
  log.push(entry(onInit.context.timestamp, lab.name, SEEKER, "on_init", `${lab.name} held the slot and sent payment terms (on_init): pay ₹${payment.amount} by UPI (simulated).`, "ok", onInit, req.tag));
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
  tag?: string;
}

export type ConfirmCode = "QUOTE_EXPIRED" | "PRICE_MISMATCH" | "PROVIDER_NOT_VERIFIED";

export function confirm(req: ConfirmReq): { ok: boolean; code?: ConfirmCode; booking?: Booking; log: LogEntry[] } {
  const clock = new Clock(req.now);
  const lab = labById(req.quote.labId)!;
  const log: LogEntry[] = [];
  const billed = req.billedAmount ?? req.quote.price;
  const msg: Envelope = {
    context: context("confirm", req.quote.transactionId, clock.tick(0), lab),
    message: {
      order: {
        provider: { id: lab.id },
        quote: { price: { currency: "INR", value: String(req.quote.price) }, ttl: req.quote.ttl },
        payment: { status: "PAID", params: { amount: String(billed), currency: "INR", transaction_id: req.quote.transactionId } },
      },
    },
  };
  log.push(entry(msg.context.timestamp, SEEKER, lab.name, "confirm", `Seeker app sent confirm with the accepted quote (₹${req.quote.price}) and a simulated UPI payment reference.`, "ok", msg, req.tag));

  const now = new Date(req.now);
  if (now > new Date(req.quote.validUntil)) {
    log.push(entry(clock.tick(), GATEWAY, SEEKER, "NACK", `Rejected: the quote expired at ${req.quote.validUntil.slice(11, 16)} UTC (ttl ${req.quote.ttl}). A fresh quote is needed, so no one pays a price they did not see.`, "blocked", { error: { type: "DOMAIN-ERROR", code: "QUOTE_EXPIRED" } }, req.tag));
    return { ok: false, code: "QUOTE_EXPIRED", log };
  }
  if (billed !== req.quote.price) {
    log.push(entry(clock.tick(), GATEWAY, lab.name, "NACK", `Rejected: ${lab.name} tried to bill ₹${billed} against an accepted quote of ₹${req.quote.price}.`, "blocked", { error: { type: "DOMAIN-ERROR", code: "PRICE_MISMATCH" } }, req.tag));
    return { ok: false, code: "PRICE_MISMATCH", log };
  }
  const reg = checkRegistry(lab, now);
  if (!reg.ok) {
    log.push(entry(clock.tick(), REGISTRY, SEEKER, "blocked", `Rejected: ${reg.reason}.`, "blocked", undefined, req.tag));
    return { ok: false, code: "PROVIDER_NOT_VERIFIED", log };
  }
  const booking: Booking = {
    orderId: rid("SIM-ORD"),
    transactionId: req.quote.transactionId,
    labId: lab.id,
    labName: lab.name,
    test: req.quote.test,
    price: req.quote.price,
    fulfillment: req.fulfillment,
    slot: req.slot,
    patient: req.patient,
    assistedBy: req.assistedBy,
    status: "CONFIRMED",
    createdAt: req.now,
  };
  const onConfirm: Envelope = {
    context: context("on_confirm", req.quote.transactionId, clock.tick(), lab),
    message: { order: { id: booking.orderId, state: "CONFIRMED", provider: { id: lab.id } } },
  };
  log.push(entry(onConfirm.context.timestamp, lab.name, SEEKER, "on_confirm", `${lab.name} confirmed order ${booking.orderId} (on_confirm).`, "ok", onConfirm, req.tag));
  return { ok: true, booking, log };
}

// ---------------- status / on_status ----------------

const STATUS_TEXT: Record<OrderStatus, string> = {
  CONFIRMED: "has the booking",
  ACCEPTED: "accepted the booking",
  DECLINED: "declined the booking; the payment is refunded (simulated)",
  SAMPLE_COLLECTED: "collected the sample",
  REPORT_READY: "says the report is ready. It reaches the health record only after the patient consents",
};

export function status(req: { booking: Booking; next: OrderStatus; now: string; askedBySeeker?: boolean; tag?: string }): LogEntry[] {
  const clock = new Clock(req.now);
  const lab = labById(req.booking.labId)!;
  const log: LogEntry[] = [];
  if (req.askedBySeeker) {
    const s: Envelope = { context: context("status", req.booking.transactionId, clock.tick(0), lab), message: { order_id: req.booking.orderId } };
    log.push(entry(s.context.timestamp, SEEKER, lab.name, "status", `Seeker app asked ${lab.name} for the status of ${req.booking.orderId}.`, "ok", s, req.tag));
  }
  const on: Envelope = {
    context: context("on_status", req.booking.transactionId, clock.tick(), lab),
    message: { order: { id: req.booking.orderId, state: req.next } },
  };
  log.push(entry(on.context.timestamp, lab.name, SEEKER, "on_status", `${lab.name} ${STATUS_TEXT[req.next]} (on_status: ${req.next}).`, "ok", on, req.tag));
  return log;
}

// ---------------- consent and data access ----------------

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

export function grantConsent(req: { booking: Booking; durationDays: number; now: string; assistedBy?: string; tag?: string }) {
  const clock = new Clock(req.now);
  const lab = labById(req.booking.labId)!;
  const short = TESTS[req.booking.test].short;
  const grantedAt = clock.tick(0);
  const consent: Consent = {
    id: rid("CNS"),
    requesterId: lab.id,
    requesterName: lab.name,
    purpose: `Send your ${short} report from order ${req.booking.orderId} into your health record`,
    dataType: "DiagnosticReport",
    orderId: req.booking.orderId,
    grantedAt,
    expiresAt: new Date(new Date(grantedAt).getTime() + req.durationDays * 86_400_000).toISOString(),
    status: "active",
    assistedBy: req.assistedBy,
  };
  const record: HealthRecord = {
    id: rid("REC"),
    orderId: req.booking.orderId,
    labName: lab.name,
    test: req.booking.test,
    receivedAt: clock.tick(),
    values: REPORT_VALUES[req.booking.test],
    consentId: consent.id,
  };
  const actor = req.assistedBy ? `Frontline worker ${req.assistedBy} for the patient` : "Patient";
  const auditOut: AuditEntry[] = [
    audit(grantedAt, actor, "CONSENT_GRANTED", `Consent ${consent.id}: ${lab.name} may send the ${short} report to the health record for ${req.durationDays} days.`),
    audit(record.receivedAt, lab.name, "DATA_SHARED", `${short} report for ${req.booking.orderId} sent to the health record under consent ${consent.id}.`),
  ];
  const log: LogEntry[] = [
    entry(grantedAt, CONSENT_MGR, lab.name, "consent", `Consent manager recorded consent ${consent.id}: purpose "${consent.purpose}", valid ${req.durationDays} days, revocable any time.`, "ok", consent, req.tag),
    entry(record.receivedAt, lab.name, PHR, "report shared", `${lab.name} pushed the ${short} report into the patient's health record under consent ${consent.id}.`, "ok", { recordId: record.id, consentId: consent.id }, req.tag),
  ];
  return { consent, record, audit: auditOut, log };
}

export function denyConsent(req: { booking: Booking; now: string }): AuditEntry {
  return audit(req.now, "Patient", "CONSENT_DENIED", `Declined: ${req.booking.labName} may not send the ${TESTS[req.booking.test].short} report to the health record. The lab still gives the patient a paper/PDF copy.`);
}

export function revokeConsent(c: Consent, now: string): { consent: Consent; audit: AuditEntry } {
  return {
    consent: { ...c, status: "revoked" },
    audit: audit(now, "Patient", "CONSENT_REVOKED", `Consent ${c.id} for ${c.requesterName} revoked. Further requests under it will be blocked.`),
  };
}

export function requestAccess(req: {
  requesterId: string;
  requesterName: string;
  dataType: string;
  consents: Consent[];
  now: string;
  tag?: string;
}): { allowed: boolean; audit: AuditEntry; log: LogEntry } {
  const now = new Date(req.now);
  const match = req.consents.find(
    (c) => c.requesterId === req.requesterId && c.dataType === req.dataType && c.status === "active" && new Date(c.expiresAt) > now,
  );
  if (match) {
    return {
      allowed: true,
      audit: audit(req.now, req.requesterName, "DATA_SHARED", `Access allowed under consent ${match.id}.`),
      log: entry(req.now, CONSENT_MGR, req.requesterName, "access check", `${req.requesterName} asked for the patient's ${req.dataType}. Allowed under consent ${match.id}.`, "ok", undefined, req.tag),
    };
  }
  return {
    allowed: false,
    audit: audit(req.now, req.requesterName, "ACCESS_BLOCKED", `${req.requesterName} asked for the patient's ${req.dataType} without an active consent. Blocked.`),
    log: entry(req.now, CONSENT_MGR, req.requesterName, "blocked", `${req.requesterName} asked for the patient's ${req.dataType}. No active consent covers this request, so it was blocked and written to the audit log.`, "blocked", { requesterId: req.requesterId, dataType: req.dataType }, req.tag),
  };
}

// ---------------- scenarios ----------------

export function runScenario(id: ScenarioId, nowIso: string): ScenarioResult {
  const tag = `scenario:${id}`;
  if (id === "fraud") {
    const clock = new Clock(nowIso);
    const lab = labById("lab-quick")!;
    const reg = checkRegistry(lab, new Date(nowIso));
    const log: LogEntry[] = [
      entry(clock.tick(0), lab.name, GATEWAY, "on_search", `${lab.name} tried to list HbA1c at ₹199 (on_search), well below other labs.`, "info", { provider: lab.id, price: 199 }, tag),
      entry(clock.tick(), GATEWAY, REGISTRY, "registry lookup", `Gateway checked ${lab.name} against the facility registry.`, "info", undefined, tag),
      entry(clock.tick(), REGISTRY, GATEWAY, "blocked", `${lab.name} failed: ${reg.reason}. Listing dropped; no seeker sees it.`, "blocked", { registry: lab.hfr }, tag),
    ];
    const s = search({ test: "HBA1C", pincode: "990002", fulfillment: "home", now: clock.tick(), tag });
    const shown = s.offers.some((o) => o.labId === lab.id);
    return {
      id,
      title: "Fraud: expired licence",
      wrong: "A lab whose licence expired on 31 Aug 2026 tries to list cheap tests. Patients drawn by the low price would get reports from an unlicensed lab.",
      weDo: "The gateway checks the facility registry on every message, not only at sign-up. A failed check means the lab's messages are dropped and the attempt is logged. Re-checking on every message is our proposal.",
      outcome: shown
        ? "Failed: the lab appeared in results."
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
      wrong: "Dongri block in Vanpur has no verified lab within 25 km. An empty results page sends the patient back to informal options or a long, unplanned trip.",
      weDo: "The seeker app switches to assisted booking: a frontline worker books with the patient's consent, the nearest lab with home collection does a sample run, and the district dashboard flags the gap for onboarding. This fallback is our proposal.",
      outcome: `${s.offers.length} labs in range.${n ? ` Nearest option: ${n.labName}, ${n.distanceKm} km, home collection.` : ""}`,
      outcomeOk: s.offers.length === 0 && !!s.coldStart,
      link: { href: "/seeker?pincode=991009", label: "Open the assisted booking fallback" },
      log: s.log,
      audit: [],
    };
  }
  if (id === "pricegaming") {
    const t0 = new Date(nowIso);
    const txn = uuid();
    const sel = select({ transactionId: txn, labId: "lab-carelink", test: "HBA1C", now: t0.toISOString(), tag });
    const quote = sel.quote!;
    const later = new Date(t0.getTime() + 20 * 60_000).toISOString();
    const raised: PriceOverrides = { "lab-carelink": { HBA1C: 650 } };
    const c1 = confirm({ quote, slot: "Tomorrow 7:00–8:00", fulfillment: "home", patient: "Demo Patient (synthetic)", now: later, tag });
    const sel2 = select({ transactionId: txn, labId: "lab-carelink", test: "HBA1C", now: later, priceOverrides: raised, tag });
    const c2 = confirm({
      quote: { ...sel2.quote!, price: quote.price },
      slot: "Tomorrow 7:00–8:00",
      fulfillment: "home",
      patient: "Demo Patient (synthetic)",
      now: new Date(new Date(later).getTime() + 60_000).toISOString(),
      billedAmount: 650,
      tag,
    });
    const note = entry(later, "CareLink Diagnostics", GATEWAY, "price change", "CareLink Diagnostics raised its HbA1c price from ₹550 to ₹650 after quoting.", "info", undefined, tag);
    return {
      id,
      title: "Price gaming: stale quote",
      wrong: "A lab quotes ₹550, then raises its price to ₹650. It either wants out of the old quote or wants to bill the higher amount anyway.",
      weDo: "Every quote carries a ttl (the spec's Quotation.ttl field). Confirm is rejected if the quote has expired, so the patient gets a fresh quote and sees the new price before paying. It is also rejected if the billed amount differs from the accepted quote. Both rejection rules are our proposal.",
      outcome: `Stale quote: ${c1.code ?? "accepted (unexpected)"}. Overbilling: ${c2.code ?? "accepted (unexpected)"}.`,
      outcomeOk: c1.code === "QUOTE_EXPIRED" && c2.code === "PRICE_MISMATCH",
      log: [...sel.log, note, ...c1.log, ...sel2.log, ...c2.log],
      audit: [],
    };
  }
  // privacy
  const r = requestAccess({ requesterId: "lab-carelink", requesterName: "CareLink Diagnostics", dataType: "DiagnosticReport", consents: [], now: nowIso, tag });
  return {
    id: "privacy",
    title: "Privacy: no consent",
    wrong: "CareLink Diagnostics asks for a patient's HbA1c report done at another lab, perhaps to sell follow-up tests. The patient never agreed.",
    weDo: "Every data request is checked against an active, unexpired consent for that requester and purpose. No match means no data, and the attempt goes into the audit log the patient can see.",
    outcome: r.allowed ? "Failed: data was shared." : "Blocked and written to the audit log.",
    outcomeOk: !r.allowed,
    link: { href: "/seeker", label: "See the audit log in the health record" },
    log: [r.log],
    audit: [r.audit],
  };
}

// ---------------- dispatcher shared by the API route and the offline fallback ----------------

export function dispatch(action: string, body: Record<string, unknown>): unknown {
  switch (action) {
    case "search":
      return search(body as unknown as SearchReq);
    case "select":
      return select(body as unknown as SelectReq);
    case "init":
      return init(body as unknown as InitReq);
    case "confirm":
      return confirm(body as unknown as ConfirmReq);
    case "status":
      return status(body as unknown as Parameters<typeof status>[0]);
    case "scenario":
      return runScenario(body.id as ScenarioId, body.now as string);
    default:
      throw new Error(`Unsupported action: ${action}`);
  }
}
