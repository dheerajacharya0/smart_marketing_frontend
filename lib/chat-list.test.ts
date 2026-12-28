import { describe, expect, it } from "vitest"
import { byPinnedThenNewest, chatTime, inView, isSilenced, matchesSearch, searchSnippet, ticksAfter } from "./chat-list"
import type { Conversation } from "@/hooks/use-whatsapp-conversations"

const chat = (more: Partial<Conversation> = {}) =>
  ({
    id: "c", name: "Asha Rao", contactWaId: "919800012345", labels: [], unreadCount: 0, markedUnread: false, assigneeId: null,
    needsPersonAt: null, archivedAt: null, pinnedAt: null, mutedUntil: null, lastMessageAt: new Date(1000), ...more,
  }) as Conversation

describe("inView", () => {
  it("keeps archived chats apart, except one waiting for a person", () => {
    const archived = chat({ archivedAt: "x", unreadCount: 1 })
    expect(inView(archived, { show: "all" })).toBe(false)
    expect(inView(archived, { show: "unread" })).toBe(false)
    expect(inView(archived, { show: "archived" })).toBe(true)
    expect(inView(chat(), { show: "archived" })).toBe(false)
    expect(inView({ ...archived, needsPersonAt: "x" }, { show: "needs-person" })).toBe(true)
  })

  it("combines who, label and unread", () => {
    const c = chat({ assigneeId: "u1", labels: ["vip"], markedUnread: true })
    expect(inView(c, { show: "unread", assignee: "u1", label: "vip" })).toBe(true)
    expect(inView(c, { show: "all", assignee: "unassigned" })).toBe(false)
    expect(inView(c, { show: "all", assignee: "u2" })).toBe(false)
    expect(inView(c, { show: "all", label: "new" })).toBe(false)
    expect(inView(chat(), { show: "all", assignee: "unassigned" })).toBe(true)
  })
})

describe("the list", () => {
  it("puts pinned chats first, then the newest", () => {
    const rows = [chat({ id: "old" }), chat({ id: "new", lastMessageAt: new Date(3000) }), chat({ id: "pin", pinnedAt: "x" })]
    expect(rows.sort(byPinnedThenNewest).map((c) => c.id)).toEqual(["pin", "new", "old"])
  })

  it("finds a number however it is typed, and never by punctuation alone", () => {
    expect(matchesSearch(chat(), "+91 98000-123")).toBe(true)
    expect(matchesSearch(chat(), "asha r")).toBe(true)
    expect(matchesSearch(chat(), "+")).toBe(false)
    expect(matchesSearch(chat(), "order 12345")).toBe(false)
  })

  it("dates a chat as WhatsApp does, by calendar day", () => {
    const now = new Date(2026, 11, 28, 0, 30).getTime()
    expect(chatTime(new Date(2026, 11, 28, 0, 10), now)).toMatch(/10/)
    expect(chatTime(new Date(2026, 11, 27, 23, 50), now)).toBe("Yesterday")
    expect(chatTime(new Date(2026, 11, 24), now)).toBe(new Date(2026, 11, 24).toLocaleDateString(undefined, { weekday: "long" }))
    expect(chatTime(new Date(2026, 11, 21), now)).toMatch(/2026/)
    expect(chatTime(new Date(0), now)).toBe("")
  })

  it("starts a found message near the match", () => {
    expect(searchSnippet("Is the BLUE one left?", "blue")).toEqual({ before: "Is the ", match: "BLUE", after: " one left?" })
    const far = searchSnippet(`${"word ".repeat(20)}blue`, "blue")
    expect(far.before.length).toBeLessThan(20)
    expect(far.match).toBe("blue")
  })
})

describe("isSilenced", () => {
  const unread = { total: 0, conversations: 0, silenced: [{ id: "a", until: null }, { id: "m", until: new Date(2000).toISOString() }] }
  it("is quiet while muted, always while archived, and never otherwise", () => {
    expect(isSilenced(unread, "a", 9e12)).toBe(true)
    expect(isSilenced(unread, "m", 1000)).toBe(true)
    expect(isSilenced(unread, "m", 3000)).toBe(false)
    expect(isSilenced(unread, "x", 1000)).toBe(false)
    expect(isSilenced(undefined, "a", 1000)).toBe(false)
    expect(isSilenced({ total: 0, conversations: 0 }, "a", 1000)).toBe(false)
  })
})

describe("ticksAfter", () => {
  it("leaves our last message's ticks alone when we only react", () => {
    const row = { lastMessageDirection: "outbound", lastMessageId: "w1", lastMessageStatus: "read" } as Parameters<typeof ticksAfter>[0]
    const reaction = { direction: "outbound", messageType: "reaction", waMessageId: "w2", source: "business_app" }
    expect(ticksAfter(row, "message", reaction)).toEqual({ lastMessageId: "w1", lastMessageStatus: "read" })
    expect(ticksAfter(row, "message", { ...reaction, messageType: "text" })).toEqual({ lastMessageId: "w2", lastMessageStatus: "sent" })
  })
})
