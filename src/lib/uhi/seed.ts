// Synthetic seed data. Every lab, district, pincode, ID and number here is invented.
// Pincodes start with 99 so they do not collide with real civilian pincodes.
// Lab names are deliberately fictional and checked against nothing real; districts
// and localities are generic ("Sector 1", "Block A") so no real place is implied.
import type { District, Lab, Pincode, TestCode } from "./types";

// Licence dates are relative to the day the app runs, so the demo never goes stale
// (a fixed date would make a "valid" licence expire mid-review).
const _t = new Date();
export const SEED_TODAY = new Date(Date.UTC(_t.getUTCFullYear(), _t.getUTCMonth(), _t.getUTCDate())).toISOString().slice(0, 10);
export function inDays(n: number): string {
  const d = new Date(SEED_TODAY + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const TESTS: Record<TestCode, { name: string; short: string }> = {
  CBC: { name: "Complete Blood Count (CBC)", short: "CBC" },
  HBA1C: { name: "HbA1c (3-month blood sugar)", short: "HbA1c" },
  THYROID: { name: "Thyroid profile (T3, T4, TSH)", short: "Thyroid" },
  LIPID: { name: "Lipid profile", short: "Lipid" },
  FBS: { name: "Fasting blood sugar", short: "Fasting sugar" },
};

export const TEST_CODES = Object.keys(TESTS) as TestCode[];

export const DISTRICTS: Record<string, District> = {
  nagarpur: {
    id: "nagarpur",
    name: "Nagarpur (synthetic, urban)",
    kind: "urban",
    radiusKm: 12,
    stats: {
      searches: 1840,
      bookings: 612,
      completed: 571,
      reportsToRecord: 498,
      priceAdherence: 0.96,
      tatAdherence: 0.91,
      grievancesOpened: 23,
      grievancesClosed30d: 19,
    },
  },
  vanpur: {
    id: "vanpur",
    name: "Vanpur (synthetic, rural)",
    kind: "rural",
    radiusKm: 25,
    stats: {
      searches: 310,
      bookings: 74,
      completed: 61,
      reportsToRecord: 40,
      priceAdherence: 0.93,
      tatAdherence: 0.78,
      grievancesOpened: 9,
      grievancesClosed30d: 6,
    },
  },
};

export const PINCODES: Pincode[] = [
  { code: "990001", area: "Sector 1", districtId: "nagarpur", x: 0, y: 0 },
  { code: "990002", area: "Sector 2", districtId: "nagarpur", x: 4, y: 3 },
  { code: "990003", area: "Sector 3", districtId: "nagarpur", x: -5, y: 6 },
  { code: "990004", area: "Sector 4", districtId: "nagarpur", x: 8, y: -4 },
  { code: "991001", area: "Vanpur Town", districtId: "vanpur", x: 0, y: 0 },
  { code: "991002", area: "Block A", districtId: "vanpur", x: 12, y: 8 },
  { code: "991009", area: "Block D (no labs yet)", districtId: "vanpur", x: 45, y: 30 },
];

const m = (
  onTimeRate: number,
  priceAdherence: number,
  complaintsPer100: number,
  completedBookings90d: number,
  rating: number,
  ratingCount: number,
  quoteViolations90d = 0,
) => ({ onTimeRate, priceAdherence, complaintsPer100, completedBookings90d, rating, ratingCount, quoteViolations90d });

// Public labs (kind "government") carry price 0 and freeUnderPublicScheme: true.
// Free diagnostics at public facilities follows the NHM Free Diagnostics Service
// Initiative. ASSUMPTION: that every test listed here is on the state's essential
// diagnostics list; each state publishes its own list, so a real test may not be free.
export const LABS: Lab[] = [
  {
    id: "lab-tulsi",
    name: "Tulsi Path Lab",
    kind: "small",
    districtId: "nagarpur",
    area: "Sector 1",
    pincode: "990001",
    x: 0.8,
    y: 0.5,
    hfr: { id: "SIM-HFR-1001", status: "verified", licenceValidUntil: inDays(860) },
    nabl: false,
    homeCollection: true,
    tests: {
      CBC: { price: 250, tatHours: 12 },
      HBA1C: { price: 420, tatHours: 12 },
      THYROID: { price: 480, tatHours: 24 },
      LIPID: { price: 520, tatHours: 12 },
      FBS: { price: 90, tatHours: 6 },
    },
    metrics: m(0.95, 0.99, 0.6, 140, 4.4, 120),
  },
  {
    id: "lab-orbit",
    name: "Orbit Diagnostics",
    kind: "chain",
    districtId: "nagarpur",
    area: "Sector 2",
    pincode: "990002",
    x: 4,
    y: 2.5,
    hfr: { id: "SIM-HFR-1002", status: "verified", licenceValidUntil: inDays(400) },
    nabl: true,
    homeCollection: true,
    tests: {
      CBC: { price: 350, tatHours: 8 },
      HBA1C: { price: 550, tatHours: 8 },
      THYROID: { price: 600, tatHours: 12 },
      LIPID: { price: 650, tatHours: 8 },
      FBS: { price: 120, tatHours: 4 },
    },
    metrics: m(0.9, 0.97, 1.2, 900, 4.2, 860, 1),
  },
  {
    id: "lab-dh",
    name: "District Public Health Lab, Nagarpur",
    kind: "government",
    districtId: "nagarpur",
    area: "Sector 1",
    pincode: "990001",
    x: -1,
    y: -1,
    hfr: { id: "SIM-HFR-1003", status: "verified", licenceValidUntil: inDays(1200) },
    nabl: false,
    homeCollection: false,
    freeUnderPublicScheme: true,
    tests: {
      CBC: { price: 0, tatHours: 24 },
      HBA1C: { price: 0, tatHours: 48 },
      THYROID: { price: 0, tatHours: 48 },
      LIPID: { price: 0, tatHours: 24 },
      FBS: { price: 0, tatHours: 12 },
    },
    metrics: m(0.8, 1.0, 2.0, 1500, 3.8, 400),
  },
  {
    id: "lab-pinecone",
    name: "Pinecone Path Lab",
    kind: "small",
    districtId: "nagarpur",
    area: "Sector 3",
    pincode: "990003",
    x: -4.5,
    y: 5.5,
    hfr: { id: "SIM-HFR-1004", status: "verified", licenceValidUntil: inDays(220) },
    nabl: false,
    homeCollection: true,
    tests: {
      CBC: { price: 220, tatHours: 24 },
      HBA1C: { price: 380, tatHours: 24 },
      THYROID: { price: 450, tatHours: 36 },
      FBS: { price: 80, tatHours: 12 },
    },
    metrics: m(0.78, 0.9, 3.2, 70, 3.4, 22, 3),
  },
  {
    id: "lab-kestrel",
    name: "Kestrel Labs",
    kind: "chain",
    districtId: "nagarpur",
    area: "Sector 4",
    pincode: "990004",
    x: 7.5,
    y: -4.5,
    hfr: { id: "SIM-HFR-1005", status: "verified", licenceValidUntil: inDays(23) },
    nabl: true,
    homeCollection: true,
    tests: {
      CBC: { price: 320, tatHours: 10 },
      HBA1C: { price: 499, tatHours: 10 },
      THYROID: { price: 580, tatHours: 24 },
      LIPID: { price: 600, tatHours: 10 },
      FBS: { price: 110, tatHours: 6 },
    },
    metrics: m(0.88, 0.95, 1.5, 400, 4.0, 310),
  },
  {
    id: "lab-sprout",
    name: "Sprout Clinical Lab (new)",
    kind: "small",
    districtId: "nagarpur",
    area: "Sector 3",
    pincode: "990003",
    x: -5.5,
    y: 6.5,
    hfr: { id: "SIM-HFR-1008", status: "verified", licenceValidUntil: inDays(740) },
    nabl: false,
    homeCollection: true,
    tests: {
      CBC: { price: 230, tatHours: 12 },
      HBA1C: { price: 400, tatHours: 12 },
      FBS: { price: 85, tatHours: 6 },
    },
    metrics: m(1.0, 1.0, 0, 12, 5.0, 8),
  },
  {
    id: "lab-cheapcheck",
    name: "CheapCheck Diagnostics",
    kind: "small",
    districtId: "nagarpur",
    area: "Sector 2",
    pincode: "990002",
    x: 4.5,
    y: 3.5,
    hfr: { id: "SIM-HFR-1006", status: "expired", licenceValidUntil: inDays(-83) },
    nabl: false,
    homeCollection: true,
    tests: {
      CBC: { price: 99, tatHours: 6 },
      HBA1C: { price: 199, tatHours: 6 },
      THYROID: { price: 249, tatHours: 6 },
      LIPID: { price: 249, tatHours: 6 },
      FBS: { price: 49, tatHours: 2 },
    },
    metrics: m(0.6, 0.7, 6, 200, 4.9, 950),
  },
  {
    id: "lab-ghostline",
    name: "Ghostline Health Lab",
    kind: "small",
    districtId: "nagarpur",
    area: "Sector 4",
    pincode: "990004",
    x: 8.2,
    y: -3.2,
    hfr: { id: null, status: "unregistered", licenceValidUntil: null },
    nabl: false,
    homeCollection: true,
    tests: { CBC: { price: 180, tatHours: 12 }, HBA1C: { price: 350, tatHours: 12 } },
    metrics: m(0.7, 0.8, 4, 50, 4.1, 30),
  },
  {
    id: "lab-vdh",
    name: "Sub-District Public Health Lab, Vanpur",
    kind: "government",
    districtId: "vanpur",
    area: "Vanpur Town",
    pincode: "991001",
    x: 0.5,
    y: 0.5,
    hfr: { id: "SIM-HFR-2001", status: "verified", licenceValidUntil: inDays(1200) },
    nabl: false,
    homeCollection: false,
    freeUnderPublicScheme: true,
    tests: {
      CBC: { price: 0, tatHours: 48 },
      HBA1C: { price: 0, tatHours: 72 },
      FBS: { price: 0, tatHours: 24 },
    },
    metrics: m(0.7, 1.0, 3.0, 500, 3.6, 150),
  },
  {
    id: "lab-banyan",
    name: "Banyan Rural Path Care",
    kind: "small",
    districtId: "vanpur",
    area: "Block A",
    pincode: "991002",
    x: 11,
    y: 9,
    hfr: { id: "SIM-HFR-2002", status: "verified", licenceValidUntil: inDays(340) },
    nabl: false,
    homeCollection: true,
    tests: {
      CBC: { price: 200, tatHours: 24 },
      HBA1C: { price: 360, tatHours: 36 },
      THYROID: { price: 420, tatHours: 48 },
      FBS: { price: 70, tatHours: 12 },
    },
    metrics: m(0.8, 0.9, 2.2, 80, 3.9, 45),
  },
  {
    id: "lab-dustroad",
    name: "Dustroad Collection Point",
    kind: "small",
    districtId: "vanpur",
    area: "Vanpur Town",
    pincode: "991001",
    x: 1,
    y: -1,
    hfr: { id: "SIM-HFR-2003", status: "suspended", licenceValidUntil: inDays(70) },
    nabl: false,
    homeCollection: true,
    tests: { CBC: { price: 150, tatHours: 24 }, FBS: { price: 50, tatHours: 12 } },
    metrics: m(0.75, 0.85, 3.5, 40, 3.7, 20),
  },
];

export const SMALL_LAB_ID = "lab-tulsi";

export function labById(id: string): Lab | undefined {
  return LABS.find((l) => l.id === id);
}

export function pincodeInfo(code: string): Pincode | undefined {
  return PINCODES.find((p) => p.code === code);
}

export const DEMO_USER = { abha: "demo.user@sim", name: "Demo Patient (synthetic)" };

/** The health information user (HIU) in the consent demo: a doctor asking to see the patient's report. */
export const DOCTOR = { id: "doc-sim-01", name: "Dr. Meera Iyer (synthetic), Sector 2 Health Centre" };
