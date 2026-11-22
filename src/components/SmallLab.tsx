"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import Spinner from "@/components/ui/Spinner";
import { uhi } from "@/lib/client";
import { addLog, setState, updateBooking, useApp } from "@/lib/store";
import { SMALL_LAB_ID, TESTS, labById } from "@/lib/uhi/seed";
import type { Booking, LogEntry, OrderStatus, TestCode } from "@/lib/uhi/types";

const lab = labById(SMALL_LAB_ID)!;
const nowIso = () => new Date().toISOString();

const DEMO: Booking[] = [
  { orderId: "SIM-ORD-DEMO01", transactionId: "demo-txn-1", labId: lab.id, labName: lab.name, test: "CBC", price: 250, fulfillment: "walkin", slot: "Today 11:00", patient: "Rahul (synthetic)", status: "CONFIRMED", paymentMode: "collection", createdAt: "" },
  { orderId: "SIM-ORD-DEMO02", transactionId: "demo-txn-2", labId: lab.id, labName: lab.name, test: "LIPID", price: 520, fulfillment: "home", slot: "Today 7:00–8:00", patient: "Meena (synthetic)", assistedBy: "SIM-ASHA-0388", status: "SAMPLE_COLLECTED", paymentMode: "collection", createdAt: "" },
];

const STATUS_CHIP: Record<OrderStatus, string> = {
  CONFIRMED: "chip-warn",
  ACCEPTED: "chip-info",
  DECLINED: "chip-bad",
  SAMPLE_COLLECTED: "chip-info",
  REPORT_READY: "chip-ok",
};

export default function SmallLab() {
  const app = useApp();
  const [tab, setTab] = useState<"bookings" | "prices" | "join">("bookings");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!app.bookings.some((b) => b.orderId === DEMO[0].orderId)) {
      const stamp = new Date().toISOString(); // demo bookings are dated "today", never stale
      setState((s) => ({ ...s, bookings: [...DEMO.map((b) => ({ ...b, createdAt: stamp })), ...s.bookings] }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mine = app.bookings.filter((b) => b.labId === lab.id).slice().reverse();

  async function move(b: Booking, next: OrderStatus, file?: string) {
    setBusy(b.orderId);
    const log = await uhi<LogEntry[]>("status", { booking: b, next, now: nowIso() });
    addLog(log);
    updateBooking(b.orderId, { status: next, ...(file ? { reportFile: file } : {}) });
    setBusy(null);
  }

  return (
    <div className="space-y-4">
      <PageHeader eyebrow="Provider app (HSPA), hosted" title="Small-lab console">
        {lab.name}, a two-technician lab in {lab.area}. It runs entirely in a phone or desktop browser: no software to install and no API integration.
        The network would host the provider app (HSPA) for labs like this. Hosting it is our proposal.
      </PageHeader>
      <div role="tablist" aria-label="Console sections" className="grid min-h-11 grid-cols-3 gap-1 rounded-control border border-input bg-surface p-1 sm:inline-grid sm:min-w-[30rem]">
        {(
          [
            ["bookings", `Bookings (${mine.length})`],
            ["prices", "Prices"],
            ["join", "How a lab joins"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            className={`min-h-9 rounded-[9px] px-2 text-sm leading-tight font-semibold transition-colors duration-[120ms] ${tab === k ? "bg-primary text-white shadow-sm" : "text-ink hover:bg-bg"}`}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "bookings" && (
        <ul className="space-y-3" data-testid="lab-bookings">
          {mine.length === 0 && <li className="muted">No bookings yet. Book {lab.name} on the Book a test screen.</li>}
          {mine.map((b) => (
            <li key={b.orderId} className="card">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{TESTS[b.test].short}</span>
                <span className={STATUS_CHIP[b.status]}>{b.status.replace("_", " ").toLowerCase()}</span>
                <span className="font-mono text-sm text-subtle">{b.orderId}</span>
              </div>
              <p className="mt-1 text-base">
                {b.patient} · {b.fulfillment === "home" ? "Home collection" : "Walk-in"} · {b.slot} ·{" "}
                {b.price === 0 ? "free (public facility)" : b.paymentMode === "upi" ? `₹${b.price} paid by UPI (simulated)` : `₹${b.price} due at collection`}
                {b.assistedBy && <> · booked by frontline worker {b.assistedBy}</>}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {busy === b.orderId && <Spinner label="Sending update" />}
                {b.status === "CONFIRMED" && (
                  <>
                    <button type="button" className="btn" disabled={busy === b.orderId} onClick={() => move(b, "ACCEPTED")}>
                      Accept
                    </button>
                    <button type="button" className="btn-danger" disabled={busy === b.orderId} onClick={() => move(b, "DECLINED")}>
                      Cancel and refund
                    </button>
                  </>
                )}
                {b.status === "ACCEPTED" && (
                  <button type="button" className="btn" disabled={busy === b.orderId} onClick={() => move(b, "SAMPLE_COLLECTED")}>
                    Mark sample collected
                  </button>
                )}
                {b.status === "SAMPLE_COLLECTED" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn-secondary cursor-pointer">
                      Upload report file
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) move(b, "REPORT_READY", f.name);
                        }}
                      />
                    </label>
                    <button type="button" className="btn" disabled={busy === b.orderId} onClick={() => move(b, "REPORT_READY", "synthetic-report.pdf")}>
                      Use synthetic report
                    </button>
                  </div>
                )}
                {b.status === "REPORT_READY" && (
                  <p className="text-sm">
                    Report attached ({b.reportFile ?? "file"}). The lab links it to the patient&apos;s health record, where only the patient can see it
                    until she agrees to share it. The file stays in this browser.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {tab === "prices" && <Prices />}

      {tab === "join" && (
        <div className="card space-y-2 text-sm">
          <h2 className="h2">What a small lab needs to go live</h2>
          <ol className="list-decimal space-y-1 pl-5">
            <li>A Health Facility Registry ID with a valid licence. The gateway checks it at search, and seeker apps re-check it before confirming. Licence data itself comes from the state authority; holding it in the registry is our assumption.</li>
            <li>A phone with a browser, and a UPI ID for payouts.</li>
            <li>A price list and turnaround times, entered on the Prices tab.</li>
            <li>A named person who answers grievances within the district&apos;s deadline.</li>
          </ol>
          <p>
            No API work: the hosted provider app speaks UHI (<code>on_search</code>, <code>on_select</code>, <code>on_init</code>,{" "}
            <code>on_confirm</code>, <code>on_status</code>) on the lab&apos;s behalf. Hosting it is <span className="chip-proposal">our proposal</span>, and
            who would host it is discussed on{" "}
            <Link href="/ownership" className="link">
              Ownership
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  );
}

function Prices() {
  const app = useApp();
  const codes = Object.keys(lab.tests) as TestCode[];
  const current = (c: TestCode) => app.priceOverrides[lab.id]?.[c] ?? lab.tests[c]!.price;
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(codes.map((c) => [c, String(current(c))])));
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const next: Partial<Record<TestCode, number>> = {};
        for (const c of codes) {
          const v = Math.round(Number(draft[c]));
          if (Number.isFinite(v) && v > 0) next[c] = v;
        }
        setState((s) => ({ ...s, priceOverrides: { ...s.priceOverrides, [lab.id]: next } }));
        addLog([
          {
            id: `log-price-${Date.now()}`,
            at: nowIso(),
            from: lab.name,
            to: "Hosted provider app",
            action: "catalog update",
            plain: `${lab.name} updated its price list. New quotes (on_select) use the new prices. Quotes already issued keep their price until their ttl ends.`,
            status: "info",
            payload: next,
          },
        ]);
        setSaved(true);
      }}
    >
      <h2 className="h2">Price list</h2>
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th className="py-1">Test</th>
            <th className="py-1">Turnaround</th>
            <th className="py-1">Price (₹)</th>
          </tr>
        </thead>
        <tbody>
          {codes.map((c) => (
            <tr key={c} className="border-t border-border">
              <td className="py-1">{TESTS[c].short}</td>
              <td className="py-1">{lab.tests[c]!.tatHours} h</td>
              <td className="py-1">
                <label className="sr-only" htmlFor={`p-${c}`}>
                  Price for {TESTS[c].short}
                </label>
                <input
                  id={`p-${c}`}
                  className="field !mt-0 w-28"
                  inputMode="numeric"
                  value={draft[c]}
                  onChange={(e) => {
                    setSaved(false);
                    setDraft((d) => ({ ...d, [c]: e.target.value }));
                  }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="btn">Save prices</button>
      {saved && (
        <p role="status" className="text-sm font-semibold text-ok">
          Saved. Search again on the Book a test screen to see the new price.
        </p>
      )}
    </form>
  );
}
