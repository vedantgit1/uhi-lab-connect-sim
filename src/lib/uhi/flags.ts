// Rule-based review flags for the district dashboard. OUR PROPOSAL, not an ABDM or
// UHI rule. Plain thresholds over published facts and the gateway log; no AI, no
// model, nothing learned. A flag asks a human to look; it never blocks a lab by itself.
import { checkRegistry } from "./registry";
import { LABS, TESTS } from "./seed";
import type { Lab, LogEntry, PriceOverrides, TestCode } from "./types";

export type FlagKind = "PRICE_SPIKE" | "REPEAT_VIOLATION" | "LICENCE_EXPIRING";

export type Flag = {
  id: string;
  labId: string;
  labName: string;
  kind: FlagKind;
  rule: string;
  detail: string;
};

export const PRICE_SPIKE_RATIO = 1.25;
export const REPEAT_VIOLATION_MIN = 2;
export const LICENCE_WARN_DAYS = 30;

export const FLAG_RULES: Record<FlagKind, string> = {
  PRICE_SPIKE: `A test price more than ${Math.round((PRICE_SPIKE_RATIO - 1) * 100)}% above the median price for that test among verified private labs in the same district (free public labs are left out of the median).`,
  REPEAT_VIOLATION: `${REPEAT_VIOLATION_MIN} or more quote violations (expired-quote or overbilling rejections) in the last 90 days, counting the lab's record plus rejections in this session's gateway log.`,
  LICENCE_EXPIRING: `Facility licence expires within ${LICENCE_WARN_DAYS} days.`,
};

const VIOLATION_CODES = new Set(["QUOTE_EXPIRED", "PRICE_MISMATCH"]);
const KIND_ORDER: FlagKind[] = ["LICENCE_EXPIRING", "REPEAT_VIOLATION", "PRICE_SPIKE"];

const priceFor = (lab: Lab, test: TestCode, overrides?: PriceOverrides) =>
  overrides?.[lab.id]?.[test] ?? lab.tests[test]?.price;

const isPublicFree = (lab: Lab) => lab.kind === "government" || !!lab.freeUnderPublicScheme;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Rejections in the gateway log that count against a lab (confirm NACKs carry labId in the payload). */
export function logViolations(log: readonly LogEntry[], labId: string): number {
  let n = 0;
  for (const e of log) {
    if (e.action !== "NACK" || e.status !== "blocked") continue;
    const p = e.payload as { labId?: unknown; error?: { code?: unknown } } | undefined;
    if (p?.labId === labId && typeof p.error?.code === "string" && VIOLATION_CODES.has(p.error.code)) n++;
  }
  return n;
}

const DAY_MS = 86_400_000;

export function computeFlags(now: Date, opts: { log?: LogEntry[]; priceOverrides?: PriceOverrides } = {}): Flag[] {
  const verified = LABS.filter((l) => checkRegistry(l, now).ok);
  const flags: Flag[] = [];

  // PRICE_SPIKE: one flag per lab, listing every test over the threshold.
  for (const lab of verified) {
    if (isPublicFree(lab)) continue;
    const peers = verified.filter((l) => l.districtId === lab.districtId && !isPublicFree(l));
    const spikes: string[] = [];
    for (const test of Object.keys(lab.tests) as TestCode[]) {
      const price = priceFor(lab, test, opts.priceOverrides);
      if (price === undefined) continue;
      const peerPrices = peers.map((l) => priceFor(l, test, opts.priceOverrides)).filter((p): p is number => p !== undefined);
      if (peerPrices.length < 2) continue; // a median of one lab is the lab itself
      const med = median(peerPrices);
      if (med > 0 && price > med * PRICE_SPIKE_RATIO) {
        spikes.push(`${TESTS[test].short} ₹${price} is ${Math.round((price / med - 1) * 100)}% above the district median of ₹${med}`);
      }
    }
    if (spikes.length) {
      flags.push({ id: `PRICE_SPIKE:${lab.id}`, labId: lab.id, labName: lab.name, kind: "PRICE_SPIKE", rule: FLAG_RULES.PRICE_SPIKE, detail: `${spikes.join("; ")}.` });
    }
  }

  // REPEAT_VIOLATION
  for (const lab of verified) {
    const recorded = lab.metrics.quoteViolations90d ?? 0;
    const fromLog = opts.log ? logViolations(opts.log, lab.id) : 0;
    const total = recorded + fromLog;
    if (total >= REPEAT_VIOLATION_MIN) {
      const parts = [`${recorded} on record in the last 90 days`];
      if (fromLog) parts.push(`${fromLog} rejected in this session`);
      flags.push({ id: `REPEAT_VIOLATION:${lab.id}`, labId: lab.id, labName: lab.name, kind: "REPEAT_VIOLATION", rule: FLAG_RULES.REPEAT_VIOLATION, detail: `${total} quote violations (${parts.join(", ")}).` });
    }
  }

  // LICENCE_EXPIRING (registry treats the licence as valid through the end of that day, UTC)
  for (const lab of verified) {
    const until = lab.hfr.licenceValidUntil;
    if (!until) continue;
    const msLeft = new Date(`${until}T23:59:59Z`).getTime() - now.getTime();
    if (msLeft >= 0 && msLeft <= LICENCE_WARN_DAYS * DAY_MS) {
      const days = Math.floor(msLeft / DAY_MS);
      flags.push({ id: `LICENCE_EXPIRING:${lab.id}`, labId: lab.id, labName: lab.name, kind: "LICENCE_EXPIRING", rule: FLAG_RULES.LICENCE_EXPIRING, detail: `Licence (registry ${lab.hfr.id}) is valid until ${until}, ${days} day${days === 1 ? "" : "s"} from now. Renewal should be checked before it lapses and the lab drops out of search.` });
    }
  }

  return flags.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.labId.localeCompare(b.labId));
}
