"use client";
// Simulated USSD/SMS menu for basic phones. The dial code is a placeholder;
// no real short code is implied.
import { useState } from "react";
import { search } from "@/lib/uhi/gateway";
import { TESTS } from "@/lib/uhi/seed";
import type { Offer, TestCode } from "@/lib/uhi/types";

const rs = (n: number) => (n === 0 ? "Free" : `Rs${n}`);

type Screen = "idle" | "main" | "test" | "pin" | "labs" | "confirm" | "done" | "reports";
const TEST_MENU: TestCode[] = ["CBC", "HBA1C", "THYROID", "FBS"];

export default function Ussd() {
  const [screen, setScreen] = useState<Screen>("idle");
  const [input, setInput] = useState("");
  const [test, setTest] = useState<TestCode>("HBA1C");
  const [offers, setOffers] = useState<Offer[]>([]);
  const [pick, setPick] = useState<Offer | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const text: Record<Screen, string> = {
    idle: "Dial *SIM# to start\n(placeholder code)",
    main: "UHI Lab (SIM)\n1 Book lab test\n2 My reports\n0 Exit",
    test: "Choose test\n" + TEST_MENU.map((c, i) => `${i + 1} ${TESTS[c].short}`).join("\n") + "\n0 Back",
    pin: "Enter your 6-digit pincode\n(try 990001 or 991009)",
    labs:
      offers.length === 0
        ? "No lab near you yet.\n1 Ask ASHA worker to book\n0 Back"
        : "Labs near you\n" + offers.map((o, i) => `${i + 1} ${o.labName.slice(0, 17)} ${rs(o.price)}`).join("\n") + "\n0 Back",
    confirm: pick ? `${pick.labName}\n${TESTS[pick.test].short} ${rs(pick.price)}\nHome collection, pay at door\n1 Confirm\n0 Back` : "",
    done: "Booked. You will get an SMS.\n0 Main menu",
    reports: "Your lab links reports\nto your record. A doctor\nsees one only if you\nreply YES to the SMS.\n0 Back",
  };

  function send(v: string) {
    setInput("");
    if (screen === "idle") return setScreen("main");
    if (v === "0") return setScreen(screen === "main" ? "idle" : "main");
    if (screen === "main") {
      if (v === "1") return setScreen("test");
      if (v === "2") return setScreen("reports");
    }
    if (screen === "test") {
      const c = TEST_MENU[Number(v) - 1];
      if (c) {
        setTest(c);
        return setScreen("pin");
      }
    }
    if (screen === "pin" && /^\d{6}$/.test(v)) {
      const r = search({ test, pincode: v, fulfillment: "home", now: new Date().toISOString() });
      setOffers([...r.offers].sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 3));
      return setScreen("labs");
    }
    if (screen === "labs") {
      if (offers.length === 0 && v === "1") {
        setMsg("UHI-SIM: Your request is sent to ASHA worker SIM-ASHA-0421. She will call you to book with your consent.");
        return setScreen("done");
      }
      const o = offers[Number(v) - 1];
      if (o) {
        setPick(o);
        return setScreen("confirm");
      }
    }
    if (screen === "confirm" && v === "1" && pick) {
      setMsg(
        `UHI-SIM: Booked ${TESTS[pick.test].short} with ${pick.labName}, tomorrow 7-8am, ${rs(pick.price)}, pay at collection. The lab will link your report to your health record. Reply STOP to cancel.`,
      );
      return setScreen("done");
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="mx-auto w-64 rounded-[2rem] border-4 border-[#1e293b] bg-[#1e293b] p-3">
        <div className="h-48 overflow-hidden rounded-control bg-[#d9f99d] p-2 font-mono text-sm leading-tight text-ink" aria-live="polite" data-testid="ussd-screen">
          <pre className="whitespace-pre-wrap font-mono">{text[screen]}</pre>
        </div>
        <form
          className="mt-2 flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            send(input.trim());
          }}
        >
          <label htmlFor="ussd-in" className="sr-only">
            Reply
          </label>
          <input id="ussd-in" value={input} onChange={(e) => setInput(e.target.value)} inputMode="numeric" className="min-h-11 w-full rounded-md bg-surface px-2 text-ink" />
          <button className="min-h-11 rounded-md bg-ok px-3 font-bold text-white">{screen === "idle" ? "Dial" : "Send"}</button>
        </form>
        <div className="mt-2 grid grid-cols-3 gap-1">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"].map((k) => (
            <button key={k} type="button" onClick={() => setInput((s) => s + k)} className="min-h-11 rounded-md bg-subtle font-bold text-white" aria-label={`Key ${k}`}>
              {k}
            </button>
          ))}
          <button type="button" onClick={() => setInput("")} className="col-span-2 min-h-11 rounded-md bg-subtle text-sm font-bold text-white">
            Clear
          </button>
        </div>
      </div>
      <div className="space-y-3 text-base">
        <h2 className="h2">Basic-phone fallback (simulated)</h2>
        <p>
          Many patients, and some frontline workers, use feature phones. The same gateway search can sit behind a USSD menu and SMS. The menu shows at
          most three labs, nearest first, and payment happens at collection.
        </p>
        <p>
          Consent works by SMS reply (YES or STOP). Whether USSD/SMS is acceptable for recording consent is an open question for the regulator. It is our
          proposal, not an existing rule.
        </p>
        {msg && (
          <div className="rounded-card rounded-bl-none bg-border p-3" role="status">
            <p className="text-sm font-semibold text-subtle">SMS from UHI-SIM</p>
            <p>{msg}</p>
          </div>
        )}
      </div>
    </div>
  );
}
