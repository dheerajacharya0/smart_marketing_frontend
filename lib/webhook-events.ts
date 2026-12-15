import { WEBHOOK_EVENT_NAMES, type WebhookEventName } from "@/services/api"

/** Plain-English reading of each event the backend publishes. */
export const WEBHOOK_EVENT_LABELS: Record<WebhookEventName, string> = {
  "message.sent": "Sent: we handed it to Meta",
  "message.delivered": "Delivered: it reached the handset",
  "message.read": "Read: the recipient opened it",
  "message.failed": "Failed: Meta rejected it or gave up",
  "message.received": "A customer sent you a message",
  "contact.created": "A contact was added (not by a CSV or WhatsApp Business app import)",
  "payment.received": "A Razorpay payment link was paid",
  "payment.refunded": "A paid link was refunded, fully or in part",
  "order.placed": "A new Shopify or WooCommerce order",
  "order.fulfilled": "An order shipped (Shopify) or was completed (WooCommerce)",
  "order.cancelled": "An order was cancelled",
}

export interface WebhookEventGroup {
  title: string
  /** Shown under the title when the events need something connected first. */
  hint?: string
  events: WebhookEventName[]
}

/** The order the create form lists them in. */
export const WEBHOOK_EVENT_GROUPS: WebhookEventGroup[] = [
  {
    title: "Messages you send",
    events: ["message.sent", "message.delivered", "message.read", "message.failed"],
  },
  { title: "Messages you receive", events: ["message.received"] },
  { title: "Contacts", events: ["contact.created"] },
  {
    title: "Payments",
    hint: "Needs Razorpay connected under Integrations.",
    events: ["payment.received", "payment.refunded"],
  },
  {
    title: "Store orders",
    hint: "Needs Shopify or WooCommerce connected under Integrations.",
    events: ["order.placed", "order.fulfilled", "order.cancelled"],
  },
]

/** What a new endpoint starts with: the delivery statuses, as it always did. */
export const DEFAULT_WEBHOOK_EVENTS: WebhookEventName[] = [...WEBHOOK_EVENT_GROUPS[0].events]

/**
 * The endpoint list's "Events" cell. A whole group reads as the group, so
 * the four delivery statuses don't fill the column; an event this build does
 * not know (a newer backend) is shown as its raw name rather than dropped.
 */
export function describeWebhookEvents(events: readonly string[]): string {
  const set = new Set(events)
  if (WEBHOOK_EVENT_NAMES.every((e) => set.has(e)) && set.size === WEBHOOK_EVENT_NAMES.length) {
    return "All"
  }
  const parts: string[] = []
  const covered = new Set<string>()
  for (const group of WEBHOOK_EVENT_GROUPS) {
    const picked = group.events.filter((e) => set.has(e))
    if (!picked.length) continue
    picked.forEach((e) => covered.add(e))
    if (group.events.length > 1 && picked.length === group.events.length) {
      parts.push(`${group.title.toLowerCase()} (all)`)
    } else {
      parts.push(...picked)
    }
  }
  for (const e of events) if (!covered.has(e)) parts.push(e)
  return parts.join(", ")
}
