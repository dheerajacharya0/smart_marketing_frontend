import { describe, expect, it } from "vitest"
import { replyWindow, windowEndOfRow } from "./reply-window"

const HOUR = 3_600_000
const now = 1_800_000_000_000

describe("replyWindow", () => {
  it("runs down from full to nothing", () => {
    expect(replyWindow(now + 24 * HOUR, now)).toEqual({ leftMs: 24 * HOUR, share: 1, urgent: false })
    expect(replyWindow(now + 3 * HOUR, now)).toEqual({ leftMs: 3 * HOUR, share: 0.125, urgent: true })
    expect(replyWindow(now, now)).toBeNull()
  })
  it("is unknown without an end", () => {
    expect(replyWindow(null, now)).toBeNull()
    expect(replyWindow(NaN, now)).toBeNull()
  })
})

describe("windowEndOfRow", () => {
  it("is known only while the customer wrote last", () => {
    const lastMessageAt = new Date(now)
    expect(windowEndOfRow({ lastMessageAt, lastMessageDirection: "inbound" })).toBe(now + 24 * HOUR)
    expect(windowEndOfRow({ lastMessageAt, lastMessageDirection: "outbound" })).toBeNull()
    expect(windowEndOfRow({ lastMessageAt, lastMessageDirection: null })).toBeNull()
    expect(windowEndOfRow({ lastMessageAt: new Date(0), lastMessageDirection: "inbound" })).toBeNull()
  })
})
