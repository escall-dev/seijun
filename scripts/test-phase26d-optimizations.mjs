import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {
  mergeDateRanges,
  isSpanCovered,
  getVisibleGridSpan,
  replaceRangeItems,
  createRangeFetchController,
} from "../lib/calculations/calendar-range-cache.ts"

const root = process.cwd()
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8")

let passed = 0
const tests = []
function test(name, fn) {
  tests.push({ name, fn })
}

// ─── RUNTIME BEHAVIORAL TESTS (M1) ───────────────────────────────────────────

test("[Runtime] Range coverage merges overlapping and contiguous windows accurately", () => {
  const merged = mergeDateRanges([
    { startDate: "2026-04-01", endDate: "2026-06-30" },
    { startDate: "2026-01-01", endDate: "2026-03-31" }, // contiguous with April 1
    { startDate: "2026-06-15", endDate: "2026-09-30" }, // overlapping
    { startDate: "2025-08-01", endDate: "2025-10-31" }, // disjoint
  ])
  assert.deepEqual(merged, [
    { startDate: "2025-08-01", endDate: "2025-10-31" },
    { startDate: "2026-01-01", endDate: "2026-09-30" },
  ])
  assert.equal(isSpanCovered(merged, "2026-02-25", "2026-04-05"), true)
  assert.equal(isSpanCovered(merged, "2025-10-28", "2025-11-02"), false)
})

test("[Runtime] Adjacent-month visible grid boundary cells trigger range fetch when outside initialRange", async () => {
  // Initial window covers 2026-03-01..2026-09-30. Viewing March 2026 shows trailing Feb 22..28 cells.
  const initialRange = { startDate: "2026-03-01", endDate: "2026-09-30" }
  const marchGrid = [
    { dateStr: "2026-02-22" },
    { dateStr: "2026-03-01" },
    { dateStr: "2026-03-31" },
    { dateStr: "2026-04-04" },
  ]
  const visibleSpan = getVisibleGridSpan(marchGrid)
  assert.deepEqual(visibleSpan, { startDate: "2026-02-22", endDate: "2026-04-04" })

  const controller = createRangeFetchController([initialRange])
  assert.equal(controller.isCovered(visibleSpan.startDate, visibleSpan.endDate), false)

  let fetchCount = 0
  let appliedRange = null
  await controller.ensureSpanLoaded({
    spanStart: visibleSpan.startDate,
    spanEnd: visibleSpan.endDate,
    windowRange: { startDate: "2025-12-01", endDate: "2026-06-30" },
    fetcher: async () => {
      fetchCount += 1
      return [{ id: "feb-note", date: "2026-02-25" }]
    },
    onApply: (range) => {
      appliedRange = range
    },
    isMounted: () => true,
  })

  assert.equal(fetchCount, 1)
  assert.deepEqual(appliedRange, { startDate: "2025-12-01", endDate: "2026-06-30" })
  assert.equal(controller.isCovered(visibleSpan.startDate, visibleSpan.endDate), true)
})

test("[Runtime] Rapid Prev -> Prev -> Next navigation deduplicates and never drops valid in-flight range", async () => {
  const controller = createRangeFetchController([
    { startDate: "2026-04-01", endDate: "2026-10-31" },
  ])

  let resolveR1
  let resolveR2
  let r1Calls = 0
  let r2Calls = 0
  const applied = []

  const r1Window = { startDate: "2025-12-01", endDate: "2026-06-30" }
  const r2Window = { startDate: "2025-11-01", endDate: "2026-05-31" }

  // 1. User clicks Prev -> enters March (starts R1)
  const p1 = controller.ensureSpanLoaded({
    spanStart: "2026-03-01",
    spanEnd: "2026-04-04",
    windowRange: r1Window,
    fetcher: () =>
      new Promise((resolve) => {
        r1Calls += 1
        resolveR1 = resolve
      }),
    onApply: (range, data) => applied.push({ range, data }),
    isMounted: () => true,
  })

  // 2. User immediately clicks Prev again -> enters Feb (starts R2)
  const p2 = controller.ensureSpanLoaded({
    spanStart: "2026-02-01",
    spanEnd: "2026-03-07",
    windowRange: r2Window,
    fetcher: () =>
      new Promise((resolve) => {
        r2Calls += 1
        resolveR2 = resolve
      }),
    onApply: (range, data) => applied.push({ range, data }),
    isMounted: () => true,
  })

  // 3. User immediately clicks Next -> returns to March while R1 is still in flight
  const p1Reused = controller.ensureSpanLoaded({
    spanStart: "2026-03-01",
    spanEnd: "2026-04-04",
    windowRange: r1Window,
    fetcher: async () => {
      r1Calls += 1
      return []
    },
    onApply: (range, data) => applied.push({ range, data }),
    isMounted: () => true,
  })

  assert.equal(r1Calls, 1, "R1 should be deduplicated, not fetched twice")
  assert.equal(r2Calls, 1)
  assert.equal(p1Reused, p1, "Rapid return should reuse existing in-flight promise")

  resolveR2([{ id: "feb-1", date: "2026-02-14" }])
  resolveR1([{ id: "mar-1", date: "2026-03-10" }])
  await Promise.all([p1, p2, p1Reused])

  assert.equal(applied.length, 2, "Both valid in-flight windows should apply cleanly")
  assert.equal(controller.isCovered("2026-02-01", "2026-10-31"), true)
})

test("[Runtime] Unmounted component safely ignores late resolving range fetches", async () => {
  const controller = createRangeFetchController([
    { startDate: "2026-04-01", endDate: "2026-10-31" },
  ])
  let mounted = true
  let applied = false
  let resolveFetch

  const pending = controller.ensureSpanLoaded({
    spanStart: "2026-01-01",
    spanEnd: "2026-01-31",
    windowRange: { startDate: "2025-10-01", endDate: "2026-04-30" },
    fetcher: () => new Promise((resolve) => { resolveFetch = resolve }),
    onApply: () => { applied = true },
    isMounted: () => mounted,
  })

  // Unmount before response resolves
  mounted = false
  resolveFetch([{ id: "late", date: "2026-01-12" }])
  await pending

  assert.equal(applied, false, "Unmounted component must not apply state")
  assert.equal(controller.isCovered("2026-01-01", "2026-01-31"), false)
})

test("[Runtime] Stale pre-mutation response cannot overwrite newer create/edit/delete state", async () => {
  const outerRange = { startDate: "2025-10-01", endDate: "2026-04-30" }
  const initialRange = { startDate: "2026-04-01", endDate: "2026-10-31" }
  const controller = createRangeFetchController([initialRange])

  let items = [
    { id: "in-initial", date: "2026-06-10", content: "initial" },
    { id: "outer-old", date: "2026-01-10", content: "v1" },
    { id: "outer-deleted", date: "2026-01-12", content: "to-delete" },
  ]

  let resolveStale
  // 1. Slow pre-mutation fetch starts
  const stalePromise = controller.ensureSpanLoaded({
    spanStart: "2026-01-01",
    spanEnd: "2026-01-31",
    windowRange: outerRange,
    fetcher: () => new Promise((resolve) => { resolveStale = resolve }),
    onApply: (range, data) => {
      items = replaceRangeItems(items, data, range)
    },
    isMounted: () => true,
  })

  // 2. User edits outer-old, deletes outer-deleted, and creates outer-new -> invalidateAndRefetch
  await controller.invalidateAndRefetch({
    windowRange: outerRange,
    fetcher: async () => [
      { id: "outer-old", date: "2026-01-10", content: "v2-edited" },
      { id: "outer-new", date: "2026-01-15", content: "created" },
    ],
    onApply: (range, data) => {
      items = replaceRangeItems(items, data, range)
    },
    isMounted: () => true,
  })

  // 3. Stale pre-mutation response resolves afterwards
  resolveStale([
    { id: "outer-old", date: "2026-01-10", content: "v1-stale" },
    { id: "outer-deleted", date: "2026-01-12", content: "zombie" },
  ])
  await stalePromise

  const byId = new Map(items.map((i) => [i.id, i]))
  assert.equal(byId.get("in-initial")?.content, "initial", "Items outside mutated range preserved")
  assert.equal(byId.get("outer-old")?.content, "v2-edited", "Edited item not overwritten by stale response")
  assert.equal(byId.get("outer-new")?.content, "created", "Newly created item present")
  assert.equal(byId.has("outer-deleted"), false, "Deleted item removed and not resurrected by stale response")
})

test("[Runtime] Context switching isolates range controllers between Own and Partner contexts", async () => {
  const ownController = createRangeFetchController([{ startDate: "2026-04-01", endDate: "2026-10-31" }])
  await ownController.ensureSpanLoaded({
    spanStart: "2026-01-01",
    spanEnd: "2026-01-31",
    windowRange: { startDate: "2025-10-01", endDate: "2026-04-30" },
    fetcher: async () => [{ id: "own-private-symptom", date: "2026-01-15" }],
    onApply: () => {},
    isMounted: () => true,
  })
  assert.equal(ownController.isCovered("2026-01-01", "2026-01-31"), true)

  // Keyed remount creates a fresh Partner controller with only initialRange
  const partnerController = createRangeFetchController([{ startDate: "2026-04-01", endDate: "2026-10-31" }])
  assert.equal(partnerController.isCovered("2026-01-01", "2026-01-31"), false)
})

// ─── STATIC CONTRACT CHECKS ──────────────────────────────────────────────────

test("[Contract] C1: next.config.ts removes experimental.staleTimes and middleware protects /notifications", () => {
  const nextConfig = read("next.config.ts")
  assert.doesNotMatch(nextConfig, /staleTimes/)

  const middleware = read("lib/supabase/middleware.ts")
  assert.match(middleware, /"\/notifications"/)
})

test("[Contract] H1 & H2: CalendarPage keys CalendarView by context and CalendarView wires range controller + refreshActiveWindow", () => {
  const calPage = read("app/calendar/page.tsx")
  assert.match(calPage, /key=\{`partner-\$\{cycleContext\.activeUserId\}`\}/)
  assert.match(calPage, /key=\{`own-\$\{user\.id\}`\}/)

  const calView = read("components/calendar/calendar-view.tsx")
  assert.match(calView, /createRangeFetchController/)
  assert.match(calView, /getVisibleGridSpan\(gridCells\)/)
  assert.match(calView, /onSuccess=\{refreshActiveWindow\}/)
})

test("[Contract] Server caching, Dashboard streaming, Notes RPC skip, Partner SSR hydration, L1 cleanup, and M2 modal fallbacks", () => {
  const cycles = read("app/actions/cycles.ts")
  assert.match(cycles, /const getCyclesForUserCached = cache\(/)
  assert.doesNotMatch(
    cycles.slice(cycles.indexOf("export async function getCycleByIdForUser"), cycles.indexOf("export async function getCycleByIdAction")),
    /\.select\("\*"\)/
  )

  const notifPrefs = read("lib/server/notification-preferences.ts")
  assert.match(notifPrefs, /export const getNotificationPreferences = cache\(/)

  const dashboard = read("app/dashboard/page.tsx")
  assert.match(dashboard, /<Suspense fallback=\{<DashboardHeroCycleFallback \/>\}>/)
  assert.match(dashboard, /<Suspense fallback=\{<DashboardPeriodInsightsFallback \/>\}>/)

  const notesPage = read("app/notes/page.tsx")
  assert.match(notesPage, /shouldLoadPartnerNotes\s*=\s*!cycleContext\.isPartnerContext && cycleContext\.partnerInfo\.hasActivePartner/)
  assert.match(notesPage, /key=\{`\$\{user\.id\}-\$\{targetUserId\}`\}/)

  const sharingCard = read("components/partner/partner-sharing-settings-card.tsx")
  assert.doesNotMatch(sharingCard, /const loadPreferences =/)

  const modalFiles = [
    "components/calendar/calendar-view.tsx",
    "components/cycles/cycle-list.tsx",
    "components/cycles/cycle-detail-view.tsx",
    "components/symptoms/symptom-history.tsx",
    "components/dashboard/home-notes-card.tsx",
    "components/notes/notes-history.tsx",
  ]
  for (const file of modalFiles) {
    const content = read(file)
    assert.match(content, /DialogLoadingFallback/, `${file} should provide DialogLoadingFallback`)
  }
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

console.log(`\nPhase 26D optimization & runtime tests complete: ${passed}/${tests.length} passed.`)
