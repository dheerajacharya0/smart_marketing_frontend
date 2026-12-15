import { describe, expect, it } from "vitest"
import { WEBHOOK_EVENT_NAMES } from "@/services/api"
import {
  DEFAULT_WEBHOOK_EVENTS,
  WEBHOOK_EVENT_GROUPS,
  WEBHOOK_EVENT_LABELS,
  describeWebhookEvents,
} from "./webhook-events"

describe("webhook event groups", () => {
  it("list every published event exactly once", () => {
    const grouped = WEBHOOK_EVENT_GROUPS.flatMap((g) => g.events)
    expect([...grouped].sort()).toEqual([...WEBHOOK_EVENT_NAMES].sort())
    expect(new Set(grouped).size).toBe(grouped.length)
  })

  it("label every event", () => {
    for (const e of WEBHOOK_EVENT_NAMES) expect(WEBHOOK_EVENT_LABELS[e]).toBeTruthy()
  })

  it("start a new endpoint on the delivery statuses only", () => {
    expect(DEFAULT_WEBHOOK_EVENTS).toEqual([
      "message.sent",
      "message.delivered",
      "message.read",
      "message.failed",
    ])
  })
})

describe("describeWebhookEvents", () => {
  it("says All only when every event is subscribed", () => {
    expect(describeWebhookEvents([...WEBHOOK_EVENT_NAMES])).toBe("All")
    // An endpoint made before the new events existed is not "All" any more.
    expect(describeWebhookEvents(DEFAULT_WEBHOOK_EVENTS)).toBe("messages you send (all)")
  })

  it("names single events, and whole groups by their title", () => {
    expect(describeWebhookEvents(["message.received"])).toBe("message.received")
    expect(describeWebhookEvents(["payment.received", "payment.refunded", "order.placed"])).toBe(
      "payments (all), order.placed",
    )
    expect(describeWebhookEvents(["message.failed", "contact.created"])).toBe(
      "message.failed, contact.created",
    )
  })

  it("shows an event it does not know instead of dropping it", () => {
    expect(describeWebhookEvents(["order.placed", "invoice.paid"])).toBe("order.placed, invoice.paid")
  })
})
