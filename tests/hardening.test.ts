import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "../src/app/api/uhi/[action]/route";
import { computeFlags, logViolations } from "../src/lib/uhi/flags";
import {
  confirm,
  denyConsent,
  grantConsent,
  init,
  linkReport,
  requestAccess,
  requestRecord,
  revokeConsent,
  runScenario,
  search,
  select,
  status,
} from "../src/lib/uhi/gateway";
import { dispatch } from "../src/lib/uhi/dispatch";
import { canTransition, TRANSITIONS } from "../src/lib/uhi/machine";
import { hashString, idSource, mulberry32 } from "../src/lib/uhi/rng";
import { ContextSchema, UhiUnknownActionError, UhiValidationError } from "../src/lib/uhi/schemas";
import { DISTRICTS, DOCTOR, LABS, PINCODES, SEED_TODAY, inDays, labById } from "../src/lib/uhi/seed";
import type { Booking, LogEntry, OrderStatus } from "../src/lib/uhi/types";

const NOW = `${SEED_TODAY}T06:00:00.000Z`;
const ms = (iso: string, d: number) => new Date(new Date(iso).getTime() + d).toISOString();

/** Runs a full booking for `labId` and walks it to `upTo`. */
function bookTo(upTo: OrderStatus, labId = "lab-tulsi", now = NOW): Booking {
  const s = search({ test: "HBA1C", pincode: "990001", fulfillment: "home", now });
  const q = select({ transactionId: s.transactionId, labId, test: "HBA1C", now }).quote!;
  let b = confirm({ quote: q, slot: "Tomorrow 7:00–8:00", fulfillment: "home", patient: "Demo Patient (synthetic)", now }).booking!;
  const path: OrderStatus[] = ["ACCEPTED", "SAMPLE_COLLECTED", "REPORT_READY"];
  for (const next of path.slice(0, path.indexOf(upTo as never) + 1)) {
    const log = status({ booking: b, next, now });
    expect(log.at(-1)!.status).toBe("ok");
    b = { ...b, status: next };
  }
  return b;
}

// ---------------------------------------------------------------- seeded RNG
describe("seeded determinism", () => {
  afterEach(() => vi.restoreAllMocks());

  it("mulberry32 and hashString are deterministic and well spread", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("abc")).not.toBe(hashString("abd"));
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    expect(new Set(xs).size).toBe(5);
    const u = idSource("x").uuid();
    expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("same input gives byte-identical output for the whole booking flow", () => {
    const flow = () => {
      const s = search({ test: "CBC", pincode: "990002", fulfillment: "home", now: NOW });
      const sel = select({ transactionId: s.transactionId, labId: "lab-orbit", test: "CBC", now: NOW });
      const ini = init({ quote: sel.quote!, slot: "s", fulfillment: "home", now: NOW });
      const con = confirm({ quote: sel.quote!, slot: "s", fulfillment: "home", patient: "p", now: NOW });
      const st = status({ booking: con.booking!, next: "ACCEPTED", now: NOW });
      return { s, sel, ini, con, st, scen: runScenario("privacy", NOW) };
    };
    const random = vi.spyOn(Math, "random");
    const one = flow();
    expect(JSON.stringify(flow())).toBe(JSON.stringify(one));
    expect(random).not.toHaveBeenCalled();
    // a different `now` gives different ids
    const other = search({ test: "CBC", pincode: "990002", fulfillment: "home", now: ms(NOW, 1) });
    expect(other.transactionId).not.toBe(one.s.transactionId);
    // ids within one response are unique
    const ids = one.s.log.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("engine source contains no Math.random or crypto.randomUUID", () => {
    const dir = join(__dirname, "../src/lib/uhi");
    for (const f of readdirSync(dir)) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src, f).not.toMatch(/Math\.random\s*\(|randomUUID\s*\(/);
    }
  });

  it("every envelope context the engine emits matches the spec Context schema", () => {
    const b = bookTo("REPORT_READY");
    const logs: LogEntry[] = [
      ...search({ test: "HBA1C", pincode: "990001", fulfillment: "home", now: NOW }).log,
      ...status({ booking: { ...b, status: "CONFIRMED" }, next: "ACCEPTED", now: NOW, askedBySeeker: true }),
    ];
    let n = 0;
    for (const e of logs) {
      const ctx = (e.payload as { context?: unknown } | undefined)?.context;
      if (!ctx) continue;
      n++;
      expect(ContextSchema.safeParse(ctx).success, e.action).toBe(true);
    }
    expect(n).toBeGreaterThan(5);
    expect(ContextSchema.safeParse({ ...(logs[0].payload as { context: object }).context, action: "rate" }).success).toBe(false);
  });
});

// ---------------------------------------------------------------- API route
describe("API route hardening", () => {
  const call = (action: string, body: BodyInit | null) =>
    POST(new Request(`http://localhost/api/uhi/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body }), {
      params: Promise.resolve({ action }),
    });
  const noStack = (t: string) => expect(t).not.toMatch(/\n\s+at |stack|\.tsx?:\d+|node_modules|Error:/i);

  it("rejects a null body with 400 and no stack text", async () => {
    const r = await call("search", "null");
    expect(r.status).toBe(400);
    const t = await r.text();
    noStack(t);
    expect(JSON.parse(t).error.type).toBe("JSON-SCHEMA-ERROR");
  });

  it("rejects a string body, an array body and broken JSON with 400", async () => {
    for (const body of ['"hello"', "[1,2]", "{not json", ""]) {
      const r = await call("search", body);
      expect(r.status, body).toBe(400);
      noStack(await r.text());
    }
  });

  it("rejects a 40 KB body with 413", async () => {
    const big = JSON.stringify({ test: "CBC", pincode: "990001", fulfillment: "home", now: NOW, pad: "x".repeat(40 * 1024) });
    const r = await call("search", big);
    expect(r.status).toBe(413);
    noStack(await r.text());
  });

  it("rejects a bad pincode with 400 JSON-SCHEMA-ERROR / BAD_REQUEST and issues", async () => {
    const r = await call("search", JSON.stringify({ test: "CBC", pincode: "99000A", fulfillment: "home", now: NOW }));
    expect(r.status).toBe(400);
    const t = await r.text();
    noStack(t);
    const j = JSON.parse(t);
    expect(j.error).toMatchObject({ type: "JSON-SCHEMA-ERROR", code: "BAD_REQUEST" });
    expect(j.error.issues[0].path).toBe("pincode");
    expect(t).not.toContain("99000A"); // input values are never echoed
  });

  it("returns 404 for an unknown action", async () => {
    const r = await call("rate", JSON.stringify({ now: NOW }));
    expect(r.status).toBe(404);
    noStack(await r.text());
    const proto = await call("__proto__", JSON.stringify({ now: NOW }));
    expect(proto.status).toBe(404);
  });

  it("enforces bounds: unknown lab, unknown test, long strings, bad prices, bad now", async () => {
    const bad = [
      ["select", { transactionId: "t", labId: "lab-nope", test: "CBC", now: NOW }],
      ["search", { test: "MRI", pincode: "990001", fulfillment: "home", now: NOW }],
      ["search", { test: "CBC", pincode: "990001", fulfillment: "home", now: NOW, tag: "x".repeat(201) }],
      ["search", { test: "CBC", pincode: "990001", fulfillment: "home", now: NOW, priceOverrides: { "lab-tulsi": { CBC: 100001 } } }],
      ["search", { test: "CBC", pincode: "990001", fulfillment: "home", now: NOW, priceOverrides: { "lab-tulsi": { CBC: 12.5 } } }],
      ["search", { test: "CBC", pincode: "990001", fulfillment: "home", now: NOW, priceOverrides: { "lab-tulsi": { CBC: -1 } } }],
      ["search", { test: "CBC", pincode: "990001", fulfillment: "home", now: "yesterday" }],
      ["scenario", { id: "nope", now: NOW }],
    ] as const;
    for (const [action, body] of bad) {
      const r = await call(action, JSON.stringify(body));
      expect(r.status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
  });

  it("serves a valid request with 200 and matches the in-process engine exactly", async () => {
    const body = { test: "CBC", pincode: "990001", fulfillment: "home", now: NOW };
    const r = await call("search", JSON.stringify(body));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual(JSON.parse(JSON.stringify(dispatch("search", { ...body }))));
    const f = await call("flags", JSON.stringify({ now: NOW }));
    expect(f.status).toBe(200);
    expect((await f.json()).length).toBeGreaterThan(0);
  });

  it("dispatch() validates too, so the browser fallback enforces the same rules", () => {
    expect(() => dispatch("search", { test: "CBC", pincode: "12", fulfillment: "home", now: NOW })).toThrow(UhiValidationError);
    expect(() => dispatch("nope", { now: NOW })).toThrow(UhiUnknownActionError);
    expect(() => dispatch("link", { booking: bookTo("SAMPLE_COLLECTED"), now: NOW })).toThrow(UhiValidationError);
    const linked = dispatch("link", { booking: bookTo("REPORT_READY"), now: NOW }) as ReturnType<typeof linkReport>;
    expect(linked.audit[0].action).toBe("REPORT_LINKED");
  });
});

// ---------------------------------------------------------------- state machine
describe("order and quote state machine", () => {
  it("allows only the documented transitions", () => {
    const all: OrderStatus[] = ["CONFIRMED", "ACCEPTED", "DECLINED", "SAMPLE_COLLECTED", "REPORT_READY"];
    const legal = new Set(["CONFIRMED>ACCEPTED", "CONFIRMED>DECLINED", "ACCEPTED>SAMPLE_COLLECTED", "SAMPLE_COLLECTED>REPORT_READY"]);
    for (const a of all) for (const b of all) expect(canTransition(a, b), `${a}>${b}`).toBe(legal.has(`${a}>${b}`));
    expect(TRANSITIONS.DECLINED).toEqual([]);
    expect(TRANSITIONS.REPORT_READY).toEqual([]);
  });

  it("status() returns a single blocked ILLEGAL_TRANSITION entry for an illegal move", () => {
    const b = bookTo("CONFIRMED");
    for (const [from, to] of [
      ["CONFIRMED", "REPORT_READY"],
      ["CONFIRMED", "SAMPLE_COLLECTED"],
      ["DECLINED", "ACCEPTED"],
      ["REPORT_READY", "SAMPLE_COLLECTED"],
      ["ACCEPTED", "ACCEPTED"],
    ] as [OrderStatus, OrderStatus][]) {
      const log = status({ booking: { ...b, status: from }, next: to, now: NOW, askedBySeeker: true });
      expect(log).toHaveLength(1);
      expect(log[0].status).toBe("blocked");
      expect((log[0].payload as { error: { code: string } }).error.code).toBe("ILLEGAL_TRANSITION");
    }
  });

  it("rejects a reused quote with QUOTE_ALREADY_USED", () => {
    const q = select({ transactionId: "t-used", labId: "lab-tulsi", test: "CBC", now: NOW }).quote!;
    const q2 = select({ transactionId: "t-used-2", labId: "lab-tulsi", test: "CBC", now: NOW }).quote!;
    expect(q.quoteId).toMatch(/^QT-/);
    expect(q2.quoteId).not.toBe(q.quoteId);
    const base = { quote: q, slot: "x", fulfillment: "home" as const, patient: "p", now: NOW };
    const first = confirm({ ...base, usedQuoteIds: [] });
    expect(first.ok).toBe(true);
    const again = confirm({ ...base, usedQuoteIds: [q2.quoteId, q.quoteId] });
    expect(again.ok).toBe(false);
    expect(again.code).toBe("QUOTE_ALREADY_USED");
    expect(again.booking).toBeUndefined();
  });

  it("accepts a confirm exactly at validUntil and rejects it 1 ms later", () => {
    const q = select({ transactionId: "t-edge", labId: "lab-tulsi", test: "CBC", now: NOW }).quote!;
    const base = { quote: q, slot: "x", fulfillment: "home" as const, patient: "p" };
    expect(confirm({ ...base, now: q.validUntil }).ok).toBe(true);
    const late = confirm({ ...base, now: ms(q.validUntil, 1) });
    expect(late.ok).toBe(false);
    expect(late.code).toBe("QUOTE_EXPIRED");
  });

  it("defaults to pay at collection and supports UPI", () => {
    const q = select({ transactionId: "t-pay", labId: "lab-tulsi", test: "CBC", now: NOW }).quote!;
    const base = { quote: q, slot: "x", fulfillment: "home" as const, patient: "p", now: NOW };
    const c = confirm(base);
    expect(c.booking!.paymentMode).toBe("collection");
    expect(c.log[0].plain).toContain("pay at sample collection (simulated)");
    const u = confirm({ ...base, paymentMode: "upi" });
    expect(u.booking!.paymentMode).toBe("upi");
    expect(u.log[0].plain).toContain("UPI (simulated)");
  });
});

// ---------------------------------------------------------------- consent model
describe("consent model (lab links, doctor needs consent)", () => {
  it("linkReport needs no consent and is audited as REPORT_LINKED", () => {
    const b = bookTo("REPORT_READY");
    const r = linkReport({ booking: b, now: NOW });
    expect(r.record.orderId).toBe(b.orderId);
    expect(r.record.consentId).toBeUndefined();
    expect(r.audit.map((a) => a.action)).toEqual(["REPORT_LINKED"]);
    expect(r.log).toHaveLength(1);
    expect(r.log[0]).toMatchObject({ from: "Tulsi Path Lab", to: "Patient health record", status: "ok" });
    expect(r.log[0].plain).toMatch(/linked the HbA1c report .* to the patient's ABHA-linked record/);
  });

  it("a doctor is blocked without consent, allowed after grant, blocked after revoke", () => {
    const { record } = linkReport({ booking: bookTo("REPORT_READY"), now: NOW });
    const ask = (consents: Parameters<typeof requestRecord>[0]["consents"], at = NOW) =>
      requestRecord({ record, requesterId: DOCTOR.id, requesterName: DOCTOR.name, consents, now: at });

    const before = ask([]);
    expect(before.allowed).toBe(false);
    expect(before.audit.action).toBe("ACCESS_BLOCKED");

    const g = grantConsent({ record, requesterId: DOCTOR.id, requesterName: DOCTOR.name, durationDays: 7, now: NOW });
    expect(g.consent).toMatchObject({ recordId: record.id, dataType: "DiagnosticReport", purpose: "View your HbA1c report for a follow-up consultation" });
    expect(g.audit[0].action).toBe("CONSENT_GRANTED");
    const during = ask([g.consent]);
    expect(during.allowed).toBe(true);
    expect(during.audit.action).toBe("DATA_SHARED");

    // consent is scoped: another requester, or the same doctor after expiry, is blocked
    expect(requestAccess({ requesterId: "lab-orbit", requesterName: "Orbit", dataType: "DiagnosticReport", consents: [g.consent], now: NOW }).allowed).toBe(false);
    expect(ask([g.consent], ms(g.consent.expiresAt, 1)).allowed).toBe(false);

    const rv = revokeConsent(g.consent, NOW);
    expect(rv.audit.action).toBe("CONSENT_REVOKED");
    expect(ask([rv.consent]).allowed).toBe(false);

    const d = denyConsent({ record, requesterName: DOCTOR.name, now: NOW });
    expect(d.action).toBe("CONSENT_DENIED");
  });

  it("a consent for one record does not open another record", () => {
    const r1 = linkReport({ booking: bookTo("REPORT_READY"), now: NOW }).record;
    const r2 = linkReport({ booking: bookTo("REPORT_READY", "lab-orbit", ms(NOW, 5)), now: NOW }).record;
    expect(r1.id).not.toBe(r2.id);
    const g = grantConsent({ record: r1, requesterId: DOCTOR.id, requesterName: DOCTOR.name, durationDays: 7, now: NOW });
    expect(requestRecord({ record: r2, requesterId: DOCTOR.id, requesterName: DOCTOR.name, consents: [g.consent], now: NOW }).allowed).toBe(false);
  });
});

// ---------------------------------------------------------------- seed realism
describe("seed realism and synthetic-data safety", () => {
  it("keeps lab ids, uses fictional names and synthetic districts", () => {
    expect(LABS.map((l) => l.id)).toEqual([
      "lab-tulsi", "lab-orbit", "lab-dh", "lab-pinecone", "lab-kestrel", "lab-sprout",
      "lab-cheapcheck", "lab-ghostline", "lab-vdh", "lab-banyan", "lab-dustroad",
    ]);
    expect(labById("lab-cheapcheck")!.name).toBe("CheapCheck Diagnostics");
    expect(labById("lab-dustroad")!.name).toBe("Dustroad Collection Point");
    expect(DISTRICTS.nagarpur.name).toBe("Nagarpur (synthetic, urban)");
    expect(DISTRICTS.vanpur.name).toBe("Vanpur (synthetic, rural)");
    for (const l of LABS) expect(PINCODES.find((p) => p.code === l.pincode)!.area, l.id).toBe(l.area);
    expect(PINCODES.find((p) => p.code === "991009")!.area).toBe("Block D (no labs yet)");
  });

  it("public labs are free under the public scheme and show as free in search", () => {
    for (const id of ["lab-dh", "lab-vdh"]) {
      const lab = labById(id)!;
      expect(lab.freeUnderPublicScheme).toBe(true);
      for (const t of Object.values(lab.tests)) expect(t!.price).toBe(0);
    }
    expect(LABS.filter((l) => l.freeUnderPublicScheme).map((l) => l.id).sort()).toEqual(["lab-dh", "lab-vdh"]);
    const w = search({ test: "CBC", pincode: "990001", fulfillment: "walkin", now: NOW });
    const dh = w.offers.find((o) => o.labId === "lab-dh")!;
    expect(dh.price).toBe(0);
    expect(w.log.find((e) => e.action === "on_search" && e.from === labById("lab-dh")!.name)!.plain).toContain("free");
  });

  it("scenario texts use the new names", () => {
    expect(runScenario("fraud", NOW).outcome).toContain("CheapCheck Diagnostics");
    const p = runScenario("privacy", NOW);
    expect(p.wrong).toContain("Orbit Diagnostics");
    expect(p.audit.map((a) => a.action)).toEqual(["REPORT_LINKED", "CONSENT_GRANTED", "ACCESS_BLOCKED"]);
    const g = runScenario("pricegaming", NOW);
    expect(g.wrong).toContain("Orbit Diagnostics");
    expect(g.wrong).toContain("₹550");
    expect(g.wrong).toContain("₹650");
    expect(runScenario("coldstart", NOW).wrong).toContain("Block D");
  });
});

// ---------------------------------------------------------------- flags
describe("rule-based flags", () => {
  const now = new Date(NOW);
  const flags = computeFlags(now);
  const of = (labId: string) => flags.filter((f) => f.labId === labId).map((f) => f.kind);

  it("PRICE_SPIKE fires on seed data and ignores free public labs", () => {
    const spike = flags.find((f) => f.kind === "PRICE_SPIKE" && f.labId === "lab-orbit")!;
    expect(spike).toBeDefined();
    expect(spike.detail).toContain("HbA1c ₹550");
    expect(spike.rule).toContain("25%");
    expect(of("lab-dh")).toEqual([]);
    expect(of("lab-vdh")).toEqual([]);
  });

  it("REPEAT_VIOLATION fires on recorded violations and on NACKs in the log", () => {
    const rep = flags.find((f) => f.kind === "REPEAT_VIOLATION")!;
    expect(rep.labId).toBe("lab-pinecone");
    expect(rep.rule).toMatch(/2 or more/);
    expect(of("lab-orbit")).not.toContain("REPEAT_VIOLATION"); // 1 on record only
    const log = runScenario("pricegaming", NOW).log;
    expect(logViolations(log, "lab-orbit")).toBe(2);
    expect(computeFlags(now, { log }).some((f) => f.kind === "REPEAT_VIOLATION" && f.labId === "lab-orbit")).toBe(true);
  });

  it("LICENCE_EXPIRING fires for a licence ending within 30 days", () => {
    const lic = flags.find((f) => f.kind === "LICENCE_EXPIRING")!;
    expect(lic.labId).toBe("lab-kestrel");
    expect(lic.rule).toContain("30 days");
    expect(lic.detail).toContain(inDays(23));
    expect(computeFlags(new Date(Date.parse(NOW) - 30 * 86_400_000)).some((f) => f.kind === "LICENCE_EXPIRING")).toBe(false);
  });

  it("does not flag a clean lab or any unverified lab", () => {
    expect(of("lab-tulsi")).toEqual([]);
    for (const id of ["lab-cheapcheck", "lab-ghostline", "lab-dustroad"]) expect(of(id)).toEqual([]);
    // a price override can create a spike for an otherwise clean lab
    expect(computeFlags(now, { priceOverrides: { "lab-tulsi": { CBC: 900 } } }).some((f) => f.labId === "lab-tulsi" && f.kind === "PRICE_SPIKE")).toBe(true);
  });
});
