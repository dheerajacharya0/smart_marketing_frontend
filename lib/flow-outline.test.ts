import { describe, expect, it } from "vitest"
import { buttonsOf, flowOpening, flowOutline, startsWhen } from "./flow-outline"

describe("flowOutline", () => {
  it("numbers steps in the order a customer reaches them and names each way on", () => {
    const steps = flowOutline({
      entryNodeId: "a",
      nodes: [
        { id: "z", type: "end" },
        { id: "a", type: "buttons", text: "Need?", buttons: [{ title: "Buy", next: "q" }, { title: "Stop" }], fallbackNext: "z" },
        { id: "q", type: "question", text: "Which?", variable: "item", next: "c" },
        { id: "c", type: "condition", branches: [{ variable: "item", operator: "equals", value: "lamp", next: "z" }] },
        { id: "lost", type: "message", text: "never" },
      ],
    })
    expect(steps.map((s) => s.id)).toEqual(["a", "q", "z", "c"])
    expect(steps[0].exits).toEqual([
      { label: 'Taps "Buy"', to: 2 },
      { label: 'Taps "Stop"', to: null },
      { label: "Writes something else", to: 3 },
    ])
    expect(steps[3].exits).toEqual([
      { label: "item is lamp", to: 3 },
      { label: "Anything else", to: null },
    ])
  })

  it("survives a loop, a missing step and no definition", () => {
    expect(
      flowOutline({ entryNodeId: "a", nodes: [{ id: "a", type: "message", text: "x", next: "a" }] }),
    ).toHaveLength(1)
    expect(flowOutline({ entryNodeId: "gone", nodes: [] })).toEqual([])
    expect(flowOutline(null)).toEqual([])
  })
})

describe("the opening of a chatbot", () => {
  const steps = flowOutline({
    entryNodeId: "a",
    nodes: [
      { id: "a", type: "buttons", text: "Need?", buttons: [{ title: "Buy", next: "q" }, { title: "Stop" }] },
      { id: "q", type: "question", text: "Which?", variable: "item", next: "a" },
    ],
  })

  it("follows the first way through, with what was tapped, and ends where it would go round", () => {
    expect(flowOpening(steps, 5).map((p) => [p.step.id, p.tapped])).toEqual([["a", null], ["q", "Buy"]])
    expect(flowOpening(steps, 1)).toHaveLength(1)
    expect(flowOpening([], 3)).toEqual([])
  })

  it("shows only real buttons", () => {
    expect(buttonsOf(steps[0])).toEqual(["Buy", "Stop"])
    expect(buttonsOf(steps[1])).toEqual([])
  })

  it("says what starts it", () => {
    expect(startsWhen({ triggerMatchType: "any", triggerKeywords: [] })).toBe("Someone writes anything")
    expect(startsWhen({ triggerMatchType: "exact", triggerKeywords: ["menu"] })).toBe("Someone writes only menu")
    expect(startsWhen({ triggerMatchType: "contains", triggerKeywords: ["hi", "menu"] })).toBe("Someone writes hi or menu")
  })
})
