// Shared types for the simulation. Message names follow the UHI core spec
// (github.com/NHA-ABDM/UHI, specification/core.yml, v0.0.1).

export type TestCode = "CBC" | "HBA1C" | "THYROID" | "LIPID" | "FBS";
export type FulfillmentType = "home" | "walkin";
export type LabKind = "small" | "chain" | "government";
export type HfrStatus = "verified" | "expired" | "unregistered" | "suspended";
export type DistrictId = "nagarpur" | "vanpur";
export type PaymentMode = "collection" | "upi";

export type Action =
  | "search"
  | "select"
  | "init"
  | "confirm"
  | "status"
  | "on_search"
  | "on_select"
  | "on_init"
  | "on_confirm"
  | "on_status";

export interface LabTestOffer {
  price: number; // INR
  tatHours: number; // promised turnaround
}

export interface Lab {
  id: string;
  name: string;
  kind: LabKind;
  districtId: DistrictId;
  area: string;
  pincode: string;
  x: number; // km, synthetic grid
  y: number;
  hfr: { id: string | null; status: HfrStatus; licenceValidUntil: string | null };
  nabl: boolean;
  homeCollection: boolean;
  tests: Partial<Record<TestCode, LabTestOffer>>;
  /** Public facility: tests are free to the patient (see seed.ts for the assumption). */
  freeUnderPublicScheme?: boolean;
  metrics: {
    onTimeRate: number; // 0..1, reports delivered within promised turnaround
    priceAdherence: number; // 0..1, bills that matched the accepted quote
    complaintsPer100: number; // grievances per 100 completed bookings
    completedBookings90d: number;
    rating: number; // 1..5, ratings linked to completed bookings
    ratingCount: number;
    /** Quote violations (expired-quote or overbilling rejections) recorded in the last 90 days. */
    quoteViolations90d: number;
  };
}

export interface Pincode {
  code: string;
  area: string;
  districtId: DistrictId;
  x: number;
  y: number;
}

export interface District {
  id: DistrictId;
  name: string;
  kind: "urban" | "rural";
  radiusKm: number;
  stats: {
    searches: number;
    bookings: number;
    completed: number;
    reportsToRecord: number;
    priceAdherence: number;
    tatAdherence: number;
    grievancesOpened: number;
    grievancesClosed30d: number;
  };
}

export interface Context {
  domain: string;
  country: string;
  city: string;
  action: Action;
  core_version: string;
  consumer_id: string;
  consumer_uri: string;
  provider_id?: string;
  provider_uri?: string;
  transaction_id: string;
  message_id: string;
  timestamp: string;
  ttl?: string;
}

export interface Envelope<M = unknown> {
  context: Context;
  message: M;
}

export type LogStatus = "ok" | "blocked" | "info" | "error";

export interface LogEntry {
  id: string;
  at: string;
  from: string;
  to: string;
  action: string;
  plain: string;
  status: LogStatus;
  payload?: unknown;
  tag?: string;
}

export interface Offer {
  labId: string;
  labName: string;
  kind: LabKind;
  nabl: boolean;
  hfrId: string;
  test: TestCode;
  price: number;
  tatHours: number;
  distanceKm: number;
  trust: number;
  provisional: boolean;
  fulfillment: FulfillmentType;
}

export interface Quote {
  /** Seeded id for this quote. A quote can be confirmed once. */
  quoteId: string;
  transactionId: string;
  labId: string;
  labName: string;
  test: TestCode;
  price: number;
  currency: "INR";
  issuedAt: string;
  ttl: string; // ISO 8601 duration, as in the spec's Quotation.ttl
  validUntil: string;
}

export type OrderStatus =
  | "CONFIRMED"
  | "ACCEPTED"
  | "DECLINED"
  | "SAMPLE_COLLECTED"
  | "REPORT_READY";

export interface Booking {
  orderId: string;
  transactionId: string;
  labId: string;
  labName: string;
  test: TestCode;
  price: number;
  fulfillment: FulfillmentType;
  slot: string;
  patient: string;
  assistedBy?: string;
  paymentMode: PaymentMode;
  status: OrderStatus;
  createdAt: string;
  reportFile?: string;
}

export interface Consent {
  id: string;
  requesterId: string;
  requesterName: string;
  purpose: string;
  dataType: string;
  orderId?: string;
  /** The health record this consent covers. */
  recordId?: string;
  grantedAt: string;
  expiresAt: string;
  status: "active" | "revoked";
  assistedBy?: string;
}

export type AuditAction =
  | "SIGN_IN"
  | "REPORT_LINKED"
  | "ASSISTED_CONSENT"
  | "CONSENT_GRANTED"
  | "CONSENT_DENIED"
  | "CONSENT_REVOKED"
  | "DATA_SHARED"
  | "ACCESS_BLOCKED";

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: AuditAction;
  detail: string;
}

export interface HealthRecord {
  id: string;
  orderId: string;
  labId?: string;
  labName: string;
  test: TestCode;
  receivedAt: string;
  values: { name: string; value: string; range: string }[];
  /** Legacy field. The lab links its own report without a consent prompt, so a record has no consent of its own. */
  consentId?: string;
}

export type PriceOverrides = Record<string, Partial<Record<TestCode, number>>>;

export interface ScenarioResult {
  id: ScenarioId;
  title: string;
  wrong: string;
  weDo: string;
  outcome: string;
  outcomeOk: boolean;
  link?: { href: string; label: string };
  log: LogEntry[];
  audit: AuditEntry[];
}

export type ScenarioId = "fraud" | "coldstart" | "pricegaming" | "privacy";
