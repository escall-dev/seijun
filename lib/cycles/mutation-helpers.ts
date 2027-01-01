function daysBetweenDates(startStr: string, endStr: string): number {
  const [sy, sm, sd] = startStr.split("-").map(Number)
  const [ey, em, ed] = endStr.split("-").map(Number)
  const utcStart = Date.UTC(sy, sm - 1, sd)
  const utcEnd = Date.UTC(ey, em - 1, ed)
  return Math.round((utcEnd - utcStart) / 86_400_000)
}

export interface CycleLengthRow {
  id: string
  start_date: string
  cycle_length: number | null
}

export interface CycleLengthUpdate {
  id: string
  cycle_length: number | null
}

/**
 * Computes only the cycle rows whose stored cycle_length differs from the
 * consecutive start_date difference. Sorts ascending by start_date first so
 * callers cannot accidentally corrupt lengths with unsorted input.
 */
export function computeCycleLengthUpdates(cycles: ReadonlyArray<CycleLengthRow>): CycleLengthUpdate[] {
  if (!cycles || cycles.length === 0) return []

  const sorted = [...cycles].sort((a, b) => a.start_date.localeCompare(b.start_date))
  const updates: CycleLengthUpdate[] = []

  for (let i = 0; i < sorted.length; i++) {
    let expectedLength: number | null = null
    if (i < sorted.length - 1) {
      const days = daysBetweenDates(sorted[i].start_date, sorted[i + 1].start_date)
      if (days > 0) {
        expectedLength = days
      }
    }

    if (sorted[i].cycle_length !== expectedLength) {
      updates.push({
        id: sorted[i].id,
        cycle_length: expectedLength,
      })
    }
  }

  return updates
}

export interface RetryResult<T> {
  ok: boolean
  attempts: number
  value?: T
  error?: string
}

/**
 * Bounded retry helper for idempotent post-persistence tasks (e.g. Next.js after()
 * reminder sync). Never throws; surfaces explicit failure details for structured logging.
 */
export async function runWithRetry<T>(
  task: (attempt: number) => Promise<{ ok: boolean; value?: T; error?: string }>,
  options: { maxAttempts?: number; label: string; delayMs?: number }
): Promise<RetryResult<T>> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 2)
  const delayMs = options.delayMs ?? 150
  let lastError: string | undefined

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await task(attempt)
      if (res.ok) {
        return { ok: true, attempts: attempt, value: res.value }
      }
      lastError = res.error || "Task reported failure"
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }

    if (attempt < maxAttempts && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }

  console.error(
    `[${options.label}] Failed after ${maxAttempts} attempt(s): ${lastError ?? "Unknown error"}`
  )
  return { ok: false, attempts: maxAttempts, error: lastError }
}
