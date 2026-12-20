# SEIJUN PHASE 26B IMPLEMENTATION REPORT
## Server Architecture, Authentication Pipeline & Database Query Optimization

**Project:** Seijun (`escall-dev/seijun`)  
**Phase:** 26B  
**Version:** `1.22.3` (`package.json:3`)  
**Branch / Base Commit:** `main` @ `066059e`  
**Reference Audit:** `SEIJUN_PHASE_26A_PERFORMANCE_AUDIT.md`  

---

## 1. Implementation Summary

Phase 26B implemented the server-side, authentication-pipeline, and database-query optimizations identified in Phase 26A across **Tasks A–E** without modifying database schemas, migrations, RLS policies, MPIN rules, or UI layouts:

- **Task A (Auth Pipeline):** Short-circuited `POST` `next-action` Server Action requests in `lib/supabase/middleware.ts` (`request.method === "POST" && request.headers.has("next-action")`) before `supabase.auth.getUser()`, eliminating one redundant auth network round-trip on every Server Action while preserving full middleware auth + `mpin_access_allowed()` checks on all `GET`/page navigation requests.
- **Task B (Profile Deduplication & Provider Stability):** Replaced un-memoized `profiles` queries in `/settings/partner`, `/settings/cycle`, `/settings/notifications`, and `/symptoms` with `React.cache()`-memoized `getServerUserProfile(user.id)`; hydrated `PartnerSettingsView` with server-fetched `initialState` (`getPartnerConnectionState`); and stabilized `UserProfileProvider`'s `useEffect` dependencies in `lib/hooks/use-user-profile.ts`.
- **Task C (Dashboard & Partner Query Optimization):** Parallelized `resolveServerCycleContext` and `getServerUserProfile` on `app/dashboard/page.tsx`; wrapped `getEnabledSharingCategories` in `React.cache()` and parallelized owner/supporter profile queries in `lib/partner/authorization.ts`; and added request-scoped `React.cache()` helpers in `lib/partner/shared-data.ts` so `getSharedCycleEstimates`, `getSharedPeriodStatus`, and `getSharedCyclePreferences` share a single `cycles` + `period_days` + `profiles` fetch per request.
- **Task D (Notification Query Optimization):** Replaced `select("*")` with explicit column projection, used `getAuthenticatedUser()`, and replaced the N+1 per-invitee `profiles` query loop in `app/actions/notifications.ts` with a single batched `.in("user_id", inviterIds)` lookup.
- **Task E (Calendar Data Retrieval):** Replaced `select("*")` with explicit column projections (`SYMPTOM_COLUMNS`, `DAILY_NOTE_COLUMNS`) and added optional `startDate`/`endDate` filtering APIs to `getSymptomsForUser` (`app/actions/symptoms.ts`) and `getDailyNotesForUser` (`app/actions/notes.ts`), while parallelizing `resolveServerCycleContext` and `getServerUserProfile` on `app/calendar/page.tsx` and preserving full historical symptom/note access (no silent date cutoff) until on-demand client pagination is added in Phase 26C.

---

## 2. Files Modified

1. `lib/supabase/middleware.ts`
2. `app/settings/partner/page.tsx`
3. `components/partner/partner-settings-view.tsx`
4. `app/settings/cycle/page.tsx`
5. `app/settings/notifications/page.tsx`
6. `app/symptoms/page.tsx`
7. `lib/hooks/use-user-profile.ts`
8. `app/dashboard/page.tsx`
9. `lib/partner/authorization.ts`
10. `lib/partner/shared-data.ts`
11. `app/actions/notifications.ts`
12. `app/actions/symptoms.ts`
13. `app/actions/notes.ts`
14. `app/calendar/page.tsx`

*(Plus new report file: `SEIJUN_PHASE_26B_IMPLEMENTATION_REPORT.md`. Zero migrations, schema files, or unrelated modules modified.)*

---

## 3. Problems Identified and Root Causes

- **Redundant Middleware Auth on Server Actions:** `updateSession` in `lib/supabase/middleware.ts` called `supabase.auth.getUser()` before checking `request.headers.has("next-action")`, adding an extra Supabase Auth round-trip to every Server Action.
- **Un-Memoized `profiles` Queries:** Four Server Component pages bypassed `getServerUserProfile(user.id)` (which `RootLayout` already populates in `React.cache()`), issuing duplicate `profiles` queries. `/settings/partner` also left `PartnerSettingsView` without `initialState`, forcing a post-hydration client fetch.
- **Unstable `UserProfileProvider` Effect Dependency:** `UserProfileProvider` depended on `[initialState]` (a fresh object literal from `AppShell` on every navigation), tearing down and re-subscribing `onAuthStateChange` on every route change.
- **Duplicate Partner Dashboard Queries:** `getPartnerDashboardFullAction` ran `getEnabledSharingCategories` (2 sequential `profiles` queries) and then ran `getSharedCycleEstimates` and `getSharedPeriodStatus` in parallel, each independently querying `cycles`, `period_days`, and `profiles`.
- **N+1 Notification Profile Lookups:** `getUserNotificationsAction` issued one `profiles` query per unmatched pending partner invitation.
- **Unbounded Calendar Queries:** `app/calendar/page.tsx` fetched all lifetime `symptoms` and `daily_notes` rows with `select("*")`.

---

## 4. Changes Made per Task

- **Task A (`lib/supabase/middleware.ts`):** Moved `if (request.method === "POST" && request.headers.has("next-action")) return supabaseResponse` immediately after `NextResponse.next({ request })` and documented the security ownership split (middleware owns page-route auth/MPIN redirects; Server Actions own action-level `auth.getUser()`, authorization, and cookie refresh; PostgreSQL owns RLS and `mpin_pre_request()`).
- **Task B (`app/settings/partner/page.tsx`, `components/partner/partner-settings-view.tsx`, `app/settings/cycle/page.tsx`, `app/settings/notifications/page.tsx`, `app/symptoms/page.tsx`, `lib/hooks/use-user-profile.ts`):** Switched all 4 pages to `getServerUserProfile(user.id)`; added optional `initialState?: PartnerConnectionState` to `PartnerSettingsView`; parallelized `getServerUserProfile` + `getPartnerConnectionState` on `/settings/partner`; and changed `UserProfileProvider`'s `useEffect` dependency to primitive `[initialUserId, hasInitialState]`.
- **Task C (`app/dashboard/page.tsx`, `lib/partner/authorization.ts`, `lib/partner/shared-data.ts`):** Parallelized `resolveServerCycleContext` + `getServerUserProfile` on Dashboard; wrapped `getEnabledSharingCategories` in `React.cache()` and parallelized owner/supporter profile queries; added `fetchOwnerCyclesAndPeriodDays` and `fetchOwnerCyclePreferences` (`React.cache()`) in `lib/partner/shared-data.ts` invoked strictly after `authorizeSupporterAccess()`.
- **Task D (`app/actions/notifications.ts`):** Switched to `getAuthenticatedUser()`, explicit `notification_events` column projection, and a single `.in("user_id", inviterIds)` query for unmatched pending invitations.
- **Task E (`app/actions/symptoms.ts`, `app/actions/notes.ts`, `app/calendar/page.tsx`):** Added explicit column projections (`SYMPTOM_COLUMNS`, `DAILY_NOTE_COLUMNS`) and optional `startDate`/`endDate` filters in `symptoms.ts`/`notes.ts`, and parallelized `resolveServerCycleContext` + `getServerUserProfile` on `CalendarPage` while preserving full historical symptom/note retrieval.

---

## 5. Before-and-After Query Counts (Static Code-Counted)

| Flow | Before (Phase 26A) | After (Phase 26B) |
|---|---|---|
| Server Action `auth.getUser()` calls | `2` (`proxy.ts` + action) | `1` (action only) |
| `profiles` queries on `/settings/cycle`, `/settings/notifications`, `/symptoms` | `1` un-memoized query (plus `RootLayout` cache) | `0` extra (`React.cache()` hit from `RootLayout`) |
| `/settings/partner` client post-hydration `getPartnerConnectionStateAction` | `1` client round-trip | `0` (SSR `initialState` passed) |
| Partner Dashboard (`getPartnerDashboardFullAction` with all categories) | `2` `cycles` + `2` `period_days` + `4` `profiles` (sequential) | `1` `cycles` + `1` `period_days` + `3` `profiles` (memoized & parallel) |
| `getUserNotificationsAction` with $N$ unmatched pending invites | $3 + N$ queries (`select("*")`) | $3 + 1$ queries (batched `.in(...)`, explicit columns) |
| `/calendar` `symptoms` & `daily_notes` scope | Lifetime `select("*")` | Full historical access preserved, explicit column projection (`SYMPTOM_COLUMNS`, `DAILY_NOTE_COLUMNS`), optional `startDate`/`endDate` API ready for Phase 26C |

---

## 6. Authentication and Security Verification

- **Page Navigation Auth & MPIN:** Unchanged — `proxy.ts` continues to run `supabase.auth.getUser()` and `supabase.rpc("mpin_access_allowed")` for all protected, auth, and root page routes.
- **Server Action Auth & MPIN:** Every Server Action enforces `supabase.auth.getUser()` / `getAuthenticatedUser()`, and PostgreSQL enforces RLS + `public.mpin_pre_request()`.
- **Partner Isolation:** `authorizeSupporterAccess()` remains the mandatory gate before any `fetchOwnerCyclesAndPeriodDays` or `fetchOwnerCyclePreferences` call; `notes: null` and category independence are preserved.
- **Node.js Test Compatibility:** `lib/partner/authorization.ts` avoids Next.js `@/` runtime imports so standalone Node.js security test scripts (`test:partner:shared-data`, `test:partner:co-management`) execute directly.

---

## 7. Performance Measurements

- **Measured (Build & Static):**
  - `npm run build` (Next.js `16.3.5` Turbopack): Compiled in `4.6s`, TypeScript check in `5.0s`, 6 static pages generated in `180ms`, exit code `0`.
  - `npx eslint` on all 14 modified files: `0` errors (`2` pre-existing unused-variable warnings in `app/dashboard/page.tsx:101` and `components/partner/partner-settings-view.tsx:8`).
- **Not Measured in This Run:** Live production/staging server response durations (ms) and live Supabase query timings were not benchmarked against a running server in this phase (scheduled for Phase 26G).

---

## 8. Test and Build Results

- `npx eslint` (14 modified files): **PASS** (`0` errors, `2` pre-existing warnings).
- `npm run lint` (full repo): **FAIL (pre-existing)** — `13` errors in untouched files (`app/notifications/page.tsx`, `components/auth/mpin-returning-form.tsx`, etc.).
- `npm run build`: **PASS** (`BUILD_EXIT=0`).
- `npm run test:partner:shared-data`: **PASS** (`67 passed, 0 failed`).
- `npm run test:partner:co-management`: **PASS** (`24 passed, 0 failed`).
- `npm run test:phase22`: **PASS** (`PHASE22_EXIT=0`).
- `npm test`: **PASS** (`NPM_TEST_EXIT=0` — re-verified after final pre-commit fixes).

---

## 9. Remaining Bottlenecks

1. **Period-Date Submission Pipeline (Phase 26D):** `syncCycleLengthsForUser` sequential `UPDATE` loop, blocking `syncUserReminders`, blocking partner push notifications, `ManagePeriodDialog` `800ms` `setTimeout`, and `QuickLogProvider` `router.refresh()` + `router.push()` double reload.
2. **Global Shell & Navigation Rendering (Phase 26C):** Dual `NotificationBell` mounts (`DesktopHeader` + `MobileHeader`), `SessionTimeoutProvider` listener churn on `pathname` changes, `NAVIGATION_DELAY_MS = 800`, and missing `loading.tsx` on `/notifications` and `/settings/*` sub-routes.
3. **Client Bundle & Asset Weight (Phase 26E/26F):** Eagerly imported `SettingsMenu` sub-views, Quick Log dialogs, and `964.6 KB` of `.wav` notification audio.

---

## 10. Known Limitations

- Optional `startDate`/`endDate` filtering in `getSymptomsForUser` and `getDailyNotesForUser` is implemented and ready, but `app/calendar/page.tsx` intentionally defers applying a date cutoff until Phase 26C adds on-demand client month-window loading in `CalendarView`.
- Full-repo `npm run lint` reports 13 pre-existing `react-hooks/set-state-in-effect` / `no-explicit-any` errors in files outside Phase 26B scope.

---

## 11. Recommended Next Implementation Phase

Proceed to **Phase 26C (Module Navigation, Global Shell & Rendering Optimization)** or **Phase 26D (Period Logging & Data Mutation Optimization)** upon user approval.
