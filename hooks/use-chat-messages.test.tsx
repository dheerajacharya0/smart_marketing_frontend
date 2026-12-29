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

describe("older messages", () => {
  // Photos sent together have one time, and a page can end between them.
  const together = (n: number, from: number, to: number) => text(n, n >= from && n <= to ? { receivedAt: at(from) } : {})
  const everyOne = (ids: string[], count: number) => {
    expect(ids).toEqual([...new Set(ids)])
    expect(ids).toHaveLength(count)
  }

  it("load without losing one that shares its second with the oldest here", async () => {
    stored = Array.from({ length: 80 }, (_, i) => together(i + 1, 28, 33))
    const chat = await open()
    expect(chat.now().messages).toHaveLength(50)
    await act(() => chat.now().loadOlder())
    everyOne(chat.now().messages.map((m) => m.id), 80)
    expect(chat.now().hasMore).toBe(false)
  })

  it("the same when going far back to one message, page after page", async () => {
    stored = Array.from({ length: 600 }, (_, i) => text(i + 1))
    const chat = await open()
    await act(async () => void (await chat.now().loadBackTo("e1", at(1))))
    everyOne(chat.now().messages.map((m) => m.id), 600)
  })
})

describe("two loads of older messages at once", () => {
  it.each(["short one last", "long one last"])("go on from the further one: %s", async (order) => {
    stored = Array.from({ length: 900 }, (_, i) => text(i + 1))
    const chat = await open()
    const answers: (() => void)[] = []
    const answer = api.getChatMessages.getMockImplementation()!
    const later = (...args: unknown[]) => new Promise((done) => answers.push(() => done(answer(...args))))
    api.getChatMessages.mockImplementationOnce(later).mockImplementationOnce(later)
    let loads: Promise<unknown>[] = []
    act(() => void (loads = [chat.now().loadOlder(), chat.now().loadBackTo("e600", at(600))]))
    expect(answers).toHaveLength(2)
    await act(async () => {
      for (const i of order === "short one last" ? [1, 0] : [0, 1]) {
        answers[i]()
        await loads[i]
      }
    })
    const ids = () => chat.now().messages.map((m) => Number(m.id.slice(1)))
    const oldest = ids()[0]
    expect(oldest).toBeLessThanOrEqual(600)
    expect(ids()).toEqual(Array.from({ length: 901 - oldest }, (_, i) => oldest + i))
    // The next page is new, not one that is here already.
    await act(() => chat.now().loadOlder())
    expect(ids()[0]).toBeLessThan(oldest - 40)
  })
})

describe("while the chat opens", () => {
  it("keeps a message that comes in before the first page does", async () => {
    let answer = () => {}
    api.getChatMessages.mockReturnValueOnce(new Promise((done) => (answer = () => done([text(2), text(1)]))))
    const { result } = renderHook(() => useChatMessages("c1", "a1"), {
      wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>,
    })
    await arrives("message", text(3))
    await act(async () => answer())
    expect(result.current.messages.map((m) => m.id)).toEqual(["e1", "e2", "e3"])
  })
})

describe("loading again after a send", () => {
  it("doesn't bring back the words from before an edit", async () => {
    const chat = await open()
    let answer = () => {}
    const before = [...stored].reverse()
    api.getChatMessages.mockReturnValueOnce(new Promise((done) => (answer = () => done(before))))
    act(() => chat.now().refetch())
    await act(async () => socket.message({ type: "message_updated", conversation: { id: "c1" }, event: text(2, { payload: { text: { body: "new words" }, editedAt: at(9) } }) }))
    await act(async () => answer())
    expect(chat.find("e2")).toMatchObject({ content: "new words", edited: true })
  })

  it("keeps what came in while it was loading, and the older ones", async () => {
    stored = Array.from({ length: 80 }, (_, i) => text(i + 1))
    const chat = await open()
    await act(() => chat.now().loadOlder())
    expect(chat.now().messages).toHaveLength(80)
    let answer = () => {}
    const before = [...stored].reverse().slice(0, 50)
    api.getChatMessages.mockReturnValueOnce(new Promise((done) => (answer = () => done(before))))
    act(() => chat.now().refetch())
    await arrives("message", text(81))
    await arrives("message", text(82))
    await act(async () => socket.message({ type: "message_updated", conversation: { id: "c1" }, event: text(80, { payload: { revoked: true } }) }))
    await act(async () => answer())
    expect(chat.now().messages).toHaveLength(82)
    expect(chat.find("e80")).toMatchObject({ deleted: true })
  })
})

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

describe("edited and deleted messages", () => {
  const changes = (event: object) => act(async () => socket.message({ type: "message_updated", conversation: { id: "c1" }, event }))

  it("change where they are, and in the messages that quote them", async () => {
    stored = [text(1, { starred: true }), text(2, { payload: { text: { body: "t2" }, context: { id: "w1" } } })]
    const chat = await open()
    const read = api.markChatConversationRead.mock.calls.length
    await changes(text(1, { payload: { text: { body: "new words" }, editedAt: at(3) } }))
    expect(chat.now().messages).toHaveLength(2)
    expect(chat.find("e1")).toMatchObject({ content: "new words", edited: true, starred: true })
    expect(chat.find("e2")!.quote).toMatchObject({ content: "new words" })

    await changes(text(1, { messageType: "revoke", payload: { revoked: true } }))
    expect(chat.find("e1")).toMatchObject({ content: "This message was deleted", deleted: true, starred: false })
    expect(chat.find("e1")!.forwardable).toBeUndefined()
    // Nothing new was read.
    expect(api.markChatConversationRead.mock.calls.length).toBe(read)
  })

  it("lose their reactions when deleted, and one not loaded is left alone", async () => {
    stored.push(ourReaction(3, "w1", "👍") as never)
    const chat = await open()
    await changes(text(1, { payload: { revoked: true } }))
    expect(chat.find("e1")!.reactions).toBeUndefined()
    await changes(text(9, { payload: { revoked: true } }))
    expect(chat.now().messages).toHaveLength(2)
  })
})
