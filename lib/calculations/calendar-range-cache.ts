export interface DateRange {
  startDate: string // YYYY-MM-DD
  endDate: string // YYYY-MM-DD
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const next = new Date(y, m - 1, d + 1)
  const ny = next.getFullYear()
  const nm = String(next.getMonth() + 1).padStart(2, "0")
  const nd = String(next.getDate()).padStart(2, "0")
  return `${ny}-${nm}-${nd}`
}

/**
 * Merges overlapping or contiguous YYYY-MM-DD date ranges into minimal sorted intervals.
 */
export function mergeDateRanges(ranges: DateRange[]): DateRange[] {
  if (ranges.length === 0) return []
  const sorted = [...ranges].sort((a, b) =>
    a.startDate === b.startDate
      ? a.endDate.localeCompare(b.endDate)
      : a.startDate.localeCompare(b.startDate)
  )

  const merged: DateRange[] = [{ ...sorted[0] }]
  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i]
    const last = merged[merged.length - 1]
    const nextAdjacent = addOneDay(last.endDate)
    if (current.startDate <= nextAdjacent) {
      if (current.endDate > last.endDate) {
        last.endDate = current.endDate
      }
    } else {
      merged.push({ ...current })
    }
  }
  return merged
}

/**
 * Returns true if every date in [spanStart, spanEnd] is covered by the union of loadedRanges.
 */
export function isSpanCovered(
  loadedRanges: DateRange[],
  spanStart: string,
  spanEnd: string
): boolean {
  if (loadedRanges.length === 0 || spanStart > spanEnd) return false
  const merged = mergeDateRanges(loadedRanges)
  return merged.some((range) => spanStart >= range.startDate && spanEnd <= range.endDate)
}

/**
 * Computes the complete visible [startDate, endDate] span from a rendered calendar grid,
 * including trailing previous-month and leading next-month cells.
 */
export function getVisibleGridSpan(gridCells: ReadonlyArray<{ dateStr: string }>): DateRange | null {
  if (gridCells.length === 0) return null
  return {
    startDate: gridCells[0].dateStr,
    endDate: gridCells[gridCells.length - 1].dateStr,
  }
}

/**
 * Merges records by id (incoming overwrites existing for matching ids).
 */
export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>()
  for (const item of existing) map.set(item.id, item)
  for (const item of incoming) map.set(item.id, item)
  return Array.from(map.values())
}

/**
 * Replaces all records whose date falls inside [range.startDate, range.endDate] with incoming,
 * preserving records from outer cached ranges while ensuring deletes inside range are removed.
 */
export function replaceRangeItems<T extends { id: string; date: string }>(
  existing: T[],
  incoming: T[],
  range?: DateRange
): T[] {
  if (!range) return incoming
  const outsideRange = existing.filter(
    (item) => item.date < range.startDate || item.date > range.endDate
  )
  return mergeById(outsideRange, incoming)
}

/**
 * Generation-guarded range fetch coordinator.
 * - Deduplicates overlapping/concurrent identical range requests via inFlightPromises.
 * - Never discards valid in-flight results during rapid navigation unless superseded by a
 *   mutation invalidation (generation mismatch) or component unmount.
 */
export function createRangeFetchController<T>(initialRanges: DateRange[] = []) {
  let loadedRanges: DateRange[] = mergeDateRanges(initialRanges)
  let generation = 0
  const inFlightPromises = new Map<string, Promise<T | null>>()

  return {
    getLoadedRanges(): DateRange[] {
      return loadedRanges
    },
    getGeneration(): number {
      return generation
    },
    isCovered(spanStart: string, spanEnd: string): boolean {
      return isSpanCovered(loadedRanges, spanStart, spanEnd)
    },
    ensureSpanLoaded(params: {
      spanStart: string
      spanEnd: string
      windowRange: DateRange
      fetcher: (range: DateRange) => Promise<T>
      onApply: (range: DateRange, data: T) => void
      isMounted: () => boolean
    }): Promise<T | null> {
      const { spanStart, spanEnd, windowRange, fetcher, onApply, isMounted } = params
      if (isSpanCovered(loadedRanges, spanStart, spanEnd)) {
        return Promise.resolve(null)
      }

      const rangeKey = `${windowRange.startDate}:${windowRange.endDate}`
      const existing = inFlightPromises.get(rangeKey)
      if (existing) {
        return existing
      }

      const requestGeneration = generation
      const promise = fetcher(windowRange)
        .then((data) => {
          // Ignore stale responses superseded by a newer mutation invalidation or unmount
          if (!isMounted() || requestGeneration !== generation) {
            return null
          }
          loadedRanges = mergeDateRanges([...loadedRanges, windowRange])
          onApply(windowRange, data)
          return data
        })
        .catch(() => null)
        .finally(() => {
          if (inFlightPromises.get(rangeKey) === promise) {
            inFlightPromises.delete(rangeKey)
          }
        })

      inFlightPromises.set(rangeKey, promise)
      return promise
    },
    invalidateAndRefetch(params: {
      windowRange: DateRange
      fetcher: (range: DateRange) => Promise<T>
      onApply: (range: DateRange, data: T) => void
      isMounted: () => boolean
    }): Promise<T | null> {
      const { windowRange, fetcher, onApply, isMounted } = params
      // Bump generation so any older in-flight responses are discarded
      generation += 1
      inFlightPromises.clear()
      const requestGeneration = generation

      const rangeKey = `${windowRange.startDate}:${windowRange.endDate}`
      const promise = fetcher(windowRange)
        .then((data) => {
          if (!isMounted() || requestGeneration !== generation) {
            return null
          }
          loadedRanges = mergeDateRanges([...loadedRanges, windowRange])
          onApply(windowRange, data)
          return data
        })
        .catch(() => null)
        .finally(() => {
          if (inFlightPromises.get(rangeKey) === promise) {
            inFlightPromises.delete(rangeKey)
          }
        })

      inFlightPromises.set(rangeKey, promise)
      return promise
    },
  }
}
