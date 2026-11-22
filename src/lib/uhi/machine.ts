// Order and quote state machine. The UHI spec names the order states but leaves
// the allowed transitions to the network; this table is our proposal.
//
//   CONFIRMED -> ACCEPTED | DECLINED
//   ACCEPTED -> SAMPLE_COLLECTED
//   SAMPLE_COLLECTED -> REPORT_READY
//   DECLINED, REPORT_READY: terminal
import type { OrderStatus, Quote } from "./types";

export const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  CONFIRMED: ["ACCEPTED", "DECLINED"],
  ACCEPTED: ["SAMPLE_COLLECTED"],
  SAMPLE_COLLECTED: ["REPORT_READY"],
  DECLINED: [],
  REPORT_READY: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function isTerminal(s: OrderStatus): boolean {
  return TRANSITIONS[s].length === 0;
}

export type QuoteCode = "QUOTE_ALREADY_USED" | "QUOTE_EXPIRED";

/**
 * A quote can be confirmed once, up to and including its validUntil instant.
 * One millisecond later it is expired.
 */
export function checkQuote(quote: Quote, now: Date, usedQuoteIds: readonly string[] = []): QuoteCode | null {
  if (usedQuoteIds.includes(quote.quoteId)) return "QUOTE_ALREADY_USED";
  if (now.getTime() > new Date(quote.validUntil).getTime()) return "QUOTE_EXPIRED";
  return null;
}
