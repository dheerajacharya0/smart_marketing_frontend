// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

const api = vi.hoisted(() => ({ draftSegmentWithAi: vi.fn() }))
vi.mock("@/services/api", () => api)

import { leaveAudienceAsk } from "@/lib/audience-ask"
import { AiSegmentPrompt, MAX_AI_PROMPT_CHARS } from "./ai-segment-prompt"

const rules = { combinator: "and" as const, conditions: [{ type: "tag" as const, operator: "has" as const, value: "vip" }] }

function setup(canUndo = false) {
  const onApply = vi.fn()
  const onUndo = vi.fn()
  render(<AiSegmentPrompt accountId="acc-1" onApply={onApply} onUndo={onUndo} canUndo={canUndo} />)
  const box = screen.getByLabelText(/Describe who you want/)
  const button = screen.getByRole("button", { name: /Fill the rules/ })
  return { onApply, onUndo, box, button }
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe("AiSegmentPrompt", () => {
  it("sends the trimmed description and applies the rules with the suggested name", async () => {
    api.draftSegmentWithAi.mockResolvedValue({ rules, name: "VIPs", notes: [], used: 3, limit: 50 })
    const { onApply, box, button } = setup()
    fireEvent.change(box, { target: { value: "  my vip customers  " } })
    fireEvent.click(button)
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(rules, "VIPs"))
    expect(api.draftSegmentWithAi).toHaveBeenCalledWith("acc-1", "my vip customers")
    expect(await screen.findByText("3 of 50 AI segment drafts used this month")).toBeTruthy()
  })

  it("answers an ask left by the campaigns page, once", async () => {
    api.draftSegmentWithAi.mockResolvedValue({ rules, name: "VIPs", notes: [], used: 1, limit: 50 })
    leaveAudienceAsk("vips in Pune")
    const { onApply, box } = setup()
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(rules, "VIPs"))
    expect((box as HTMLTextAreaElement).value).toBe("vips in Pune")
    cleanup()
    setup()
    expect(api.draftSegmentWithAi).toHaveBeenCalledTimes(1)
  })

  it("shows what was left out", async () => {
    api.draftSegmentWithAi.mockResolvedValue({
      rules,
      name: "VIPs",
      notes: ["There is no order data."],
      used: 1,
      limit: null,
    })
    const { box, button } = setup()
    fireEvent.change(box, { target: { value: "vips who spent a lot" } })
    fireEvent.click(button)
    expect(await screen.findByText("There is no order data.")).toBeTruthy()
    expect(screen.getByText("1 AI segment drafts used this month")).toBeTruthy()
  })

  it("changes nothing when the AI found no rules, and says so", async () => {
    api.draftSegmentWithAi.mockResolvedValue({
      rules: null,
      name: "",
      notes: ["There is no order data."],
      used: 2,
      limit: 50,
    })
    const { onApply, box, button } = setup()
    fireEvent.change(box, { target: { value: "big spenders" } })
    fireEvent.click(button)
    expect(await screen.findByText(/couldn.t turn that into rules, so nothing changed/)).toBeTruthy()
    expect(onApply).not.toHaveBeenCalled()
  })

  it("shows the backend's error, such as the monthly limit", async () => {
    api.draftSegmentWithAi.mockRejectedValue(new Error("Your Starter plan includes 50 AI segment drafts a month"))
    const { onApply, box, button } = setup()
    fireEvent.change(box, { target: { value: "vip customers" } })
    fireEvent.click(button)
    expect(await screen.findByText(/includes 50 AI segment drafts a month/)).toBeTruthy()
    expect(onApply).not.toHaveBeenCalled()
  })

  it("won't send a description that is too short or too long", () => {
    const { box, button } = setup()
    fireEvent.change(box, { target: { value: " a " } })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(box, { target: { value: "x".repeat(MAX_AI_PROMPT_CHARS + 1) } })
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(`${MAX_AI_PROMPT_CHARS + 1}/${MAX_AI_PROMPT_CHARS} characters`)).toBeTruthy()
    fireEvent.click(button)
    expect(api.draftSegmentWithAi).not.toHaveBeenCalled()
  })

  it("sends with Ctrl+Enter", async () => {
    api.draftSegmentWithAi.mockResolvedValue({ rules, name: "VIPs", notes: [], used: 1, limit: 50 })
    const { onApply, box } = setup()
    fireEvent.change(box, { target: { value: "vip customers" } })
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true })
    await waitFor(() => expect(onApply).toHaveBeenCalled())
  })

  it("offers Undo only when the builder says it can", () => {
    const first = setup(false)
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull()
    cleanup()
    const second = setup(true)
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }))
    expect(second.onUndo).toHaveBeenCalled()
    expect(first.onUndo).not.toHaveBeenCalled()
  })
})
