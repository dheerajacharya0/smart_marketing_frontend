import { describe, expect, it } from "vitest"
import type { Campaign, Conversation } from "@/services/api"
import { aiLine, briefingHeadline, clearedHeadline, formatTimeLeft, homeCampaigns, waitingChats } from "./briefing"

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
    expect(briefingHeadline(waitingChats([chat({})], NOW), 1)).toEqual({ title: "Meera is waiting", detail: undefined })
  })

  it("counts only chats that can still be answered freely, and says how many can't", () => {
    const h = briefingHeadline(
      waitingChats([chat({ id: "a" }), chat({ id: "b" }), chat({ id: "c", lastMessageAt: hoursAgo(40) })], NOW),
      3,
    )
    expect(h).toEqual({ title: "2 customers waiting", detail: "1 more is past 24 hours." })
  })

  it("tells an empty inbox apart from an answered one", () => {
    expect(briefingHeadline([], 0).title).toBe("No customer chats yet")
    expect(briefingHeadline([], 12).title).toBe("Every customer has a reply")
  })
})

describe("homeCampaigns", () => {
  it("shows the last campaign that went out, however long ago", () => {
    const old = campaign({ id: "old", startedAt: hoursAgo(24 * 90) })
    const older = campaign({ id: "older", startedAt: hoursAgo(24 * 91) })
    expect(homeCampaigns([older, old], NOW).latest?.id).toBe("old")
  })

  it("has nothing to show for a campaign that sent nothing", () => {
    expect(homeCampaigns([campaign({ status: "cancelled", sentCount: 0 })], NOW)).toEqual({})
  })

  it("picks the next scheduled one, not a missed one", () => {
    const at = (id: string, h: number) => campaign({ id, status: "scheduled", sentCount: 0, scheduledAt: hoursAgo(h) })
    expect(homeCampaigns([at("late", 2), at("far", -50), at("near", -5)], NOW).next?.id).toBe("near")
  })
})

describe("aiLine", () => {
  it("offers AI replies only where the plan has them", () => {
    const off = { enabled: false, usage: null }
    expect(aiLine({ ...off, planAllows: true })).toMatch(/^Off/)
    expect(aiLine({ ...off, planAllows: false })).toBeNull()
  })
})

describe("clearedHeadline", () => {
  it("says what was done, in one sentence", () => {
    expect(clearedHeadline(2, 1).detail).toBe("You replied to 2 customers and skipped 1. New messages show up here as they arrive.")
    expect(clearedHeadline(1, 0).detail).toContain("You replied to 1 customer.")
    expect(clearedHeadline(0, 3).detail).toContain("You skipped 3.")
  })
})
