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
