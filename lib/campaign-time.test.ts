import { describe, expect, it } from "vitest"
import { campaignTime } from "./campaign-time"

const now = new Date(2026, 11, 30, 15, 0).getTime()
const at = (...parts: [number, number, number, number, number]) => campaignTime(new Date(...parts).toISOString(), now)

describe("campaignTime", () => {
  it("reads like a chat's time once the campaign has gone out", () => {
    expect(at(2026, 11, 29, 23, 59)).toBe("Yesterday")
    expect(at(2026, 11, 30, 9, 5)).toMatch(/9:05/)
  })

  it("shows the clock for later today, and never a clock alone for another day", () => {
    expect(at(2026, 11, 30, 23, 30)).toMatch(/30/)
    expect(at(2026, 11, 31, 0, 5)).toBe("Tomorrow")
  })

  it("names the year only when it is another one", () => {
    expect(at(2027, 0, 14, 10, 0)).toMatch(/2027/)
    expect(campaignTime(new Date(2027, 0, 20).toISOString(), new Date(2027, 0, 2).getTime())).not.toMatch(/2027/)
  })

  it("shows nothing for a broken date", () => {
    expect(campaignTime("nonsense", now)).toBe("")
  })
})
