import { describe, expect, it } from "vitest"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import type { PaymentLink } from "@/services/api"
import { customerKnots } from "./customer-thread"

const at = (d: number, h: number) => new Date(2026, 11, d, h)
const msg = (id: string, sender: "me" | "them", when: Date, content = id): ConversationMessage => ({ id, sender, content, timestamp: when })

describe("customerKnots", () => {
  it("ties a day's messages into one knot, newest first", () => {
    const knots = customerKnots({
      addedAt: at(1, 9).toISOString(),
      messages: [msg("a", "me", at(3, 10)), msg("b", "them", at(3, 11), "Yes please"), msg("c", "me", at(5, 9))],
    })
    expect(knots.map((k) => [k.kind, k.title])).toEqual([
      ["messages", "You sent 1 message"],
      ["messages", "2 messages"],
      ["start", "Added to your customers"],
    ])
    expect(knots[1].detail).toBe("Yes please")
    expect(knots[1].messages?.map((m) => m.id)).toEqual(["a", "b"])
  })

  it("places campaigns, follow-ups, payments and notes with where they lead", () => {
    const pay = { id: "p", amount: "₹500.00", description: "Lamp", status: "paid", createdAt: at(2, 1).toISOString(), paidAt: at(6, 1).toISOString(), expiresAt: null }
    const knots = customerKnots({
      activity: [
        { kind: "campaign", at: at(4, 1).toISOString(), status: "failed", campaignId: "c1", campaignName: "Sale", error: "Not on WhatsApp" },
        { kind: "drip", at: at(3, 1).toISOString(), status: "active", dripId: "d1", dripName: "Welcome", stepIndex: 0, error: null },
      ],
      payments: [pay as unknown as PaymentLink],
      notes: [{ id: "n", conversationId: "x", authorId: "u", authorName: "Asha", body: "Call after 6", createdAt: at(1, 1).toISOString() }],
    })
    expect(knots.map((k) => k.title)).toEqual(["Paid ₹500.00", "Sale", "Welcome", "Note by Asha"])
    expect(knots[1]).toMatchObject({ href: "/dashboard/campaigns/c1", failed: true, detail: "Not on WhatsApp" })
    expect(knots[2].href).toBe("/dashboard/drips/d1")
  })

  it("drops anything without a usable time", () => {
    expect(customerKnots({ addedAt: "nonsense" })).toEqual([])
  })
})
