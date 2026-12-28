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
vi.mock("@/hooks/use-chat-socket", () => ({ useChatSocket: vi.fn() }))

import { publishConversationUpdate, useWhatsappConversations } from "./use-whatsapp-conversations"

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

describe("a row changed in the inbox", () => {
  async function open(filters: object) {
    list.mockResolvedValue([raw(), raw({ id: "c2", contactWaId: "912" })])
    const { result } = renderHook(() => useWhatsappConversations())
    await waitFor(() => expect(result.current.conversations).toHaveLength(2))
    await act(async () => result.current.setFilters(filters))
    const ids = () => result.current.conversations.map((c) => c.id)
    return { ids, publish: (r: ReturnType<typeof raw>) => act(() => publishConversationUpdate(r)) }
  }

  it("leaves 'Needs a person' once assigned", async () => {
    const t = await open({ needsPerson: true })
    t.publish(raw({ needsPersonAt: null, assigneeId: "u1" }))
    expect(t.ids()).toEqual(["c2"])
  })

  it("leaves a label's list once it lost the label", async () => {
    const t = await open({ label: "vip" })
    t.publish(raw({ labels: [] }))
    expect(t.ids()).toEqual(["c2"])
  })

  it("stays in the unfiltered list, and under a filter it still fits", async () => {
    const all = await open({})
    all.publish(raw({ needsPersonAt: null, labels: [] }))
    expect(all.ids().sort()).toEqual(["c1", "c2"])
    cleanup()
    const waiting = await open({ needsPerson: true })
    waiting.publish(raw({ unreadCount: 0 }))
    expect(waiting.ids().sort()).toEqual(["c1", "c2"])
  })
})
