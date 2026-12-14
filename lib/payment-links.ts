import type { PaymentLink, PaymentLinkStatus, RazorpayConnection } from "@/services/api"

/** `₹1,499.00` from paise. Payment links are INR only for now. */
export function formatPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(
    paise / 100
  )
}

export const PAYMENT_STATUS_LABEL: Record<PaymentLinkStatus, string> = {
  creating: "Creating",
  failed: "Not sent",
  created: "Waiting for payment",
  paid: "Paid",
  expired: "Expired",
  cancelled: "Cancelled",
}

export const PAYMENT_STATUS_VARIANT: Record<
  PaymentLinkStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  creating: "outline",
  failed: "destructive",
  created: "secondary",
  paid: "default",
  expired: "outline",
  cancelled: "outline",
}

/** Unpaid links first (they need attention), then newest. */
export function sortPaymentLinks(links: readonly PaymentLink[]): PaymentLink[] {
  return [...links].sort((a, b) => {
    const pa = a.status === "created" ? 0 : 1
    const pb = b.status === "created" ? 0 : 1
    if (pa !== pb) return pa - pb
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
}

/**
 * Whether a link is past its expiry by the clock, before Razorpay (or our
 * poller) has said so. Shown as "Expired" rather than "Waiting" so an agent
 * doesn't tell a buyer to pay a link that no longer works.
 */
export function effectiveStatus(link: PaymentLink, now = Date.now()): PaymentLinkStatus {
  if (link.status === "created" && link.expiresAt && new Date(link.expiresAt).getTime() <= now) {
    return "expired"
  }
  return link.status
}

/**
 * What the Payments card should tell an owner about their Razorpay setup, in
 * order of urgency. Null when everything is fine.
 */
export function connectionWarning(connection: RazorpayConnection | undefined): string | null {
  if (!connection?.connected) return null
  if (connection.status === "error") {
    return "Razorpay stopped accepting the saved API keys. Reconnect with a new key id and secret."
  }
  if (!connection.webhookSeenAt) {
    return "The webhook hasn't sent anything yet. Links still settle on their own, but a minute or more late. Add the webhook below for instant updates."
  }
  return null
}

/**
 * A paid link's refund, for a badge beside "Paid": "Refunded" when all of it
 * went back, "Refunded ₹100.00" for part. Null when nothing was refunded.
 */
export function refundLabel(link: PaymentLink): string | null {
  const refunded = link.amountRefundedMinor ?? 0
  if (link.status !== "paid" || refunded <= 0) return null
  const paid = link.amountPaidMinor ?? link.amountMinor
  return refunded >= paid ? "Refunded" : `Refunded ${formatPaise(refunded)}`
}

/**
 * Whether a chat should list its payment links: while Razorpay is connected,
 * and after a disconnect too, so links sent before still show.
 */
export function showsPaymentLinks(connection: RazorpayConnection | undefined): boolean {
  if (!connection) return false
  return connection.connected || connection.previouslyConnected === true
}
