// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"

const api = vi.hoisted(() => ({
  getChatMessages: vi.fn(),
  reactToMessage: vi.fn(),
  starMessage: vi.fn(),
  markChatConversationRead: vi.fn(),
}))
const { socket, toastError } = vi.hoisted(() => ({
  socket: { message: (() => {}) as (m: unknown) => void },
  toastError: vi.fn(),
}))
vi.mock("react-hot-toast", () => ({ toast: { error: toastError } }))
vi.mock("@/services/api", async (original) => ({ ...(await original<typeof import("@/services/api")>()), ...api }))
vi.mock("@/hooks/use-chat-socket", () => ({
  useChatSocket: (_: string, message: (m: unknown) => void) => {
    socket.message = message
  },
}))
import { useChatMessages } from "./use-chat-messages"

const at = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * 1000).toISOString()
const text = (n: number, more = {}) => ({
  id: `e${n}`, direction: "inbound", waMessageId: `w${n}`, receivedAt: at(n), payload: { text: { body: `t${n}` } }, ...more,
})
const ourReaction = (n: number, to: string, emoji: string) => ({
  id: `r${n}`, direction: "outbound", messageType: "reaction", waMessageId: `wr${n}`, receivedAt: at(n), payload: { reaction: { message_id: to, emoji } },
})
/** The chat as the backend has it, oldest first. */
let stored: ReturnType<typeof text>[] = []
const arrives = (type: "message" | "status", event: object) => act(async () => socket.message({ type, conversation: { id: "c1" }, event }))

const open = async () => {
  const client = new QueryClient()
  const { result } = renderHook(() => useChatMessages("c1", "a1"), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  await waitFor(() => expect(result.current.loading).toBe(false))
  return { now: () => result.current, find: (id: string) => result.current.messages.find((m) => m.id === id) }
}

beforeEach(() => {
  stored = [text(1), text(2)]
  Object.values(api).forEach((f) => f.mockReset().mockResolvedValue(undefined))
  api.getChatMessages.mockImplementation(async (_c: string, _a: string, before?: string, limit = 50) =>
    stored.filter((e) => !before || e.receivedAt < before).reverse().slice(0, limit),
  )
  toastError.mockReset()
})
afterEach(cleanup)

describe("reacting", () => {
  it("shows at once, and the stored row takes over without a flicker or a second emoji", async () => {
    let answer = () => {}
    api.reactToMessage.mockReturnValue(new Promise<void>((done) => (answer = done)))
    const chat = await open()
    act(() => void chat.now().react(chat.find("e1")!, "👍"))
    expect(chat.find("e1")!.reactions).toEqual([{ sender: "me", emoji: "👍" }])
    const row = ourReaction(3, "w1", "👍")
    stored.push(row as never)
    await arrives("message", row)
    await act(async () => answer())
    expect(chat.find("e1")!.reactions).toEqual([{ sender: "me", emoji: "👍" }])
    expect(chat.now().messages).toHaveLength(2)
  })

  it("goes back to the one before when it can't be sent", async () => {
    stored.push(ourReaction(3, "w1", "👍") as never)
    const chat = await open()
    api.reactToMessage.mockRejectedValue(new Error("no"))
    await act(() => chat.now().react(chat.find("e1")!, ""))
    expect(chat.find("e1")!.reactions).toEqual([{ sender: "me", emoji: "👍" }])
    expect(toastError).toHaveBeenCalledWith("no")
  })

  it("goes away with a word when WhatsApp refuses it later", async () => {
    stored.push(ourReaction(3, "w1", "👍") as never)
    const chat = await open()
    await arrives("status", { direction: "status", waMessageId: "wr3", status: "failed", payload: {} })
    expect(chat.find("e1")!.reactions).toBeUndefined()
    expect(toastError).toHaveBeenCalledTimes(1)
  })
})

describe("stars", () => {
  it("show at once, and go back when they could not be saved", async () => {
    const chat = await open()
    await act(() => chat.now().star(chat.find("e1")!, true))
    expect(chat.find("e1")!.starred).toBe(true)
    api.starMessage.mockRejectedValue(new Error("no"))
    await act(() => chat.now().star(chat.find("e1")!, false))
    expect(chat.find("e1")!.starred).toBe(true)
  })
})

describe("quotes", () => {
  it("come from the loaded messages, or are fetched when the original is older", async () => {
    const chat = await open()
    const calls = api.getChatMessages.mock.calls.length
    await arrives("message", text(4, { payload: { text: { body: "yes" }, context: { id: "w1" } } }))
    expect(chat.find("e4")!.quote?.content).toBe("t1")
    expect(api.getChatMessages).toHaveBeenCalledTimes(calls)

    const late = text(5, { payload: { text: { body: "and this" }, context: { id: "w0" } } })
    stored.push({ ...late, quoted: text(0) } as never)
    await arrives("message", late)
    await waitFor(() => expect(chat.find("e5")!.quote?.content).toBe("t0"))
  })

  it("stay away when the original isn't known", async () => {
    stored = [text(1, { payload: { text: { body: "hm" }, context: { id: "gone" } } })]
    const chat = await open()
    expect(chat.find("e1")!.quote).toBeUndefined()
  })
})

describe("going back to an old message", () => {
  it("loads everything in between, once, in order", async () => {
    stored = Array.from({ length: 600 }, (_, i) => text(i))
    const chat = await open()
    expect(chat.now().messages).toHaveLength(50)
    let found = false
    await act(async () => void (found = await chat.now().loadBackTo("e100", at(100))))
    expect(found).toBe(true)
    const ids = chat.now().messages.map((m) => Number(m.id.slice(1)))
    expect(ids).toEqual(Array.from({ length: ids.length }, (_, i) => 600 - ids.length + i))
    // Paging goes on from there.
    await act(() => chat.now().loadOlder())
    expect(new Set(chat.now().messages.map((m) => m.id)).size).toBe(chat.now().messages.length)
  })

  it("says so when it is gone, without loading the whole chat", async () => {
    stored = Array.from({ length: 600 }, (_, i) => text(i))
    const chat = await open()
    let found = true
    await act(async () => void (found = await chat.now().loadBackTo("deleted", at(500))))
    expect(found).toBe(false)
    expect(api.getChatMessages).toHaveBeenCalledTimes(2)
  })
})
