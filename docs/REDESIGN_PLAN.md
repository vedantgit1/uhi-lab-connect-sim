# Redesign plan (Stage 0, combined)

Branch: `redesign`. `main` and the live site stay untouched. Budget: about 2 hours of wall-clock time, with independent work done by parallel subagents. File ownership is split so that two agents never edit the same file.

## What the five specialists found (highest impact first)

1. **The consent model is wrong for ABDM (PM).** The lab acts as the health information provider (HIP) and links the report to the patient's ABHA. Consent is needed when a doctor or other health information user (HIU) requests the record. Today we ask consent before the lab "sends it to your record". This is a credibility risk with any NHA reviewer.
2. **The homepage reads as a startup pitch, not civic tech (PM and Design).**
   - The tour sits about 12 phone screens down.
   - The H1 states a value rather than what the product is.
   - The serif italic and glow look like a pitch deck.
   - The map labels are about 9px on a phone.
   - The stats count features ("10 message types") instead of outcomes.
3. **Homepage Lighthouse median is 64 (QA).** Always-running SVG animations and `backdrop-blur` cause continuous style, layout and paint work. Opacity-0 fade-ins delay LCP. Fraunces adds two font preloads.
4. **Accessibility gaps (Design).**
   - Input borders are 2.56:1, which fails WCAG 1.4.11.
   - About 30 places use text under 14px.
   - The header takes 26% of a 375px screen and the nav is cut off with no scroll hint.
5. **The API route is fragile (QA).**
   - A `null` or string body causes an unhandled 500.
   - Errors return `String(e)`, which leaks stack text.
   - The client falls back to the local engine even on 4xx, hiding validation errors.
   - There are no security headers.
6. **Realism (PM).**
   - Public labs should show essential tests as **free** (NHM Free Diagnostics Service Initiative).
   - **Pay at collection** should be the default, not UPI prepayment.
   - Lab licensing belongs to the state clinical-establishment authority, not the district.
   - UHI is v0.0.1 with a pre-release gateway, so diagnostics should be framed as a proposed first use case.
7. **Synthetic-data risk (QA).**
   - Some lab names are real businesses (Medline, Sunrise), including labs shown doing wrong.
   - Real locality names are used (Civil Lines, MIDC).
   - 99xxxx PINs fall in the Army Postal Service range.
   - Fix: rename everything to clearly fictional names and label the PINs "simulated".
8. **AI strategy.** No LLM anywhere. Add three rule-based dashboard flags (price spike over 25% of the district median, repeated quote violations, licence expiring within 30 days), each showing its rule. Add the "What we chose not to automate" paragraph to /about.

## Stages

### Stage 1, in parallel (about 45 min)

**Backend agent** owns `src/lib/uhi/*`, `src/app/api/**`, `src/lib/client.ts` and `tests/*`.
- zod 4.6.7 schemas at the API boundary and in `dispatch()`. Body capped at 16 KB. JSON error codes only, with no stack text.
- The client falls back to the local engine only on network errors or 5xx.
- Seeded RNG for all IDs. Same input gives the same output.
- Explicit order and quote state machine (`ILLEGAL_TRANSITION`, `QUOTE_ALREADY_USED`).
- Consent model fixed:
  - `linkReport()`: the lab links the report to the patient's record, which is logged.
  - `requestRecord()`: a doctor requests the record, which needs consent.
  - Existing function names kept or aliased.
- Seed renamed to clearly fictional labs and localities. Public-lab essential tests at ₹0. `paymentMode: "collection" | "upi"`.
- Rule-based flags in `flags.ts`.
- About 15 new unit tests.

**Frontend agent** owns `src/app/**` (except `api`), `src/components/**` and `globals.css`.
- Tokens from the design plan:
  - Primary #0F4C47, saffron #F5B83D, ink #0F172A, input border #64748B.
  - Type no smaller than 14px, on an 8px grid with 12–16px radii.
- Fonts: Inter plus Noto Sans Devanagari loaded lazily. Fraunces dropped.
- Restyle the legacy classes first, so all 8 routes change at once.
- One-row header with the badge, a settings control, and a scrollable tab row with an edge fade.
- Homepage restructure:
  - H1: "Book a lab test from any verified lab, over India's open health network."
  - Order: tour immediately after the hero, then 3 outcome stats, a "Built on what exists" strip (ABHA, HFR, consent manager, NABL), 4 compact guardrails, and 3 people cards.
  - Cut "How it works", the vanity stats and the "Screens" card.
  - Map shown from `md` up, animated with transform and opacity only, running 3 times.
- Tour loads the engine lazily. Consent copy rewritten for the corrected model.
- Seeker: segmented control, a compact stepper, price as the strongest element on each card, a pay-at-collection option, and a revoke `data-testid`.
- Admin: amber when near target, a target legend, and the flags panel.
- `error.tsx` (this Next version uses the `retry` prop), `global-error.tsx`, `not-found.tsx` and `loading.tsx`. These are special files, not routes.
- **Interface contract with the backend agent:** the existing exports stay. New exports are `linkReport`, `requestRecord`, `computeFlags` and `paymentMode`.

**Red-team review** (hostile NHA and fellowship-panel reviewer) of the Stage 1 result. Each finding is either fixed or logged.

### Stages 2–3, done by me (about 25 min)
- Wire the flags into /admin. Add the paragraph to /about.
- /ownership fixes: state clinical-establishment authority, UHI v0.0.1 status, ASHA incentive as our proposal.
- Trust score reframed as a "service record" made of published facts. Default sort becomes nearest.
- The existing scenarios, consent, Hindi/Marathi, large text, assisted booking and USSD are retested, not rebuilt.

### Stage 4: QA and red team (about 40 min)
- New e2e tests:
  - the other 3 scenarios
  - consent revoke
  - language toggle
  - large text
  - assisted booking
  - USSD
  - a check that no text renders under 14px
- `@axe-core/playwright` 4.14.0, pinned with an override.
- Screenshots of all 8 routes at 375 and 1280.
- Security headers (CSP with `unsafe-inline` for Next's inline scripts, nosniff, Referrer-Policy, Permissions-Policy).
- Lighthouse: median of 3 runs on /tour, /seeker and /admin.
- Final red-team pass, then a preview deploy and a check of the live preview.

## Cut from the requested scope, with reasons
- **Full append-only event log as the single source of truth.** It needs every component migrated (about 60–70 extra minutes) and changes nothing a reviewer sees. Instead the engine emits typed events and the audit log is derived from them; full projection is a known limitation. This is your call.
- Chain and government provider consoles.
- Five-run Lighthouse protocol: 3 runs instead.
- HMAC message signing: a known limitation.
