import { describe, expect, it } from "vitest";
import { confirm, grantConsent, linkReport, requestAccess, revokeConsent, runScenario, search, select, status } from "../src/lib/uhi/gateway";
import { checkRegistry, verifiedLabs } from "../src/lib/uhi/registry";
import { DOCTOR, LABS, SEED_TODAY, inDays, labById } from "../src/lib/uhi/seed";
import { guardedScore, naiveScore, rankLabs, trustScore } from "../src/lib/uhi/trust";

const NOW = `${SEED_TODAY}T06:00:00.000Z`;
const at = (min: number) => new Date(Date.parse(NOW) + min * 60_000).toISOString();
const nagarpurVerified = () => verifiedLabs(LABS.filter((l) => l.districtId === "nagarpur"), new Date(NOW));

describe("registry filtering", () => {
  it("rejects expired, unregistered and suspended labs", () => {
    expect(checkRegistry(labById("lab-cheapcheck")!, new Date(NOW)).ok).toBe(false);
    expect(checkRegistry(labById("lab-ghostline")!, new Date(NOW)).ok).toBe(false);
    expect(checkRegistry(labById("lab-dustroad")!, new Date(NOW)).ok).toBe(false);
    expect(checkRegistry(labById("lab-tulsi")!, new Date(NOW)).ok).toBe(true);
  });
  it("drops a verified lab once its licence date passes", () => {
    expect(checkRegistry(labById("lab-pinecone")!, new Date(inDays(221) + "T00:00:00Z")).ok).toBe(false);
  });
  it("never returns an unverified lab in search results", () => {
    for (const pincode of ["990001", "990002", "990003", "990004", "991001", "991002"]) {
      const r = search({ test: "CBC", pincode, fulfillment: "home", now: NOW });
      const ids = r.offers.map((o) => o.labId);
      expect(ids).not.toContain("lab-cheapcheck");
      expect(ids).not.toContain("lab-ghostline");
      expect(ids).not.toContain("lab-dustroad");
    }
  });
});

describe("gateway routing", () => {
  it("routes search through the gateway and broadcasts only to verified labs", () => {
    const r = search({ test: "HBA1C", pincode: "990001", fulfillment: "home", now: NOW });
    const first = r.log[0];
    expect(first.action).toBe("search");
    expect(first.to).toBe("UHI Gateway");
    const broadcast = r.log.find((e) => e.action === "search (broadcast)")!;
    expect(broadcast.to).toBe(`${nagarpurVerified().length} verified labs`);
    expect(r.offers.length).toBeGreaterThan(0);
    expect(r.log.filter((e) => e.action === "on_search")).toHaveLength(r.offers.length);
    // every on_search carries the same transaction id as the search
    const txn = (first.payload as { context: { transaction_id: string } }).context.transaction_id;
    for (const e of r.log.filter((x) => x.action === "on_search")) {
      expect((e.payload as { context: { transaction_id: string } }).context.transaction_id).toBe(txn);
    }
  });
  it("sends select directly to the provider, not through the gateway", () => {
    const s = select({ transactionId: "t1", labId: "lab-tulsi", test: "HBA1C", now: NOW });
    expect(s.log[0].action).toBe("select");
    expect(s.log[0].to).toBe("Tulsi Path Lab");
    expect(s.log.every((e) => e.to !== "UHI Gateway")).toBe(true);
    expect(s.quote!.ttl).toBe("PT15M");
  });
  it("respects home-collection and radius filters", () => {
    const r = search({ test: "HBA1C", pincode: "990001", fulfillment: "home", now: NOW });
    expect(r.offers.map((o) => o.labId)).not.toContain("lab-dh"); // no home collection
    const w = search({ test: "HBA1C", pincode: "990001", fulfillment: "walkin", now: NOW });
    expect(w.offers.map((o) => o.labId)).toContain("lab-dh");
  });
  it("returns a cold-start fallback when no lab serves the pincode", () => {
    const r = search({ test: "HBA1C", pincode: "991009", fulfillment: "home", now: NOW });
    expect(r.offers).toHaveLength(0);
    expect(r.coldStart?.nearest[0].labId).toBe("lab-banyan");
  });
  it("rejects an expired quote and an overbill", () => {
    const q = select({ transactionId: "t2", labId: "lab-orbit", test: "HBA1C", now: NOW }).quote!;
    const base = { quote: q, slot: "x", fulfillment: "home" as const, patient: "p" };
    expect(confirm({ ...base, now: at(20) }).code).toBe("QUOTE_EXPIRED");
    expect(confirm({ ...base, now: at(5), billedAmount: 650 }).code).toBe("PRICE_MISMATCH");
    expect(confirm({ ...base, now: at(5) }).ok).toBe(true);
  });
  it("runs all four scenarios with guardrails holding", () => {
    for (const id of ["fraud", "coldstart", "pricegaming", "privacy"] as const) {
      expect(runScenario(id, NOW).outcomeOk).toBe(true);
    }
  });
});

describe("consent", () => {
  it("blocks access without consent and after revocation", () => {
    const q = select({ transactionId: "t3", labId: "lab-tulsi", test: "HBA1C", now: NOW }).quote!;
    let b = confirm({ quote: q, slot: "x", fulfillment: "home", patient: "p", now: NOW }).booking!;
    for (const next of ["ACCEPTED", "SAMPLE_COLLECTED", "REPORT_READY"] as const) {
      expect(status({ booking: b, next, now: NOW })[0].status).toBe("ok");
      b = { ...b, status: next };
    }
    const { record } = linkReport({ booking: b, now: NOW });
    const g = grantConsent({ record, requesterId: DOCTOR.id, requesterName: DOCTOR.name, durationDays: 30, now: NOW });
    const ask = (consents = [g.consent]) =>
      requestAccess({ requesterId: DOCTOR.id, requesterName: DOCTOR.name, dataType: "DiagnosticReport", consents, now: NOW }).allowed;
    expect(ask()).toBe(true);
    expect(ask([revokeConsent(g.consent, NOW).consent])).toBe(false);
    expect(requestAccess({ requesterId: "lab-orbit", requesterName: "C", dataType: "DiagnosticReport", consents: [g.consent], now: NOW }).allowed).toBe(false);
  });
});

describe("trust score", () => {
  it("stays within 0..100 and does not depend on NABL status", () => {
    for (const l of LABS) {
      const s = trustScore(l).score;
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(100);
    }
    const sai = labById("lab-tulsi")!;
    expect(trustScore(sai).score).toBe(trustScore({ ...sai, nabl: true }).score);
    // a free public lab is not ranked last
    const pub = trustScore(labById("lab-dh")!).score;
    expect(LABS.filter((l) => l.districtId === "nagarpur" && l.hfr.status === "verified").some((l) => trustScore(l).score < pub)).toBe(true);
  });
  it("marks low-volume labs provisional and shrinks their perfect record", () => {
    const ankur = trustScore(labById("lab-sprout")!);
    expect(ankur.provisional).toBe(true);
    expect(ankur.parts.onTime).toBeLessThan(1);
  });
  it("fake reviews lift a lab under the naive formula but not under the guarded one", () => {
    const labs = nagarpurVerified();
    const rankOf = (rows: ReturnType<typeof rankLabs>) => rows.find((r) => r.lab.id === "lab-pinecone")!.rank;
    const naive0 = rankOf(rankLabs(labs, (l) => naiveScore(l, 0)));
    const naive400 = rankOf(rankLabs(labs, (l) => naiveScore(l, l.id === "lab-pinecone" ? 400 : 0)));
    const g0 = rankOf(rankLabs(labs, (l) => guardedScore(l, 0)));
    const g400 = rankOf(rankLabs(labs, (l) => guardedScore(l, l.id === "lab-pinecone" ? 400 : 0)));
    expect(naive0 - naive400).toBeGreaterThanOrEqual(2);
    expect(g400).toBe(g0);
  });
});
