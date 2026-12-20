# SEIJUN PHASE 26A
## Performance Engineering, Navigation Optimization & Data Mutation Reliability Audit

**Project:** Seijun (`escall-dev/seijun`)  
**Phase:** 26A (Audit & Planning — Read-Only)  
**Version Audited:** `1.22.3` (`package.json:3`)  
**Branch / Latest Commit:** `main` @ `066059e`  
**Audit Date:** 2026-12-20  
**Next.js / React:** Next.js `16.3.5` (App Router, `proxy.ts`), React `19.2.8`  

> **Tooling Note (`AGENTS.md`):** Graphify MCP tools are unavailable in this session's connected MCP server configuration (`scientific-literature_*` and `supabase` only), so structural and call-site analysis fell back to targeted `Select-String` queries and direct file reads.

---

## 1. Executive Summary

Seijun (`v1.22.3`) has strong functional foundations—RLS-enforced Supabase data isolation, MPIN session verification (`mpin_access_allowed()`), partner co-management authorization, and a fetch-safe PWA service worker (`public/sw.js`). However, the application suffers from **compounding request-path waterfalls**, **redundant authentication/database round-trips**, **over-aggressive full-route invalidations**, and **eagerly bundled client components**.

Three architectural patterns explain the majority of user-perceived slowness:
1. **Per-Navigation Auth + Context Waterfall:** Every route transition and `<Link prefetch={true}>` request passes through `proxy.ts` (`lib/supabase/middleware.ts:60-93`), which executes `supabase.auth.getUser()` followed sequentially by `supabase.rpc("mpin_access_allowed")`, and then enters `RootLayout` (`app/layout.tsx:12, 57-59`), which is `force-dynamic` and executes `getAuthenticatedUser()` (`auth.getUser()` again) plus `resolveServerCycleContext()` (2–4 sequential/parallel DB queries) before streaming any route shell.
2. **Synchronous Period-Save Waterfall (14+ DB/Network Hops):** `createCycleAction` and `updateCycleAction` (`app/actions/cycles.ts`) plus `recordPartnerPeriodAction` (`app/actions/partner-mutations.ts`) execute `proxy.ts` auth, Server Action `auth.getUser()`, duplicate checks, inserts, `period_days` upserts, a **sequential `for` loop** of `cycles` updates (`syncCycleLengthsForUser`), and **synchronous** `syncUserReminders` (which re-fetches `profiles`, `cycles`, `period_days`, `notification_preferences`, and `notification_events`)—plus synchronous Web Push delivery in partner mode—before returning to the client.
3. **Client-Side Double Refreshes & Duplicate Mounts:** `QuickLogProvider` (`components/shell/quick-log-context.tsx:44-49`) triggers both `router.refresh()` and `router.push()`, `ManagePeriodDialog` (`components/partner/manage-period-dialog.tsx:77-82`) adds an artificial `800ms` `setTimeout` after persistence, `AppShell` mounts `NotificationBell` twice (`DesktopHeader` + `MobileHeader`), and `UserProfileProvider` / `SessionTimeoutProvider` tear down and re-subscribe listeners on navigation.

This report documents all findings with exact `file:line` evidence, ranks bottlenecks by severity, establishes a baseline vs. target measurement plan, and defines a phased roadmap (**Phases 26B–26G**) that preserves all security, RLS, MPIN, and partner-isolation invariants.

---

## 2. Current Architecture Assessment

- **Routing & Rendering (`app/`):** Every page and `app/layout.tsx` exports `export const dynamic = "force-dynamic"`. `next.config.ts` (`next.config.ts:1-10`) only configures `experimental: { cpus: 2 }` and does **not** enable `cacheComponents` (`"use cache"`).
- **Proxy / Middleware (`proxy.ts`, `lib/supabase/middleware.ts`):** Uses Next.js 16 `proxy.ts` convention matching all non-static routes. Runs `supabase.auth.getUser()` and `supabase.rpc("mpin_access_allowed")` for protected/auth/root paths.
- **Global Shell (`components/shell/app-shell.tsx`):** Wraps all non-auth routes in `SessionTimeoutProvider` → `UserProfileProvider` → `AccountContent` → `CycleContextProvider` → `QuickLogProvider` → `RealtimeNotificationProvider`, rendering `DesktopHeader`, `MobileHeader`, `<main>`, and `MobileBottomNav`.
- **Database & Auth (`lib/supabase/server.ts`, `supabase/migrations/`):** Uses `@supabase/ssr` with `React.cache()` on `createClient`, `getAuthenticatedUser`, `getServerUserProfile` (`lib/server/profile.ts`), `resolveServerCycleContext` (`lib/cycle-context/server.ts`), and `resolvePartnerContext` (`lib/partner/authorization.ts`).Note: `React.cache()` deduplicates within a single RSC render pass, **not** across `proxy.ts` → RSC render or across client-triggered Server Actions.
- **Next.js 16 Documentation Alignment:** Per `node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`, dynamic routes without `loading.tsx` cannot be partially prefetched, forcing clients to wait on server rendering before showing UI.

---

## 3. Repository and Version Information

| Item | Verified Value | Source |
|---|---|---|
| Repository | `escall-dev/seijun` | Prompt / Workspace |
| Active Branch | `main` | `git branch --show-current` |
| Working Tree (pre-report) | Clean | `git status --short` |
| Package Version | `1.22.3` | `package.json:3` |
| Latest Commit | `066059e` (`feat: add ponytail agent rule...`) | `git log -n 20 --oneline` |
| Recent Phase Commits | `75c9665` (Phase 25B), `8be2542` (Phase 25A), `715106d` (Phase 24), `9f344d0` (Phase 22) | `git log -n 20 --oneline` |
| Existing Phase Docs | `PHASE22.md`, `PHASE24.md` | Repo root |
| Framework | Next.js `16.3.5`, React `19.2.8`, TypeScript `^5` | `package.json:38-55` |
| Supabase SDKs | `@supabase/ssr` `^0.12.7`, `@supabase/supabase-js` `^2.116.0` | `package.json:32-33` |

---

## 4. Module Navigation Performance Findings

### 4.1 Global Navigation Mechanics
- **Client-side transitions with `Link prefetch={true}`:** `DesktopHeader` (`components/shell/desktop-header.tsx:54,127`), `MobileBottomNav` (`components/shell/mobile-bottom-nav.tsx:51,134`), `DashboardQuickActions` (`components/dashboard/dashboard-quick-actions.tsx:58,96,120,141`), `HomeNotesCard` (`components/dashboard/home-notes-card.tsx:73`), and `app/notes/page.tsx:58` explicitly set `prefetch={true}`. Because every route is `force-dynamic`, each prefetched link triggers a full dynamic RSC payload request through `proxy.ts` + `RootLayout`.
- **Navigation Loading Overlay Delay (`NAVIGATION_DELAY_MS = 800`):** `components/navigation/navigation-loading-context.tsx:33` sets the delay to `800ms` (despite its docblock stating `200ms`), leaving users with zero visual feedback during the first 800ms of any slow transition.
- **Unnecessary `router.refresh()` Calls:** 32 call sites across `app/`, `components/`, and `lib/` invoke `router.refresh()`, frequently alongside `revalidatePath()` or `router.push()`, triggering redundant full-route RSC re-renders.

### 4.2 Per-Module Breakdown

| Module | Route & `loading.tsx` | Server Queries & Auth Hops | Key Bottlenecks |
|---|---|---|---|
| **Dashboard** | `app/dashboard/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `resolveServerCycleContext` (2–4 queries) + `getServerUserProfile` (cached) + `getCyclesForUser` (2 queries: `cycles`, `period_days`) + `<Suspense>` `DailySymptoms` (1 query). Partner mode calls `getPartnerDashboardFullAction` (`getEnabledSharingCategories` + up to 3 category fetches). | Sequential `resolveServerCycleContext` → `getCyclesForUser` (instead of concurrent); Partner mode re-runs auth + relationship + sharing prefs inside `getEnabledSharingCategories` (`app/actions/partner-shared.ts:154`) and queries `cycles`/`period_days` twice across `getSharedCycleEstimates` and `getSharedPeriodStatus`. |
| **Calendar** | `app/calendar/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `resolveServerCycleContext` + `getServerUserProfile` + `Promise.all([getCyclesForUser, getSymptomsForUser, getDailyNotesForUser])` (4 data queries). | **Unbounded full-history fetch:** `getSymptomsForUser` (`app/actions/symptoms.ts:27-43`) and `getDailyNotesForUser` (`app/actions/notes.ts:21-38`) run `select("*")` across the user's entire history with no date window. `CalendarView` (`components/calendar/calendar-view.tsx`, 726 lines) eagerly imports 3 dialogs (`SymptomLogDialog`, `NoteEditorDialog`, `PeriodLogDialog`). |
| **Notes** | `app/notes/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `resolveServerCycleContext` + `Promise.all([getServerUserProfile, loadNotesPage("own"), loadNotesPage("partner")])`. | `loadNotesPage` (`lib/notes/server.ts:13-30`) is properly keyset-paginated (`NOTE_DATE_PAGE_SIZE = 8`), but `NotesPage` still waits sequentially on `resolveServerCycleContext` before starting `loadNotesPage` and embeds `key={`${user.id}-${targetUserId}-${snapshot}`}` (`app/notes/page.tsx:89`), forcing full `NotesHistory` remounts on every refresh. |
| **Cycles** | `app/cycles/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `resolveServerCycleContext` + `getCyclesForUser` (2 queries). | Sequential `resolveServerCycleContext` → `getCyclesForUser`. `CycleList` (`components/cycles/cycle-list.tsx:21`) calls `router.refresh()` after `PeriodLogDialog` even though `createCycleAction` already calls `revalidatePath("/cycles")`. |
| **Cycle Details** | `app/cycles/[id]/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `getCycleByIdForUser` (`cycles` single → `Promise.all([period_days, nextCycle])`). | `CycleDetailView.handleFlowChange` (`components/cycles/cycle-detail-view.tsx:66-74`) blocks UI with `updatingDayId` spinner and calls `router.refresh()` after `updatePeriodDayFlowAction` (which already calls `revalidatePath`). No optimistic update for flow level toggles. |
| **Settings** | `app/settings/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `Promise.all([getServerUserProfile, getNotificationPreferences])`. | `SettingsMenu` (`components/settings/settings-menu.tsx`, 765 lines) eagerly imports all 8 settings sub-views (`ProfileSettingsForm`, `CycleSettingsForm`, `NotificationPreferencesCard`, `PushTestCard`, `AppearanceSettingsView`, `PrivacySettingsView`, `AboutSettingsView`, `PartnerSettingsView` + `AddPartnerModal` + `ImageCropperDialog`). |
| **Settings Sub-Routes** | `/settings/profile`, `/cycle`, `/notifications`, `/partner`, `/appearance`, `/privacy`, `/about` | **No `loading.tsx` on any sub-route.** `/settings/cycle` (`app/settings/cycle/page.tsx:21-25`), `/settings/notifications` (`app/settings/notifications/page.tsx:24-28`), and `/settings/partner` (`app/settings/partner/page.tsx:20-24`) bypass `getServerUserProfile()` and issue un-memoized `profiles` queries. | `/settings/partner` renders `<PartnerSettingsView />` with **no `initialState`**, causing `PartnerConnectionCard` (`components/partner/partner-connection-card.tsx:48-55`) to fetch `getPartnerConnectionStateAction()` client-side after hydration. |
| **Partner Dashboard** | `app/partner/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `getPartnerDashboardFullAction()`. | `getPartnerDashboardFullAction` (`app/actions/partner-shared.ts:152-182`) repeats `getEnabledSharingCategories` and runs duplicate `cycles` + `period_days` queries across `getSharedCycleEstimates` and `getSharedPeriodStatus` (`lib/partner/shared-data.ts:84-115`). |
| **Symptoms** | `app/symptoms/page.tsx` (`loading.tsx` present) | `getAuthenticatedUser` + `Promise.all([profiles query, getSymptomsForUser])`. | Bypasses `getServerUserProfile()`; `getSymptomsForUser` selects `*` across all dates; `SymptomHistory` (`components/symptoms/symptom-history.tsx:57`) calls `router.refresh()`. |
| **Notifications** | `app/notifications/page.tsx` (**No `loading.tsx`**) | Pure `"use client"` page; fetches `getUserNotificationsAction({ limit: 100 })` in `useEffect`. | Client-side fetch waterfall on mount; not listed in `protectedRoutes` in `lib/supabase/middleware.ts:65-73`; N+1 profile queries inside `getUserNotificationsAction` (`app/actions/notifications.ts:79-91`). |

---

## 5. Period Logging Performance Findings

### 5.1 Submission Lifecycle Trace (Personal: `PeriodLogDialog` → `createCycleAction`)
1. **Client Validation (`components/cycles/period-log-dialog.tsx:51-75`):** Validates `startDate`, `endDate`, and future-date bounds synchronously. Sets React state `isPending = true` (no `useRef` synchronous double-submit guard against rapid double-clicks before re-render).
2. **Proxy Layer (`lib/supabase/middleware.ts:60-86`):** Intercepts the Server Action POST and calls `await supabase.auth.getUser()` **before** reaching `if (isServerAction) return supabaseResponse` at line 84.
3. **Server Action Auth (`app/actions/cycles.ts:338`):** Calls `supabase.auth.getUser()` a second time (does not use `getAuthenticatedUser()`).
4. **Duplicate Check (`app/actions/cycles.ts:346-350`):** `SELECT id FROM cycles WHERE user_id = ... AND start_date = ...`.
5. **Cycle Insert (`app/actions/cycles.ts:360-370`):** `INSERT INTO cycles ... RETURNING *`.
6. **Period Days Upsert (`app/actions/cycles.ts:386-388`):** `UPSERT INTO period_days ... ON CONFLICT (user_id, date)`.
7. **Synchronous Cycle Length Sync (`app/actions/cycles.ts:396` → `62-97`):**
   - `SELECT id, start_date, cycle_length FROM cycles WHERE user_id = ... ORDER BY start_date ASC`.
   - **Sequential `for` loop (`cycles.ts:75-89`):** Issues 1 `UPDATE cycles` per cycle whose `cycle_length` changed.
8. **Synchronous Reminder Sync (`app/actions/cycles.ts:94` → `lib/reminders/sync.ts:36-186`):**
   - Concurrently re-fetches `profiles`, `getCyclesForUser` (2 queries: `cycles` + `period_days`), and `notification_preferences`.
   - Queries `notification_events` (`status = 'sent'`).
   - Updates `notification_events` (`status = 'pending'` → `'cancelled'`).
   - Inserts new `notification_events`.
9. **Cache Revalidation (`app/actions/cycles.ts:398-399`):** Calls `revalidatePath("/cycles")` and `revalidatePath("/dashboard")` — **omits `revalidatePath("/calendar")`** (present in `updateCycleAction` at line 545).
10. **Client Completion (`components/cycles/period-log-dialog.tsx:93-96` → `components/shell/quick-log-context.tsx:44-49`):** Closes dialog, then `QuickLogProvider.handlePersonalSuccess` calls **both** `router.refresh()` AND `router.push('/cycles/' + cycleId)`, firing two full RSC navigations back-to-back.

**Total per personal period log:** `2` `auth.getUser()` calls + `12+` Supabase queries (up to `14+` sequential hops) + `2` full RSC route refreshes.

### 5.2 Partner Period Logging (`ManagePeriodDialog` → `recordPartnerPeriodAction` / `updatePartnerPeriodAction`)
- **Artificial 800ms Client Delay (`components/partner/manage-period-dialog.tsx:76-82`):** After `recordPartnerPeriodAction` returns `ok: true`, the dialog sets `success = true` and waits `setTimeout(..., 800)` before closing and calling `onSuccess()` (`router.refresh()`).
- **Synchronous Notification Dispatch (`app/actions/partner-mutations.ts:171-183, 322-332`):** Both `syncCycleLengthsForUser` and `sendPartnerCoManagementNotification` (which triggers Web Push HTTP requests) execute synchronously before the Server Action returns, unlike `createPartnerDailyNoteAction` (`partner-mutations.ts:547`) which already uses `after()`.

### 5.3 Data Integrity Invariants to Preserve
- Date validation (`startDate <= today`, `endDate >= startDate`, `endDate <= today`), duplicate `start_date` rejection, `unique_user_period_date (user_id, date)` on `period_days`, `cycle_length` recalculation across consecutive cycles, `authorizeSupporterManagement(..., "manage_period_status")`, and Supabase RLS policies must remain intact.

---

## 6. Supabase and Database Findings

- **Indexes Present (`supabase/migrations/`):** Core tables are well-indexed for current query predicates:
  - `idx_profiles_user_id` on `profiles(user_id)`
  - `idx_cycles_user_start_date` on `cycles(user_id, start_date DESC)`
  - `idx_period_days_cycle_id` on `period_days(cycle_id)` and `idx_period_days_user_date` on `period_days(user_id, date)`
  - `idx_symptoms_user_date` on `symptoms(user_id, date)`
  - `idx_daily_notes_user_date_created` on `daily_notes(user_id, date, ...)`
  - `idx_notification_events_user_status_scheduled`, `idx_notification_events_user_read_created`
- **Database Bottlenecks Observed in Application Queries:**
  1. **Middleware `mpin_access_allowed()` (`lib/supabase/middleware.ts:91`, `supabase/migrations/20261012000001_phase25a_mpin_verification_expiry.sql:38-48`):** Runs on every non-action GET/RSC/prefetch request after `auth.getUser()`. The SQL function itself is `STABLE SECURITY DEFINER` with PK lookup on `private.mpin_verified_sessions(session_id)`, so the DB cost is low, but the **extra network round-trip** from Edge/Serverless middleware to Supabase on every single prefetch and navigation compounds latency.
  2. **Sequential `UPDATE` Loop in `syncCycleLengthsForUser` (`app/actions/cycles.ts:75-89`):** Loops over all cycles sequentially instead of updating only affected adjacent cycles or using a single SQL/RPC update.
  3. **N+1 Profile Query in `getUserNotificationsAction` (`app/actions/notifications.ts:79-91`):** Loops over `pendingInvites` and issues a separate `profiles` `SELECT` per invitee.
  4. **Unbounded `select("*")` Queries:** `getSymptomsForUser` (`app/actions/symptoms.ts:32`) and `getDailyNotesForUser` (`app/actions/notes.ts:26`) fetch all columns for all dates.
  5. **Duplicate `cycles` + `period_days` Fetches:** `getSharedCycleEstimates` and `getSharedPeriodStatus` (`lib/partner/shared-data.ts`) both query `cycles` and `period_days` for `ownerUserId` during `getPartnerDashboardFullAction()`.

---

## 7. React Rendering Findings

- **Unstable `UserProfileProvider` Prop (`components/shell/app-shell.tsx:41`, `lib/hooks/use-user-profile.ts:130`):** `AppShell` calls `usePathname()` and passes a newly allocated `initialState` object literal on every route change. `UserProfileProvider`'s `useEffect` lists `[initialState]` as a dependency, causing `onAuthStateChange` and `window` listeners to tear down and re-subscribe on every navigation.
- **Coarse `CycleContextProvider` `key` (`components/shell/app-shell.tsx:43`):** Any change to mode, `activeUserId`, `relationshipId`, or permission arrays remounts `CycleContextProvider`, `QuickLogProvider`, `RealtimeNotificationProvider`, headers, `<main>`, and `MobileBottomNav`.
- **Dual `NotificationBell` & `AddPartnerModal` Mounts (`components/shell/app-shell.tsx:48-52`):** Both `DesktopHeader` and `MobileHeader` are mounted in the DOM simultaneously (toggled via Tailwind `sm:hidden` / `hidden sm:block`), doubling notification fetches and modal state.
- **`SessionTimeoutProvider` Churn (`components/auth/session-timeout-provider.tsx:60-85, 173-239`):** Calls `supabase.auth.getUser()` client-side on mount, runs a `1000ms` `setInterval` continuously, and re-registers 6 window activity listeners + `visibilitychange` + `focus` + `setInterval` on every `pathname` change because `evaluateInactivity` depends on `performTimeoutAction` which depends on `pathname`.
- **Non-Memoized Context Value in `QuickLogProvider` (`components/shell/quick-log-context.tsx:55-62`):** Recreates the context value object on every render.
- **`MobileBottomNav` Focus Listener (`components/shell/mobile-bottom-nav.tsx:19-23`):** Uses `useSyncExternalStore` subscribed to `window` `focus` events, forcing re-renders on every window focus.

---

## 8. Authentication and Provider Findings

- **Triple `supabase.auth.getUser()` per Navigation:**
  1. `lib/supabase/middleware.ts:60` (Edge/Proxy layer)
  2. `app/layout.tsx:57` via `getAuthenticatedUser()` (RSC layer)
  3. Client providers (`SessionTimeoutProvider` line 63; `UserProfileProvider` skips if `initialState` is passed, but runs on auth state changes).
- **Double `supabase.auth.getUser()` on Server Actions:** `lib/supabase/middleware.ts:60` runs `auth.getUser()` **before** the `if (isServerAction) return supabaseResponse` early exit at line 84, and then the Server Action calls `auth.getUser()` again.
- **Security Invariant:** `mpin_access_allowed()` (`20261012000001_phase25a_mpin_verification_expiry.sql`) and `getAuthenticatedUser()` (`auth.getUser()` vs `getSession()`) are authoritative security controls and **must not** be weakened or replaced with client-trusting cookies.

---

## 9. Quick Log Assessment

### Current Implementation
- **Global Entry Points:** `components/shell/quick-log-context.tsx`, `components/shell/desktop-header.tsx:78-96`, `components/shell/mobile-bottom-nav.tsx:97-125`, `components/dashboard/dashboard-quick-actions.tsx`.
- **Supported Dialogs in Codebase:**
  - `PeriodLogDialog` (`components/cycles/period-log-dialog.tsx`) — personal period logging.
  - `ManagePeriodDialog` (`components/partner/manage-period-dialog.tsx`) — partner period co-management.
  - `SymptomLogDialog` (`components/symptoms/symptom-log-dialog.tsx`) — symptom & severity logging.
  - `NoteEditorDialog` (`components/notes/note-editor-dialog.tsx`) — daily notes (personal & partner).
  - *Note on Mood Logging:* No dedicated `mood` table or mood-specific action exists in the current schema (`supabase/migrations/`); mood is currently only expressible via symptoms/notes unless a dedicated schema is added in a future phase.

### Gaps & Opportunities
- Currently, the global `+` / `Log` button in `MobileBottomNav` and `DesktopHeader` opens **only** `PeriodLogDialog` (or `ManagePeriodDialog` in partner mode). Users cannot log symptoms or daily notes from the global Quick Log button.
- `QuickLogProvider` eagerly imports and renders both `PeriodLogDialog` and `ManagePeriodDialog` in the root shell on every page.
- **Recommended Enhancement (Phase 26E):** Evolve the existing `QuickLogProvider` into a context-aware **Quick Log Action Sheet / Drawer** (no duplicate system) that opens in `< 300ms` with:
  - **Own Context:** Log Period, Log Symptoms, Add Daily Note.
  - **Partner Context:** Only authorized actions (`Manage Period` if `permissions.canManagePeriod`, `Add Partner Note` if `permissions.canManageDailyNotes`).
  - **Lazy Loading:** Dynamically import each dialog (`PeriodLogDialog`, `ManagePeriodDialog`, `SymptomLogDialog`, `NoteEditorDialog`) only when selected, keeping initial shell JS minimal.

---

## 10. Identified Bottlenecks Ranked by Severity

| Rank | Severity | Bottleneck | Primary Files |
|---|---|---|---|
| 1 | **Critical** | Period-date submission synchronous 14+ query waterfall (`syncCycleLengthsForUser` loop + blocking `syncUserReminders` + blocking partner push + pre-check `proxy.ts` `auth.getUser`) | `app/actions/cycles.ts`, `app/actions/partner-mutations.ts`, `lib/reminders/sync.ts`, `lib/supabase/middleware.ts` |
| 2 | **Critical** | Triple-auth + DB-RPC gate on every navigation & `prefetch={true}` burst (`proxy.ts` + `force-dynamic` `RootLayout` + `resolveServerCycleContext`) | `proxy.ts`, `lib/supabase/middleware.ts`, `app/layout.tsx`, `lib/cycle-context/server.ts` |
| 3 | **Critical** | Double full-route reload (`router.refresh()` + `router.push()`), `800ms` artificial delay in `ManagePeriodDialog`, and missing optimistic UI / double-submit ref guard | `components/shell/quick-log-context.tsx`, `components/partner/manage-period-dialog.tsx`, `components/cycles/period-log-dialog.tsx`, `components/cycles/cycle-detail-view.tsx` |
| 4 | **High** | Duplicate `NotificationBell` mounts firing 2x server actions + N+1 `profiles` query | `components/shell/app-shell.tsx`, `components/notifications/notification-bell.tsx`, `app/actions/notifications.ts` |
| 5 | **High** | `UserProfileProvider` & `SessionTimeoutProvider` listener teardown/resubscribe on every route change + coarse `CycleContextProvider` remount key | `components/shell/app-shell.tsx`, `lib/hooks/use-user-profile.ts`, `components/auth/session-timeout-provider.tsx` |
| 6 | **High** | Unbounded full-history `select("*")` queries on Calendar/Symptoms & duplicate queries in `getPartnerDashboardFullAction` | `app/calendar/page.tsx`, `app/actions/symptoms.ts`, `app/actions/notes.ts`, `app/actions/partner-shared.ts`, `lib/partner/shared-data.ts` |
| 7 | **High** | Redundant `profiles` queries bypassing `getServerUserProfile` + client-side waterfalls on `/settings/partner` & `/notifications` | `app/settings/partner/page.tsx`, `app/settings/cycle/page.tsx`, `app/settings/notifications/page.tsx`, `app/symptoms/page.tsx`, `app/notifications/page.tsx` |
| 8 | **Medium** | Eagerly bundled `SettingsMenu` (765 lines, 8 sub-views), `CalendarView` (726 lines), and `QuickLogProvider` dialogs | `components/settings/settings-menu.tsx`, `components/calendar/calendar-view.tsx`, `components/shell/quick-log-context.tsx` |
| 9 | **Medium** | Missing `loading.tsx` on `/notifications` & `/settings/*` sub-routes; `NAVIGATION_DELAY_MS = 800`; 32 `router.refresh()` call sites | `components/navigation/navigation-loading-context.tsx`, `app/settings/*/page.tsx`, `app/notifications/page.tsx` |
| 10 | **Medium** | `CycleContextProvider` duplicate refresh on context switch + non-memoized `QuickLogContext` + `MobileBottomNav` focus listener | `lib/cycle-context/cycle-context.tsx`, `components/shell/quick-log-context.tsx`, `components/shell/mobile-bottom-nav.tsx` |
| 11 | **Low** | Uncompressed duplicate `.wav` files (`964.6 KB` total) and unused Next.js starter SVGs in `public/` | `public/sounds/notification.wav`, `public/sounds/mixkit-positive-notification-951.wav`, `public/*.svg` |

---

## 11. Recommended Architecture Improvements

1. **Non-Blocking Post-Mutation Work (`after()`):** Move `syncUserReminders` and `sendPartnerCoManagementNotification` into Next.js `after()` so period-date saves return immediately after core DB persistence.
2. **Delta Cycle-Length Sync:** Replace the sequential `for` loop in `syncCycleLengthsForUser` with an adjacent-cycle update or single Postgres RPC.
3. **Server Action Fast-Path in `proxy.ts`:** Move `if (isServerAction) return supabaseResponse` above `supabase.auth.getUser()` (or verify cookie refresh needs) so Server Actions—which already validate `supabase.auth.getUser()`—do not pay a duplicate auth round-trip in middleware.
4. **Auth/Context Deduplication & `getServerUserProfile` Reuse:** Replace direct `profiles` queries in `/settings/*` and `/symptoms` with `getServerUserProfile(user.id)`. Refactor `getPartnerDashboardFullAction` to share a single `cycles`/`period_days` fetch between `getSharedCycleEstimates` and `getSharedPeriodStatus`.
5. **Streaming & Partial Prefetching:** Add `loading.tsx` to `/notifications` and all `/settings/*` sub-routes; remove forced `prefetch={true}` from heavy dynamic links so Next.js 16 uses partial prefetching cleanly; lower `NAVIGATION_DELAY_MS` from `800ms` to `150–200ms`.
6. **Eliminate Double Refreshes & Artificial Delays:** Remove `800ms` `setTimeout` in `ManagePeriodDialog`, remove redundant `router.refresh()` when followed by `router.push()` or when `revalidatePath` already covers the active route, and add `revalidatePath("/calendar")` to `createCycleAction`.
7. **Shell Provider Stabilization:** Memoize `initialState` in `AppShell` (or key `UserProfileProvider` by `userId` and drop `[initialState]` from `useEffect` deps), stabilize `SessionTimeoutProvider` callbacks with refs so listeners attach once per auth session, and lift `NotificationBell` state into a single shared provider.
8. **Code Splitting:** Use `next/dynamic` for `SettingsMenu` sub-views, `ImageCropperDialog`, `AddPartnerModal`, and Quick Log dialogs (`PeriodLogDialog`, `ManagePeriodDialog`, `SymptomLogDialog`, `NoteEditorDialog`).

*Caching Guardrail:* Personalized, permission-sensitive, and partner-scoped data (`cycles`, `period_days`, `daily_notes`, `symptoms`, `partner_sharing_preferences`) must **never** be cached in shared server caches (`"use cache"`) without user- and relationship-scoped isolation and explicit invalidation. Request-scoped `React.cache()` remains the safe default for per-request deduplication.

---

## 12. Prioritized Implementation Roadmap

### Phase 26A: Performance Audit and Benchmarking *(Current Phase — Complete)*
- **Objective:** Audit navigation, rendering, period-save lifecycle, Quick Log, and DB access; produce `SEIJUN_PHASE_26A_PERFORMANCE_AUDIT.md`.
- **Acceptance Criteria:** Complete evidence-backed report with zero production code or schema modifications.

### Phase 26B: Server Architecture, Auth Pipeline & Database Query Optimization *(Recommended Next)*
- **Objectives:** Eliminate duplicate auth/profile/partner queries and bound Calendar/Symptoms queries.
- **Technical Scope & Files:** `lib/supabase/middleware.ts`, `app/settings/partner/page.tsx`, `app/settings/cycle/page.tsx`, `app/settings/notifications/page.tsx`, `app/symptoms/page.tsx`, `app/actions/notifications.ts`, `app/actions/partner-shared.ts`, `lib/partner/shared-data.ts`, `app/calendar/page.tsx`, `app/actions/symptoms.ts`, `app/actions/notes.ts`, `app/dashboard/page.tsx`.
- **Tasks:** Reorder `isServerAction` check in `middleware.ts` (verify session cookie refresh safety); switch 4 pages to `getServerUserProfile`; pass `initialState` to `PartnerSettingsView`; batch inviter profiles in `getUserNotificationsAction`; deduplicate `cycles`/`period_days` in `getPartnerDashboardFullAction`; add date-windowed/column-projected queries for Calendar; parallelize `resolveServerCycleContext` and `getCyclesForUser` on Dashboard.
- **Dependencies:** None.
- **Regression Risks:** MPIN lock enforcement, partner sharing permission gating, Supabase cookie refresh on Server Actions.
- **Testing:** `npm test`, `npm run test:partner:shared-data`, `npm run test:phase24`, `npm run test:phase25a`, `npm run test:phase25b`.
- **Acceptance Criteria:** Zero duplicate `profiles` queries per request; partner dashboard executes 1 `cycles` + 1 `period_days` query; all security/MPIN tests pass.

### Phase 26C: Module Navigation, Global Shell & Rendering Optimization
- **Objectives:** Stabilize global providers, eliminate duplicate `NotificationBell` fetches, add missing `loading.tsx`, and tune prefetch/loading feedback.
- **Technical Scope & Files:** `components/shell/app-shell.tsx`, `lib/hooks/use-user-profile.ts`, `components/auth/session-timeout-provider.tsx`, `components/notifications/notification-bell.tsx`, `components/notifications/realtime-notification-provider.tsx`, `lib/cycle-context/cycle-context.tsx`, `components/shell/desktop-header.tsx`, `components/shell/mobile-bottom-nav.tsx`, `components/navigation/navigation-loading-context.tsx`, `app/notifications/page.tsx`, `app/settings/*/loading.tsx`.
- **Dependencies:** Phase 26B.
- **Regression Risks:** Account switching (`AccountContent`), 10-minute inactivity timeout accuracy, real-time notification sync.
- **Testing:** Account switching & session timeout verification, `npm run test:notification-click`, `npm run test:mpin-switching`.
- **Acceptance Criteria:** Single notification fetch per load/event; zero listener re-subscriptions on route change; `loading.tsx` present on all routes; module navigation `< 1s`.

### Phase 26D: Period Logging & Data Mutation Optimization
- **Objectives:** Cut period-save latency and eliminate double refreshes and artificial delays.
- **Technical Scope & Files:** `app/actions/cycles.ts`, `app/actions/partner-mutations.ts`, `lib/reminders/sync.ts`, `components/cycles/period-log-dialog.tsx`, `components/partner/manage-period-dialog.tsx`, `components/cycles/cycle-detail-view.tsx`, `components/shell/quick-log-context.tsx`.
- **Dependencies:** Phase 26B.
- **Regression Risks:** Cycle length calculation accuracy, reminder synchronization reliability, duplicate submission on slow networks, partner co-management notifications.
- **Testing:** `npm run test:partner:co-management`, `npm run test:phase22`, manual period create/edit/delete + flow toggle tests.
- **Acceptance Criteria:** `syncUserReminders` and partner push run in `after()`; `ManagePeriodDialog` closes immediately without `800ms` delay; `QuickLogProvider` performs single navigation/refresh; period submission feedback `< 200ms`.

### Phase 26E: Unified Quick Log Enhancement
- **Objectives:** Expand existing `QuickLogProvider` into a fast, context-aware global Quick Log drawer supporting Period, Symptoms, and Daily Notes (with lazy-loaded dialogs).
- **Technical Scope & Files:** `components/shell/quick-log-context.tsx`, `components/dashboard/dashboard-quick-actions.tsx`, `components/shell/desktop-header.tsx`, `components/shell/mobile-bottom-nav.tsx`.
- **Dependencies:** Phase 26C, Phase 26D.
- **Regression Risks:** Partner permission gating (`canManagePeriod`, `canManageDailyNotes`), mobile safe-area/keyboard handling.
- **Testing:** Quick Log open timing (`< 300ms`), own vs. partner vs. supporter-read-only permission checks.
- **Acceptance Criteria:** Single unified Quick Log system; opens `< 300ms`; zero duplicate dialog implementations.

### Phase 26F: UI Responsiveness, Code Splitting & Resource Optimization
- **Objectives:** Reduce initial JS/asset weight via `next/dynamic` and asset cleanup.
- **Technical Scope & Files:** `components/settings/settings-menu.tsx`, `components/calendar/calendar-view.tsx`, `public/sounds/`, unused `public/*.svg`.
- **Dependencies:** Phase 26C, Phase 26E.
- **Regression Risks:** Dynamic chunk loading flash without fallback skeletons, notification sound playback.
- **Testing:** `npm run build` chunk size comparison, Lighthouse audit.
- **Acceptance Criteria:** Measurable reduction in largest `.next/static/chunks/*.js` and `public/sounds/` payload.

### Phase 26G: Reliability Testing, Security/RLS Verification & Performance Validation
- **Objectives:** Capture production-like Playwright/Lighthouse metrics against all targets and run full regression suite.
- **Dependencies:** Phases 26B–26F.
- **Acceptance Criteria:** All targets verified (Navigation `< 1s`, Quick Log `< 300ms`, Period feedback `< 200ms`, LCP `<= 2.5s`, INP `<= 200ms`, CLS `<= 0.1`) and 100% of `npm test` + Phase 22/23/24/25A/25B suites pass.

---

## 13. Performance Baseline and Target Metrics

### Measured Baseline (Local Repository & `.next` Build Artifacts)
- **Largest `.next/static/chunks/` JS files (uncompressed):** `253.9 KB`, `223.8 KB`, `126.3 KB`, `116.8 KB`, `110.0 KB`.
- **Largest `.next/static/chunks/` CSS file:** `131.8 KB`.
- **Static notification audio assets:** `964.6 KB` (`public/sounds/notification.wav` `482.3 KB` + `public/sounds/mixkit-positive-notification-951.wav` `482.3 KB`).
- **Static code-counted DB/network hops per personal period log:** `2` `auth.getUser()` + `12+` Supabase queries (up to `14+` sequential hops) + `2` full RSC refreshes.
- **Artificial client delay in `ManagePeriodDialog`:** `800 ms`.
- **Navigation spinner delay (`NAVIGATION_DELAY_MS`):** `800 ms`.

### Not Yet Measured in This Offline Audit (and How to Measure in Phase 26B/26G)
Live runtime timings could not be measured during this read-only audit because no live dev/staging server, Playwright timing run, or authenticated Supabase production trace was executed. Capture these in Phase 26B/26G against `npm run build && npm run start` (or staging):

| Metric | Target | Measurement Method |
|---|---|---|
| Module navigation | `< 1000 ms` | Playwright `performance.mark` on `<Link>` click → route heading visible |
| Quick Log opening | `< 300 ms` | Playwright click-to-dialog-open `performance.now()` delta |
| Period submission feedback | `< 200 ms` | Playwright submit click → optimistic/loading/close paint + Server Action timing log |
| LCP | `<= 2.5 s` | Lighthouse CLI (`--only-categories=performance`) / Chrome DevTools |
| INP | `<= 200 ms` | Chrome DevTools Performance trace / Vercel Speed Insights |
| CLS | `<= 0.1` | Lighthouse CLI / Chrome DevTools |

---

## 14. Regression Risks

1. **Middleware `isServerAction` Reordering:** Skipping `supabase.auth.getUser()` on `next-action` POSTs must not prevent Supabase session token refresh when an access token expires mid-session (mitigate by relying on Server Action `createClient()` cookie `setAll` or refreshing only when needed).
2. **MPIN & Partner Isolation:** Any optimization to `resolveServerCycleContext` or `getPartnerDashboardFullAction` must preserve `mpin_access_allowed()`, `authorizeSupporterAccess()`, and `authorizeSupporterManagement()`.
3. **Background `after()` Reminder Sync:** Moving `syncUserReminders` to `after()` requires error logging so transient failures don't silently drop reminder updates.
4. **Optimistic UI Rollback:** Optimistic updates in `CycleDetailView` or `PeriodLogDialog` must cleanly revert and surface errors if the Server Action fails.

---

## 15. Testing and Validation Strategy

- **Automated Suites (Existing):** Run `npm test` (version, account classification, MPIN auth & switching, Phase 23 QA, Phase 25A, Phase 25B, Phase 24 cross-device) plus `npm run test:phase22`, `npm run test:partner:shared-data`, and `npm run test:partner:co-management` after every phase.
- **Build & Lint:** Run `npm run lint` and `npm run build` to verify TypeScript, Next.js App Router constraints, and `.next/static/chunks/` size deltas.
- **Runtime Performance Harness (Phase 26B/26G):** Add repeatable Playwright/Lighthouse timing checks for Dashboard, Calendar, Notes, Cycles, Settings, Quick Log open, and Period submission.

---

## 16. Recommended Next Development Phase

Proceed to **Phase 26B (Server Architecture, Auth Pipeline & Database Query Optimization)** first, as it removes redundant server-side authentication, profile, and partner queries that slow down **every** module navigation and **every** period submission before any client-side tuning is layered on top.
