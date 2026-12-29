import { describe, expect, it } from "vitest"
import { handoffTime } from "./use-flow-handoffs"
import { keepHandoff, type Conversation, type RawConversation } from "./use-whatsapp-conversations"

const row = (aiHandoffAt: string | null, aiHandoffSummary: string | null = null): Conversation => ({
  id: "c1",
  wabaId: "w1",
  phoneNumberId: "pn-1",
  contactWaId: "91",
  name: "91",
  lastMessage: "",
  lastIsReaction: false,
  lastMessageAt: new Date(0),
  lastMessageDirection: null,
  unreadCount: 0,
  assigneeId: null,
  assigneeName: null,
  labels: [],
  aiHandoffAt,
  aiHandoffSummary,
  needsPersonAt: null, blockedAt: null,
  pinnedAt: null,
  archivedAt: null,
  mutedUntil: null,
  markedUnread: false,
  lastMessageId: null,
  lastMessageStatus: null,
})
const raw = (extra: Partial<RawConversation> = {}): RawConversation => ({
  id: "c1",
  wabaId: "w1",
  phoneNumberId: "pn-1",
  contactWaId: "91",
  ...extra,
})

describe("keepHandoff", () => {
  const at = "2026-12-16T15:00:00.000Z"

  it("keeps the row's handoff when the payload leaves the field out", () => {
    expect(keepHandoff(row(null), raw(), row(at)).aiHandoffAt).toBe(at)
  })

  it("takes the payload's value when it has one, null included", () => {
    expect(keepHandoff(row(null), raw({ aiHandoffAt: null }), row(at)).aiHandoffAt).toBeNull()
    expect(keepHandoff(row(at), raw({ aiHandoffAt: at }), row(null)).aiHandoffAt).toBe(at)
  })

  it("leaves a new row alone", () => {
    expect(keepHandoff(row(null), raw()).aiHandoffAt).toBeNull()
  })

  it("keeps the summary when the payload leaves it out, and takes a sent one", () => {
    const prev = row(at, "Wants a refund.")
    expect(keepHandoff(row(at), raw({ aiHandoffAt: at }), prev).aiHandoffSummary).toBe("Wants a refund.")
    expect(keepHandoff(row(at), raw({ aiHandoffAt: at, aiHandoffSummary: null }), prev).aiHandoffSummary).toBeNull()
    expect(
      keepHandoff(row(at, "Asks the price."), raw({ aiHandoffAt: at, aiHandoffSummary: "Asks the price." }), prev)
        .aiHandoffSummary,
    ).toBe("Asks the price.")
  })
})

describe("keepHandoff, needs a person and labels", () => {
  const at = "2026-12-16T15:00:00.000Z"
  const prev = { ...row(at), needsPersonAt: at, labels: ["vip"] }

  it("keeps both when the payload leaves them out", () => {
    const kept = keepHandoff(row(at), raw(), prev)
    expect(kept.needsPersonAt).toBe(at)
    expect(kept.labels).toEqual(["vip"])
  })

  it("takes a cleared wait and an emptied label list", () => {
    const kept = keepHandoff(row(at), raw({ needsPersonAt: null, blockedAt: null, labels: [] }), prev)
    expect(kept.needsPersonAt).toBeNull()
    expect(kept.labels).toEqual([])
  })
})

describe("keepHandoff, the viewer's own settings", () => {
  const at = "2026-12-16T15:00:00.000Z"

  // A realtime payload goes to the whole team, so it can't carry them.
  it("keeps pin, archive, mute, unread mark and ticks when the payload leaves them out", () => {
    const own = { pinnedAt: at, archivedAt: at, mutedUntil: at, markedUnread: true, lastMessageId: "m", lastMessageStatus: "read" }
    expect(keepHandoff(row(null), raw(), { ...row(null), ...own })).toMatchObject(own)
  })
})

describe("handoffTime", () => {
  it("uses the server's time when the event has one", () => {
    expect(handoffTime("2026-12-16T15:00:00.000Z").toISOString()).toBe("2026-12-16T15:00:00.000Z")
  })

  it("falls back to now without one, or with a bad one", () => {
    const before = Date.now()
    expect(handoffTime(undefined).getTime()).toBeGreaterThanOrEqual(before)
    expect(handoffTime("nonsense").getTime()).toBeGreaterThanOrEqual(before)
  })
})
