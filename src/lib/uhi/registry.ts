// Mock Health Facility Registry (HFR) check. The gateway calls this before routing
// any message to or from a lab. Checking at every routing step (not only at
// onboarding) is our proposal: a licence that lapses mid-year drops out the same day.
import type { Lab } from "./types";

export interface RegistryResult {
  ok: boolean;
  reason: string;
}

export function checkRegistry(lab: Lab, now: Date): RegistryResult {
  const { hfr } = lab;
  if (hfr.status === "unregistered" || !hfr.id) {
    return { ok: false, reason: "No Health Facility Registry ID on record" };
  }
  if (hfr.status === "suspended") {
    return { ok: false, reason: `Registry record ${hfr.id} is suspended` };
  }
  if (hfr.status === "expired") {
    return { ok: false, reason: `Licence expired on ${hfr.licenceValidUntil} (registry ${hfr.id})` };
  }
  if (hfr.licenceValidUntil && new Date(hfr.licenceValidUntil + "T23:59:59Z") < now) {
    return { ok: false, reason: `Licence expired on ${hfr.licenceValidUntil} (registry ${hfr.id})` };
  }
  return { ok: true, reason: `Registry ${hfr.id} verified, licence valid to ${hfr.licenceValidUntil}` };
}

export function verifiedLabs(labs: Lab[], now: Date): Lab[] {
  return labs.filter((l) => checkRegistry(l, now).ok);
}
