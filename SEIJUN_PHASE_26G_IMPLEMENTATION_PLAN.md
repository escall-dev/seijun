# SEIJUN PHASE 26G IMPLEMENTATION PLAN
## Quick Log UX Validation & End-to-End Verification Fixes

**Project:** Seijun (`escall-dev/seijun`)  
**Phase:** 26G  
**Base Commit:** `main` @ `e65bd03` (Phase 26F)  
**Audit Reference:** `SEIJUN_PHASE_26G_PERFORMANCE_AUDIT.md`  

---

## 1. Objective

Resolve the three verified, reproducible UX/accessibility issues identified in the Phase 26G audit with minimal, targeted changes — without introducing database migrations, schema changes, or speculative optimizations — and add automated runtime regression tests for every fix.

---

## 2. Prioritized Fixes

### Fix G1: Auto-Close Open Quick Log Dialogs on Context/Permission/Route Change
- **`lib/quick-log/categories.ts` [MODIFY]:**
  - Add pure helper `getQuickLogContextSignature(input)` returning a deterministic string covering `isPartnerContext`, `partnerUserId`, `canManagePeriod`, and `canManageDailyNotes` (runtime-testable in Node).
- **`components/shell/quick-log-context.tsx` [MODIFY]:**
  - Read `pathname = usePathname()` and compute `contextSignature = getQuickLogContextSignature(...)`.
  - Use React 19 render-time sync (`prevContextSignature`, `prevPathname`) to immediately close `sheetOpen`, `personalPeriodOpen`, `partnerPeriodOpen`, `symptomOpen`, and `noteOpen` whenever context, permissions, or route changes.

### Fix G2: Escape & Backdrop Dismissal on `DialogLoadingFallback`
- **`components/ui/dialog-loading-fallback.tsx` [MODIFY]:**
  - Export `DIALOG_LOADING_DISMISS_EVENT = "seijun:dismiss-dialog-loading"`.
  - Add optional `onDismiss?: () => void`, `Escape` key listener on `window`, backdrop click handler (`e.target === e.currentTarget`), and subtle accessible `Cancel` / dismiss support so users can cancel a pending lazy dialog load immediately via keyboard (`Escape`) or clicking the backdrop.
- **`components/shell/quick-log-context.tsx` [MODIFY]:**
  - Listen for `DIALOG_LOADING_DISMISS_EVENT` on `window` and immediately close all open Quick Log dialog flags (`closeAllDialogs`).

### Fix G3: Local Calendar Date Consistency in `DatePicker`
- **`components/ui/date-picker.tsx` [MODIFY]:**
  - Replace `const todayStr = new Date().toISOString().split("T")[0]` (line 111) with `const todayStr = getTodayDateString()` from `@/lib/calculations/cycle-calculations` so the "today" highlight matches `QuickLogSheet` and all forms across all timezones.

---

## 3. Regression Testing & Verification Plan

1. **New Phase 26G Regression Suite (`scripts/test-phase26g-ux-validation.mjs`):**
   - Runtime tests for `getQuickLogContextSignature` across Own ↔ Partner transitions, partner user changes, and permission revocations (`canManagePeriod`, `canManageDailyNotes`).
   - Contract tests verifying:
     - `QuickLogProvider` closes all open dialogs on `contextSignature` change, `pathname` change, and `DIALOG_LOADING_DISMISS_EVENT`.
     - `DialogLoadingFallback` handles `Escape` keydown and backdrop click dismissal.
     - `DatePicker` uses `getTodayDateString()` (zero `toISOString().split("T")[0]` UTC mismatch).
2. **Full Verification Suite:**
   - `npx eslint` on all modified/created files
   - `node scripts/test-phase26g-ux-validation.mjs`
   - `node scripts/test-phase26f-quick-log.mjs`
   - `node scripts/test-phase26e-period-mutations.mjs`
   - `node scripts/test-phase26d-optimizations.mjs`
   - `node scripts/test-phase26c-fixes.mjs`
   - `npm test`
   - `npm run build`
3. **Final Reports:**
   - Create `SEIJUN_PHASE_26G_IMPLEMENTATION_REPORT.md` and `SEIJUN_PHASE_26G_PRE_COMMIT_REVIEW.md`.
   - Do not commit or push; wait for explicit user approval.
