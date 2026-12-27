import { describe, expect, it, vi } from "vitest"

vi.mock("@/services/api", () => ({ HOURS_WEEKDAYS: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }))

import { isOpenAt, whoAnswers } from "./who-answers"

const day = [{ start: "09:00", end: "18:00" }]
const hours = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [], sun: [] }
// A Wednesday: 10:30 and 21:30 in Kolkata.
const MORNING = Date.UTC(2026, 11, 23, 5, 0)
const NIGHT = Date.UTC(2026, 11, 23, 16, 0)
const ai = { enabled: true, planAllows: true, hours, timeZone: "Asia/Kolkata", duringHoursWaitMinutes: 5, usage: null }
const base = { ai, aiPaused: false, assigneeId: null, assigneeName: null, currentUserId: "u1", now: NIGHT }

describe("isOpenAt", () => {
  it("reads the hours on the business's own clock", () => {
    expect(isOpenAt(hours, "Asia/Kolkata", MORNING)).toBe(true)
    expect(isOpenAt(hours, "Asia/Kolkata", NIGHT)).toBe(false)
    expect(isOpenAt(hours, "America/New_York", NIGHT)).toBe(true)
  })
})

describe("whoAnswers", () => {
  it("is the AI outside hours, and after a wait inside them", () => {
    expect(whoAnswers(base)).toEqual({ by: "ai", waitMinutes: null })
    expect(whoAnswers({ ...base, now: MORNING })).toEqual({ by: "ai", waitMinutes: 5 })
    expect(whoAnswers({ ...base, now: MORNING, ai: { ...ai, duringHoursWaitMinutes: null } })).toBeNull()
  })
  it("is a person once the chat is theirs", () => {
    expect(whoAnswers({ ...base, assigneeId: "u1" })).toEqual({ by: "you", canHandBack: true })
    expect(whoAnswers({ ...base, assigneeId: "u1", ai: null })).toEqual({ by: "you", canHandBack: false })
    expect(whoAnswers({ ...base, assigneeId: "u2", assigneeName: "Asha" })).toEqual({ by: "teammate", name: "Asha" })
  })
  it("never claims the AI is answering when it can't", () => {
    expect(whoAnswers({ ...base, aiPaused: true })).toBeNull()
    expect(whoAnswers({ ...base, windowClosed: true })).toBeNull()
    expect(whoAnswers({ ...base, ai: { ...ai, enabled: false } })).toBeNull()
    expect(whoAnswers({ ...base, ai: { ...ai, planAllows: false } })).toBeNull()
    const usage = { used: 10, limit: 10, replies: 9, handoffs: 1, resetsOn: "2027-01-01" }
    expect(whoAnswers({ ...base, ai: { ...ai, usage } })).toBeNull()
  })
})
