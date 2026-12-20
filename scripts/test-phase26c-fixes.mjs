import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, "..")

console.log("=== Running Seijun Phase 26C Pre-Commit Regression Tests ===\n")

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    console.log(`  PASS: ${name}`)
    passed++
  } catch (err) {
    console.error(`  FAIL: ${name}`)
    console.error(`    ${err.message}`)
    failed++
  }
}

const navCtxSource = fs.readFileSync(
  path.join(rootDir, "components/navigation/navigation-loading-context.tsx"),
  "utf-8"
)
const realtimeProviderSource = fs.readFileSync(
  path.join(rootDir, "components/notifications/realtime-notification-provider.tsx"),
  "utf-8"
)
const notificationsViewSource = fs.readFileSync(
  path.join(rootDir, "components/notifications/notifications-view.tsx"),
  "utf-8"
)

// 1. Browser Back/Forward Loading Feedback (Fix 1)
test("1. NAVIGATION_DELAY_MS is set to 100ms", () => {
  assert.match(navCtxSource, /export const NAVIGATION_DELAY_MS = 100/)
})

test("2. handlePopState passes allowCurrentLocation: true so already-updated window.location does not block loading feedback", () => {
  assert.match(navCtxSource, /handlePopState/)
  assert.match(navCtxSource, /startLoading\(nextLocation,\s*\{\s*allowCurrentLocation:\s*true\s*\}\)/)
  assert.match(navCtxSource, /if\s*\(options\?\.allowCurrentLocation\)\s*\{\s*if\s*\(normalizedTarget === lastLocationRef\.current\)/s)
})

test("3. Normal navigation still guards against same-URL window.location clicks", () => {
  assert.match(navCtxSource, /else if\s*\(\s*parsed\.pathname === window\.location\.pathname &&\s*parsed\.search === window\.location\.search/s)
})

// 2. Notification Initial Fetch & Mark-All-Read Synchronization (Fix 2)
test("4. RealtimeNotificationProvider mount effect uses force: false to avoid duplicate SSR fetch", () => {
  assert.match(realtimeProviderSource, /void refreshNotifications\(\{\s*force:\s*false,\s*limit:\s*20\s*\}\)/)
  assert.match(realtimeProviderSource, /handleNotificationUpdateEvent[\s\S]*refreshNotifications\(\{\s*force:\s*true,\s*limit:\s*20\s*\}\)/)
})

test("5. RealtimeNotificationProvider exposes lastMarkedAllReadAt and rolls back if markAllNotificationsAsReadAction fails", () => {
  assert.match(realtimeProviderSource, /lastMarkedAllReadAt/)
  assert.match(realtimeProviderSource, /const res = await markAllNotificationsAsReadAction\(\)/)
  assert.match(realtimeProviderSource, /if \(!res\.ok\)/)
})

test("6. NotificationsView merges sharedNotifications + lastMarkedAllReadAt across items beyond top 20 while keeping newer items unread", () => {
  assert.match(notificationsViewSource, /lastMarkedAllReadAt:\s*sharedMarkedAllReadAt/)
  assert.match(notificationsViewSource, /createdMs <= markedAllMs/)

  // Pure logic simulation mirroring NotificationsView useMemo derivation
  const initialNotifications = Array.from({ length: 35 }, (_, idx) => ({
    id: `n-${idx + 1}`,
    created_at: new Date(Date.parse("2026-12-20T10:00:00.000Z") - idx * 60_000).toISOString(),
    read_at: null,
  }))
  const sharedMarkedAllReadAt = "2026-12-20T10:05:00.000Z"
  const newerRealtimeItem = {
    id: "n-new",
    created_at: "2026-12-20T10:06:00.000Z",
    read_at: null,
  }
  const sharedNotifications = [
    newerRealtimeItem,
    ...initialNotifications.slice(0, 20).map((n) => ({ ...n, read_at: sharedMarkedAllReadAt })),
  ]

  const sharedById = new Map(sharedNotifications.map((item) => [item.id, item]))
  const baseIds = new Set(initialNotifications.map((item) => item.id))
  const newlyAdded = sharedNotifications.filter((item) => !baseIds.has(item.id))
  const markedAllMs = Date.parse(sharedMarkedAllReadAt)

  const derived = [...newlyAdded, ...initialNotifications].map((item) => {
    const synced = sharedById.get(item.id) ?? item
    const createdMs = Date.parse(synced.created_at)
    const markedByBulkRead = createdMs <= markedAllMs ? sharedMarkedAllReadAt : null
    const readAt = synced.read_at || markedByBulkRead || null
    return { ...synced, read_at: readAt }
  })

  assert.equal(derived.length, 36, "All 35 SSR items + 1 newer realtime item preserved")
  assert.equal(derived[0].id, "n-new")
  assert.equal(derived[0].read_at, null, "Newer realtime item after Mark All Read remains unread")
  assert.ok(
    derived.slice(1).every((item) => Boolean(item.read_at)),
    "All 35 items (including #21-#35) are marked read when Bell triggers Mark All Read"
  )
})

console.log(`\nResults: ${passed} passed, ${failed} failed`)
if (failed > 0) {
  process.exit(1)
}
