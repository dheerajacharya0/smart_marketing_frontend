// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"

const { typing, toastError } = vi.hoisted(() => ({ typing: vi.fn(), toastError: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast: { error: toastError } }))
vi.mock("@/services/api", () => ({ getUserDataFromCookie: () => ({ id: "u1" }), sendTyping: typing, suggestReplies: vi.fn() }))
import { clearDrafts, readDrafts, saveDraft } from "@/lib/chat-drafts"
import { Composer } from "./composer"

const onSend = vi.fn()
const onFiles = vi.fn()
const onVoice = vi.fn()
const show = (id = "c1") =>
  render(
    <Composer
      accountId="a1"
      conversationId={id}
      canSuggest={false}
      onSend={onSend}
      onFiles={onFiles}
      onLink={() => {}}
      onInteractive={() => {}}
      onTemplate={() => {}}
      onVoice={onVoice}
      onSticker={async () => {}}
      onLocation={() => {}}
      onContact={() => {}}
      phoneNumberId="p1"
    />,
  )
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" })
const type = (value: string) => fireEvent.change(box(), { target: { value } })

beforeEach(() => {
  vi.useFakeTimers()
  window.localStorage.clear()
  onSend.mockReset().mockReturnValue(true)
  onFiles.mockReset()
  toastError.mockReset()
  typing.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("Composer drafts", () => {
  it("keeps the text on leaving and puts it back", () => {
    const { unmount } = show()
    type("half a reply")
    unmount()
    show()
    expect(box().value).toBe("half a reply")
  })

  it("does not come back after signing out, or over a newer one from another tab", () => {
    const { unmount } = show()
    type("private")
    act(() => void vi.advanceTimersByTime(500))
    clearDrafts()
    unmount()
    expect(readDrafts("u1")).toEqual({})

    saveDraft("u1", "c1", "old")
    const second = show()
    saveDraft("u1", "c1", "newer, from the other tab")
    second.unmount()
    expect(readDrafts("u1")).toEqual({ c1: "newer, from the other tab" })
  })

  it("is gone once sent", () => {
    show()
    type("hello")
    act(() => void vi.advanceTimersByTime(500))
    fireEvent.keyDown(box(), { key: "Enter" })
    expect(onSend).toHaveBeenCalledWith("hello")
    expect(box().value).toBe("")
    expect(readDrafts("u1")).toEqual({})
  })
})

describe("Composer sending", () => {
  it("keeps the text when it can't be sent, or is too long for WhatsApp", () => {
    show()
    onSend.mockReturnValue(false)
    type("hello")
    fireEvent.keyDown(box(), { key: "Enter" })
    expect(box().value).toBe("hello")

    onSend.mockClear()
    type("x".repeat(4100))
    fireEvent.keyDown(box(), { key: "Enter" })
    expect(onSend).not.toHaveBeenCalled()
    expect(box().value).toHaveLength(4100)
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining("Remove 4"))
  })

  it("Enter doesn't send with Shift, while composing a word, or a blank box", () => {
    show()
    type("  \n ")
    fireEvent.keyDown(box(), { key: "Enter" })
    type("नम")
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true })
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true })
    fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 })
    expect(onSend).not.toHaveBeenCalled()
  })

  it("says typing at most every 20 seconds, never for an empty box, and again after a send", () => {
    typing.mockRejectedValue(new Error("an older backend: 404"))
    show()
    type("")
    type(" ")
    expect(typing).not.toHaveBeenCalled()
    type("a")
    type("ab")
    expect(typing).toHaveBeenCalledTimes(1)
    act(() => void vi.advanceTimersByTime(20_000))
    type("abc")
    expect(typing).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(box(), { key: "Enter" })
    type("d")
    expect(typing).toHaveBeenCalledTimes(3)
  })

  it("says typing again once any message of ours went out, which cleared it on their phone", () => {
    const bar = (lastSentId: string) => (
      <Composer accountId="a1" conversationId="c1" canSuggest={false} lastSentId={lastSentId} onSend={onSend} onFiles={onFiles} onLink={() => {}} onInteractive={() => {}} onTemplate={() => {}}
      onVoice={onVoice}
      onSticker={async () => {}}
      onLocation={() => {}}
      onContact={() => {}}
      phoneNumberId="p1" />
    )
    const { rerender } = render(bar("m1"))
    type("a")
    type("ab")
    expect(typing).toHaveBeenCalledTimes(1)
    rerender(bar("the AI's answer"))
    type("abc")
    expect(typing).toHaveBeenCalledTimes(2)
  })

  it("attaches a pasted picture, but pastes text that comes with one", () => {
    show()
    const file = new File(["x"], "a.png", { type: "image/png" })
    fireEvent.paste(box(), { clipboardData: { files: [file], types: ["Files", "text/plain"] } })
    expect(onFiles).not.toHaveBeenCalled()
    fireEvent.paste(box(), { clipboardData: { files: [file], types: ["Files"] } })
    expect(onFiles).toHaveBeenCalledWith([file])
  })
})
