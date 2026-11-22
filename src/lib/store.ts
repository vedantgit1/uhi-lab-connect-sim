"use client";
// Per-visitor simulation state, shared across screens in one browser tab.
// Kept in sessionStorage because serverless instances do not share memory.
import { useSyncExternalStore } from "react";
import type { Lang } from "./i18n";
import type {
  AuditEntry,
  Booking,
  Consent,
  FulfillmentType,
  HealthRecord,
  LogEntry,
  Offer,
  PriceOverrides,
  Quote,
  TestCode,
} from "./uhi/types";

export type SeekerStep = "signin" | "search" | "results" | "slot" | "pay" | "booked" | "consent" | "record";

export interface AppState {
  lang: Lang;
  largeText: boolean;
  user: { abha: string; name: string } | null;
  assisted: { workerId: string; patientName: string } | null;
  log: LogEntry[];
  audit: AuditEntry[];
  bookings: Booking[];
  consents: Consent[];
  records: HealthRecord[];
  priceOverrides: PriceOverrides;
  searches: number;
  seeker: {
    step: SeekerStep;
    test: TestCode;
    pincode: string;
    fulfillment: FulfillmentType;
    transactionId?: string;
    offers: Offer[];
    filteredCount: number;
    coldStart: Offer[] | null;
    quote?: Quote;
    slot?: string;
    orderId?: string;
    error?: string;
  };
}

const KEY = "uhi-lab-connect:v1";

export const initialState: AppState = {
  lang: "en",
  largeText: false,
  user: null,
  assisted: null,
  log: [],
  audit: [],
  bookings: [],
  consents: [],
  records: [],
  priceOverrides: {},
  searches: 0,
  seeker: { step: "signin", test: "HBA1C", pincode: "990001", fulfillment: "home", offers: [], filteredCount: 0, coldStart: null },
};

let state: AppState = initialState;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (raw) state = { ...initialState, ...(JSON.parse(raw) as AppState) };
  } catch {
    /* storage blocked: keep in-memory state */
  }
}

export function getState(): AppState {
  load();
  return state;
}

export function setState(fn: (s: AppState) => AppState) {
  load();
  state = fn(state);
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useApp(): AppState {
  return useSyncExternalStore(subscribe, getState, () => initialState);
}

// ---- helpers ----
const LOG_CAP = 300;
export const addLog = (entries: LogEntry[]) =>
  setState((s) => ({ ...s, log: [...s.log, ...entries].slice(-LOG_CAP) }));
export const addAudit = (entries: AuditEntry[]) => setState((s) => ({ ...s, audit: [...s.audit, ...entries] }));
export const patchSeeker = (p: Partial<AppState["seeker"]>) => setState((s) => ({ ...s, seeker: { ...s.seeker, ...p } }));
export const updateBooking = (orderId: string, p: Partial<Booking>) =>
  setState((s) => ({ ...s, bookings: s.bookings.map((b) => (b.orderId === orderId ? { ...b, ...p } : b)) }));
export const resetAll = () =>
  setState((s) => ({ ...initialState, lang: s.lang, largeText: s.largeText }));
