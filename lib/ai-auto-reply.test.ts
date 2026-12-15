import { describe, expect, it } from "vitest"
import { fromDayRows, hoursIssue, toDayRows } from "./ai-auto-reply"
import type { WeeklyHours } from "@/services/api"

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
