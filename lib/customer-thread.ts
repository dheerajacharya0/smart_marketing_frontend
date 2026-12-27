import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { readablePreview } from "@/lib/message-preview"
import { PAYMENT_STATUS_LABEL, effectiveStatus } from "@/lib/payment-links"
import type { ContactActivityItem, ConversationNote, PaymentLink } from "@/services/api"

/** One moment on a customer's thread, newest first in a list of them. */
export interface Knot {
  id: string
  kind: "messages" | "campaign" | "drip" | "payment" | "note" | "start"
  at: number
  title: string
  detail: string | null
  /** The page this moment came from. */
  href?: string
  /** `messages`: that day's messages, oldest first. */
  messages?: ConversationMessage[]
  failed?: boolean
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

const SEND_WORDS: Record<string, string> = {
  pending: "Waiting to send",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Not delivered",
  skipped: "Skipped",
  active: "Going on now",
  completed: "Finished",
  cancelled: "Cancelled",
  stopped: "Stopped early",
}

/** Everything known about one customer as moments in time. Nothing is inferred. */
export function customerKnots({
  addedAt,
  messages = [],
  activity = [],
  payments = [],
  notes = [],
}: {
  /** When they were added as a customer. */
  addedAt?: string | null
  messages?: readonly ConversationMessage[]
  activity?: readonly ContactActivityItem[]
  payments?: readonly PaymentLink[]
  notes?: readonly ConversationNote[]
}): Knot[] {
  const knots: Knot[] = []

  const days = new Map<string, ConversationMessage[]>()
  for (const m of messages) {
    const day = m.timestamp.toDateString()
    days.set(day, [...(days.get(day) ?? []), m])
  }
  for (const [day, list] of days) {
    const sorted = [...list].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
    const theirs = sorted.filter((m) => m.sender === "them").length
    const last = sorted[sorted.length - 1]
    knots.push({
      id: `day-${day}`,
      kind: "messages",
      at: last.timestamp.getTime(),
      title:
        theirs === 0
          ? `You sent ${plural(sorted.length, "message")}`
          : theirs === sorted.length
            ? `They sent ${plural(theirs, "message")}`
            : plural(sorted.length, "message"),
      detail: readablePreview(last.content) || null,
      messages: sorted,
    })
  }

  for (const [i, a] of activity.entries()) {
    const campaign = a.kind === "campaign"
    knots.push({
      id: `${a.kind}-${i}`,
      kind: a.kind,
      at: new Date(a.at).getTime(),
      title: campaign ? a.campaignName : a.dripName,
      detail:
        a.error ??
        `${campaign ? "Campaign" : `Follow-up, message ${a.stepIndex + 1}`}. ${SEND_WORDS[a.status] ?? a.status}`,
      href: campaign ? `/dashboard/campaigns/${a.campaignId}` : `/dashboard/drips/${a.dripId}`,
      failed: a.status === "failed" || Boolean(a.error),
    })
  }

  for (const p of payments) {
    const status = effectiveStatus(p)
    knots.push({
      id: `pay-${p.id}`,
      kind: "payment",
      at: new Date(status === "paid" && p.paidAt ? p.paidAt : p.createdAt).getTime(),
      title: status === "paid" ? `Paid ${p.amount}` : `Asked for ${p.amount}`,
      detail: status === "paid" ? p.description : `${p.description}. ${PAYMENT_STATUS_LABEL[status]}`,
      failed: status === "failed",
    })
  }

  for (const n of notes) {
    knots.push({ id: `note-${n.id}`, kind: "note", at: new Date(n.createdAt).getTime(), title: `Note by ${n.authorName}`, detail: n.body })
  }

  const added = addedAt ? new Date(addedAt).getTime() : NaN
  if (Number.isFinite(added)) knots.push({ id: "start", kind: "start", at: added, title: "Added to your customers", detail: null })

  return knots.filter((k) => Number.isFinite(k.at)).sort((a, b) => b.at - a.at)
}
