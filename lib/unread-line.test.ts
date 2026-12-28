import { describe, expect, it } from "vitest"
import { groupMessages } from "@/components/chat/message-bubble"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { lastMessageLabel } from "./format-date"
import { unreadLine } from "./unread-line"

const at = (minute: number) => new Date(2026, 11, 29, 10, minute)
const message = (id: string, minute: number, sender: "me" | "them" = "them"): ConversationMessage => ({
  id,
  sender,
  content: id,
  timestamp: at(minute),
})
const thread = [message("a", 0), message("b", 1), message("c", 2, "me"), message("d", 3)]

describe("unreadLine", () => {
  it("goes above the first message from the customer since the last visit", () => {
    expect(unreadLine(thread, at(0))).toEqual({ messageId: "b", count: 2 })
    expect(unreadLine(thread, null)).toEqual({ messageId: "a", count: 3 })
  })

  it("is not drawn when nothing new came from them", () => {
    expect(unreadLine(thread, at(3))).toBeNull()
    expect(unreadLine([], null)).toBeNull()
  })

  it("starts a new run of bubbles under the line", () => {
    const runs = (breakBefore?: string) =>
      groupMessages(thread, breakBefore)[0].runs.map((r) => r.map((m) => m.id).join(""))
    expect(runs()).toEqual(["ab", "c", "d"])
    expect(runs("b")).toEqual(["a", "b", "c", "d"])
  })
})

describe("lastMessageLabel", () => {
  const now = new Date(2027, 0, 1, 9, 0)
  it("names the day unless it is today", () => {
    expect(lastMessageLabel(new Date(2027, 0, 1, 8, 5).toISOString(), now)).toMatch(/^Last message 0?8[:.]05/)
    expect(lastMessageLabel(new Date(2026, 11, 31, 22, 42).toISOString(), now)).toMatch(/^Last message yesterday, /)
    expect(lastMessageLabel(new Date(2026, 11, 17, 22, 42).toISOString(), now)).toMatch(/17/)
  })
})
