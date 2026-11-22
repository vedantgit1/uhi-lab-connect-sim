# UHI Lab Connect (simulation)

A clearly labelled **simulation** of lab-test discovery and booking over India's Unified Health Interface (UHI, under ABDM), built to back a three-slide policy brief for the International Innovation Corps (UChicago Trust India). The seeker app and the provider apps are separate and talk only through UHI-style messages. All data is synthetic. This is not an NHA or ABDM product.

## Screens (8 routes, the cap)

| Route | What it shows |
|---|---|
| `/tour` | 60-second auto-played booking, from search to health record, with captions and links to each screen (`?speed=fast` for tests) |
| `/seeker` | Mock ABHA sign-in, search by test, pincode and home/walk-in, comparison (price, turnaround, NABL, distance, trust score), slot, mock UPI, status, DPDP-style consent, health record, audit log. Also Hindi/Marathi labels, large text, assisted booking by a frontline worker, and a basic-phone USSD/SMS screen |
| `/gateway` | Live message log in plain words with the raw JSON, mock facility-registry check, and four scenario buttons |
| `/provider/small-lab` | Browser console for a small lab: accept or decline, set prices, upload a report |
| `/admin` | District dashboard (urban Nagarpur, rural Vanpur) and the trust score with its gaming simulation |
| `/ownership` | Who operates and who is accountable, with every claim tagged as a source we read, a source we could not re-read, or our proposal |
| `/about` | Three paragraphs on the design choices |
| `/map` | Which screen backs which slide |

`/` redirects to `/tour`. `/api/uhi/[action]` holds the mock endpoints (backend only, not a page).

## Architecture

```mermaid
flowchart LR
  P[Patient / frontline worker] --> EUA[Seeker app /seeker]
  EUA -- search --> GW[UHI Gateway sim]
  GW -- registry check --> HFR[(Mock facility registry)]
  GW -- broadcast search --> L1[Lab HSPA: Sai Pathology]
  GW -- broadcast search --> L2[Lab HSPA: CareLink, Sunrise, ...]
  L1 -- on_search --> GW --> EUA
  EUA -- select / init / confirm / status --> L1
  L1 -- on_select / on_init / on_confirm / on_status --> EUA
  L1 -- report, only with consent --> CM[Consent manager sim] --> PHR[(Health record)]
  CM --> AUD[(Audit log)]
  SL[Small-lab console /provider/small-lab] --> L1
  ADM[District dashboard /admin] -.reads.-> GW
```

- **Engine:** `src/lib/uhi/*.ts` holds pure TypeScript for gateway routing, registry, trust score and consent. The API routes and the browser share it. If an API call fails, the browser runs the same engine so the demo never stalls.
- **State:** the API is stateless because serverless instances do not share memory. Each visitor's bookings, consents, records and logs live in `sessionStorage` for that tab (`src/lib/store.ts`).
- **Stack:** Next.js 16.4.5 (App Router), React 19.3, TypeScript, Tailwind 4, Vitest 5.0.5, Playwright 1.65.1, all pinned. No external keys or services.

## Message flow

Message names come from the UHI core spec, `specification/core.yml` (v0.0.1) in [NHA-ABDM/UHI](https://github.com/NHA-ABDM/UHI), whose `context.action` enum is: `search, select, init, confirm, status, on_search, on_select, on_init, on_confirm, on_status`.

| # | Message | From → To | Via gateway? | What it carries in this sim |
|---|---|---|---|---|
| 1 | `search` | Seeker app → Gateway | yes | Test name, home/walk-in, pincode (`intent`) |
| 2 | ACK | Gateway → Seeker app | yes | Acknowledgement; answers arrive as callbacks |
| 3 | registry lookup | Gateway → mock HFR | yes | Each lab's registry ID and licence date; failures dropped and logged |
| 4 | `search` (broadcast) | Gateway → verified labs | yes | Same intent |
| 5 | `on_search` | Lab → Seeker app | yes | Catalog item, price, turnaround, NABL tag |
| 6 | `select` / `on_select` | Seeker ↔ chosen lab | no | Item, then a quote with `ttl` = PT15M |
| 7 | `init` / `on_init` | Seeker ↔ lab | no | Slot and fulfillment, then payment terms (simulated UPI `payto` URI) |
| 8 | `confirm` / `on_confirm` | Seeker ↔ lab | no | Accepted quote and payment reference, then order ID. Rejected if the quote expired or the bill differs |
| 9 | `status` / `on_status` | Seeker ↔ lab | no | ACCEPTED → SAMPLE_COLLECTED → REPORT_READY |
| 10 | consent + share | Consent manager → lab → health record | n/a | Not a UHI message. Modelled on ABDM's consent flow, see assumptions |

Every message uses the spec's context fields (`domain` `nic2004:85110` as in the spec examples, `country`, `city`, `action`, `core_version` `0.0.1`, `consumer_id/uri`, `provider_id/uri`, `transaction_id`, `message_id`, `timestamp`, `ttl`).

## Scenarios (on `/gateway`)

- **Fraud:** a lab with an expired licence tries to list. The registry check drops it, and it never appears in results.
- **Cold start:** a rural pincode with no lab in range. The seeker app offers assisted booking and the nearest home-collection lab instead of an empty page.
- **Price gaming:** the lab raises its price after quoting. A confirm after the quote's ttl is rejected (QUOTE_EXPIRED), and a bill above the accepted quote is rejected (PRICE_MISMATCH).
- **Privacy:** a lab requests a report without consent. The request is blocked and written to the audit log.

## Trust score (our proposal)

`score = 100 × (0.30·accreditation + 0.30·on-time + 0.25·price adherence + 0.15·(1 − min(complaints per 100 / 5, 1)))`, where accreditation is 1.0 for NABL and 0.6 for registry-verified only.

- Labs with fewer than 30 completed bookings are blended toward network averages and marked "provisional".
- In the gaming test, fake 5-star reviews move a lab from #6 to #3 under a naive rating-heavy formula. Under the guarded formula the lab does not move, because only reviews tied to a completed UHI `transaction_id` count, and those carry at most 10% weight.
- The limits are listed on `/admin`.

## What is simulated vs what a real build needs

| Simulated here | A real build needs |
|---|---|
| Gateway, registry and labs are functions in one app | Separately operated gateway, participant registry and HSPAs, with network calls and async callbacks to `consumer_uri` |
| No message signing | Signed messages and key lookup. NHA's repo has a "Signing UHI APIs" document we did not read |
| Mock HFR records | Live lookup against the Health Facility Registry (and HPR for professionals) |
| Mock ABHA sign-in, any 6-digit code | ABHA login through ABDM's authentication flows |
| Mock UPI screen, no money moves | Real payment collection, settlement and refunds through a regulated payment provider |
| Consent and audit log in the browser tab | ABDM consent manager (HIE-CM) flows, a persistent tamper-evident audit store, and DPDP-compliant notices reviewed by lawyers |
| USSD/SMS screen is a mock-up | Telecom short-code, SMS gateway, and a legal view on SMS consent |
| Synthetic 90-day district numbers | Real network telemetry, privacy-preserving aggregation, and validated targets |
| Hindi/Marathi labels drafted by us | Native-speaker review and full translation |

## Assumptions (every one)

1. The UHI sandbox site `https://uhi.abdm.gov.in` timed out from our build environment (curl, fetch tool and browser). Message names and envelope fields come from the GitHub spec instead (`core.yml` v0.0.1). The live sandbox may have moved on from v0.0.1.
2. Search goes through the gateway and select/init/confirm/status go directly to the provider. We infer this from the spec's endpoint tags ("Gateway (DG)" on `/search` only) and its Beckn 0.9.3 basis.
3. Diagnostics fit the spec's generic item/fulfillment model. "Diagnostics" appears as a category in spec examples. We did not find a diagnostics-specific UHI spec.
4. `nic2004:85110` is used as the domain because it is the value in the spec's examples. We did not confirm the right code for laboratories.
5. Rejecting a confirm after the quote's `ttl`, or one whose bill differs from the quote, is our proposal. The spec defines `Quotation.ttl` but we did not find a rule saying how it is enforced.
6. Re-checking the facility registry on every message, not only at onboarding, is our proposal.
7. Report sharing in the real network would go through ABDM's consent manager and health-information exchange, not through UHI messages. Our consent screen and audit log are a simplified model.
8. The consent screen follows DPDP Act 2023 principles as we understand them (specific purpose, notice, easy withdrawal). We could not re-read the official Act text from our environment, so section references on `/ownership` are marked "not re-read".
9. The DPDP Rules 2025 notification date and phases come from secondary summaries. The official PDF could not be text-extracted.
10. The trust score, its weights, priors (85% on-time, 90% price adherence, 80% complaint score, k = 30) and the review guardrail are our proposal and are not validated.
11. Dashboard targets (90% completion, 80% report-to-record, 95% price adherence, 85% turnaround, 90% grievances closed in 30 days) are assumed.
12. Hosted provider apps for small labs, run by states or an empanelled agency, are our proposal.
13. All roles on `/ownership` for centre, state and district, the grievance ladder and the officer-handover SOP are our proposal unless a source is shown.
14. Districts (Nagarpur, Vanpur), pincodes (99xxxx), labs, registry IDs (`SIM-HFR-…`), prices, metrics and report values are invented.
15. A USSD placeholder code (`*SIM#`) is used. No real short code is implied.
16. Each browser tab is its own sandbox. Data is not shared between visitors and is lost when the tab closes.

## Sources

- NHA-ABDM/UHI repository and README: https://github.com/NHA-ABDM/UHI (read)
- UHI core API spec v0.0.1: https://github.com/NHA-ABDM/UHI/blob/main/specification/core.yml (read)
- UHI sandbox documentation: https://uhi.abdm.gov.in (could not load: timed out)
- DPDP Act 2023, India Code: https://www.indiacode.nic.in/bitstream/123456789/22037/2/a2023-22.pdf (linked, not re-read: 403 to automated access)
- DPDP Rules 2025, PIB document: https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf (downloaded, text not extractable)
- ABDM Health Data Management Policy: https://abdm.gov.in:8081/uploads/health_management_policy_bac9429a79.pdf (linked, not re-read)
- ABDM grievance portal: https://grievance.abdm.gov.in (FAQ page returned 503)

## Run it

```bash
npm install
npm run dev            # http://localhost:3000 -> /tour
npm test               # unit tests: gateway routing, registry filtering, trust score, quotes, consent
npm run build && npx playwright install chromium && npm run test:e2e   # happy path + fraud, 375px and desktop
```
