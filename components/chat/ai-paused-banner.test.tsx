// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

const api = vi.hoisted(() => ({ resumeAiAutoReply: vi.fn() }))
vi.mock("@/services/api", () => api)
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast }))

import { AiPausedBanner } from "./ai-paused-banner"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const show = (onResumed = vi.fn()) => {
  render(
    <AiPausedBanner
      conversationId="c1"
      accountId="acc-1"
      pausedUntil={new Date("2026-12-17T15:00:00Z")}
      onResumed={onResumed}
    />,
  )
  return onResumed
}

describe("AiPausedBanner", () => {
  it("says the AI handed the chat over", () => {
    show()
    expect(screen.getByText(/AI auto-reply handed this chat to your team/)).toBeTruthy()
  })

  it("resumes the AI for this chat", async () => {
    api.resumeAiAutoReply.mockResolvedValue({ id: "c1", aiHandoffAt: null })
    const onResumed = show()

    fireEvent.click(screen.getByRole("button", { name: "Resume AI" }))

    await waitFor(() => expect(onResumed).toHaveBeenCalled())
    expect(api.resumeAiAutoReply).toHaveBeenCalledWith("c1", "acc-1")
    expect(toast.success).toHaveBeenCalled()
  })

  it("keeps the banner and shows the error when resuming fails", async () => {
    api.resumeAiAutoReply.mockRejectedValue(new Error("Conversation not found"))
    const onResumed = show()

    fireEvent.click(screen.getByRole("button", { name: "Resume AI" }))

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Conversation not found"))
    expect(onResumed).not.toHaveBeenCalled()
    expect((screen.getByRole("button", { name: "Resume AI" }) as HTMLButtonElement).disabled).toBe(false)
  })
})
