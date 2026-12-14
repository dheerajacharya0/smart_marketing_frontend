import { describe, expect, it } from "vitest"
import type { PaymentLink } from "@/services/api"
import {
  connectionWarning,
  effectiveStatus,
  formatPaise,
  refundLabel,
  showsPaymentLinks,
  sortPaymentLinks,
} from "./payment-links"
import { parseRupeesToPaise } from "./automation-rules"

const link = (over: Partial<PaymentLink> = {}): PaymentLink => ({
  id: "l1",
  provider: "razorpay",
  phoneNumberId: "pn",
  contactWaId: "91",
  amountMinor: 49900,
  amount: "₹499.00",
  currency: "INR",
  description: "Order",
  status: "created",
  shortUrl: "https://rzp.io/i/x",
  expiresAt: null,
  source: "manual",
  sourceRefId: null,
  createdByUserId: null,
  waMessageId: null,
  paidAt: null,
  amountPaidMinor: null,
  amountRefundedMinor: null,
  providerLinkId: "plink_1",
  providerPaymentId: null,
  lastError: null,
  createdAt: "2026-12-14T10:00:00.000Z",
  ...over,
})

describe("formatPaise", () => {
  it("formats in Indian grouping", () => {
    expect(formatPaise(10_000_000)).toBe("₹1,00,000.00")
  })
})

describe("parseRupeesToPaise (mirrors the backend)", () => {
  it.each([
    ["499", 49900],
    ["1,499.5", 149950],
    ["₹ 10", 1000],
    ["1.15", 115],
    ["0.5", null],
    ["10.999", null],
    ["abc", null],
    ["10000001", null],
  ])("%s → %s", (raw, expected) => {
    expect(parseRupeesToPaise(raw)).toBe(expected)
  })
})

describe("effectiveStatus", () => {
  const now = new Date("2026-12-14T12:00:00.000Z").getTime()
  it("shows a waiting link past its expiry as expired", () => {
    expect(effectiveStatus(link({ expiresAt: "2026-12-14T11:00:00.000Z" }), now)).toBe("expired")
    expect(effectiveStatus(link({ expiresAt: "2026-12-15T11:00:00.000Z" }), now)).toBe("created")
    expect(effectiveStatus(link({ status: "paid", expiresAt: "2026-12-14T11:00:00.000Z" }), now)).toBe("paid")
  })
})

describe("sortPaymentLinks", () => {
  it("puts unpaid links first, then newest", () => {
    const sorted = sortPaymentLinks([
      link({ id: "paid-new", status: "paid", createdAt: "2026-12-14T11:00:00.000Z" }),
      link({ id: "wait-old", createdAt: "2026-12-13T11:00:00.000Z" }),
      link({ id: "paid-old", status: "paid", createdAt: "2026-12-12T11:00:00.000Z" }),
    ])
    expect(sorted.map((l) => l.id)).toEqual(["wait-old", "paid-new", "paid-old"])
  })
})

describe("connectionWarning", () => {
  const base = {
    connected: true as const,
    id: "c",
    provider: "razorpay" as const,
    mode: "live" as const,
    status: "connected" as const,
    lastError: null,
    webhookSeenAt: "2026-12-14T10:00:00.000Z",
    connectedAt: "2026-12-14T09:00:00.000Z",
  }
  it("flags rejected keys before a missing webhook", () => {
    expect(connectionWarning({ ...base, status: "error", webhookSeenAt: null })).toMatch(/Reconnect/)
    expect(connectionWarning({ ...base, webhookSeenAt: null })).toMatch(/webhook/)
    expect(connectionWarning(base)).toBeNull()
    expect(connectionWarning({ connected: false })).toBeNull()
  })
})

describe("refundLabel", () => {
  const paid = { ...link(), status: "paid" as const, amountPaidMinor: 49900 }
  it("is empty without refunds", () => {
    expect(refundLabel(paid)).toBeNull()
  })
  it("names a partial refund's amount", () => {
    expect(refundLabel({ ...paid, amountRefundedMinor: 10000 })).toBe("Refunded ₹100.00")
  })
  it("says Refunded when all of it went back", () => {
    expect(refundLabel({ ...paid, amountRefundedMinor: 49900 })).toBe("Refunded")
  })
})

describe("showsPaymentLinks", () => {
  it("shows while connected and after a disconnect, not before ever connecting", () => {
    expect(showsPaymentLinks(undefined)).toBe(false)
    expect(showsPaymentLinks({ connected: false })).toBe(false)
    expect(showsPaymentLinks({ connected: false, previouslyConnected: true })).toBe(true)
  })
})
