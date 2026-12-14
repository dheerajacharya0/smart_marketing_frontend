// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { PaymentLink } from "@/services/api"
import { mapChatEvents } from "@/hooks/use-chat-messages"

/** The payment links shown above the composer, with the list mocked. */

const state = vi.hoisted(() => ({ links: [] as PaymentLink[] | undefined }))
vi.mock("@/hooks/use-queries", () => ({
  queryKeys: { chatPaymentLinks: () => ["k"] },
  useChatPaymentLinks: () => ({ data: state.links }),
}))
vi.mock("@/services/api", () => ({
  cancelPaymentLink: vi.fn(),
  refreshPaymentLink: vi.fn(),
}))

import { PaymentLinksStrip } from "./payment-links-strip"

const link = (over: Partial<PaymentLink> = {}): PaymentLink => ({
  id: "l1",
  provider: "razorpay",
  phoneNumberId: "pn",
  contactWaId: "91",
  amountMinor: 49900,
  amount: "₹499.00",
  currency: "INR",
  description: "Order #12",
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

function renderStrip() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PaymentLinksStrip accountId="a" phoneNumberId="pn" contactWaId="91" />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  state.links = []
})
afterEach(cleanup)

describe("PaymentLinksStrip", () => {
  it("renders nothing for a chat without links", () => {
    const { container } = renderStrip()
    expect(container.textContent).toBe("")
  })

  it("offers check, copy and cancel on a waiting link", () => {
    state.links = [link()]
    renderStrip()
    expect(screen.getByText("Waiting for payment")).toBeTruthy()
    expect(screen.getByLabelText("Check payment status")).toBeTruthy()
    expect(screen.getByLabelText("Copy payment link")).toBeTruthy()
    expect(screen.getByLabelText("Cancel payment link")).toBeTruthy()
  })

  it("shows a link past its expiry as expired, with only the check", () => {
    state.links = [link({ expiresAt: "2026-01-01T00:00:00.000Z" })]
    renderStrip()
    expect(screen.getByText("Expired")).toBeTruthy()
    expect(screen.getByLabelText("Check payment status")).toBeTruthy()
    expect(screen.queryByLabelText("Cancel payment link")).toBeNull()
  })

  it("shows a paid link without actions", () => {
    state.links = [link({ status: "paid", paidAt: "2026-12-14T11:00:00.000Z" })]
    renderStrip()
    expect(screen.getByText("Paid")).toBeTruthy()
    expect(screen.queryByLabelText("Check payment status")).toBeNull()
  })
})

describe("cta_url messages in the thread", () => {
  it("reads the Pay now button off a sent payment link", () => {
    const [message] = mapChatEvents([
      {
        id: "e1",
        direction: "outbound",
        receivedAt: "2026-12-14T10:00:00.000Z",
        waMessageId: "wamid.1",
        payload: {
          interactive: {
            type: "cta_url",
            body: { text: "Payment request: ₹499.00\nOrder #12" },
            action: { name: "cta_url", parameters: { display_text: "Pay now", url: "https://rzp.io/i/x" } },
          },
        },
      },
    ])
    expect(message.interactive).toMatchObject({
      kind: "cta_url",
      bodyText: "Payment request: ₹499.00\nOrder #12",
      ctaText: "Pay now",
      ctaUrl: "https://rzp.io/i/x",
    })
    expect(message.content).toContain("Payment request")
  })
})

describe("PaymentLinksStrip after a disconnect and with refunds", () => {
  function renderWith(connected: boolean) {
    return render(
      <QueryClientProvider client={new QueryClient()}>
        <PaymentLinksStrip accountId="a" phoneNumberId="pn" contactWaId="91" connected={connected} />
      </QueryClientProvider>
    )
  }

  it("still lists past links, with copy but no check or cancel", () => {
    state.links = [link()]
    renderWith(false)
    expect(screen.getByText("Waiting for payment")).toBeTruthy()
    expect(screen.getByLabelText("Copy payment link")).toBeTruthy()
    expect(screen.queryByLabelText("Check payment status")).toBeNull()
    expect(screen.queryByLabelText("Cancel payment link")).toBeNull()
  })

  it("shows a refund beside Paid, and offers a refund check while connected", () => {
    state.links = [
      link({ status: "paid", paidAt: "2026-12-14T11:00:00.000Z", amountPaidMinor: 49900, amountRefundedMinor: 10000 }),
    ]
    renderWith(true)
    expect(screen.getByText("Refunded ₹100.00")).toBeTruthy()
    expect(screen.getByLabelText("Check for refunds")).toBeTruthy()
  })
})
