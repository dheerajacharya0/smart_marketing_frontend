// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { BarRows, ShareBar, barWidth } from "./share-bar"

afterEach(cleanup)

describe("barWidth", () => {
  it("is the share of the biggest", () => expect(barWidth(25, 50)).toBe(50))
  it("never leaves its track", () => {
    expect(barWidth(120, 100)).toBe(100)
    expect(barWidth(-5, 100)).toBe(0)
  })
  it("draws nothing it can't work out", () => {
    for (const [value, max] of [[0, 0], [5, 0], [5, -1], [NaN, 10], [5, NaN]]) expect(barWidth(value, max)).toBe(0)
  })
})

describe("ShareBar", () => {
  it("keeps its place in the row with nothing to fill", () => {
    const { container } = render(<ShareBar value={0} max={10} />)
    expect(container.firstElementChild).not.toBeNull()
    expect(container.firstElementChild?.children).toHaveLength(0)
  })
})

describe("BarRows", () => {
  it("says every number as text, with the bar hidden from screen readers", () => {
    const { container } = render(<BarRows rows={[{ label: "Sent", value: "1,942", share: 100, note: "All of them" }]} />)
    expect(screen.getByText("Sent").tagName).toBe("DT")
    expect(screen.getByText("1,942").tagName).toBe("DD")
    expect(screen.getByText("All of them")).toBeTruthy()
    expect(container.querySelectorAll("[aria-hidden]")).toHaveLength(1)
  })
})
