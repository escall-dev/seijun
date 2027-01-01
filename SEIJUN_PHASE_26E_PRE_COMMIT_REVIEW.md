# SEIJUN PHASE 26E — INDEPENDENT PRE-COMMIT REVIEW

**Project:** Seijun (`escall-dev/seijun`)  
**Branch:** `main` (base `c2aa60b`, `v1.22.3`)  
**Review Scope:** Complete Phase 26E `git diff` across 9 modified files (`273 insertions(+)`, `198 deletions(-)`) + 2 new code/test files (`lib/cycles/mutation-helpers.ts`, `scripts/test-phase26e-period-mutations.mjs`) + `SEIJUN_PHASE_26E_IMPLEMENTATION_REPORT.md`  

---

## 1. Scope & Working-Tree Verification

- **Modified Files (9):** `app/actions/cycles.ts`, `app/actions/partner-mutations.ts`, `lib/reminders/sync.ts`, `lib/partner/notification.ts`, `components/partner/manage-period-dialog.tsx`, `components/cycles/period-log-dialog.tsx`, `components/shell/quick-log-context.tsx`, `components/cycles/cycle-list.tsx`, `components/cycles/cycle-detail-view.tsx`.
- **New Code/Test Files (2):** `lib/cycles/mutation-helpers.ts`, `scripts/test-phase26e-period-mutations.mjs`.
- **Scope Compliance:** Zero database schema, migration, RLS policy, MPIN rule, Phase 26D module-loading, or Phase 26F Unified Quick Log edits. Zero new npm dependencies.

---

## 2. Targeted Deep-Audit Findings

### 2.1 Phase 18 Failures vs. Pre-Phase 26E Baseline (`c2aa60b`)
- **Verified Root Cause:** `scripts/test-phase18-reminders.mjs:611-614` asserts that `app/notifications/page.tsx` directly contains the literal strings `"Notification Center"`, `'filter === "unread"'`, and `"markAllNotificationsAsReadAction"`.
- **Baseline Comparison (`git show c2aa60b:app/notifications/page.tsx`):** Confirmed that `app/notifications/page.tsx` at pre-Phase 26E `HEAD` (`c2aa60b`) was already a Server Component delegating rendering to `components/notifications/notifications-view.tsx` (introduced in Phase 26C commit `b3053f5`).
- **Conclusion:** All 3 failures are **pre-existing baseline failures from Phase 26C**, completely untouched by Phase 26E. Every reminder migration, engine, sync, and cron-security assertion in `test-phase18-reminders.mjs` passes.

### 2.2 `after()` Lifecycle, Execution Limits, and Error Handling
- **Lifecycle & `redirect()` Safety:** Per installed Next.js 16.3.5 docs (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`), `after()` runs via Vercel's `waitUntil(promise)` after the response finishes — including when `redirect()` is called (critical for `deleteCycleAction`, which registers `scheduleReminderSyncAfter(user.id)` prior to `redirect("/cycles")`).
- **Request API (`cookies()`) Compatibility:** Next.js 16 explicitly supports calling `cookies()` inside `after()` in **Server Functions / Server Actions** (unlike Server Components). Both `scheduleReminderSyncAfter` (calling `syncUserReminders(userId)` → `createClient()`) and `schedulePartnerPeriodPostSync` (calling `await createClient()`) execute inside `"use server"` actions.
- **Execution Limits:** `after()` is bounded by the platform's default serverless function timeout (`maxDuration` is not overridden on these Server Actions; typical Vercel default 10s–60s). With parallelized reminder queries and `Promise.allSettled` Web Push, typical post-save work completes well within limits, though slow external Web Push endpoints could approach limits if a user has many unresponsive push subscriptions.
- **Error Handling Isolation:**
  - Personal actions: `runWithRetry` (`maxAttempts: 2`, `delayMs: 150`) catches both rejected promises and `{ ok: false }` returns without throwing unhandled rejections, logging `[cycles:syncUserReminders] Failed after 2 attempt(s): <error>` via `console.error`.
  - Partner actions: `Promise.allSettled` isolates owner reminder sync (`runWithRetry`, `maxAttempts: 2`) from partner notification delivery (`try/catch`, single attempt — never retried after `notification_events` insert so duplicate in-app notifications cannot occur).

### 2.3 Reminder Failure Observability & Recoverability
- **Observability:** Exhausted retries log structured `console.error` messages (`[cycles:syncUserReminders]`, `[partner-mutations:syncUserReminders:<verb>]`) captured in Vercel Function Logs. Because `after()` runs post-response, the client UI is not notified if post-save reminder sync fails.
- **Recoverability (Verified Limitation — Medium):**
  - Direct inspection of `app/api/cron/reminders/route.ts` and `lib/reminders/processor.ts` confirms that `/api/cron/reminders` and Dashboard `after()` call `processPendingNotificationEvents()` only — they do **not** call `syncUserReminders()`.
  - If `syncUserReminders` fails on **both** attempts inside `after()` (e.g., transient Supabase outage > 150ms or function timeout), obsolete `pending` reminders remain until the next cycle mutation or notification-preference update (which re-runs `syncUserReminders` idempotently and self-heals all pending rows).
  - *Comparison to pre-Phase 26E baseline:* Previously, `syncCycleLengthsForUser` also swallowed `syncUserReminders` errors with `console.error` and returned `success: true` with **0 retries**. Phase 26E's bounded 1x retry improves transient reliability without changing failure semantics, though full automatic cross-request recovery would require a periodic sync sweep or outbox mechanism in a future phase.

### 2.4 Concurrent `cycle_length` Updates — Ordering & Data Consistency
- **Intra-Request Concurrency (`Promise.all` inside `syncCycleLengthsForUser`):**
  - `computeCycleLengthUpdates(cycles)` sorts all user cycles ascending by `start_date`, computes each cycle's `expectedLength` from consecutive `start_date`s (`null` for the latest cycle), and emits updates with **strictly distinct `id`s**.
  - Verified across `supabase/migrations/*.sql`: `public.cycles` has **zero** `BEFORE/AFTER UPDATE` triggers that cross-modify other rows or depend on update ordering (only RLS policies exist).
  - Therefore, executing distinct-row `UPDATE cycles SET cycle_length = ... WHERE id = u.id AND user_id = userId` concurrently via `Promise.all` produces the exact same final database state as the previous sequential `for` loop.
  - *Minor note (Low):* Individual Supabase `{ error }` responses inside `Promise.all` are not aggregated/logged (matching the prior sequential loop).
- **Cross-Request Concurrency (Owner + Supporter mutating simultaneously):**
  - Without a schema-approved Postgres transactional RPC or advisory lock, interleaved `SELECT cycles` → `UPDATE cycle_length` across two simultaneous mutations has the same last-writer-wins window as pre-Phase 26E (narrowed slightly by parallelizing writes).
  - Crucially, `getCyclesForUser` (`app/actions/cycles.ts`) dynamically recomputes `cycle_length` from consecutive `start_date`s on read, so Dashboard, Calendar, and Cycle History calculations remain consistent even if a concurrent write momentarily leaves a stored `cycle_length` column stale.

### 2.5 Static Operation Reductions vs. User-Perceived Latency
- **Explicit Measurement Distinction:** Phase 26E's comparison proves **static reductions** in blocking DB/network operations, removal of the `800ms` client `setTimeout`, and elimination of double `router.refresh()` + `router.push()` reloads — it does **not** constitute measured end-to-end user-perceived latency.
- **Post-Deployment Action Required:** Browser-based measurements (Playwright / Chrome DevTools / Vercel Speed Insights) against deployed staging/production are required to validate real wall-clock save latency and INP.

---

## 3. Independent 10-Point Audit Summary

| Audit Area | Verdict | Notes |
|---|---|---|
| **1. Race Conditions** | **PASS** | `submittingRef` guards in both period dialogs; per-day `pendingDayIdsRef` in `CycleDetailView`; `UPDATE` + `SELECT` parallelized only after ownership & conflict checks. |
| **2. Duplicate Writes** | **PASS** | `computeCycleLengthUpdates` skips unchanged rows; `period_days` uses `onConflict: "user_id,date"`. |
| **3. Data Loss** | **PASS** | Core writes (`cycles`, `period_days`, `cycle_length`) are synchronous before returning success. |
| **4. Authorization Regressions** | **PASS** | Owner `getAuthenticatedUser()` + `user_id` scoping and partner `authorizeSupporterManagement` preserved (`24/24` co-management, `67/67` shared-data tests pass). |
| **5. Inconsistent Partner Data** | **PASS** | Synchronous `period_days` + `syncCycleLengthsForUser` + 4-path `revalidatePath` preserved. |
| **6. Missing Reminders** | **PASS (with Medium limitation noted)** | `after()` (`waitUntil`) + 1x retry improves over 0-retry baseline; no automatic cron re-sync if both attempts fail (Section 2.3). |
| **7. Duplicate Notifications** | **PASS** | Single-attempt `sendPartnerCoManagementNotification` in `after()` prevents duplicate in-app rows; `Promise.allSettled` for push. |
| **8. Stale Client State** | **PASS** | Optimistic flow rollback + `role="alert"`; single `router.push('/cycles/' + cycleId)` loads fresh SSR data. |
| **9. Incorrect Cache Invalidation** | **PASS** | Added missing `/calendar` (create/delete/flow) and `/dashboard` (flow) `revalidatePath` calls. |
| **10. Unnecessary Complexity** | **PASS** | Native Next.js 16 `after()`, `Promise.all`, `Promise.allSettled`, and pure `mutation-helpers.ts`. |

---

## 4. Verification Results

- `npx eslint` (11 modified/created files): **PASS** (`LINT_EXIT=0`, `0` errors, `0` warnings)
- `node scripts/test-phase26e-period-mutations.mjs`: **PASS** (`TEST26E_EXIT=0`, `10/10`)
- `node scripts/test-phase26d-optimizations.mjs`: **PASS** (`TEST26D_EXIT=0`, `9/9`)
- `node scripts/test-phase26c-fixes.mjs`: **PASS** (`TEST26C_EXIT=0`, `6/6`)
- `npm run test:notification-click`: **PASS** (`NOTIF_CLICK_EXIT=0`)
- `npm run test:partner:shared-data`: **PASS** (`SHARED_DATA_EXIT=0`, `67/67`)
- `npm run test:partner:co-management`: **PASS** (`COMGMT_EXIT=0`, `24/24`)
- `npm run test:phase22`: **PASS** (`PHASE22_EXIT=0`)
- `npm test`: **PASS** (`NPM_TEST_EXIT=0`)
- `npm run build`: **PASS** (`BUILD_EXIT=0`, `2.7s` compile, `5.9s` TS)
- `node scripts/test-phase18-reminders.mjs`: `PHASE18_EXIT=1` *(3 pre-existing Phase 26C baseline failures confirmed against `c2aa60b`; unrelated to Phase 26E)*.

---

## 5. Final Recommendation

**READY TO COMMIT** *(with post-deployment browser-based latency measurements required to validate real-world save timing).*
