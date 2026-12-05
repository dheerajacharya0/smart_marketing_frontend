import { describe, expect, it } from "vitest"
import { isUnreachable, unreachableExplanation } from "@/lib/contact-reachability"

describe("isUnreachable", () => {
  it("needs two failures in a row", () => {
    expect(isUnreachable({ undeliverableCount: 0 })).toBe(false)
    expect(isUnreachable({ undeliverableCount: 1 })).toBe(false)
    expect(isUnreachable({ undeliverableCount: 2 })).toBe(true)
    expect(isUnreachable({ undeliverableCount: 4 })).toBe(true)
  })

  // A backend that predates the field.
  it("treats a missing count as reachable", () => {
    expect(isUnreachable({})).toBe(false)
  })
})

describe("unreachableExplanation", () => {
  it("says how many failed", () => {
    expect(unreachableExplanation({ undeliverableCount: 3 })).toContain("last 3 messages")
  })
})
