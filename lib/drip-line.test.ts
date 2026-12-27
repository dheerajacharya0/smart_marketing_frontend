import { describe, expect, it } from "vitest"
import { waitingAtSteps, whenLabel } from "./drip-line"

describe("waitingAtSteps", () => {
  it("counts only people still in the series, by the message they wait for", () => {
    const at = (currentStepIndex: number, status: "active" | "completed" = "active") => ({ currentStepIndex, status })
    expect(waitingAtSteps([at(0), at(1), at(1), at(1, "completed"), at(5)], 3)).toEqual([1, 2, 0])
  })
})

describe("whenLabel", () => {
  it("reads as a point in time", () => {
    expect([0, 1, 5, 24, 168, 30].map(whenLabel)).toEqual(["Right away", "1 hour in", "5 hours in", "Day 1", "Day 7", "Day 1, 6 h"])
  })
})
