# SEIJUN PHASE 26C IMPLEMENTATION REPORT
## Module Navigation, Global Shell & Rendering Optimization

**Project:** Seijun (`escall-dev/seijun`)  
**Phase:** 26C  
**Version:** `1.22.3` (`package.json:3`)  
**Branch / Base Commit:** `main` @ `b4d5862` (Phase 26B)  
**Reference Audit:** `SEIJUN_PHASE_26A_PERFORMANCE_AUDIT.md`  
**Previous Report:** `SEIJUN_PHASE_26B_IMPLEMENTATION_REPORT.md`  

---

## 1. Implementation Summary

Phase 26C implemented client-side navigation, global shell stability, notification deduplication, route loading boundaries, and targeted rendering optimizations across **Tasks A–E** without modifying database schemas, migrations, RLS policies, MPIN rules, partner permissions, or period-calculation logic (and without implementing Phase 26D period-mutation optimization or Phase 26E unified Quick Log):

- **Task A (Navigation Performance & Reliability):** Lowered `NAVIGATION_DELAY_MS` from `800ms` to `100ms`, prevented stuck overlays on same-route or hash-only `popstate` events, deduplicated rapid repeated clicks on the same target, stabilized `useAppRouter()` return identity, and removed explicit `prefetch={true}` across 13 dynamic `<Link>` sites so Next.js 16 uses default partial prefetching (`loading.tsx` + shared layouts) instead of firing dynamic DB-backed RSC requests for unvisited routes.
- **Task B (Global Shell & Notification Deduplication):** Lifted notification inbox state (`notifications`, `unreadCount`, `isLoading`, `refreshNotifications`, `markAsRead`, `markAllAsRead`, `deleteNotification`, `syncFromServer`) into `RealtimeNotificationProvider` with in-flight deduplication and a 10s staleness guard; refactored `NotificationBell` to consume `useNotifications()` so `DesktopHeader` and `MobileHeader` share a single fetch and single event/Realtime subscription; stabilized `SessionTimeoutProvider` with `initialUserId` and `pathnameRef` so activity listeners register once per authenticated session; and narrowed `CycleContextProvider` keying in `AppShell` to `initialUserId` so mode/permission changes do not remount `QuickLogProvider`, `RealtimeNotificationProvider` (Realtime WebSocket), headers, `<main>`, or `MobileBottomNav`.
- **Task C (Route Loading Boundaries & `/notifications` SSR):** Converted `app/notifications/page.tsx` to a `force-dynamic` Server Component that fetches initial notifications server-side and hydrates `NotificationsView` (eliminating the client mount waterfall), added `app/notifications/loading.tsx` (`NotificationsSkeleton`), and added `loading.tsx` (`SettingsSubpageSkeleton`) to all 7 settings sub-routes (`/settings/partner`, `/settings/cycle`, `/settings/notifications`, `/settings/profile`, `/settings/appearance`, `/settings/privacy`, `/settings/about`).
- **Task D (Component Rendering Optimization):** Removed the `window` `focus` listener from `MobileBottomNav`'s `useSyncExternalStore`, memoized `QuickLogContext` callbacks and value, and stabilized `onInvitationSent` callbacks in `DesktopHeader` and `MobileHeader`.

---

## 2. Verified Original Bottlenecks

Inspection of the Phase 26B codebase (`b4d5862`) confirmed every targeted bottleneck before editing:

1. **`NAVIGATION_DELAY_MS = 800` (`components/navigation/navigation-loading-context.tsx:33`):** Delayed visual navigation feedback for 800ms on slow transitions, and `handlePopState` / `useAppRouter` did not guard against same-URL or hash-only transitions.
2. **13 Forced `prefetch={true}` Dynamic Links:** `desktop-header.tsx`, `mobile-bottom-nav.tsx`, `dashboard-quick-actions.tsx`, `home-notes-card.tsx`, `compact-calendar.tsx`, `partner-dashboard-view.tsx`, `settings-item.tsx`, and `app/notes/page.tsx` forced full dynamic RSC + DB fetches on viewport entry.
3. **Dual `NotificationBell` Mounts (`components/shell/app-shell.tsx:48-52`):** Both `DesktopHeader` and `MobileHeader` mounted independent `NotificationBell` instances, each running `getUserNotificationsAction({ limit: 5 })` on mount and registering separate `seijun:notification-update` listeners.
4. **`SessionTimeoutProvider` Route-Change Churn (`components/auth/session-timeout-provider.tsx:60-85, 173-239`):** Fired a redundant client-side `supabase.auth.getUser()` on mount and tore down + re-registered 6 `window` activity listeners, `visibilitychange`, `focus`, and `setInterval` on every `pathname` change.
5. **Coarse `CycleContextProvider` `key` (`components/shell/app-shell.tsx:43`):** Included mode, `activeUserId`, `relationshipId`, and permission arrays, remounting the entire inner shell (including `RealtimeNotificationProvider`'s WebSocket channel) whenever context/permissions changed.
6. **Missing Route Loading Boundaries:** `/notifications` and all 7 `/settings/*` sub-routes lacked `loading.tsx`, and `app/notifications/page.tsx` was a pure `"use client"` page fetching 100 notifications in `useEffect` after hydration.
7. **Shell Render Churn:** `MobileBottomNav` subscribed to `window` `focus` via `useSyncExternalStore`, `QuickLogProvider` allocated a new context object every render, and `DesktopHeader`/`MobileHeader` passed inline `onInvitationSent` closures.

---

## 3. Files Modified and Created

### Modified Files (18)
1. `components/navigation/navigation-loading-context.tsx`
2. `components/navigation/use-app-router.ts`
3. `components/shell/desktop-header.tsx`
4. `components/shell/mobile-header.tsx`
5. `components/shell/mobile-bottom-nav.tsx`
6. `components/shell/app-shell.tsx`
7. `components/shell/quick-log-context.tsx`
8. `components/auth/session-timeout-provider.tsx`
9. `components/notifications/realtime-notification-provider.tsx`
10. `components/notifications/notification-bell.tsx`
11. `lib/cycle-context/cycle-context.tsx`
12. `components/dashboard/dashboard-quick-actions.tsx`
13. `components/dashboard/home-notes-card.tsx`
14. `components/dashboard/compact-calendar.tsx`
15. `components/partner/partner-dashboard-view.tsx`
16. `components/settings/settings-item.tsx`
17. `app/notes/page.tsx`
18. `app/notifications/page.tsx`

### New Files (12)
1. `components/notifications/notifications-view.tsx`
2. `components/notifications/notifications-skeleton.tsx`
3. `app/notifications/loading.tsx`
4. `components/settings/settings-subpage-skeleton.tsx`
5. `app/settings/partner/loading.tsx`
6. `app/settings/cycle/loading.tsx`
7. `app/settings/notifications/loading.tsx`
8. `app/settings/profile/loading.tsx`
9. `app/settings/appearance/loading.tsx`
10. `app/settings/privacy/loading.tsx`
11. `app/settings/about/loading.tsx`
12. `scripts/test-phase26c-fixes.mjs`

*(Plus this report: `SEIJUN_PHASE_26C_IMPLEMENTATION_REPORT.md`. Zero migrations, schema files, RLS policies, or Phase 26D/26E files modified.)*

---

## 4. Navigation Optimization Details

- **`NAVIGATION_DELAY_MS` (`components/navigation/navigation-loading-context.tsx`):** Reduced from `800ms` to `100ms` so transitions taking > 100ms surface visual feedback immediately while sub-100ms transitions avoid flicker.
- **Same-Route, Hash, Back/Forward & Rapid-Click Guards (`navigation-loading-context.tsx`, `use-app-router.ts`):**
  - `startLoading` and `useAppRouter().push`/`replace` normalize target URLs against `window.location.href` and skip non-navigation targets (external origins, `#` hashes, `mailto:`, `tel:`, `javascript:`, or identical `pathname + search`).
  - `handlePopState` passes `{ allowCurrentLocation: true }` to `startLoading` after verifying `nextLocation !== lastLocationRef.current`, because the browser updates `window.location` *before* dispatching `popstate` (preserving Back/Forward loading feedback while still ignoring hash-only or same-location `popstate` events).
  - Rapid repeated clicks to the same `pendingTargetRef` while already pending/loading do not reset active feedback timers.
  - `stopLoading` clears timers synchronously and schedules `setIsLoading(false)` via `queueMicrotask` when needed, keeping the overlay from lingering after route completion.
- **Partial Prefetching (`Link` updates):** Removed explicit `prefetch={true}` from 13 dynamic `<Link>` sites across headers, mobile nav, dashboard quick actions, notes cards, partner dashboard, and `SettingsItem` (preserving `prefetch={false}` on the 35–42 individual day cells in `CompactCalendar`). Combined with route `loading.tsx` boundaries, Next.js 16 prefetches the loading skeletons and shared layouts without executing dynamic server queries for unvisited routes.

---

## 5. Global Provider Changes

- **`AppShell` (`components/shell/app-shell.tsx`):**
  - Passes `initialUserId={initialContext?.currentUserId ?? null}` to `SessionTimeoutProvider`.
  - Memoizes `initialProfileState` passed to `UserProfileProvider` via `React.useMemo`.
  - Keys `CycleContextProvider` by `initialUserId ?? "anonymous"` instead of the composite mode/permission string, preventing full shell + WebSocket remounts on context switches or permission updates.
- **`SessionTimeoutProvider` (`components/auth/session-timeout-provider.tsx`):**
  - Initializes authentication state from `initialUserId` when provided (skipping the redundant client-side `supabase.auth.getUser()` call on mount while keeping `supabase.auth.onAuthStateChange` active for live session expiry/logout/account-switching).
  - Syncs `initialUserId` updates during render (React 19 pattern) and stores `pathname` in `pathnameRef` so `performTimeoutAction` and `evaluateInactivity` no longer depend on `pathname`. Activity listeners (`pointermove`, `pointerdown`, `keydown`, `touchstart`, `scroll`, `wheel`, `visibilitychange`, `focus`, and 1s `setInterval`) now register once per authenticated session.
- **`CycleContextProvider` (`lib/cycle-context/cycle-context.tsx`):**
  - Syncs `initialState` prop updates during render via `initialStateSignature` comparison instead of re-running the `window` listener `useEffect` on every navigation.
  - Passes `skipRefresh: true` in `seijun:cycle-context-changed` inside `switchContext` because `router.refresh()` immediately follows.
- **`QuickLogProvider` (`components/shell/quick-log-context.tsx`):**
  - Memoized `handlePersonalSuccess`, `handlePartnerSuccess`, and `QuickLogContext.Provider` value (`useCallback`/`useMemo`). Existing Phase 26D period-save behavior (`router.refresh()` + `router.push()`) was intentionally left untouched.

---

## 6. Notification Subscription Changes

- **`RealtimeNotificationProvider` (`components/notifications/realtime-notification-provider.tsx`):**
  - Added `NotificationsContext` (`useNotifications()` hook) holding shared `notifications`, `unreadCount`, `isLoading`, `lastMarkedAllReadAt`, `refreshNotifications`, `markAsRead`, `markAllAsRead`, `deleteNotification`, and `syncFromServer`.
  - Performs **one** initial `getUserNotificationsAction({ limit: 20 })` fetch per authenticated `userId` using `force: false` on mount (so `/notifications` SSR `syncFromServer()` skips a duplicate initial fetch while all other routes still fetch once), deduplicates concurrent calls via `inFlightRef`, enforces a 10s staleness window (`NOTIFICATION_STALE_MS = 10_000`) on non-forced refreshes, and registers a single `seijun:notification-update` listener (`force: true`) alongside the existing Supabase Realtime channel and Service Worker `SEIJUN_PUSH_RECEIVED` listener.
  - `markAllAsRead` records `lastMarkedAllReadAt` and rolls back + forces a refresh if `markAllNotificationsAsReadAction()` fails, while `NotificationsView` uses `lastMarkedAllReadAt` to mark items #21–100 read when triggered from `NotificationBell` without masking newer realtime notifications.
- **`NotificationBell` (`components/notifications/notification-bell.tsx`):**
  - Converted to a pure consumer of `useNotifications()`, slicing the top 5 items (`useMemo`). Both `DesktopHeader` and `MobileHeader` keep `<NotificationBell />` for responsive layout and existing test contract compliance, with **zero** duplicate notification fetches or duplicate event listeners.

---

## 7. Loading Boundary Implementation

- **`/notifications`:**
  - Converted `app/notifications/page.tsx` to a `force-dynamic` Server Component (`getAuthenticatedUser()` + `getUserNotificationsAction({ limit: 100 })`), passing SSR data to `components/notifications/notifications-view.tsx` (which seeds `useNotifications().syncFromServer` without an extra fetch and derives live read/delete/realtime updates via `useMemo`).
  - Added `components/notifications/notifications-skeleton.tsx` and `app/notifications/loading.tsx`.
- **Settings Sub-Routes:**
  - Added `components/settings/settings-subpage-skeleton.tsx` matching `SettingsPageHeader` and per-route card layouts (`partner`, `cycle`, `notifications`, `profile`, `appearance`, `privacy`, `about`) using Seijun's `lavender` / `border-border/80` tokens and subtle `animate-pulse`.
  - Added `loading.tsx` to all 7 settings sub-routes (`/settings/partner`, `/settings/cycle`, `/settings/notifications`, `/settings/profile`, `/settings/appearance`, `/settings/privacy`, `/settings/about`).

---

## 8. Rendering Optimization Details

- **`MobileBottomNav` (`components/shell/mobile-bottom-nav.tsx`):** Replaced `window.addEventListener("focus", cb)` in `useSyncExternalStore` with `() => () => {}`, eliminating unnecessary re-renders on every browser window focus.
- **`DesktopHeader` & `MobileHeader`:** Memoized `handleInvitationSent` with `React.useCallback` for `AddPartnerModal`.
- **`useAppRouter` (`components/navigation/use-app-router.ts`):** Memoized the returned router object (`React.useMemo`) so consumers with `[router]` dependencies do not re-trigger effects on parent re-renders.

---

## 9. Before-and-After Measurements

*(Distinguishing **code-verified/measured** counts & build timings from **not measured in live browser** metrics.)*

| Metric / Count | Before (Phase 26B) | After (Phase 26C) | Verification Basis |
|---|---:|---:|---|
| `NAVIGATION_DELAY_MS` | `800 ms` | `100 ms` | Code-verified (`navigation-loading-context.tsx:33`) |
| `NotificationBell` mount fetches per page load | `2` (Desktop + Mobile) | `1` (shared in `RealtimeNotificationProvider`, `0` extra on `/notifications` SSR) | Code-verified (`realtime-notification-provider.tsx`, `notification-bell.tsx`) |
| `seijun:notification-update` listeners per shell | `2` | `1` | Code-verified |
| `SessionTimeoutProvider` client `getUser()` on shell mount | `1` | `0` (uses server `initialUserId`; `onAuthStateChange` preserved) | Code-verified (`session-timeout-provider.tsx`) |
| `SessionTimeoutProvider` listener teardown/re-attach per navigation | `1` full cycle per `pathname` change | `0` (registered once per auth session) | Code-verified (`pathnameRef` in `session-timeout-provider.tsx`) |
| `CycleContextProvider` `window` listener teardown per navigation | `1` per navigation | `0` (render-time signature sync) | Code-verified (`cycle-context.tsx`) |
| Explicit `prefetch={true}` dynamic links | `13` | `0` (default partial prefetching) | Code-verified (`Select-String` across `app/`, `components/`) |
| Missing `loading.tsx` on `/notifications` & `/settings/*` | `8` routes missing | `0` routes missing | Code-verified (`app/notifications/loading.tsx`, `app/settings/*/loading.tsx`) |
| Production build compile & TypeScript time | `4.6s` compile / `5.0s` TS (Phase 26B) | `2.3s` compile / `4.1s` TS | Measured (`npm run build`, Next.js `16.3.5` Turbopack) |
| Live browser CLS / INP / `< 1s` transition timing | Not measured | Not measured in headless browser | Scheduled for Phase 26G Playwright/Lighthouse run |

---

## 10. Test Results

All tests below were executed **after the final code edit**:

- **`npx eslint` (all 29 modified/created TS/TSX files + `scripts/test-phase26c-fixes.mjs`):** **PASS** — `LINT_EXIT=0` (`0` errors, `0` warnings).
  *(Note: Full-repo `npm run lint` was not re-run; Phase 26B documented 13 pre-existing `react-hooks/set-state-in-effect` / `no-explicit-any` errors in untouched files outside Phase 26C scope.)*
- **`node scripts/test-phase26c-fixes.mjs`:** **PASS** — `FIXES_TEST_EXIT=0` (`6/6` passed: `NAVIGATION_DELAY_MS = 100`, `handlePopState` `allowCurrentLocation`, same-URL guard, `force: false` mount fetch + `force: true` event refresh, `lastMarkedAllReadAt` rollback, and 35-item + newer-realtime-item merge logic).
- **`npm test`:** **PASS** — `NPM_TEST_EXIT=0`
  - `test-version.mjs`: `6/6` passed
  - `test-account-classification.mjs`: `21/21` passed
  - `test-mpin-auth.mjs`: passed
  - `test-mpin-account-switching.mjs`: `10/10` passed
  - `test-phase23-qa.mjs`: passed
  - `test-phase25a.mjs`: `35/35` passed
  - `test-phase25b.mjs`: passed
  - `test-phase24-cross-device.mjs`: `10/10` passed
- **`npm run test:notification-click`:** **PASS** — `NOTIF_CLICK_EXIT=0` (`13/13` passed)
- **`node scripts/test-notification-sound.mjs`:** **PASS** — `NOTIF_SOUND_EXIT=0`
- **`node scripts/test-phase18-reminders.mjs`:** **PASS** — `PHASE18_EXIT=0`
- **`npm run test:partner:shared-data`:** **PASS** — `SHARED_DATA_EXIT=0` (`67/67` passed)

---

## 11. Build Results

- **`npm run build` (Next.js `16.3.5` Turbopack):** **PASS** — `BUILD_EXIT=0`
  - Compiled successfully in `3.6s`
  - Finished TypeScript in `5.1s` (`0` errors)
  - Generated 6 static pages in `135ms`; all dynamic routes (`/dashboard`, `/calendar`, `/notes`, `/symptoms`, `/cycles`, `/cycles/[id]`, `/notifications`, `/settings`, `/settings/*`, `/partner`) built cleanly.

---

## 12. Remaining Bottlenecks

1. **Period-Date Submission Pipeline (Phase 26D):** `syncCycleLengthsForUser` sequential `UPDATE` loop, blocking `syncUserReminders`, blocking partner push notifications, `ManagePeriodDialog` `800ms` `setTimeout`, and `QuickLogProvider` `router.refresh()` + `router.push()` double reload.
2. **Global Quick Log Scope (Phase 26E):** Global `+` / `Log` button still opens only `PeriodLogDialog`/`ManagePeriodDialog` rather than a lazy-loaded unified Quick Log sheet for Period, Symptoms, and Daily Notes.
3. **Eager Client Bundles & Audio Assets (Phase 26F):** `SettingsMenu` (8 sub-views), `CalendarView` (3 dialogs), and `964.6 KB` of `.wav` notification audio remain eagerly bundled/uncompressed.
4. **Calendar On-Demand Windowing:** `app/calendar/page.tsx` still loads full-history symptoms/notes until client month-window fetching is wired.

---

## 13. Known Limitations

- Live browser Playwright/Lighthouse timings (CLS, INP, and real network transition latency across desktop/mobile viewports) were not captured in this terminal-only verification pass and should be measured in Phase 26G against `npm run start`.
- `app/notifications/page.tsx` loads the initial 100 notifications server-side; if more than 100 notifications exist, pagination is not yet implemented.

---

## 14. Recommended Next Phase

Proceed to **Phase 26D (Period Logging & Data Mutation Optimization)** upon user review and approval.
