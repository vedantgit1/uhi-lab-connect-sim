// Lab service record score (0-100). OUR PROPOSAL, not an ABDM or UHI rule.
//
// score = 100 x (0.40 T + 0.35 P + 0.25 C)
// NABL accreditation is shown as a separate badge and is NOT in the score: most public
// labs are not NABL-accredited, and a public network should not rank its own free labs
// last for that reason alone.
//   T = share of reports delivered within the promised turnaround
//   P = share of bills that matched the accepted quote
//   C = 1 - min(complaints per 100 bookings / 5, 1)
// Guardrail 1: T, P and C are shrunk toward network averages until a lab has
//   about 30 completed bookings, so a new lab with 8 perfect jobs cannot top the list.
// Guardrail 2: only ratings tied to a completed UHI transaction_id count, and
//   ratings carry at most 10% weight, so buying fake reviews barely moves rank.
import type { Lab } from "./types";

export const WEIGHTS = { onTime: 0.4, price: 0.35, complaints: 0.25 };
export const PRIOR_N = 30;
export const NETWORK_PRIOR = { onTime: 0.85, price: 0.9, complaints: 0.8 };

export interface TrustBreakdown {
  score: number;
  provisional: boolean;
  parts: { onTime: number; price: number; complaints: number };
}

const shrink = (x: number, prior: number, n: number) => (n * x + PRIOR_N * prior) / (n + PRIOR_N);

export function trustScore(lab: Lab): TrustBreakdown {
  const n = lab.metrics.completedBookings90d;
  const onTime = shrink(lab.metrics.onTimeRate, NETWORK_PRIOR.onTime, n);
  const price = shrink(lab.metrics.priceAdherence, NETWORK_PRIOR.price, n);
  const complaintsRaw = 1 - Math.min(lab.metrics.complaintsPer100 / 5, 1);
  const complaints = shrink(complaintsRaw, NETWORK_PRIOR.complaints, n);
  const score =
    100 *
    (WEIGHTS.onTime * onTime +
      WEIGHTS.price * price +
      WEIGHTS.complaints * complaints);
  return {
    score: Math.round(score),
    provisional: n < PRIOR_N,
    parts: { onTime, price, complaints },
  };
}

// ---- Gaming simulation: a lab buys fake 5-star reviews ----

/** Naive, rating-heavy ranking (40% trust, 60% stars), every review counted. */
export function naiveScore(lab: Lab, fakeReviews: number): number {
  const { rating, ratingCount } = lab.metrics;
  const avg = (rating * ratingCount + 5 * fakeReviews) / (ratingCount + fakeReviews);
  return Math.round(0.4 * trustScore(lab).score + 0.6 * (avg / 5) * 100);
}

/** Guarded: reviews without a completed transaction_id are dropped, the rest are
 * shrunk toward 4.0 stars (k = 50) and weighted at 10%. fakeReviews has no effect. */
export function guardedScore(lab: Lab, fakeReviews: number): number {
  void fakeReviews; // dropped: no matching transaction_id in the gateway log
  const { rating, ratingCount } = lab.metrics;
  const k = 50;
  const shrunk = (rating * ratingCount + 4.0 * k) / (ratingCount + k);
  return Math.round(0.9 * trustScore(lab).score + 0.1 * (shrunk / 5) * 100);
}

export function rankLabs(labs: Lab[], scorer: (l: Lab) => number): { lab: Lab; score: number; rank: number }[] {
  return labs
    .map((lab) => ({ lab, score: scorer(lab) }))
    .sort((a, b) => b.score - a.score || a.lab.name.localeCompare(b.lab.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}
