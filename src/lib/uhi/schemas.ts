// zod schemas for every dispatch action body and for the UHI spec Context.
// Used at the API boundary (route.ts) and again inside dispatch(), so the
// in-browser fallback engine enforces the same bounds as the server.
import { z } from "zod";
import { labById } from "./seed";
import type { Action, OrderStatus, TestCode } from "./types";

export const MAX_STR = 200;
export const MAX_PRICE = 100_000;

const Str = z.string().max(MAX_STR);
const Id = z.string().min(1).max(MAX_STR);
const Iso = z.iso.datetime({ offset: true });

const TEST_CODE_VALUES = ["CBC", "HBA1C", "THYROID", "LIPID", "FBS"] as const satisfies readonly TestCode[];
const ORDER_STATUS_VALUES = [
  "CONFIRMED",
  "ACCEPTED",
  "DECLINED",
  "SAMPLE_COLLECTED",
  "REPORT_READY",
] as const satisfies readonly OrderStatus[];
const ACTION_VALUES = [
  "search",
  "select",
  "init",
  "confirm",
  "status",
  "on_search",
  "on_select",
  "on_init",
  "on_confirm",
  "on_status",
] as const satisfies readonly Action[];

export const TestCodeSchema = z.enum(TEST_CODE_VALUES);
export const OrderStatusSchema = z.enum(ORDER_STATUS_VALUES);
export const FulfillmentSchema = z.enum(["home", "walkin"]);
export const PaymentModeSchema = z.enum(["collection", "upi"]);
export const LabIdSchema = Id.refine((id) => !!labById(id), { message: "Unknown labId" });
export const PincodeSchema = z.string().regex(/^\d{6}$/, { message: "Pincode must be 6 digits" });
export const PriceSchema = z.number().int().min(0).max(MAX_PRICE);
export const PriceOverridesSchema = z.record(LabIdSchema, z.partialRecord(TestCodeSchema, PriceSchema));

// ---- spec Context (UHI core v0.0.1) ----
export const ContextSchema = z.object({
  domain: Id,
  country: Id,
  city: Id,
  action: z.enum(ACTION_VALUES),
  core_version: z.literal("0.0.1"),
  consumer_id: Id,
  consumer_uri: z.url().max(MAX_STR),
  provider_id: Id.optional(),
  provider_uri: z.url().max(MAX_STR).optional(),
  transaction_id: Id,
  message_id: Id,
  timestamp: Iso,
  ttl: Str.optional(),
});

// ---- domain objects passed back by the client ----
export const QuoteSchema = z
  .object({
    // Optional on input so a quote held from before quoteId existed still parses.
    quoteId: Id.optional(),
    transactionId: Id,
    labId: LabIdSchema,
    labName: Str,
    test: TestCodeSchema,
    price: PriceSchema,
    currency: z.literal("INR"),
    issuedAt: Iso,
    ttl: Str,
    validUntil: Iso,
  })
  .transform((q) => ({ ...q, quoteId: q.quoteId ?? `Q-${q.transactionId}` }));

export const BookingSchema = z.object({
  orderId: Id,
  transactionId: Id,
  labId: LabIdSchema,
  labName: Str,
  test: TestCodeSchema,
  price: PriceSchema,
  fulfillment: FulfillmentSchema,
  slot: Str,
  patient: Str,
  assistedBy: Str.optional(),
  paymentMode: PaymentModeSchema.default("collection"),
  status: OrderStatusSchema,
  createdAt: Iso,
  reportFile: Str.optional(),
});

// ---- action bodies ----
const tag = Str.optional();

export const SearchBody = z.object({
  test: TestCodeSchema,
  pincode: PincodeSchema,
  fulfillment: FulfillmentSchema,
  now: Iso,
  transactionId: Id.optional(),
  priceOverrides: PriceOverridesSchema.optional(),
  tag,
});

export const SelectBody = z.object({
  transactionId: Id,
  labId: LabIdSchema,
  test: TestCodeSchema,
  now: Iso,
  priceOverrides: PriceOverridesSchema.optional(),
  tag,
});

export const InitBody = z.object({
  quote: QuoteSchema,
  slot: Str,
  fulfillment: FulfillmentSchema,
  paymentMode: PaymentModeSchema.optional(),
  now: Iso,
  tag,
});

export const ConfirmBody = z.object({
  quote: QuoteSchema,
  slot: Str,
  fulfillment: FulfillmentSchema,
  patient: Str,
  assistedBy: Str.optional(),
  now: Iso,
  billedAmount: PriceSchema.optional(),
  usedQuoteIds: z.array(Id).max(500).optional(),
  paymentMode: PaymentModeSchema.optional(),
  tag,
});

export const StatusBody = z.object({
  booking: BookingSchema,
  next: OrderStatusSchema,
  now: Iso,
  askedBySeeker: z.boolean().optional(),
  tag,
});

export const ScenarioBody = z.object({
  id: z.enum(["fraud", "coldstart", "pricegaming", "privacy"]),
  now: Iso,
});

export const FlagsBody = z.object({ now: Iso });

export const LinkBody = z.object({
  booking: BookingSchema.refine((b) => b.status === "REPORT_READY", {
    message: "Only a booking in REPORT_READY can be linked to the health record",
    path: ["status"],
  }),
  now: Iso,
  tag,
});

export const BODY_SCHEMAS = {
  search: SearchBody,
  select: SelectBody,
  init: InitBody,
  confirm: ConfirmBody,
  status: StatusBody,
  scenario: ScenarioBody,
  flags: FlagsBody,
  link: LinkBody,
} as const;

export type DispatchAction = keyof typeof BODY_SCHEMAS;
export const DISPATCH_ACTIONS = Object.keys(BODY_SCHEMAS) as DispatchAction[];

export function isDispatchAction(a: string): a is DispatchAction {
  return Object.prototype.hasOwnProperty.call(BODY_SCHEMAS, a);
}

export interface SchemaIssue {
  path: string;
  code: string;
  message: string;
}

/** Thrown by dispatch() on an invalid body. Carries issues only, never the input values. */
export class UhiValidationError extends Error {
  readonly code = "BAD_REQUEST";
  constructor(readonly issues: SchemaIssue[]) {
    super("BAD_REQUEST");
    this.name = "UhiValidationError";
  }
}

/** Thrown by dispatch() for an action it does not know. */
export class UhiUnknownActionError extends Error {
  readonly code = "UNSUPPORTED_ACTION";
  constructor() {
    super("UNSUPPORTED_ACTION");
    this.name = "UhiUnknownActionError";
  }
}

export const toIssues = (e: z.ZodError): SchemaIssue[] =>
  e.issues.slice(0, 20).map((i) => ({ path: i.path.map(String).join(".").slice(0, MAX_STR), code: i.code, message: i.message.slice(0, MAX_STR) }));

export type ParsedBody<A extends DispatchAction> = z.output<(typeof BODY_SCHEMAS)[A]>;

export function parseBody<A extends DispatchAction>(
  action: A,
  body: unknown,
): { ok: true; data: ParsedBody<A> } | { ok: false; issues: SchemaIssue[] } {
  const r = BODY_SCHEMAS[action].safeParse(body);
  return r.success ? { ok: true, data: r.data as ParsedBody<A> } : { ok: false, issues: toIssues(r.error) };
}
