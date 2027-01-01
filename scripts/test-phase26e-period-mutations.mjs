import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  computeCycleLengthUpdates,
  runWithRetry,
} from "../lib/cycles/mutation-helpers.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

let passed = 0
const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

// ─── RUNTIME BEHAVIORAL TESTS ────────────────────────────────────────────────

test("[Runtime] computeCycleLengthUpdates computes only changed lengths even on unsorted input", () => {
  const updates = computeCycleLengthUpdates([
    { id: "c3", start_date: "2026-03-01", cycle_length: 30 }, // latest -> should become null
    { id: "c1", start_date: "2026-01-01", cycle_length: 28 }, // 2026-01-01 -> 2026-01-29 = 28 (unchanged)
    { id: "c2", start_date: "2026-01-29", cycle_length: null }, // 2026-01-29 -> 2026-03-01 = 31 (changed)
  ])
  assert.deepEqual(updates, [
    { id: "c2", cycle_length: 31 },
    { id: "c3", cycle_length: null },
  ])
})

test("[Runtime] computeCycleLengthUpdates returns empty array when all stored lengths match", () => {
  const updates = computeCycleLengthUpdates([
    { id: "c1", start_date: "2026-01-01", cycle_length: 28 },
    { id: "c2", start_date: "2026-01-29", cycle_length: null },
  ])
  assert.deepEqual(updates, [])
})

test("[Runtime] computeCycleLengthUpdates handles deletion of middle cycle cleanly", () => {
  // After deleting 2026-01-29, c1 (2026-01-01) now spans directly to c3 (2026-03-01) = 59 days
  const updates = computeCycleLengthUpdates([
    { id: "c1", start_date: "2026-01-01", cycle_length: 28 },
    { id: "c3", start_date: "2026-03-01", cycle_length: null },
  ])
  assert.deepEqual(updates, [{ id: "c1", cycle_length: 59 }])
})

test("[Runtime] runWithRetry succeeds immediately on first attempt without retrying", async () => {
  let calls = 0
  const result = await runWithRetry(
    async () => {
      calls += 1
      return { ok: true, value: "synced" }
    },
    { maxAttempts: 2, label: "test-immediate", delayMs: 0 }
  )
  assert.equal(result.ok, true)
  assert.equal(result.attempts, 1)
  assert.equal(result.value, "synced")
  assert.equal(calls, 1)
})

test("[Runtime] runWithRetry recovers from transient failure on second attempt", async () => {
  let calls = 0
  const result = await runWithRetry(
    async (attempt) => {
      calls += 1
      if (attempt === 1) throw new Error("Transient DB timeout")
      return { ok: true, value: { createdCount: 3 } }
    },
    { maxAttempts: 2, label: "test-transient", delayMs: 0 }
  )
  assert.equal(result.ok, true)
  assert.equal(result.attempts, 2)
  assert.deepEqual(result.value, { createdCount: 3 })
  assert.equal(calls, 2)
})

test("[Runtime] runWithRetry returns explicit failure without throwing after exhausting attempts", async () => {
  const originalError = console.error
  const logged = []
  console.error = (...args) => logged.push(args.join(" "))
  try {
    const result = await runWithRetry(
      async () => ({ ok: false, error: "Persistent failure" }),
      { maxAttempts: 2, label: "test-permanent", delayMs: 0 }
    )
    assert.equal(result.ok, false)
    assert.equal(result.attempts, 2)
    assert.equal(result.error, "Persistent failure")
    assert.equal(logged.length, 1)
    assert.match(logged[0], /test-permanent.*Persistent failure/)
  } finally {
    console.error = originalError
  }
})

// ─── STATIC CONTRACT CHECKS ──────────────────────────────────────────────────

test("[Contract] app/actions/cycles.ts parallelizes cycle_length updates, schedules reminders via after(), and revalidates /calendar", () => {
  const cycles = read("app/actions/cycles.ts")
  assert.match(cycles, /import \{ after \} from "next\/server"/)
  assert.match(cycles, /computeCycleLengthUpdates\(cycles\)/)
  assert.match(cycles, /await Promise\.all\(\s*updates\.map\(/)
  assert.match(cycles, /scheduleReminderSyncAfter\(user\.id\)/)
  assert.match(cycles, /const \[updateRes,\s*existingDaysRes\] = await Promise\.all\(\[/)

  // Verify createCycleAction, deleteCycleAction, and updatePeriodDayFlowAction all revalidate /calendar
  const createBlock = cycles.slice(cycles.indexOf("export async function createCycleAction"), cycles.indexOf("export async function updateCycleAction"))
  assert.match(createBlock, /revalidatePath\("\/calendar"\)/)
  assert.match(createBlock, /\.select\("id"\)/)

  const deleteBlock = cycles.slice(cycles.indexOf("export async function deleteCycleAction"), cycles.indexOf("export async function updatePeriodDayFlowAction"))
  assert.match(deleteBlock, /revalidatePath\("\/calendar"\)/)

  const flowBlock = cycles.slice(cycles.indexOf("export async function updatePeriodDayFlowAction"))
  assert.match(flowBlock, /revalidatePath\("\/calendar"\)/)
  assert.match(flowBlock, /revalidatePath\("\/dashboard"\)/)
})

test("[Contract] lib/reminders/sync.ts and lib/partner/notification.ts parallelize independent operations", () => {
  const sync = read("lib/reminders/sync.ts")
  assert.match(sync, /const \[sentEventsRes,\s*cancelledRes\] = await Promise\.all\(\[/)

  const partnerNotif = read("lib/partner/notification.ts")
  assert.match(partnerNotif, /const \[insertRes,\s*subsRes\] = await Promise\.all\(\[/)
  assert.match(partnerNotif, /Promise\.allSettled\(/)
})

test("[Contract] app/actions/partner-mutations.ts schedules owner reminder & partner notification via after()", () => {
  const pm = read("app/actions/partner-mutations.ts")
  assert.match(pm, /function schedulePartnerPeriodPostSync\(/)
  assert.match(pm, /await syncCycleLengthsForUser\(supabase,\s*ownerUserId\)/)
  assert.match(pm, /schedulePartnerPeriodPostSync\(\{[\s\S]*verb:\s*"recorded"/)
  assert.match(pm, /schedulePartnerPeriodPostSync\(\{[\s\S]*verb:\s*"updated"/)
})

test("[Contract] Client save UX removes 800ms delay, adds ref double-submit guards, eliminates double refresh, and adds optimistic flow rollback", () => {
  const manageDialog = read("components/partner/manage-period-dialog.tsx")
  assert.doesNotMatch(manageDialog, /800/)
  assert.match(manageDialog, /submittingRef\.current/)

  const periodDialog = read("components/cycles/period-log-dialog.tsx")
  assert.match(periodDialog, /submittingRef\.current/)

  const quickLog = read("components/shell/quick-log-context.tsx")
  assert.doesNotMatch(quickLog, /router\.refresh\(\)\s*if \(cycleId\)/)

  const cycleList = read("components/cycles/cycle-list.tsx")
  assert.doesNotMatch(cycleList, /router\.refresh\(\)\s*if \(cycleId\)/)

  const detailView = read("components/cycles/cycle-detail-view.tsx")
  assert.match(detailView, /flowOverrides/)
  assert.match(detailView, /pendingDayIdsRef/)
  assert.match(detailView, /role="alert"/)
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

console.log(`\nPhase 26E period mutation tests complete: ${passed}/${tests.length} passed.`)
