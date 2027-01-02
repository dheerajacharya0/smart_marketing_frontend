// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { forgetFlowAiDraft, leaveFlowAiDraft, noteParts, readFlowAiDraft, renameInNote } from "./flow-ai-draft"

const draft = {
  phoneNumberId: "p1",
  flow: { name: "Sample", description: "", triggerMatchType: "any" as const, triggerKeywords: [], definition: { entryNodeId: "", nodes: [] } },
  notes: ["Sample note"],
}

afterEach(() => {
  vi.restoreAllMocks()
  forgetFlowAiDraft()
})

describe("a chatbot handed to the builder", () => {
  it("is there again after a refresh, until it is forgotten", async () => {
    const id = leaveFlowAiDraft(draft)
    vi.resetModules()
    const fresh = await import("./flow-ai-draft")
    expect(fresh.readFlowAiDraft(id, "p1")).toMatchObject(draft)
    fresh.forgetFlowAiDraft()
    expect(fresh.readFlowAiDraft(id, "p1")).toBeNull()
  })

  it("has a new id each time, and opens by its own id and number only", () => {
    const first = leaveFlowAiDraft(draft)
    const second = leaveFlowAiDraft(draft)
    expect(second).not.toBe(first)
    expect(readFlowAiDraft(first, "p1")).toBeNull()
    expect(readFlowAiDraft(second, "p2")).toBeNull()
    expect(readFlowAiDraft(null, "p1")).toBeNull()
    expect(readFlowAiDraft(second, "p1")).toMatchObject(draft)
  })

  it("still opens when the browser refuses storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    expect(readFlowAiDraft(leaveFlowAiDraft(draft), "p1")).toMatchObject(draft)
  })
})

describe("the steps a note names", () => {
  const steps = new Set(["ask-date", "menu"])

  it("become links, when there is such a step", () => {
    expect(noteParts('Step "ask-date" uses "day". See step "menu" and step "gone".', steps)).toEqual([
      { text: 'Step "ask-date"', stepId: "ask-date" },
      { text: ' uses "day". See ' },
      { text: 'step "menu"', stepId: "menu" },
      { text: ' and step "gone".' },
    ])
    expect(noteParts("Add your address.", steps)).toEqual([{ text: "Add your address." }])
  })

  it("follow a step to its new name", () => {
    expect(renameInNote('At step "menu", "menu" stays', "menu", "$& start")).toBe('At step "$& start", "menu" stays')
    expect(renameInNote('At step "menu"', "other", "x")).toBe('At step "menu"')
  })
})
