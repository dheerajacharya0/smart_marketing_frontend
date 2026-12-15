// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

/** The "Suggest replies" button above the composer, with the API mocked. */

const api = vi.hoisted(() => ({ suggestReplies: vi.fn() }))
vi.mock("@/services/api", () => api)
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))

import { ReplySuggestions } from "./reply-suggestions"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderIt(onPick = vi.fn()) {
  render(<ReplySuggestions accountId="acc" conversationId="c1" onPick={onPick} />)
  return onPick
}

describe("ReplySuggestions", () => {
  it("asks for nothing until clicked: each request uses the monthly quota", () => {
    renderIt()
    expect(api.suggestReplies).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: /suggest replies/i })).toBeTruthy()
  })

  it("shows the drafts and the month count, and puts a picked one in the composer", async () => {
    api.suggestReplies.mockResolvedValue({
      suggestions: ["Yes, we deliver to Pune!", "Which area of Pune?"],
      used: 5,
      limit: 200,
    })
    const onPick = renderIt()
    fireEvent.click(screen.getByRole("button", { name: /suggest replies/i }))

    await screen.findByText("Yes, we deliver to Pune!")
    expect(api.suggestReplies).toHaveBeenCalledWith("c1", "acc")
    expect(screen.getByText("5 of 200 this month")).toBeTruthy()
    expect(screen.getByText(/fill any \[placeholders\]/)).toBeTruthy()

    fireEvent.click(screen.getByText("Which area of Pune?"))
    expect(onPick).toHaveBeenCalledWith("Which area of Pune?")
    // Picked: the list closes, nothing was sent from here.
    expect(screen.queryByText("Yes, we deliver to Pune!")).toBeNull()
  })

  it("shows no count on an unlimited plan", async () => {
    api.suggestReplies.mockResolvedValue({ suggestions: ["Sure"], used: 9, limit: null })
    renderIt()
    fireEvent.click(screen.getByRole("button", { name: /suggest replies/i }))
    await screen.findByText("Sure")
    expect(screen.queryByText(/this month/)).toBeNull()
  })

  it("hides the drafts on dismiss", async () => {
    api.suggestReplies.mockResolvedValue({ suggestions: ["Sure"], used: 1, limit: 200 })
    renderIt()
    fireEvent.click(screen.getByRole("button", { name: /suggest replies/i }))
    await screen.findByText("Sure")
    fireEvent.click(screen.getByRole("button", { name: /hide suggestions/i }))
    expect(screen.queryByText("Sure")).toBeNull()
  })

  it("hands a failure (including the plan cap) to the plan-limit toast", async () => {
    const error = new Error("Your starter plan includes 200 AI reply suggestions a month.")
    api.suggestReplies.mockRejectedValue(error)
    renderIt()
    fireEvent.click(screen.getByRole("button", { name: /suggest replies/i }))
    await waitFor(() => expect(toastActionError).toHaveBeenCalledWith(error, expect.any(String)))
    // The button is usable again.
    expect(
      (screen.getByRole("button", { name: /suggest replies/i }) as HTMLButtonElement).disabled,
    ).toBe(false)
  })
})
