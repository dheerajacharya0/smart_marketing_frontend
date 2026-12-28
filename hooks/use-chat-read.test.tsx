// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"

const { read, socket } = vi.hoisted(() => ({
  read: vi.fn(),
  socket: { message: (() => {}) as (m: unknown) => void, reconnect: () => {} },
}))
vi.mock("@/services/api", async (original) => ({
  ...(await original<typeof import("@/services/api")>()),
  getChatMessages: vi.fn().mockResolvedValue([]),
  markChatConversationRead: read,
}))
vi.mock("@/hooks/use-chat-socket", () => ({
  useChatSocket: (_: string, message: (m: unknown) => void, reconnect: () => void) => {
    socket.message = message
    socket.reconnect = reconnect
  },
}))
import { useChatMessages } from "./use-chat-messages"

let focused = true
const look = (now: boolean) =>
  act(() => {
    focused = now
    window.dispatchEvent(new Event(now ? "focus" : "blur"))
  })
const arrives = (id: string) =>
  act(() =>
    socket.message({
      type: "message",
      conversation: { id: "c1" },
      event: { id, direction: "inbound", waMessageId: id, receivedAt: new Date().toISOString(), payload: { text: { body: id } } },
    }),
  )

const client = new QueryClient()
const open = () =>
  renderHook(() => useChatMessages("c1", "a1"), {
    wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })

beforeEach(() => {
  focused = true
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused)
  read.mockReset().mockResolvedValue({ id: "c1", previousReadAt: "2026-12-29T04:00:00.000Z" })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("when a chat counts as read (the customer sees blue ticks)", () => {
  it("on opening, with how far it was read before", async () => {
    const { result } = open()
    await waitFor(() => expect(result.current.readBefore?.at?.toISOString()).toBe("2026-12-29T04:00:00.000Z"))
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("for each message that arrives while someone is looking, without moving the unread line", async () => {
    const { result } = open()
    await waitFor(() => expect(result.current.readBefore).not.toBeNull())
    const line = result.current.readBefore
    await arrives("m1")
    expect(read).toHaveBeenCalledTimes(2)
    expect(result.current.readBefore).toBe(line)
  })

  it("not while the page is in the background, but on coming back", async () => {
    const { result } = open()
    await waitFor(() => expect(result.current.readBefore).not.toBeNull())
    await look(false)
    await arrives("m1")
    await arrives("m2")
    expect(read).toHaveBeenCalledTimes(1)
    await look(true)
    expect(read).toHaveBeenCalledTimes(2)
    // Looking away and back with nothing new asks nothing.
    await look(false)
    await look(true)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("not when opened in a background tab, until someone looks at it", async () => {
    focused = false
    open()
    await act(async () => {})
    expect(read).not.toHaveBeenCalled()
    await look(true)
    expect(read).toHaveBeenCalledTimes(1)
  })

  it("after a lost connection, for what arrived in between", async () => {
    open()
    await act(async () => {})
    await act(async () => socket.reconnect())
    expect(read).toHaveBeenCalledTimes(2)
  })

  it("draws no line when an older backend doesn't say how far it was read", async () => {
    read.mockResolvedValue({ id: "c1" })
    const { result } = open()
    await act(async () => {})
    expect(result.current.readBefore).toBeNull()
  })
})
