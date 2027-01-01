# SEIJUN PHASE 26G PERFORMANCE & UX AUDIT

**Project:** Seijun (`escall-dev/seijun`)  
**Phase:** 26G (Quick Log UX Validation & End-to-End Performance Verification)  
**Version:** `1.22.3` (`package.json:3`)  
**Branch / Audited Commit:** `main` @ `e65bd03` (Phase 26F)  
**Framework:** Next.js `16.3.5` (Turbopack), React `19.2.8`, TypeScript `^5`  

> **Tooling Note (`AGENTS.md`):** Graphify MCP tools are unavailable in this session's connected MCP server configuration, so structural inspection used targeted `Select-String` queries and direct file reads.

---

## 1. Environment & Browser Automation Availability

- **Playwright / Puppeteer / Lighthouse:** Not installed in `package.json` or `node_modules/.bin`.
- **Chrome DevTools Subagent:** Attempted against live production server `http://localhost:3067` (`npm run start -- -p 3067`), blocked because Chrome remote debugging (`DevToolsActivePort`) is not enabled on this host.
- **What Was Measured Live:**
  1. Real HTTP server response times (TTFB, total response time, status codes, redirect targets, HTML payload bytes) against a live production `next start` server (`http://localhost:3067`).
  2. Reproducible production `.next/static/chunks/*.js` bundle sizes across Phases 26A → 26D → 26F (`npm run build`).
- **What Could Not Be Measured in This Environment (Not Fabricated):**
  - Authenticated client-side browser timings (Quick Log open ms, category dialog open ms, authenticated module navigation ms, Period/Symptom/Note save ms, LCP, INP, CLS) require an authenticated Chrome session with remote debugging enabled or Playwright/Lighthouse against staging/production.

---

## 2. Live Production Server Measurements (`next start` on `http://localhost:3067`)

Executed against the Phase 26F production build (`e65bd03`) after a 1-request warmup:

| Route | HTTP Status | Redirect Location | TTFB (ms) | Total (ms) | Payload (bytes) |
|---|---:|---|---:|---:|---:|
| `/login` | `200` | — | `21.0` | `23.9` | `19,186` |
| `/register` | `200` | — | `28.8` | `30.4` | `41,397` |
| `/dashboard` | `307` | `/login` | `3.7` | `4.0` | `6` |
| `/calendar` | `307` | `/login?redirect=%2Fcalendar` | `3.5` | `3.7` | `27` |
| `/cycles` | `307` | `/login?redirect=%2Fcycles` | `2.5` | `2.7` | `25` |
| `/symptoms` | `307` | `/login?redirect=%2Fsymptoms` | `3.3` | `3.5` | `27` |
| `/notes` | `307` | `/login?redirect=%2Fnotes` | `4.9` | `5.1` | `24` |
| `/notifications` | `307` | `/login?redirect=%2Fnotifications` | `3.7` | `3.9` | `32` |
| `/settings` | `307` | `/login?redirect=%2Fsettings` | `4.9` | `5.1` | `27` |
| `/settings/partner` | `307` | `/login?redirect=%2Fsettings%2Fpartner` | `2.8` | `3.0` | `37` |

**Observations:**
- Zero HTTP `500` errors across all 10 routes.
- All 8 protected routes (including `/notifications` added in Phase 26D) redirect in `2.5–4.9 ms` with exact `?redirect=` preservation.
- Production build compiles in `2.5s` and passes TypeScript in `3.1s`.

---

## 3. Cumulative JS Bundle Progression (Phase 26A → Phase 26F, Measured)

| Chunk Rank | Phase 26A Baseline | Phase 26D (Settings + Module Dialogs) | Phase 26F (Unified Quick Log Lazy-Loading) | Delta vs. 26A |
|---|---:|---:|---:|---:|
| 1st largest (React/Next runtime) | `253.9 KB` | `253.9 KB` | `253.9 KB` | `0.0 KB` |
| 2nd largest (Supabase/vendor) | `223.8 KB` | `223.8 KB` | `223.8 KB` | `0.0 KB` |
| 3rd largest | `126.3 KB` | `125.7 KB` | `125.7 KB` | `-0.6 KB` |
| 4th largest | `116.8 KB` (`117.6 KB` in 26C) | `110.0 KB` | `110.0 KB` | `-6.8 KB` |
| 5th largest (shared `AppShell` chunk) | `110.0 KB` | `107.5 KB` | **`81.4 KB`** | **`-28.6 KB` (`-26.0%`)** |
| 9th largest | `46.2 KB` (26C) | `42.6 KB` | `42.6 KB` | `-3.6 KB` |

---

## 4. Verified Reproducible UX & Accessibility Findings

Code inspection of `e65bd03` confirmed **3 concrete, reproducible issues** (and verified zero additional server/client waterfalls warranting speculative optimization):

### G1 (Medium — Context & Route Transition Stale Dialogs)
- **File:** `components/shell/quick-log-context.tsx`
- **Finding:** `QuickLogProvider` does not close open Quick Log dialogs (`sheetOpen`, `personalPeriodOpen`, `partnerPeriodOpen`, `symptomOpen`, `noteOpen`) when `isPartnerContext`, `partnerInfo.partnerUserId`, `permissions` (`canManagePeriod`/`canManageDailyNotes`), or `pathname` changes.
- **Impact:** A dual-role user switching contexts or navigating via Back/Forward while a dialog is open sees a stale dialog remain mounted over the new context/route.

### G2 (Medium — Lazy-Loading Fallback Cannot Be Dismissed via Escape or Backdrop)
- **Files:** `components/ui/dialog-loading-fallback.tsx`, `components/shell/quick-log-context.tsx`
- **Finding:** `DialogLoadingFallback` renders a fixed overlay without a `keydown` (`Escape`) listener or backdrop click handler.
- **Impact:** Pressing `Escape` or clicking outside while a dialog chunk is loading on first click does not dismiss the overlay until the chunk finishes loading.

### G3 (Low/Medium — `DatePicker` UTC vs. Local "Today" Highlight Mismatch)
- **File:** `components/ui/date-picker.tsx:111`
- **Finding:** `const todayStr = new Date().toISOString().split("T")[0]` computes UTC date instead of local calendar date (`getTodayDateString()`).
- **Impact:** For users in positive UTC offsets (e.g., UTC+8 between 00:00 and 08:00 local time), `QuickLogSheet`'s `DatePicker` highlights yesterday as "today" even though `selectedDate` and `maxDate` use local `getTodayDateString()`.
