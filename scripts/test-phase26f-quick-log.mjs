import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  QUICK_LOG_CATEGORIES,
  MOOD_SYMPTOM_PRESET,
  getAvailableQuickLogCategories,
  canUseQuickLog,
} from "../lib/quick-log/categories.ts"
import { SYMPTOM_OPTIONS, isValidSymptom } from "../lib/symptoms/constants.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

let passed = 0
const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

// ─── RUNTIME BEHAVIORAL TESTS ────────────────────────────────────────────────

test("[Runtime] Own Context (cycle_tracker / both) exposes all 4 categories: period, symptoms, mood, notes", () => {
  for (const role of ["cycle_tracker", "both", null]) {
    const cats = getAvailableQuickLogCategories({
      isPartnerContext: false,
      usageRole: role,
      permissions: { canManagePeriod: false, canManageDailyNotes: false },
    })
    assert.deepEqual(
      cats.map((c) => c.id),
      ["period", "symptoms", "mood", "notes"]
    )
    assert.equal(
      canUseQuickLog({
        isPartnerContext: false,
        usageRole: role,
        permissions: { canManagePeriod: false, canManageDailyNotes: false },
      }),
      true
    )
  }
})

test("[Runtime] Supporter role in non-partner context has zero personal Quick Log categories", () => {
  const input = {
    isPartnerContext: false,
    usageRole: "supporter",
    permissions: { canManagePeriod: false, canManageDailyNotes: false },
  }
  assert.deepEqual(getAvailableQuickLogCategories(input), [])
  assert.equal(canUseQuickLog(input), false)
})

test("[Runtime] Partner Context strictly enforces canManagePeriod and canManageDailyNotes and never exposes symptoms/mood", () => {
  // Neither permission
  const none = {
    isPartnerContext: true,
    usageRole: "supporter",
    permissions: { canManagePeriod: false, canManageDailyNotes: false },
  }
  assert.deepEqual(getAvailableQuickLogCategories(none), [])
  assert.equal(canUseQuickLog(none), false)

  // Period only
  const periodOnly = getAvailableQuickLogCategories({
    isPartnerContext: true,
    usageRole: "supporter",
    permissions: { canManagePeriod: true, canManageDailyNotes: false },
  })
  assert.deepEqual(periodOnly.map((c) => c.id), ["period"])

  // Daily Notes only
  const notesOnly = getAvailableQuickLogCategories({
    isPartnerContext: true,
    usageRole: "supporter",
    permissions: { canManagePeriod: false, canManageDailyNotes: true },
  })
  assert.deepEqual(notesOnly.map((c) => c.id), ["notes"])

  // Both permissions (still excludes private symptoms & mood)
  const both = getAvailableQuickLogCategories({
    isPartnerContext: true,
    usageRole: "both",
    permissions: { canManagePeriod: true, canManageDailyNotes: true },
  })
  assert.deepEqual(both.map((c) => c.id), ["period", "notes"])
})

test("[Runtime] Mood preset strictly maps to existing supported SYMPTOM_OPTIONS value", () => {
  assert.equal(MOOD_SYMPTOM_PRESET, "Mood changes")
  assert.equal(isValidSymptom(MOOD_SYMPTOM_PRESET), true)
  assert.equal(SYMPTOM_OPTIONS.includes(MOOD_SYMPTOM_PRESET), true)
  assert.equal(QUICK_LOG_CATEGORIES.some((c) => c.id === "mood"), true)
})

// ─── STATIC CONTRACT CHECKS ──────────────────────────────────────────────────

test("[Contract] QuickLogProvider lazy-loads all 4 dialogs via next/dynamic with DialogLoadingFallback and sticky mount flags", () => {
  const ctx = read("components/shell/quick-log-context.tsx")
  assert.match(ctx, /import dynamic from "next\/dynamic"/)
  assert.match(ctx, /DialogLoadingFallback/)
  assert.doesNotMatch(ctx, /^import \{ PeriodLogDialog \} from/m)
  assert.doesNotMatch(ctx, /^import \{ ManagePeriodDialog \} from/m)
  assert.match(ctx, /import\("@\/components\/cycles\/period-log-dialog"\)/)
  assert.match(ctx, /import\("@\/components\/partner\/manage-period-dialog"\)/)
  assert.match(ctx, /import\("@\/components\/symptoms\/symptom-log-dialog"\)/)
  assert.match(ctx, /import\("@\/components\/notes\/note-editor-dialog"\)/)
  assert.match(ctx, /personalPeriodMounted/)
  assert.match(ctx, /partnerPeriodMounted/)
  assert.match(ctx, /symptomMounted/)
  assert.match(ctx, /noteMounted/)
})

test("[Contract] QuickLogSheet provides responsive mobile bottom sheet, desktop modal, date selector, and accessible category group", () => {
  const sheet = read("components/shell/quick-log-sheet.tsx")
  assert.match(sheet, /max-sm:bottom-0/)
  assert.match(sheet, /sm:max-w-md/)
  assert.match(sheet, /<DatePicker/)
  assert.match(sheet, /aria-label="Quick Log categories"/)
  assert.match(sheet, /min-h-\[58px\]/)
})

test("[Contract] SymptomLogDialog and NoteEditorDialog enforce synchronous submittingRef double-submit guards", () => {
  const symptomDialog = read("components/symptoms/symptom-log-dialog.tsx")
  assert.match(symptomDialog, /submittingRef\.current/)
  assert.match(symptomDialog, /defaultSymptoms/)

  const noteDialog = read("components/notes/note-editor-dialog.tsx")
  assert.match(noteDialog, /submittingRef\.current/)
})

test("[Contract] Shell entry points open unified Quick Log and DashboardQuickActions opens period directly with canManagePeriod gating", () => {
  const desktopHeader = read("components/shell/desktop-header.tsx")
  assert.match(desktopHeader, /onClick=\{\(\) => openQuickLog\(\)\}/)
  assert.match(desktopHeader, /Quick Log/)

  const mobileNav = read("components/shell/mobile-bottom-nav.tsx")
  assert.match(mobileNav, /onClick=\{\(\) => openQuickLog\(\)\}/)
  assert.match(mobileNav, /Open Quick Log/)

  const quickActions = read("components/dashboard/dashboard-quick-actions.tsx")
  assert.match(quickActions, /permissions\.canManagePeriod/)
  assert.match(quickActions, /openQuickLog\("period"\)/)
})

test("[Contract] Date propagation reaches all 4 Quick Log dialogs and forms unmount when closed to prevent state leakage", () => {
  const ctx = read("components/shell/quick-log-context.tsx")
  assert.match(ctx, /defaultStartDate=\{selectedDate\}/)
  assert.match(ctx, /initialStartDate=\{selectedDate\}/)
  assert.match(ctx, /defaultDate=\{selectedDate\}/)

  // Every dialog unmounts its inner form when open === false, preventing draft leakage across opens/categories
  assert.match(read("components/cycles/period-log-dialog.tsx"), /\{open && \(\s*<PeriodLogForm/)
  assert.match(read("components/partner/manage-period-dialog.tsx"), /\{open && \(\s*<ManagePeriodForm/)
  assert.match(read("components/symptoms/symptom-log-dialog.tsx"), /\{open && \(\s*<SymptomLogForm/)
  assert.match(read("components/notes/note-editor-dialog.tsx"), /\{open && \(\s*<NoteEditorForm/)
})

for (const { name, fn } of tests) {
  try {
    await fn()
    console.log(`PASS: ${name}`)
    passed++
  } catch (err) {
    console.error(`FAIL: ${name}`)
    console.error(err)
    process.exitCode = 1
  }
}

console.log(`\nPhase 26F unified quick log tests complete: ${passed}/${tests.length} passed.`)
