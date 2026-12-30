// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const api = vi.hoisted(() => ({ transcribeVoice: vi.fn(), getLinkPreview: vi.fn() }))
vi.mock("@/services/api", async (original) => ({ ...(await original<typeof import("@/services/api")>()), ...api }))
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { MessageBubble } from "./message-bubble"

let look: () => void
beforeEach(() => {
  api.transcribeVoice.mockReset()
  api.getLinkPreview.mockReset().mockResolvedValue({ url: "https://lamps.example/", title: "Blue lamps", description: "All of them", site: "lamps.example", image: null })
  const watching = new Set<() => void>()
  look = () => act(() => watching.forEach((see) => see()))
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      see: () => void
      constructor(seen: (entries: object[]) => void) {
        this.see = () => seen([{ isIntersecting: true }])
      }
      observe = () => void watching.add(this.see)
      disconnect = () => void watching.delete(this.see)
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const show = (message: Partial<ConversationMessage>) => {
  const client = new QueryClient()
  const bubble = (more: Partial<ConversationMessage>) => (
    <QueryClientProvider client={client}>
      <MessageBubble
        message={{ id: "m1", content: "", sender: "them", timestamp: new Date(), ...more }}
        contactName="Sample Meera"
        accountId="a1"
        conversationId="c1"
        isFirstOfGroup
        renderContent={(m) => m.content}
        canWrite
        flash={false}
        onOpenQuote={() => {}}
        onContact={() => {}}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(bubble(message))
  return (more: Partial<ConversationMessage>) => rerender(bubble(more))
}
const voice = (transcript?: string) => ({ media: { type: "audio" as const, link: "blob:x", voice: true, transcript } })

describe("a voice message as text", () => {
  it("is written out when asked, and the saved words take over", async () => {
    let answer: (words: object) => void = () => {}
    api.transcribeVoice.mockReturnValue(new Promise((done) => (answer = done)))
    const change = show(voice())
    const button = screen.getByRole("button", { name: "Show as text" })
    fireEvent.click(button)
    const busy = await screen.findByRole<HTMLButtonElement>("button", { name: "Writing it out…" })
    expect(busy.disabled).toBe(true)
    fireEvent.click(busy)
    expect(api.transcribeVoice.mock.calls).toEqual([["c1", "m1", "a1"]])
    await act(async () => answer({ transcript: "Two lamps" }))
    expect(await screen.findByText("Two lamps")).toBeTruthy()
    change(voice("Two lamps, please"))
    expect(screen.getByText("Two lamps, please")).toBeTruthy()
  })

  it("says why it couldn't, and tries again", async () => {
    api.transcribeVoice.mockRejectedValueOnce(new Error("Your plan includes 200 a month")).mockResolvedValueOnce({ transcript: "" })
    show(voice())
    fireEvent.click(screen.getByRole("button", { name: "Show as text" }))
    expect((await screen.findByRole("alert")).textContent).toContain("200 a month")
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByText("No words heard")).toBeTruthy()
  })

  it("folds a long one, and is only for a customer's voice", () => {
    show(voice(`${"word ".repeat(200)}end`))
    expect(screen.queryByText(/end$/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Read more" }))
    expect(screen.getByText(/end$/)).toBeTruthy()
    cleanup()
    show({ ...voice(), sender: "me" })
    show({ media: { type: "audio", link: "blob:x" } })
    expect(screen.queryByRole("button", { name: "Show as text" })).toBeNull()
  })
})

describe("a link's card", () => {
  it("loads once in view, and opens the link that was sent", async () => {
    show({ content: "see https://s.example/a, ok" })
    expect(api.getLinkPreview).not.toHaveBeenCalled()
    look()
    const card = await screen.findByRole("link", { name: /Blue lamps/ })
    expect(card.getAttribute("href")).toBe("https://s.example/a")
    expect(card.getAttribute("rel")).toContain("noopener")
  })

  it("is not there without a title, when it fails, or for other messages", async () => {
    api.getLinkPreview.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("404"))
    for (const id of ["m1", "m2"]) {
      show({ id, content: "https://s.example" })
      look()
      await waitFor(() => expect(api.getLinkPreview).toHaveBeenCalledTimes(Number(id[1])))
      expect(screen.getAllByRole("link")).toHaveLength(1)
      cleanup()
    }
    show({ content: "no link" })
    show({ id: "pending-1", content: "https://s.example" })
    show({ content: "https://s.example", deleted: true })
    show({ content: "https://s.example", templateName: "offer" })
    look()
    expect(api.getLinkPreview).toHaveBeenCalledTimes(2)
  })
})
