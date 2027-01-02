import { describe, expect, it } from "vitest"
import { scaleLabel } from "./chart-fx"

describe("scaleLabel", () => {
  it("never gives two lines of one scale the same label", () => {
    for (const top of [0.0004, 0.004, 0.14, 0.99, 1, 3, 9.9, 10, 75, 950, 1400, 30_000, 120_000, 4_500_000]) {
      const label = scaleLabel(top)
      const lines = [0, 0.25, 0.5, 0.75, 1].map((part) => label(top * part))
      expect(new Set(lines).size, `${top}: ${lines.join(" ")}`).toBe(5)
    }
  })

  it("keeps big numbers short and copes with an empty chart", () => {
    expect(scaleLabel(Infinity)(120_000).length).toBeLessThanOrEqual(4)
    expect(scaleLabel(0)(0)).toBe("0")
  })
})
