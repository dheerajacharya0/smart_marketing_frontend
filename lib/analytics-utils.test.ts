import { describe, expect, it } from "vitest"
import { bucketLabelFormatter, bucketTickFormatter, joinBuckets } from "./analytics-utils"

const DAY = 86_400_000
const days = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ bucket: new Date(Date.UTC(2026, 0, 1) + i * DAY).toISOString(), sent: 1 }))
const join = (n: number, most = 31) => joinBuckets(days(n), "day", most, "bucket", ["sent"])

describe("joinBuckets", () => {
  it("leaves a range that fits alone", () => {
    const { points, each } = join(31)
    expect(points).toHaveLength(31)
    expect(each).toBeNull()
    expect(points[4].until).toBe(points[4].bucket)
  })

  it("loses nothing, whatever the length", () => {
    for (const n of [0, 1, 31, 32, 90, 91, 366, 2208]) {
      const source = days(n)
      const { points } = join(n)
      expect(points.reduce((sum, p) => sum + p.sent, 0)).toBe(n)
      if (!n) continue
      expect(points[0].bucket).toBe(source[0].bucket)
      expect(points[points.length - 1].until).toBe(source[n - 1].bucket)
    }
  })

  it("puts the short bar first, so the newest is whole", () => {
    const { points, each } = join(90)
    expect(each).toBe("7 days")
    expect(points.map((p) => p.sent)).toEqual([6, ...Array(12).fill(7)])
  })

  it("keeps hours within the limit", () => {
    const { points, each } = joinBuckets(days(100), "hour", 24, "bucket", ["sent"])
    expect(points.length).toBeLessThanOrEqual(24)
    expect(each).toBe("6 hours")
  })

  it("does not change what it was given", () => {
    const source = days(90)
    joinBuckets(source, "day", 31, "bucket", ["sent"])
    expect(source.every((p) => p.sent === 1)).toBe(true)
  })
})

describe("labels", () => {
  it("names the end only of a bar that holds more than one bucket", () => {
    const say = bucketLabelFormatter("day")
    const [a, b] = days(2).map((d) => d.bucket)
    expect(say(a, a)).toBe(say(a))
    expect(say(a, b)).toBe(`${say(a)} to ${say(b)}`)
  })

  it("adds the day to an hour once the chart is longer than one", () => {
    const at = days(1)[0].bucket
    expect(bucketTickFormatter("hour", true)(at)).not.toBe(bucketTickFormatter("hour")(at))
  })
})
