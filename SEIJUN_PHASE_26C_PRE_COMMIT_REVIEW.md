# SEIJUN PHASE 26C PRE-COMMIT REVIEW

**Project:** Seijun (`escall-dev/seijun`)  
**Branch:** `main...origin/main` (base `b4d5862`, `v1.22.3`)  
**Review Scope:** Complete Phase 26C `git diff` across 18 modified files + 12 new code files + `SEIJUN_PHASE_26C_IMPLEMENTATION_REPORT.md` (re-verified after targeted pre-commit fixes)  
**Reference Docs:** `SEIJUN_PHASE_26C_IMPLEMENTATION_REPORT.md`, `SEIJUN_PHASE_26A_PERFORMANCE_AUDIT.md`, `SEIJUN_PHASE_26B_IMPLEMENTATION_REPORT.md`  

---

## 1. Git Status and Diff Summary

- **Branch / HEAD:** `main...origin/main` at `b4d5862` (`phase 26b: perf(seijun): optimize server architecture and database queries`)
- **Package Version:** `1.22.3` (`package.json:3`)
- **Modified Files (18):** `469 insertions(+)`, `483 deletions(-)`
  - `app/notes/page.tsx`
  - `app/notifications/page.tsx`
  - `components/auth/session-timeout-provider.tsx`
  - `components/dashboard/compact-calendar.tsx`
  - `components/dashboard/dashboard-quick-actions.tsx`
  - `components/dashboard/home-notes-card.tsx`
  - `components/navigation/navigation-loading-context.tsx`
  - `components/navigation/use-app-router.ts`
  - `components/notifications/notification-bell.tsx`
  - `components/notifications/realtime-notification-provider.tsx`
  - `components/partner/partner-dashboard-view.tsx`
  - `components/settings/settings-item.tsx`
  - `components/shell/app-shell.tsx`
  - `components/shell/desktop-header.tsx`
  - `components/shell/mobile-bottom-nav.tsx`
  - `components/shell/mobile-header.tsx`
  - `components/shell/quick-log-context.tsx`
  - `lib/cycle-context/cycle-context.tsx`
- **New Files (12 code/test + reports):**
  - `app/notifications/loading.tsx`
  - `app/settings/{about,appearance,cycle,notifications,partner,privacy,profile}/loading.tsx` (7 files)
  - `components/notifications/notifications-skeleton.tsx`
  - `components/notifications/notifications-view.tsx`
  - `components/settings/settings-subpage-skeleton.tsx`
  - `scripts/test-phase26c-fixes.mjs`
  - `SEIJUN_PHASE_26C_IMPLEMENTATION_REPORT.md`
  - `SEIJUN_PHASE_26C_PRE_COMMIT_REVIEW.md`
- **Scope Compliance:**
  - Zero database schema, migration, RLS policy, or MPIN rule modifications.
  - Zero Phase 26D (`ManagePeriodDialog` 800ms `setTimeout`, `syncCycleLengthsForUser`, `after()` reminder sync, `QuickLogProvider` `router.refresh() + router.push()`) or Phase 26E (unified Quick Log drawer) changes introduced.

---

## 2. Findings Across All Six Review Areas

### Area 1 — Git Verification: **PASS**
- Only intended Phase 26C files were modified or created.
- No unrelated refactoring, no Phase 26D/26E leaks, and no out-of-scope edits.

### Area 2 — `CycleContextProvider` (`components/shell/app-shell.tsx`, `lib/cycle-context/cycle-context.tsx`): **PASS (Minor Edge Case Noted)**
- **Account Isolation:** `AppShell` (`app-shell.tsx:62`) keys `<CycleContextProvider key={initialUserId ?? "anonymous"}>` by `initialUserId`, ensuring full state reset on logout or account switch while avoiding unnecessary unmounts of `QuickLogProvider`, `RealtimeNotificationProvider` (Supabase Realtime WebSocket), headers, `<main>`, and `MobileBottomNav` during mode/permission updates.
- **Permission & Context Propagation:** `cycle-context.tsx:81-94` computes `initialStateSignature` (`currentUserId`, `mode`, `activeUserId`, `partnerInfo.relationshipId`, `enabledCategories`, `managementPermissions`) and updates `context` during render whenever server `initialState` changes after `router.refresh()`.
- **Minor Edge Case (Non-blocking):** In `switchContext` (`cycle-context.tsx:135-172`), if `setCycleContextAction(mode)` fails server-side before `router.refresh()`, `initialStateSignature === prevSignature` means the render-time sync would not automatically revert the optimistic client `mode` until the next `refreshContext()`.

### Area 3 — Notification Architecture (`realtime-notification-provider.tsx`, `notification-bell.tsx`, `notifications-view.tsx`, `app/notifications/page.tsx`): **PASS (Fixed & Verified)**
- **Root Cause (Duplicate Initial Fetch):** `RealtimeNotificationProvider`'s mount `useEffect` previously called `refreshNotifications({ force: true, limit: 20 })`. On a cold load of `/notifications`, child `NotificationsView` ran `syncFromServer(...)` first (setting `lastFetchedAtRef.current = Date.now()`), and then the parent effect bypassed `NOTIFICATION_STALE_MS` with `force: true` and fired a redundant `getUserNotificationsAction({ limit: 20 })`.
- **Exact Fix Applied:** Changed the mount call in `realtime-notification-provider.tsx:249` to `void refreshNotifications({ force: false, limit: 20 })` (non-`/notifications` routes still start with `lastFetchedAtRef.current === 0` and fetch once on mount, while `/notifications` SSR cold loads skip the duplicate fetch). All `seijun:notification-update`, Supabase Realtime `INSERT`, `partner_invitations`, and Service Worker `SEIJUN_PUSH_RECEIVED` handlers continue to call `refreshNotifications({ force: true, limit: 20 })`.
- **Root Cause (Bell-to-Page Mark-All-Read Sync Gap):** Clicking "Mark all read" in `NotificationBell` previously updated only the top 20 `sharedNotifications`, leaving items #21–100 in `NotificationsView` visually unread until reload.
- **Exact Fix Applied:** `RealtimeNotificationProvider` now tracks and exposes `lastMarkedAllReadAt` (rolling back and forcing a refresh if `markAllNotificationsAsReadAction()` fails), and `NotificationsView` applies `effectiveMarkedAllReadAt` to any item with `created_at <= effectiveMarkedAllReadAt` while keeping newer realtime notifications unread.
- **100-Notification SSR & Subscriptions:** Confirmed `notifications-view.tsx` preserves all 100 SSR items, and `RealtimeNotificationProvider` registers a single `seijun:notification-update` listener and single Supabase Realtime channel per authenticated `userId`.

### Area 4 — Session Timeout (`session-timeout-provider.tsx`, `app-shell.tsx:48`): **PASS (1 Pre-Existing Edge Case Noted)**
- **Single-Registration Listeners:** `pathname` is stored in `pathnameRef` (`session-timeout-provider.tsx:64, 72-74`) and read inside `performTimeoutAction` (`line 154`), removing `pathname` from hook dependencies. The 6 `window` activity listeners, `visibilitychange`, `focus`, and 1s `setInterval` register once per authenticated session rather than tearing down on every route change.
- **Auth & Account Switching:** `initialUserId` (`app-shell.tsx:48`) eliminates the redundant client `supabase.auth.getUser()` call on shell mount while keeping `supabase.auth.onAuthStateChange` active (`lines 118-138`) for session expiry, logout, and account switching.
- **Pre-Existing Edge Case (Non-blocking, untouched per scope):** `session-timeout-provider.tsx:147, 225` does not reset `isLoggingOutRef.current = false` when re-entering protected routes after a same-account MPIN lock/unlock cycle (reset occurs on `onAuthStateChange` or `initialUserId` change).

### Area 5 — Mobile Navigation (`components/shell/mobile-bottom-nav.tsx:19-45`): **PASS**
- Replacing `window.addEventListener("focus", cb)` with `() => () => {}` in `useSyncExternalStore` preserves SSR/client hydration safety without triggering spurious re-renders on window focus.
- Active route state and browser back/forward updates are driven by Next.js `usePathname()`, so active tab highlighting remains accurate.

### Area 6 — Navigation & Loading (`navigation-loading-context.tsx`, `use-app-router.ts`, `loading.tsx`): **PASS (Fixed & Verified)**
- **Root Cause (Browser Back/Forward Loading Feedback):** `handlePopState` called `startLoading(nextLocation)` after the browser had already updated `window.location`, causing `startLoading`'s `window.location` same-URL guard to always reject `popstate` events.
- **Exact Fix Applied:** Added an internal `options?: { allowCurrentLocation?: boolean }` parameter to `startLoading` in `components/navigation/navigation-loading-context.tsx:86-119`, used exclusively by `handlePopState` (`lines 247-253`) after verifying `nextLocation && nextLocation !== lastLocationRef.current`. Normal `<Link>` clicks and `useAppRouter().push`/`replace` continue to guard against same-URL and hash-only navigation, rapid consecutive Back/Forward or link clicks deduplicate via `pendingTargetRef`, and `SAFETY_TIMEOUT_MS = 8000` + `stopLoading` prevent stuck overlays.
- **Prefetching & Loading Boundaries:** Zero explicit `prefetch={true}` links remain (`prefetch={false}` preserved on `CompactCalendar` day cells), and `NotificationsSkeleton` / `SettingsSubpageSkeleton` match their respective page layouts.

---

## 3. Regression Tests Added

- **`scripts/test-phase26c-fixes.mjs`** (`6/6` passed):
  1. Verifies `NAVIGATION_DELAY_MS = 100`.
  2. Verifies `handlePopState` passes `{ allowCurrentLocation: true }` and compares against `lastLocationRef.current`.
  3. Verifies normal navigation still guards against same-URL `window.location` clicks.
  4. Verifies `RealtimeNotificationProvider` uses `force: false` on initial mount and `force: true` on `seijun:notification-update` / realtime / Service Worker events.
  5. Verifies `lastMarkedAllReadAt` exposure and rollback/refresh on `markAllNotificationsAsReadAction()` failure.
  6. Simulates `NotificationsView` merging 35 SSR items + 1 newer realtime item after `NotificationBell` "Mark all read", confirming items #21–35 are marked read while the newer realtime item remains unread.

---

## 4. Test and Build Verification (Freshly Executed Post-Fix)

| Check | Command | Exit Code | Result |
|---|---|---:|---|
| ESLint (29 TS/TSX files + `scripts/test-phase26c-fixes.mjs`) | `npx eslint ...` | `0` | **PASS** (`0` errors, `0` warnings) |
| Phase 26C Pre-Commit Regression Suite | `node scripts/test-phase26c-fixes.mjs` | `0` | **PASS** (`6/6`) |
| Core Test Suite | `npm test` | `0` | **PASS** (8/8 suites: version `6/6`, classification `21/21`, mpin-auth, mpin-switching `10/10`, phase23, phase25a `35/35`, phase25b, phase24-cross-device `10/10`) |
| Notification Click | `npm run test:notification-click` | `0` | **PASS** (`13/13`) |
| Notification Sound | `node scripts/test-notification-sound.mjs` | `0` | **PASS** |
| Phase 18 Reminders | `node scripts/test-phase18-reminders.mjs` | `0` | **PASS** |
| Partner Shared Data | `npm run test:partner:shared-data` | `0` | **PASS** (`67/67`) |
| Production Build + TypeScript | `npm run build` | `0` | **PASS** (compiled in `3.6s`, TypeScript in `5.1s`, 6 static pages in `135ms`) |

---

## 5. Remaining Limitations

- Live browser Playwright/Lighthouse timings (CLS, INP, real module transition latency) have not yet been captured (scheduled for Phase 26G).
- Period-save waterfall (`ManagePeriodDialog` 800ms delay, `syncCycleLengthsForUser` loop, blocking `syncUserReminders`) remains scheduled for Phase 26D.
- Eagerly bundled `SettingsMenu` / `CalendarView` dialogs and `.wav` audio asset weight remain scheduled for Phase 26E/26F.

---

## 6. Recommendation

**READY TO COMMIT**
