import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { getQuickLogContextSignature } from "../lib/quick-log/categories.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

let passed = 0
const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

// ─── RUNTIME BEHAVIORAL TESTS ────────────────────────────────────────────────

test("[Runtime] G1: getQuickLogContextSignature changes on Own <-> Partner switch, partner change, or permission revocation", () => {
  const own = getQuickLogContextSignature({
    isPartnerContext: false,
    usageRole: "both",
    partnerUserId: "partner-a",
    permissions: { canManagePeriod: true, canManageDailyNotes: true },
  })
  const partner = getQuickLogContextSignature({
    isPartnerContext: true,
    usageRole: "both",
    partnerUserId: "partner-a",
    permissions: { canManagePeriod: true, canManageDailyNotes: true },
  })
  const partnerRevokedPeriod = getQuickLogContextSignature({
    isPartnerContext: true,
    usageRole: "both",
    partnerUserId: "partner-a",
    permissions: { canManagePeriod: false, canManageDailyNotes: true },
  })
  const partnerRevokedNotes = getQuickLogContextSignature({
    isPartnerContext: true,
    usageRole: "both",
    partnerUserId: "partner-a",
    permissions: { canManagePeriod: true, canManageDailyNotes: false },
  })
  const differentPartner = getQuickLogContextSignature({
    isPartnerContext: true,
    usageRole: "both",
    partnerUserId: "partner-b",
    permissions: { canManagePeriod: true, canManageDailyNotes: true },
  })

  assert.notEqual(own, partner)
  assert.notEqual(partner, partnerRevokedPeriod)
  assert.notEqual(partner, partnerRevokedNotes)
  assert.notEqual(partner, differentPartner)
  assert.equal(
    own,
    getQuickLogContextSignature({
      isPartnerContext: false,
      usageRole: "both",
      partnerUserId: "partner-a",
      permissions: { canManagePeriod: true, canManageDailyNotes: true },
    })
  )
})

// ─── STATIC CONTRACT CHECKS ──────────────────────────────────────────────────

test("[Contract] G1: QuickLogProvider closes all open dialogs on contextSignature or pathname change", () => {
  const ctx = read("components/shell/quick-log-context.tsx")
  assert.match(ctx, /const pathname = usePathname\(\)/)
  assert.match(ctx, /getQuickLogContextSignature\(/)
  assert.match(ctx, /if \(contextSignature !== prevContextSignature \|\| pathname !== prevPathname\)/)
  assert.match(ctx, /if \(sheetOpen\) setSheetOpen\(false\)/)
  assert.match(ctx, /if \(personalPeriodOpen\) setPersonalPeriodOpen\(false\)/)
  assert.match(ctx, /if \(partnerPeriodOpen\) setPartnerPeriodOpen\(false\)/)
  assert.match(ctx, /if \(symptomOpen\) setSymptomOpen\(false\)/)
  assert.match(ctx, /if \(noteOpen\) setNoteOpen\(false\)/)
})

test("[Contract] G2: DialogLoadingFallback supports Escape, backdrop click, and Cancel dismissal wired to QuickLogProvider", () => {
  const fallback = read("components/ui/dialog-loading-fallback.tsx")
  assert.match(fallback, /export const DIALOG_LOADING_DISMISS_EVENT = "seijun:dismiss-dialog-loading"/)
  assert.match(fallback, /event\.key === "Escape"/)
  assert.match(fallback, /e\.target === e\.currentTarget/)
  assert.match(fallback, /aria-modal="true"/)
  assert.match(fallback, />\s*Cancel\s*</)

  const ctx = read("components/shell/quick-log-context.tsx")
  assert.match(ctx, /window\.addEventListener\(DIALOG_LOADING_DISMISS_EVENT,\s*handleDismissLoading\)/)
})

test("[Contract] G3: DatePicker uses local getTodayDateString() instead of UTC toISOString().split('T')[0]", () => {
  const picker = read("components/ui/date-picker.tsx")
  assert.match(picker, /getTodayDateString\(\)/)
  assert.doesNotMatch(picker, /new Date\(\)\.toISOString\(\)\.split\("T"\)\[0\]/)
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

console.log(`\nPhase 26G UX validation tests complete: ${passed}/${tests.length} passed.`)
