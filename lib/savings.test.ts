import { describe, expect, it } from "vitest"
import { COMPETITORS, CONVERSZIO, formatInr, markupPercent, META_RATES_INR, monthlyTotal } from "./savings"

describe("price comparison", () => {
  it("prices our messages at Meta's rate, nothing added", () => {
    expect(markupPercent(CONVERSZIO)).toBe(0)
    expect(monthlyTotal(CONVERSZIO, 10_000)).toBeCloseTo(CONVERSZIO.plan + 10_000 * META_RATES_INR.marketing)
  })

  it("works out what each tool adds from its published rate", () => {
    expect(COMPETITORS.map((c) => [c.name, markupPercent(c)])).toEqual([
      ["WATI", 20],
      ["AiSensy", 26],
      ["Interakt", 11],
      ["Gallabox", 15],
    ])
  })

  it("only makes a claim the figures support: every tool named costs more", () => {
    // If a re-check breaks this, the table needs rewording, not just new numbers.
    for (const c of COMPETITORS) {
      for (const messages of [0, 1_000, 10_000, 100_000]) {
        expect(monthlyTotal(c, messages)).toBeGreaterThan(monthlyTotal(CONVERSZIO, messages))
      }
    }
  })
})

describe("formatInr", () => {
  it("uses Indian grouping and no paise", () => {
    expect(formatInr(123456.7)).toBe("₹1,23,457")
  })
})
