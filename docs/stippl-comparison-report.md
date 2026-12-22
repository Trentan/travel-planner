# Stippl vs travel-planner — Comparison Report & Recommendations

**Product compared:** Stippl (Stippl B.V., stippl.io) — freemium iOS/Android/Web trip planner  
**Subject:** travel-planner v1.1.0 — offline-first PWA + Capacitor iOS/Android, MIT-licensed, zero subscription, zero backend  
**Prepared by:** Delta — Family CFO / Wealth, Market & Commercial Strategist  
**Status:** Final  
**Sources:** `STIPPL_VS_TRAVELPLANNER_FEATURE_MATRIX.md` (28-row feature matrix), `ARCHITECTURE_COMPARISON.md` (architecture gap analysis)  
**Naming:** live product is "Stippl / stippl.io" (task said "Stipl.io"; matrix uses the live name)

---

## Decision (top line)

Adopt Stippl patterns **as local-first extensions** — portable JSON, client-side computation, optional sync — and do **not** copy SaaS/cloud lock-in, eSIM/affiliate clutter, or travel reels/photobooks. travel-planner wins by being the opposite of those. The deepest gaps are architectural (no user model beyond optional Google Sign-In, no shared-trip document, no sync service), not UI tweaks; closing them is a sequence of deliberate choices, not a feature backlog.

---

## 1. Executive Summary

travel-planner and Stippl serve different buyers. Stippl is the consumer, social, all-in-one choice: AI-built itineraries, real-time co-planning, group bill splitting, post-trip journal/reels/photobooks, in-app eSIM and affiliate bookings — behind a freemium paywall (~€4.99/mo Pro; US in-app purchases $3.99–$44.99 with unlabeled billing periods). travel-planner is the privacy-first offline utility: 100% offline-first PWA with a fully usable unsigned-in "Local Only" mode, MIT-licensed, zero subscription, no backend, one portable JSON per trip, and a free booking-intake parser for `.txt`/`.eml`/`.pdf` confirmations.

**Scoreboard from the 28-row matrix (8 categories):**
- travel-planner leads: cost clarity/TCO, data portability, booking-intake parsing, packing practicality, offline-first privacy.
- travel-planner trails: real-time collaboration, group expense splitting, native AI generation, post-trip memories, itinerary fluidity (dynamic reorder, live currency, dated pre-trip tasks), localization (Stippl: 7 languages), distribution polish (published native apps, 4.7★ App Store / 4.4★ Play).
- travel-planner is unique on: zero-backend single-file sovereignty, browser Print-to-PDF via `@media print` (no PDF library), and the booking-confirmation ingestion pipeline.

**Bottom line:** the two products are not substitutes for the same buyer. Stippl suits groups wanting a shared, AI-assisted trip scrapbook; travel-planner suits individuals or couples who want full ownership of a complex, offline-capable multi-city plan. Do not chase Stippl feature-for-feature.

---

## 2. Feature Comparison Highlights

| Capability | Stippl (stippl.io) | travel-planner (v1.1.0) | Verdict |
|---|---|---|---|
| Offline-first / unsigned-in use | Cloud-first; account implied for sync/collab | ✓ 100% offline-first PWA; "Local Only" fully featured | **travel-planner** |
| Data portability | No documented JSON export | ✓ Single portable JSON; import/export; File System Access "Save As"; Web Share | **travel-planner** |
| Booking confirmation import | Forward email — Pro only | ✓ Free `.txt`/`.eml`/text `.pdf` parser, review-before-merge | **travel-planner** |
| Packing lists | 24 predefined lists; reusable lists Pro | ✓ Grouped by bag + pre-trip task; completion tracking, reset/merge | **travel-planner** |
| Cost / pricing | Freemium ~€4.99/mo Pro; opaque IAPs $3.99–$44.99 | ✓ Free, MIT, zero subscription, zero backend | **travel-planner** |
| Real-time co-planning | ✓ Live shared links; unlimited co-planners | ✗ Share export only; no co-editing, comments, cloud links | **Stippl** |
| Group bill splitting | ✓ Who paid / who owes / settle-up | ✗ Budget rollups only; no `paidBy`/`splitWith` | **Stippl** |
| Native AI itinerary | ✓ "Ask Stippl" builds day-by-day; 2 free / unlimited Pro | ▲ AI Builder writes a prompt for an external model; user pastes JSON back | **Stippl** |
| Post-trip journal / reels | ✓ Journal, photo timeline, auto reels, photobooks | ✗ None — planning/execution focus only | **Stippl** |
| Dynamic stop reorder | ✓ Moving one stop auto-adjusts transit and dates | ▲ Leg date cascade exists; no 1-click shift of linked stays/transit | **Stippl** |
| Localization | ✓ 7 languages (EN, NL, FR, DE, IT, PT, ES) | ▲ Not quantified; English only | **Stippl** |
| Native app distribution | ✓ App Store + Play published (4.7★ / 4.4★) | ▲ Android AAB/APK CI; iOS native project, no iOS CI; Play listing unconfirmed | **Stippl** |

### Where travel-planner leads
1. **Offline, privacy, and cost.** Fully usable unsigned-in; MIT; zero subscription; no backend. Stippl's recurring pricing and unlabeled IAP billing periods are a recurring trust complaint in its reviews.
2. **Data portability.** A trip is one portable JSON file. Stippl documents no JSON export, so data exits only through its UI.
3. **Booking intake.** The free parser (review-before-merge) beats Stippl's Pro-only email forwarding; the audit marks this a significant win.
4. **Practical packing.** Checklists grouped by bag and pre-trip task are more trip-day practical than Stippl's predefined lists.

### Where travel-planner trails
1. **Collaboration.** No real-time co-planning, no live shared links, no comments, no cloud snapshots — Stippl's core differentiator.
2. **Group money.** No bill splitting or settle-up; Stippl splits expenses by category with automatic settlement.
3. **Native AI.** No in-app generation — AI Builder is a copy/paste hop to an external model.
4. **Post-trip layer.** No journal, travel reels, or photobooks; Stippl closes the loop from planning to memory.
5. **Itinerary fluidity.** No one-click dynamic reordering of linked stays/transit; no live currency conversion; no dated pre-trip milestones; Google-only auth.
6. **Distribution polish.** Stippl ships native iOS/Android with store ratings; travel-planner's iOS build has no CI workflow and its Play listing is unconfirmed.

### Where travel-planner is unique
- **Zero-backend, single-file sovereignty:** entire trip state in one JSON file, editable locally, optional Google Drive backup, offline mutation queue — no account, no server, no lock-in, no commerce upsells.
- **Print-ready itinerary without a PDF library:** `@media print` A4 stylesheet drives browser Print-to-PDF.
- **Booking confirmation ingestion pipeline:** pasted/uploaded confirmations parsed into a review list before merge — free; Stippl reserves this for paying users.

---

## 3. Architectural Recommendations

### Philosophy to keep: offline-first wins

| Dimension | Stippl.io | travel-planner v1.1.0 |
|---|---|---|
| Deployment | Cloud-first SaaS (iOS/Android/web), freemium | Offline-first PWA + Capacitor, zero-subscription, zero backend |
| Authoritative store | Cloud backend | IndexedDB (`travelApp_v2026`) local |
| Sync philosophy | Cloud-first with offline cache | Offline-first with optional cloud backup (Google Drive) |
| Sync primitive | Real-time cloud sync (inferred) | `offlineSyncQueue` store — debounced auto-save, flushed on reconnect |
| API structure | Undisclosed backend REST + partner APIs (Booking, Skyscanner, Airalo eSIM, …) | No backend/API; client-side only; Google Drive REST + Open-Meteo + Leaflet CDN |
| Frontend | Native iOS/Android + web; 7 languages | Vanilla JS SPA, single `index.html`, Tailwind v4, Leaflet CDN, PWA |

travel-planner's architecture is a coherent, deliberate alternative to Stippl. The parity gaps are architectural, not cosmetic.

### Recommended decision

**Adopt Stippl patterns as local-first extensions**, not as SaaS copies:
- Portable single-JSON trip files (already the model).
- Client-side computation (settlement math, rate conversion, gap analysis).
- Optional sync only (hash-link snapshots → read-only cloud snapshots → CRDT only if multi-user is genuinely wanted).
- Do **not** build a mandatory account or backend unless the collaboration decision (below) requires it.

**Do not copy:** eSIM marketplace, affiliate booking clutter, travel reels/photobooks (heavy video/social), opaque freemium gating, cloud lock-in. travel-planner's differentiator is zero lock-in.

### Gap summary (from architecture analysis)

**P0 — architectural foundations (block multi-user and shared experiences)**
- G1: No multi-user collaboration / shared trips (sharing is export-only). Blocks Stippl's central feature.
- G2: No group expense splitting (`paidBy`/`splitWith`, settle-up).
- G3: Single auth provider, optional-only (Google Sign-In only; no role model). Blocks G1/G2 at the identity layer.

**P1 — product parity**
- G4: No native AI generation (external-AI prompt hop today).
- G5: No post-trip layer (journal, photo timeline, highlights).
- G6: No live currency conversion (costs stored as entered; no rate cache, no home-currency rollup).
- G7: No dated pre-trip task checklist.

**P2 — UX and architectural hygiene**
- G8–G12: partial drag-to-reorder date shifting; no direct PDF generation (Print-to-PDF only); monolithic `index.html` + global-scope JS coupling (`data.js` decomposition in flight — continue it); no iOS CI / no published store presence; embedded Google client IDs in repo.

### Architectural guidance

- The `offlineSyncQueue` (pending mutations with retry counts) is the right primitive to build shared sync on — do not rebuild from scratch.
- **Decide the collaboration architecture before building G1/G2:** Tier 1 hash-link snapshots (client-only, zero backend) vs a sync service for shared trips. That decision drives the deployment model.
- Stippl backend/API claims are inferred from public marketing copy — no live calls were made. Treat any server-dependent integration assumption as unverified.

---

## 4. Concrete Next Steps

### ADOPT — do now / next release

| # | Idea | Action | Effort | Rationale / dependencies |
|---|---|---|---|---|
| A1 | Group expense split tagging | Add `paidBy`/`splitWith` on budget items + client-side "who owes whom" settlement calc, per-trip | Small | Smallest change closing G2 (Stippl's strongest differentiator); no backend needed for v1 |
| A2 | Live currency conversion | Client-side ECB rate fetch + cache; home-currency rollup; daily budget pace ("under/over pace") | Small | Closes G6; one public endpoint; big parity gain |
| A3 | Dynamic stop reordering UI | One-click "shift connected bookings" ±N days; builds on existing date cascade in `leg-engine.js` | Medium | Closes G8; zero backend; high ROI |
| A4 | Lightweight trip journal | Optional per-day `highlights`/`notes` in the same JSON; no photo pipeline initially | Small | Closes G5 partially; fits the portable-file model |
| A5 | Structured AI import (finish) | Keep prompt → validate → import pipeline; optionally wire a model endpoint behind a strict JSON schema | Medium | Closes G4 partially; do **not** build an LLM provider |
| A6 | Shared itinerary link (Tier 1) | `lz-string`-compressed trip JSON in a URL fragment → read-only snapshot; stop before CRDT unless multi-user is wanted | Medium | Closes G1 partially; client-only, zero backend |

### IGNORE — do not copy

- eSIM marketplace and affiliate bookings (Booking.com, GetYourGuide, Viator, Omio, 12Go, Skyscanner, Airalo) — commerce clutter that contradicts the zero-lock-in ethos.
- Travel reels / photobooks / social feed — heavy video/social; out of scope for a fast, utility-first planner.
- Opaque freemium gating / Pro-tier paywalls — travel-planner wins on cost clarity; keep MIT + free.
- Mandatory accounts / cloud lock-in — "Local Only" mode is the differentiator; preserve it.

### SPIKE — investigate before committing

- S1: Native AI generation hook — evaluate cost/privacy of wiring a model endpoint vs staying external-AI prompt-only; decide after A5 partial.
- S2: Tier 2–4 collaboration (cloud snapshots, async proposals, CRDT Yjs/Automerge) — spike **only** if the collaboration architecture decision chooses a sync service.
- S3: iOS CI + published store presence — closes G11; release hygiene, not a product gap.
- S4: `data.js` decomposition into domain subsystems — continue in flight before adding A1/A2 code, to keep module boundaries honest.

### Recommended sequence

1. **Decide collaboration architecture** (Tier 1 hash links vs sync service) — gates A1, A2, A6 and all of G1–G3.
2. **Add `paidBy`/`splitWith` + settlement calculation** (A2 → A1 numbering above; G2).
3. **Wire currency conversion** (ECB fetch + cache; G6).
4. **Continue `data.js` decomposition** (S4) before adding collaboration/splitting code.
5. **Add iOS CI and verify Play Store deployment** (S3; G11).

---

## 5. Decision record

- **Adopt:** A1–A6 as local-first extensions (split tagging, currency conversion, dynamic reorder UI, journal notes, AI import pipeline, Tier 1 hash-link sharing).
- **Ignore:** eSIM/affiliate commerce, reels/photobooks/social feed, freemium paywalls, cloud lock-in.
- **Spike:** native AI hook, CRDT multiplayer (conditional on collaboration decision), iOS CI/store presence, `data.js` decomposition.

---

## Appendix: Source fidelity

- Feature comparison: `STIPPL_VS_TRAVELPLANNER_FEATURE_MATRIX.md` — 28 rows across 8 categories (trip planning, destinations, itinerary, collaboration, offline use, pricing, platforms, export); present/partial/absent marks with quality notes. Sources: `STIPPL_RECON_BRIEF.md`, `AUDIT.md`, `docs/stippl-comparison.md`. No live API calls against Stippl.io; no transactions executed; no credentials used.
- Architecture: `ARCHITECTURE_COMPARISON.md` — side-by-side across data models, sync/offline, API structure, frontend, deployment; P0/P1/P2 gap list; Stippl backend claims inferred from marketing copy and marked accordingly.
- Both parent artifacts are point-in-time snapshots captured at task completion; re-verify against `AUDIT.md` and the live repo before acting on any item older than this report.
