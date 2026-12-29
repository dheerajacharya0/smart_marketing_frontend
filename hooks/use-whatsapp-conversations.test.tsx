// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"

const ctx = vi.hoisted(() => ({ accountId: "a1", phoneNumberId: "p1" }))
const list = vi.hoisted(() => vi.fn())
vi.mock("@/services/api", () => ({
  getUserDataFromCookie: () => ({ id: "u1" }),
  getActiveWhatsappContext: async () => ctx,
  getAvailableWhatsappContexts: async () => [ctx],
  getChatConversations: list,
}))
vi.mock("@/hooks/use-active-number", () => ({ useActiveNumber: () => ({ switchNumber: vi.fn() }) }))
const socket = vi.hoisted(() => ({ send: (_msg: unknown) => {} }))
vi.mock("@/hooks/use-chat-socket", () => ({
  useChatSocket: (_account: unknown, onMessage: (msg: unknown) => void) => {
    socket.send = onMessage
  },
}))

import { patchConversation, publishConversationUpdate, setOpenConversation, useWhatsappConversations } from "./use-whatsapp-conversations"

const raw = (extra = {}) => ({
  id: "c1",
  wabaId: "w",
  phoneNumberId: "p1",
  contactWaId: "911",
  labels: ["vip"],
  needsPersonAt: "2026-12-28T10:00:00Z",
  ...extra,
})
afterEach(cleanup)

async function open(rows: object[] = [raw(), raw({ id: "c2", contactWaId: "912" })]) {
  list.mockResolvedValue(rows)
  const { result } = renderHook(() => useWhatsappConversations())
  await waitFor(() => expect(result.current.conversations).toHaveLength(rows.length))
  return (id = "c1") => result.current.conversations.find((c) => c.id === id)!
}
const message = (event: object, conversation = {}) =>
  act(() => socket.send({ type: "message", conversation: { ...raw(), ...conversation }, event }))

describe("what happens while the list loads", () => {
  const at = (second: number) => new Date(Date.UTC(2026, 11, 29, 10, 0, second)).toISOString()
  const said = (words: string, second: number) => ({ lastMessagePreview: words, lastMessageAt: at(second), lastMessageDirection: "inbound" })
  /** Reloads the list; the answer comes when the test says so. */
  async function reload() {
    const { result } = renderHook(() => useWhatsappConversations())
    await waitFor(() => expect(result.current.conversations).toHaveLength(2))
    let answer: (rows: object[]) => void = () => {}
    list.mockReturnValueOnce(new Promise((done) => (answer = done)))
    let done: Promise<unknown> = Promise.resolve()
    act(() => void (done = result.current.refetchConversations()))
    return {
      row: (id = "c1") => result.current.conversations.find((c) => c.id === id)!,
      first: () => result.current.conversations[0].id,
      answer: (rows: object[]) => act(async () => (answer(rows), void (await done))),
    }
  }
  const c2 = raw({ id: "c2", contactWaId: "912", ...said("two", 5) })
  const old = raw({ ...said("old words", 1), unreadCount: 1 })

  it("a new message, a pin and an edit are not undone by the older list", async () => {
    list.mockResolvedValue([old, c2])
    const page = await reload()
    message({ direction: "inbound", messageType: "text" }, { ...said("new words", 9), unreadCount: 1 })
    act(() => patchConversation("c1", { pinnedAt: at(9) }))
    act(() => socket.send({ type: "message_updated", conversation: { ...c2, lastMessagePreview: "two, edited" }, event: {} }))
    await page.answer([old, c2])
    expect(page.row()).toMatchObject({ lastMessage: "new words", unreadCount: 2, pinnedAt: at(9) })
    expect(page.row("c2").lastMessage).toBe("two, edited")
    expect(page.first()).toBe("c1")
  })

  it("nor counted twice, or put back, when the list has it already", async () => {
    list.mockResolvedValue([old, c2])
    const page = await reload()
    message({ direction: "inbound", messageType: "text" }, { ...said("new words", 9), unreadCount: 1 })
    await page.answer([raw({ ...said("new words", 9), unreadCount: 2 }), c2])
    expect(page.row()).toMatchObject({ lastMessage: "new words", unreadCount: 2 })

    const again = await reload()
    message({ direction: "inbound", messageType: "text" }, { ...said("newer", 11), unreadCount: 1 })
    await again.answer([raw({ ...said("newest", 12), unreadCount: 4 }), c2])
    expect(again.row()).toMatchObject({ lastMessage: "newest", unreadCount: 4 })
  })
})

describe("a row in the inbox", () => {
  it("keeps this user's own unread count over the team's shared one", async () => {
    const row = await open([raw({ unreadCount: 4 })])
    act(() => publishConversationUpdate(raw({ unreadCount: 0, assigneeId: "u2" })))
    expect(row()).toMatchObject({ unreadCount: 4, assigneeId: "u2" })
    message({ direction: "inbound", messageType: "text" }, { unreadCount: 1 })
    expect(row().unreadCount).toBe(5)
    message({ direction: "outbound" }, { unreadCount: 0 })
    expect(row().unreadCount).toBe(5)
  })

  it("doesn't count a reaction as unread", async () => {
    const row = await open([raw({ unreadCount: 0 })])
    message({ direction: "inbound", messageType: "reaction" }, { unreadCount: 0, lastMessagePreview: "[reaction] 👍" })
    expect(row()).toMatchObject({ unreadCount: 0, lastMessage: "Reacted 👍" })
  })

  it("opening a chat clears its count and its unread mark", async () => {
    const row = await open([raw({ unreadCount: 2, markedUnread: true })])
    act(() => setOpenConversation("c1"))
    expect(row()).toMatchObject({ unreadCount: 0, markedUnread: false })
    act(() => setOpenConversation(null))
  })

  it("moves the ticks of our newest message, and of no other", async () => {
    const sent = { lastMessageDirection: "outbound" }
    const row = await open([raw(sent)])
    message({ direction: "outbound", waMessageId: "w1" }, sent)
    expect(row().lastMessageStatus).toBeNull()
    const status = (waMessageId: string, value: string) =>
      act(() => socket.send({ type: "status", conversation: { ...raw(), ...sent }, event: { direction: "status", waMessageId, status: value } }))
    status("w1", "read")
    status("w0", "failed")
    status("w1", "delivered")
    expect(row().lastMessageStatus).toBe("read")
    message({ direction: "inbound" }, { lastMessageDirection: "inbound" })
    expect(row().lastMessageStatus).toBeNull()
  })

  it("shows a pin at once and keeps it through a new message", async () => {
    const row = await open()
    act(() => patchConversation("c1", { pinnedAt: "2026-12-28T10:00:00Z" }))
    message({ direction: "inbound" })
    expect(row().pinnedAt).toBe("2026-12-28T10:00:00Z")
    expect(row("c2").pinnedAt).toBeNull()
  })
})
