import { describe, expect, it } from "vitest"
import type { Campaign, Conversation } from "@/services/api"
import { briefingHeadline, briefingNotes, clearedHeadline, formatTimeLeft, waitingChats } from "./briefing"

const NOW = new Date("2026-12-27T10:00:00Z").getTime()
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString()

function chat(over: Partial<Conversation>): Conversation {
  return {
    id: "c1",
    wabaId: "w",
    phoneNumberId: "p",
    contactWaId: "919800000001",
    contactName: "Meera",
    lastMessageAt: hoursAgo(1),
    lastMessagePreview: "Is it available?",
    lastMessageDirection: "inbound",
    unreadCount: 1,
    labels: [],
    createdAt: hoursAgo(100),
    ...over,
  }
}

function campaign(over: Partial<Campaign>): Campaign {
  return {
    id: "k1",
    name: "Diwali offer",
    status: "completed",
    totalRecipients: 100,
    sentCount: 100,
    deliveredCount: 80,
    readCount: 40,
    repliedCount: 5,
    scheduledAt: null,
    completedAt: hoursAgo(5),
    ...over,
  } as Campaign
}

describe("waitingChats", () => {
  it("leaves out chats we answered", () => {
    expect(waitingChats([chat({ lastMessageDirection: "outbound" })], NOW)).toEqual([])
  })

  it("puts the least time left first and closed windows last", () => {
    const ids = waitingChats(
      [
        chat({ id: "late", lastMessageAt: hoursAgo(30) }),
        chat({ id: "new", lastMessageAt: hoursAgo(1) }),
        chat({ id: "urgent", lastMessageAt: hoursAgo(22) }),
      ],
      NOW,
    ).map((c) => c.id)
    expect(ids).toEqual(["urgent", "new", "late"])
  })

  it("marks a chat past 24 hours as template only", () => {
    const [c] = waitingChats([chat({ lastMessageAt: hoursAgo(24) })], NOW)
    expect(c).toMatchObject({ templateOnly: true, timeLeft: null })
  })

  it("forgets chats older than a week, and rows without a time", () => {
    expect(waitingChats([chat({ lastMessageAt: hoursAgo(24 * 8) }), chat({ lastMessageAt: undefined })], NOW)).toEqual([])
  })

  it("forgets an archived chat until its customer writes again", () => {
    expect(waitingChats([chat({ archivedAt: hoursAgo(0.5) })], NOW)).toEqual([])
    expect(waitingChats([chat({ archivedAt: hoursAgo(2) })], NOW)).toHaveLength(1)
    expect(waitingChats([chat({ archivedAt: null })], NOW)).toHaveLength(1)
  })

  it("still counts a chat the AI handed over, although the AI wrote last", () => {
    const [c] = waitingChats(
      [
        chat({
          lastMessageDirection: "outbound",
          lastMessagePreview: "Our team will reply soon.",
          lastMessageAt: hoursAgo(2),
          aiHandoffAt: hoursAgo(2),
          aiHandoffSummary: "A room for 4 this weekend",
        }),
      ],
      NOW,
    )
    // The AI's holding message is not the customer's words, and the exact
    // window isn't known, so neither is shown.
    expect(c).toMatchObject({ message: null, wants: "A room for 4 this weekend", handedOver: true, timeLeft: null })
  })

  it("drops a handed-over chat once someone has replied", () => {
    expect(
      waitingChats([chat({ lastMessageDirection: "outbound", lastMessageAt: hoursAgo(1), aiHandoffAt: hoursAgo(2) })], NOW),
    ).toEqual([])
  })

  it("doesn't repeat an old handoff summary on a new question", () => {
    const [c] = waitingChats([chat({ aiHandoffAt: hoursAgo(60), aiHandoffSummary: "Old request" })], NOW)
    expect(c).toMatchObject({ wants: null, handedOver: false })
  })

  it("falls back to the phone number when there is no name", () => {
    expect(waitingChats([chat({ contactName: " " })], NOW)[0].name).toBe("+919800000001")
  })
})

describe("formatTimeLeft", () => {
  it("rounds down", () => {
    expect(formatTimeLeft(119 * 60_000)).toBe("1 h")
    expect(formatTimeLeft(59.9 * 60_000)).toBe("59 min")
    expect(formatTimeLeft(5_000)).toBe("1 min")
  })
})

describe("briefingHeadline", () => {
  it("names a single waiting customer", () => {
    const h = briefingHeadline(waitingChats([chat({ lastMessageAt: hoursAgo(21) })], NOW), 1)
    expect(h.title).toBe("Meera is waiting for you.")
    expect(h.detail).toContain("You have 3 h left")
  })

  it("speaks of several handed-over chats in the plural", () => {
    const handed = { lastMessageDirection: "outbound" as const, lastMessageAt: hoursAgo(2), aiHandoffAt: hoursAgo(2) }
    const h = briefingHeadline(waitingChats([chat({ id: "a", ...handed }), chat({ id: "b", ...handed })], NOW), 2)
    expect(h.detail).toContain("The AI passed these chats to your team.")
  })

  it("counts only chats that can still be answered freely", () => {
    const h = briefingHeadline(
      waitingChats([chat({ id: "a" }), chat({ id: "b" }), chat({ id: "c", lastMessageAt: hoursAgo(40) })], NOW),
      3,
    )
    expect(h.title).toBe("2 customers are waiting for you.")
  })

  it("tells an empty inbox apart from an answered one", () => {
    expect(briefingHeadline([], 0).title).toBe("No customer chats yet.")
    expect(briefingHeadline([], 12).title).toBe("Every customer has a reply.")
  })
})

describe("briefingNotes", () => {
  it("reports the latest finished campaign in people", () => {
    const [n] = briefingNotes({ campaigns: [campaign({})], ai: null, now: NOW })
    expect(n.text).toBe('"Diwali offer" reached 80 people. 40 read it and 5 replied.')
  })

  it("ignores a campaign that finished over a week ago", () => {
    expect(briefingNotes({ campaigns: [campaign({ completedAt: hoursAgo(24 * 9) })], ai: null, now: NOW })).toEqual([])
  })

  it("doesn't call a held campaign sending", () => {
    const held = campaign({ status: "running", completedAt: null, deferredReason: "meta_payment" })
    expect(briefingNotes({ campaigns: [held], ai: null, now: NOW })).toEqual([])
  })

  it("offers AI replies only where the plan has them", () => {
    const off = { enabled: false, usage: null }
    expect(briefingNotes({ campaigns: [], ai: { ...off, planAllows: true }, now: NOW })[0].id).toBe("ai-off")
    expect(briefingNotes({ campaigns: [], ai: { ...off, planAllows: false }, now: NOW })).toEqual([])
  })
})

describe("clearedHeadline", () => {
  it("says what was done, in one sentence", () => {
    expect(clearedHeadline(2, 1).detail).toBe("You replied to 2 customers and skipped 1. New messages show up here as they arrive.")
    expect(clearedHeadline(1, 0).detail).toContain("You replied to 1 customer.")
    expect(clearedHeadline(0, 3).detail).toContain("You skipped 3.")
  })
})
