// Shared helpers for analytics charts.

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

// Backend timelines are sparse (all-zero buckets omitted) — recharts needs a
// continuous series, so fill the gaps with zero rows. Buckets are UTC ISO
// strings; step by hour or UTC day.
export function fillBuckets<T extends { bucket: string }>(
  points: T[],
  interval: "hour" | "day",
  zero: Omit<T, "bucket">,
  range?: { from: string | Date; to: string | Date }
): T[] {
  if (points.length === 0 && !range) return []
  const step = interval === "hour" ? HOUR_MS : DAY_MS

  const floor = (ms: number) => Math.floor(ms / step) * step
  const start = floor(
    range ? new Date(range.from).getTime() : new Date(points[0].bucket).getTime()
  )
  const end = floor(
    range ? new Date(range.to).getTime() : new Date(points[points.length - 1].bucket).getTime()
  )
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return points

  const byBucket = new Map(points.map((p) => [floor(new Date(p.bucket).getTime()), p]))
  const filled: T[] = []
  // Cap the fill so a bad range can't generate an unbounded array
  const maxBuckets = interval === "hour" ? 24 * 92 : 400
  for (let t = start, i = 0; t <= end && i < maxBuckets; t += step, i++) {
    filled.push(byBucket.get(t) ?? ({ ...zero, bucket: new Date(t).toISOString() } as T))
  }
  return filled
}

/** How many buckets one bar may hold, smallest first. */
const STEPS = { hour: [1, 3, 6, 12, 24, 48, 168], day: [1, 7, 28] } as const

/** What one bar stands for, said under the chart. Null when it is a single hour or day. */
const STEP_WORDS: Record<"hour" | "day", Record<number, string>> = {
  hour: { 3: "3 hours", 6: "6 hours", 12: "12 hours", 24: "24 hours", 48: "2 days", 168: "7 days" },
  day: { 7: "7 days", 28: "28 days" },
}

/**
 * Adds neighbouring buckets together when there are more than `most`: bars for
 * ninety days on a phone are thinner than a hair. Counted back from the newest,
 * so only the oldest bar can hold less than the others. `until` is the last
 * bucket in the bar.
 */
export function joinBuckets<K extends string, V extends string>(
  points: readonly (Record<K, string> & Record<V, number>)[],
  interval: "hour" | "day",
  most: number,
  key: K,
  sums: readonly V[]
): { points: (Record<K, string> & Record<V, number> & { until: string })[]; each: string | null } {
  const steps = STEPS[interval]
  const step = steps.find((s) => Math.ceil(points.length / s) <= most) ?? steps[steps.length - 1]
  const joined = []
  for (let end = points.length; end > 0; end -= step) {
    const part = points.slice(Math.max(0, end - step), end)
    const bar = { ...part[0], until: part[part.length - 1][key] }
    for (const sum of sums) {
      ;(bar as Record<V, number>)[sum] = part.reduce<number>((total, p) => total + Number(p[sum] ?? 0), 0)
    }
    joined.unshift(bar)
  }
  return { points: joined, each: STEP_WORDS[interval][step] ?? null }
}

// Axis/tooltip formatters — buckets are UTC, rendered in the user's local zone.
/** `long`: hours over more than a day, where "9 AM" alone could be any day. */
export function bucketTickFormatter(interval: "hour" | "day", long = false) {
  return (iso: string) => {
    const d = new Date(iso)
    if (interval === "day") return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    return long
      ? d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric" })
      : d.toLocaleTimeString(undefined, { hour: "numeric" })
  }
}

/** With `until`, a bar that holds more than one bucket says where it ends too. */
export function bucketLabelFormatter(interval: "hour" | "day") {
  const say = (d: Date) =>
    interval === "hour"
      ? d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric" })
      : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
  return (iso: string, until?: string) => {
    const from = say(new Date(iso))
    if (!until || until === iso) return from
    // An hour bucket runs to the end of its hour; a day is named whole.
    const end = new Date(until)
    return `${from} to ${say(interval === "hour" ? new Date(end.getTime() + HOUR_MS) : end)}`
  }
}

// Range ≤ 3 days gets hourly buckets, otherwise daily.
export function intervalForRange(from: Date, to: Date): "hour" | "day" {
  return to.getTime() - from.getTime() <= 3 * DAY_MS ? "hour" : "day"
}
