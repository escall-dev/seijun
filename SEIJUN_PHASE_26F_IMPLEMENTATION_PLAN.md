# SEIJUN PHASE 26F IMPLEMENTATION PLAN
## Unified Quick Log Architecture Proposal

**Project:** Seijun (`escall-dev/seijun`)  
**Phase:** 26F  
**Version:** `1.22.3` (`package.json:3`)  
**Branch / Base Commit:** `main` @ `5850e7e` (Phase 26E)  
**Status:** Architecture Proposal — Awaiting Explicit Approval Before Implementation  

> **Tooling Note (`AGENTS.md`):** Graphify MCP tools are unavailable in this session's connected MCP server configuration, so codebase exploration used targeted `Select-String` queries and direct file reads.

---

## 1. Existing Logging Architecture & Capability Inventory

Inspection of `main` @ `5850e7e` established the complete inventory of Seijun's logging capabilities:

| Category | Backing Table(s) | Existing Server Actions | Existing UI Dialog | Validation Rules | Own Context | Partner Context |
|---|---|---|---|---|---|---|
| **Period** | `public.cycles`, `public.period_days` | `createCycleAction`, `updateCycleAction` (`app/actions/cycles.ts`); `recordPartnerPeriodAction`, `updatePartnerPeriodAction` (`app/actions/partner-mutations.ts`) | `PeriodLogDialog`, `ManagePeriodDialog` | `YYYY-MM-DD`, not future, `endDate >= startDate`, duplicate `start_date` rejected | Allowed (`usageRole !== "supporter"`) | Allowed iff `permissions.canManagePeriod` (`manage_period_status && period_status`) |
| **Symptoms** | `public.symptoms` | `createSymptomAction`, `updateSymptomAction` (`app/actions/symptoms.ts`) | `SymptomLogDialog` | `YYYY-MM-DD`, not future, ≥1 valid `SYMPTOM_OPTIONS`, valid `SEVERITY_VALUES` (`mild`/`moderate`/`severe`), notes ≤ 500 chars | Allowed (`usageRole !== "supporter"`) | Not supported (personal/private) |
| **Mood** | `public.symptoms` (**no dedicated `mood` table**) | `createSymptomAction` with `"Mood changes"` (existing option in `SYMPTOM_OPTIONS`, `lib/symptoms/constants.ts:16`) | Reuses `SymptomLogDialog` pre-selected with `["Mood changes"]` | Same as Symptoms (`"Mood changes"` + severity + optional notes ≤ 500 chars) | Allowed (`usageRole !== "supporter"`) | Not supported (personal/private) |
| **Daily Notes** | `public.daily_notes` | `createDailyNoteAction`, `updateDailyNoteAction` (`app/actions/notes.ts`); `createPartnerDailyNoteAction`, `updatePartnerDailyNoteAction` (`app/actions/partner-mutations.ts`) | `NoteEditorDialog` (already supports `isPartnerContext` & idempotent `requestId`) | `YYYY-MM-DD`, not future, non-empty trimmed content ≤ `NOTE_MAX_LENGTH` | Allowed (`usageRole !== "supporter"`) | Allowed iff `permissions.canManageDailyNotes` (`manage_daily_notes && daily_notes`) |

### Existing Limitations Identified
1. `QuickLogProvider` (`components/shell/quick-log-context.tsx`) supports **only** Period logging and **eagerly imports** `PeriodLogDialog` and `ManagePeriodDialog` into the global `AppShell` bundle on every route.
2. In Partner Context, `canQuickLog` only checks `permissions.canManagePeriod` — a supporter with `canManageDailyNotes` (without `canManagePeriod`) has no Quick Log entry point.
3. `SymptomLogDialog` and `NoteEditorDialog` lack synchronous `submittingRef` double-submit guards (unlike `PeriodLogDialog` and `ManagePeriodDialog` hardened in Phase 26E).
4. `SymptomLogDialog` does not accept an optional `defaultSymptoms?: string[]` prop needed to pre-select `["Mood changes"]` for the Mood Quick Log path.

---

## 2. Proposed Unified Quick Log Architecture

### 2.1 Extensible Category Registry (`lib/quick-log/categories.ts`)
A pure, zero-dependency registry module defining supported Quick Log categories and permission filtering:
- `QuickLogCategoryId = "period" | "symptoms" | "mood" | "notes"`
- `QuickLogCategoryConfig`: `{ id, label, partnerLabel?, description, partnerDescription?, accent, availableInOwn, requiresPartnerPermission? }`
- `getAvailableQuickLogCategories({ isPartnerContext, usageRole, permissions })`:
  - **Own Context (`!isPartnerContext && usageRole !== "supporter"`):** returns `["period", "symptoms", "mood", "notes"]`.
  - **Partner Context (`isPartnerContext`):** returns only authorized categories (`"period"` if `canManagePeriod`, `"notes"` if `canManageDailyNotes`).
  - **Supporter without permissions:** returns `[]` (`canQuickLog = false`).
- Adding a future category requires only registering an entry in `QUICK_LOG_CATEGORIES` and mapping its lazy-loaded dialog — no rewrite of `QuickLogProvider` or navigation components.

### 2.2 Component Hierarchy

```mermaid
flowchart TD
  A["AppShell (Global Layout)"] --> B["QuickLogProvider (components/shell/quick-log-context.tsx)"]
  B --> C["DesktopHeader ('Quick Log' pill) & MobileBottomNav ('+' Log button)"]
  B --> D["DashboardQuickActions ('Log Period' -> openQuickLog('period'))"]
  B --> E["QuickLogSheet (Responsive Bottom Sheet on Mobile / Centered Modal on Desktop)"]
  B -. "Lazy loaded via next/dynamic on category selection" .-> F1["PeriodLogDialog (Own)"]
  B -. "Lazy loaded via next/dynamic" .-> F2["ManagePeriodDialog (Partner)"]
  B -. "Lazy loaded via next/dynamic" .-> F3["SymptomLogDialog (Symptoms or Mood preset)"]
  B -. "Lazy loaded via next/dynamic" .-> F4["NoteEditorDialog (Own or Partner)"]
```

### 2.3 Component Responsibilities
1. **`lib/quick-log/categories.ts` [NEW]:** Pure category definitions, permission resolver `getAvailableQuickLogCategories`, and `canUseQuickLog` helper (runtime-testable in Node).
2. **`components/shell/quick-log-sheet.tsx` [NEW]:** Lightweight, accessible Quick Log launcher (`Dialog` styled as bottom-anchored sheet on mobile `max-sm:bottom-0 max-sm:top-auto max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-3xl` and centered modal on desktop `sm:max-w-md sm:rounded-3xl`):
   - Preserves Seijun's lavender/amethyst palette, rose accents in Partner Mode, and dark mode.
   - Displays context badge (Own vs. Partner's name), optional quick date context (defaults to today `YYYY-MM-DD`, editable date selector passed to the chosen dialog), and accessible category buttons (`min-h-[56px]`, keyboard navigable, clear `aria-label`s).
   - Selecting a category immediately closes the launcher and opens the corresponding lazy-loaded dialog.
3. **`components/shell/quick-log-context.tsx` [MODIFY]:**
   - Expands `openQuickLog(category?: QuickLogCategoryId)` so:
     - `openQuickLog()` (from `DesktopHeader` / `MobileBottomNav`) opens `QuickLogSheet` (or if Partner Context has exactly 1 permitted category, still shows the clear category launcher or opens directly? — opens `QuickLogSheet` so users always see the consistent unified launcher, while direct callers like `DashboardQuickActions` call `openQuickLog("period")` to jump straight to Period in 1 click!).
     - `openQuickLog("period" | "symptoms" | "mood" | "notes")` opens that specific category dialog directly (strictly gated by `getAvailableQuickLogCategories`).
   - Replaces eager imports of `PeriodLogDialog` and `ManagePeriodDialog` with `next/dynamic(..., { ssr: false, loading: () => <DialogLoadingFallback /> })` + sticky `*Mounted` flags for all 4 dialogs (`PeriodLogDialog`, `ManagePeriodDialog`, `SymptomLogDialog`, `NoteEditorDialog`).
   - Preserves Phase 26E post-save behavior:
     - **Period (Own):** `router.push('/cycles/' + cycleId)` (single navigation).
     - **Period (Partner), Symptoms, Mood, Daily Notes:** close dialog + `router.refresh()` (stay on current route with refreshed server data).
4. **`components/shell/desktop-header.tsx` & `components/shell/mobile-bottom-nav.tsx` [MODIFY]:**
   - Update center button label/aria-label from `"Log Period"` to `"Quick Log"` (Own) / `"Quick Log"` or `"Partner Log"` (Partner) while keeping the exact existing lavender/rose styling and mobile 52px floating `+` button ergonomics.
5. **`components/dashboard/dashboard-quick-actions.tsx` [MODIFY]:**
   - Pass `"period"` (`() => openQuickLog("period")`) on the explicit `"Log Period"` / `"Manage Period"` quick-action card so existing 1-click period logging behavior on Dashboard is 100% preserved, and gate the partner card on `permissions.canManagePeriod` specifically.
6. **`components/symptoms/symptom-log-dialog.tsx` [MODIFY]:**
   - Add optional `defaultSymptoms?: string[]` and optional `dialogTitle?: string` / `dialogDescription?: string` props so Mood Quick Log opens `SymptomLogDialog` pre-selected with `["Mood changes"]` (using the existing `SYMPTOM_OPTIONS` vocabulary and `createSymptomAction`).
   - Add synchronous `submittingRef` double-submit guard (matching Phase 26E).
7. **`components/notes/note-editor-dialog.tsx` [MODIFY]:**
   - Add synchronous `submittingRef` double-submit guard (complementing existing `requestId` idempotency).

---

## 3. Data Flow & Reused Server Actions

- **Zero new server actions, zero duplicated mutation logic, zero database migrations/tables/RPCs:**
  - **Period (Own):** `PeriodLogDialog` → `createCycleAction` (`app/actions/cycles.ts`) → synchronous `cycles` + `period_days` + `syncCycleLengthsForUser` → `after()` `syncUserReminders` → `revalidatePath("/cycles", "/dashboard", "/calendar")`.
  - **Period (Partner):** `ManagePeriodDialog` → `recordPartnerPeriodAction` (`app/actions/partner-mutations.ts`) → `authorizeSupporterManagement("manage_period_status")` → synchronous writes → `after()` reminder + partner notification → `revalidatePath`.
  - **Symptoms & Mood:** `SymptomLogDialog` → `createSymptomAction` (`app/actions/symptoms.ts`) → `auth.getUser()` + `isValidSymptom` (`"Mood changes"` validated) + `isValidSeverity` → `INSERT public.symptoms` → `revalidatePath("/symptoms", "/calendar", "/dashboard")`.
  - **Daily Notes (Own):** `NoteEditorDialog` → `createDailyNoteAction` (`app/actions/notes.ts`) → `INSERT public.daily_notes` (with `request_id` idempotency) → `revalidatePath("/notes", "/calendar", "/dashboard", "/partner")`.
  - **Daily Notes (Partner):** `NoteEditorDialog (isPartnerContext=true)` → `createPartnerDailyNoteAction` (`app/actions/partner-mutations.ts`) → `authorizeSupporterManagement("manage_daily_notes")` → `INSERT public.daily_notes` → `after()` `deliverNoteNotifications` → `revalidatePath`.

---

## 4. Security & Data Integrity

- **Zero schema/RLS/migration changes.** All writes flow through existing RLS-protected Server Actions.
- **No client-supplied user IDs trusted.** `createSymptomAction`, `createCycleAction`, `createDailyNoteAction`, `recordPartnerPeriodAction`, and `createPartnerDailyNoteAction` all derive identity strictly from the server Supabase session.
- **Strict Partner Isolation:** `getAvailableQuickLogCategories` hides Symptoms and Mood in Partner Context and gates Period on `canManagePeriod` and Notes on `canManageDailyNotes`; even if a client invoked an unauthorized category programmatically, `openQuickLog` checks permissions AND the server action enforces `authorizeSupporterManagement` + PostgreSQL RLS.
- **Duplicate Submission Prevention:** Synchronous `submittingRef` guards across all 4 dialogs (`PeriodLogDialog`, `ManagePeriodDialog`, `SymptomLogDialog`, `NoteEditorDialog`), plus `request_id` idempotency on notes.

---

## 5. Performance Considerations

- **Smaller Global `AppShell` Bundle:** Removing eager imports of `PeriodLogDialog` and `ManagePeriodDialog` from `QuickLogProvider` and lazy-loading all 4 dialogs via `next/dynamic` (`ssr: false`, `DialogLoadingFallback`) prevents unused logging forms from loading on every page.
- **Zero Data Fetching on Quick Log Open:** Opening `QuickLogSheet` executes 0 database queries and 0 Server Actions; only the selected category's dialog chunk loads on demand.
- **Minimal Revalidation/Refresh:** Period create performs 1 navigation (`router.push('/cycles/' + cycleId)`); Symptoms, Mood, and Notes perform 1 `router.refresh()` after confirmed persistence.

---

## 6. Implementation Sequence

1. Create `lib/quick-log/categories.ts` (extensible category registry + permission filter).
2. Add `defaultSymptoms`, `dialogTitle`, `dialogDescription`, and `submittingRef` to `components/symptoms/symptom-log-dialog.tsx`; add `submittingRef` to `components/notes/note-editor-dialog.tsx`.
3. Create `components/shell/quick-log-sheet.tsx` (responsive mobile bottom sheet / desktop modal with date context & keyboard/SR accessibility).
4. Refactor `components/shell/quick-log-context.tsx` to coordinate `QuickLogSheet` and lazy-loaded category dialogs.
5. Update entry points in `components/shell/desktop-header.tsx`, `components/shell/mobile-bottom-nav.tsx`, and `components/dashboard/dashboard-quick-actions.tsx`.
6. Create `scripts/test-phase26f-quick-log.mjs` and run full verification (`eslint`, Phase 26F/26E/26D/26C tests, partner tests, notification tests, Phase 22 tests, `npm test`, `npm run build`).
7. Perform independent Git diff review and create `SEIJUN_PHASE_26F_IMPLEMENTATION_REPORT.md` and `SEIJUN_PHASE_26F_PRE_COMMIT_REVIEW.md`.

---

## 7. Testing Strategy

- **New Phase 26F Suite (`scripts/test-phase26f-quick-log.mjs`):**
  - Runtime tests importing `lib/quick-log/categories.ts`: Own Context returns all 4 categories; Supporter with `canManagePeriod` only returns `["period"]`; Supporter with `canManageDailyNotes` only returns `["notes"]`; Supporter with both returns `["period", "notes"]`; Supporter with neither returns `[]` (`canUseQuickLog = false`); `usageRole === "supporter"` in non-partner context cannot log personal data; Mood maps strictly to `"Mood changes"` in `SYMPTOM_OPTIONS`.
  - Contract tests: `QuickLogProvider` uses `next/dynamic` + `DialogLoadingFallback` (zero eager dialog imports), `SymptomLogDialog` & `NoteEditorDialog` enforce `submittingRef`, `DashboardQuickActions` calls `openQuickLog("period")`, mobile/desktop entry points wire `openQuickLog`.
- **Regression Suites:** ESLint on all modified/created files, `test-phase26e-period-mutations.mjs`, `test-phase26d-optimizations.mjs`, `test-phase26c-fixes.mjs`, `test:partner:shared-data`, `test:partner:co-management`, `test:notification-click`, `test:phase22`, `npm test`, and `npm run build`.
