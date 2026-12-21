import { describe, expect, it } from "vitest"
import {
  aiPausedUntil,
  describeSource,
  displayAddress,
  duringHoursLabel,
  fromDayRows,
  handoffSummaryFor,
  hoursIssue,
  toDayRows,
  valueToWait,
  waitToValue,
} from "./ai-auto-reply"
import type { WeeklyHours } from "@/services/api"

describe("during business hours", () => {
  it("labels each choice", () => {
    expect(duringHoursLabel(null)).toBe("Don't reply: my team answers")
    expect(duringHoursLabel(0)).toBe("Reply right away")
    expect(duringHoursLabel(10)).toBe("Reply if no one answers in 10 min")
  })

  it("round-trips the select value, and reads junk as off", () => {
    for (const wait of [null, 0, 5, 30]) expect(valueToWait(waitToValue(wait))).toBe(wait)
    expect(waitToValue(null)).toBe("off")
    expect(valueToWait("")).toBeNull()
    expect(valueToWait("abc")).toBeNull()
    expect(valueToWait("-5")).toBeNull()
    expect(valueToWait("1.5")).toBeNull()
  })
})

const hours: WeeklyHours = {
  mon: [{ start: "09:00", end: "18:00" }],
  tue: [
    { start: "10:00", end: "13:00" },
    { start: "14:00", end: "19:00" },
  ],
  wed: [],
  thu: [{ start: "09:00", end: "18:00" }],
  fri: [{ start: "09:00", end: "18:00" }],
  sat: [{ start: "09:00", end: "18:00" }],
  sun: [],
}

describe("AI auto-reply hours editor", () => {
  it("shows each day as open with its times, or closed", () => {
    const rows = toDayRows(hours)
    expect(rows).toHaveLength(7)
    expect(rows[0]).toEqual({ day: "mon", open: true, start: "09:00", end: "18:00" })
    expect(rows[2].open).toBe(false)
    expect(rows[6].day).toBe("sun")
  })

  it("never shortens a split day: shows first start to last end", () => {
    expect(toDayRows(hours)[1]).toMatchObject({ start: "10:00", end: "19:00" })
  })

  it("round-trips back to weekly hours", () => {
    const back = fromDayRows(toDayRows(hours))
    expect(back.mon).toEqual([{ start: "09:00", end: "18:00" }])
    expect(back.wed).toEqual([])
    expect(Object.keys(back)).toHaveLength(7)
  })

  it("flags a closing time before the opening time, ignoring closed days", () => {
    const rows = toDayRows(hours)
    expect(hoursIssue(rows)).toBeNull()
    rows[0] = { ...rows[0], start: "18:00", end: "09:00" }
    expect(hoursIssue(rows)).toMatch(/Monday: closing time/)
    rows[0] = { ...rows[0], open: false }
    expect(hoursIssue(rows)).toBeNull()
    rows[3] = { ...rows[3], end: "" }
    expect(hoursIssue(rows)).toMatch(/Thursday: enter/)
  })
})

describe("aiPausedUntil", () => {
  const at = new Date("2026-12-16T15:00:00Z")
  const hour = 60 * 60 * 1000

  it("is paused for a day after a handoff", () => {
    const until = aiPausedUntil([at.toISOString()], at.getTime() + hour)
    expect(until?.toISOString()).toBe("2026-12-17T15:00:00.000Z")
  })

  it("is not paused once the day is over", () => {
    expect(aiPausedUntil([at.toISOString()], at.getTime() + 24 * hour)).toBeNull()
  })

  it("is not paused with no handoff", () => {
    expect(aiPausedUntil([null, undefined], at.getTime())).toBeNull()
    expect(aiPausedUntil([], at.getTime())).toBeNull()
  })

  it("ignores a value that is not a date", () => {
    expect(aiPausedUntil(["not a date"], at.getTime())).toBeNull()
  })

  it("uses the latest handoff, including one that arrived in realtime", () => {
    const later = new Date(at.getTime() + 2 * hour)
    const until = aiPausedUntil([at.toISOString(), later], at.getTime() + 3 * hour)
    expect(until?.getTime()).toBe(later.getTime() + 24 * hour)
  })

  it("is not paused after a resume, until the AI hands over again", () => {
    const resumedAt = at.getTime() + hour
    expect(aiPausedUntil([at], at.getTime() + 2 * hour, resumedAt)).toBeNull()
    const again = new Date(at.getTime() + 3 * hour)
    expect(aiPausedUntil([at, again], at.getTime() + 4 * hour, resumedAt)?.getTime()).toBe(
      again.getTime() + 24 * hour,
    )
  })
})

describe("displayAddress", () => {
  it("shows a website address short", () => {
    expect(displayAddress("https://www.shop.example.com/")).toBe("shop.example.com")
    expect(displayAddress("http://shop.example.com/menu/?veg=1")).toBe("shop.example.com/menu?veg=1")
    expect(displayAddress("not a url")).toBe("not a url")
  })
})

describe("describeSource", () => {
  it("says pages, characters and, for a website, when it was read", () => {
    expect(
      describeSource(
        { kind: "website", pages: 4, chars: 12300, fetchedAt: "2026-12-16T09:35:00.000Z" },
        "Asia/Kolkata",
      ),
    ).toBe("4 pages · 12,300 characters · read 16 Dec, 3:05 pm")
    expect(describeSource({ kind: "pdf", pages: 1, chars: 900, fetchedAt: "2026-12-16T09:35:00.000Z" })).toBe(
      "1 page · 900 characters",
    )
    expect(describeSource({ kind: "website", pages: 2, chars: 10, fetchedAt: "garbage" })).toBe(
      "2 pages · 10 characters",
    )
  })

  it("counts a website's photos, when the backend says", () => {
    expect(describeSource({ kind: "website", pages: 2, chars: 10, fetchedAt: null, photos: 1 })).toBe(
      "2 pages · 10 characters · 1 photo",
    )
    expect(describeSource({ kind: "website", pages: 2, chars: 10, fetchedAt: null, photos: 0 })).toBe(
      "2 pages · 10 characters · 0 photos",
    )
    expect(describeSource({ kind: "pdf", pages: 2, chars: 10, fetchedAt: null, photos: 0 })).toBe(
      "2 pages · 10 characters",
    )
  })
})

describe("handoffSummaryFor", () => {
  const at = "2026-12-21T10:00:00.000Z"

  it("uses the saved summary when no handoff came over the socket", () => {
    expect(handoffSummaryFor({ aiHandoffAt: at, aiHandoffSummary: " Wants a refund. " }, null)).toBe("Wants a refund.")
    expect(handoffSummaryFor({ aiHandoffAt: at, aiHandoffSummary: "  " }, null)).toBeNull()
    expect(handoffSummaryFor(undefined, null)).toBeNull()
  })

  it("uses the live handoff's summary when it is as new or newer", () => {
    const saved = { aiHandoffAt: at, aiHandoffSummary: "Old ask." }
    expect(handoffSummaryFor(saved, { at: new Date(at), summary: "New ask." })).toBe("New ask.")
    expect(handoffSummaryFor(saved, { at: new Date("2026-12-21T11:00:00Z"), summary: null })).toBeNull()
    expect(handoffSummaryFor({}, { at: new Date(at), summary: "New ask." })).toBe("New ask.")
  })

  it("keeps the saved summary when the live handoff is older", () => {
    expect(
      handoffSummaryFor(
        { aiHandoffAt: at, aiHandoffSummary: "Latest ask." },
        { at: new Date("2026-12-21T09:00:00Z"), summary: "Earlier ask." },
      ),
    ).toBe("Latest ask.")
  })
})
