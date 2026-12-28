/**
 * The facts behind the dashboard's daily briefing.
 *
 * Fixed rules over data the product already has. Nothing here estimates or
 * guesses at a cause: if a fact isn't in the data, the briefing doesn't say it.
 */

import { contactLabel } from "@/lib/contact-name"
import { readablePreview } from "@/lib/message-preview"
import type { AiAutoReplySettings, Campaign, Conversation } from "@/services/api"

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** WhatsApp takes a free-form reply for this long after the customer's last message. */
export const REPLY_WINDOW_MS = DAY_MS
/** Older unanswered chats are history, not today's work. */
const LOOK_BACK_MS = 7 * DAY_MS
/** The AI's own "someone will get back to you" is saved around the handoff, not at the same instant. */
const HANDOFF_GRACE_MS = 2 * 60 * 1000
/** Below this the time left is worth a warning. */
export const URGENT_MS = 4 * HOUR_MS

export interface WaitingChat {
  id: string
  phoneNumberId: string
  contactWaId: string
  /** When the last message came, so a skipped chat returns with a newer one. */
  lastAt: number
  name: string
  /** The customer's last message; null when the last one was ours (an AI handoff). */
  message: string | null
  /** What the AI says the customer wants, when it handed the chat over. */
  wants: string | null
  handedOver: boolean
  /** Milliseconds left to reply freely; null when unknown (AI handoff). */
  timeLeft: number | null
  /** The 24 hours are over: only an approved template can be sent. */
  templateOnly: boolean
}

function time(value: string | null | undefined): number {
  return value ? new Date(value).getTime() : NaN
}

/**
 * Chats where the team has the next move, most pressing first.
 *
 * Usually the customer wrote last. The exception is an AI handoff: the AI tells
 * the customer someone will reply, so the last message is ours although nobody
 * has helped them yet.
 */
export function waitingChats(conversations: readonly Conversation[], now: number): WaitingChat[] {
  const rows: { chat: WaitingChat; endsAt: number }[] = []

  for (const c of conversations) {
    const lastAt = time(c.lastMessageAt)
    if (!Number.isFinite(lastAt) || now - lastAt > LOOK_BACK_MS) continue
    // Archived and quiet since: put away on purpose. A newer message still counts.
    if (time(c.archivedAt) >= lastAt) continue

    const handoffAt = time(c.aiHandoffAt)
    const customerWroteLast = c.lastMessageDirection === "inbound"
    const onlyHandoffSince =
      c.lastMessageDirection === "outbound" &&
      Number.isFinite(handoffAt) &&
      lastAt <= handoffAt + HANDOFF_GRACE_MS
    if (!customerWroteLast && !onlyHandoffSince) continue

    // After a handoff the customer's own last message time isn't in the row, so
    // the end of the window is only good enough to sort by, not to show.
    const endsAt = (customerWroteLast ? lastAt : Math.min(lastAt, handoffAt)) + REPLY_WINDOW_MS
    const templateOnly = endsAt <= now
    const recentHandoff = Number.isFinite(handoffAt) && now - handoffAt < DAY_MS

    rows.push({
      endsAt,
      chat: {
        id: c.id,
        phoneNumberId: c.phoneNumberId,
        contactWaId: c.contactWaId,
        lastAt,
        name: contactLabel(c.contactName, c.contactWaId),
        message: customerWroteLast ? readablePreview(c.lastMessagePreview) || null : null,
        wants: recentHandoff || onlyHandoffSince ? c.aiHandoffSummary?.trim() || null : null,
        handedOver: recentHandoff || onlyHandoffSince,
        timeLeft: customerWroteLast && !templateOnly ? endsAt - now : null,
        templateOnly,
      },
    })
  }

  return rows
    .sort((a, b) => {
      if (a.chat.templateOnly !== b.chat.templateOnly) return a.chat.templateOnly ? 1 : -1
      // Still open: least time first. Already closed: most recent first.
      return a.chat.templateOnly ? b.endsAt - a.endsAt : a.endsAt - b.endsAt
    })
    .map((row) => row.chat)
}

/** `45 min`, `3 h`. Rounded down, so it never promises time that isn't there. */
export function formatTimeLeft(ms: number): string {
  if (ms < HOUR_MS) return `${Math.max(1, Math.floor(ms / 60_000))} min`
  return `${Math.floor(ms / HOUR_MS)} h`
}

export interface BriefingHeadline {
  title: string
  detail: string
}

export function briefingHeadline(waiting: readonly WaitingChat[], totalChats: number): BriefingHeadline {
  const open = waiting.filter((c) => !c.templateOnly)
  const late = waiting.length - open.length

  if (open.length > 0) {
    const next = open.find((c) => c.timeLeft != null)
    const title =
      open.length === 1 ? `${open[0].name} is waiting for you.` : `${open.length} customers are waiting for you.`
    const detail = next?.timeLeft
        ? `${open.length === 1 ? "You have" : `${next.name} has the least time:`} ${formatTimeLeft(next.timeLeft)} left before WhatsApp only allows a template.`
        : `The AI passed ${open.length === 1 ? "this chat" : "these chats"} to your team. Reply within 24 hours of the customer's last message.`
    return { title, detail: late > 0 ? `${detail} ${late} more ${late === 1 ? "is" : "are"} past 24 hours.` : detail }
  }
  if (late > 0) {
    return {
      title: late === 1 ? `${waiting[0].name} never got a reply.` : `${late} customers never got a reply.`,
      detail: "Their 24 hours are over, so WhatsApp only allows an approved template now.",
    }
  }
  if (totalChats === 0) {
    return {
      title: "No customer chats yet.",
      detail: "When someone messages your number, they show up here first.",
    }
  }
  return { title: "Every customer has a reply.", detail: "New messages show up here as they arrive." }
}

/** When the last waiting chat has been replied to or skipped. */
export function clearedHeadline(replied: number, skipped: number): BriefingHeadline {
  const parts = [
    replied > 0 ? `You replied to ${count(replied, "customer")}` : null,
    skipped > 0 ? `${replied > 0 ? "" : "You "}skipped ${skipped.toLocaleString()}` : null,
  ].filter(Boolean)
  return { title: "You're done for now.", detail: `${parts.join(" and ")}. New messages show up here as they arrive.` }
}

export interface BriefingNote {
  id: "sending" | "finished" | "scheduled" | "ai" | "ai-off"
  text: string
  href: string
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`
}

export function briefingNotes({
  campaigns,
  ai,
  now,
}: {
  campaigns: readonly Campaign[]
  /** Null when this person may not see it, or it couldn't be read. */
  ai: Pick<AiAutoReplySettings, "enabled" | "planAllows" | "usage"> | null
  now: number
}): BriefingNote[] {
  const notes: BriefingNote[] = []

  // Not one held back by Meta or a daily limit: that is not "sending".
  const sending = campaigns.find((c) => c.status === "running" && !c.deferredReason)
  if (sending) {
    notes.push({
      id: "sending",
      text: `"${sending.name}" is sending: ${sending.sentCount.toLocaleString()} of ${sending.totalRecipients.toLocaleString()} so far.`,
      href: `/dashboard/campaigns/${sending.id}`,
    })
  }

  const finished = campaigns
    .filter((c) => c.status === "completed" && c.sentCount > 0 && now - time(c.completedAt) <= LOOK_BACK_MS)
    .sort((a, b) => time(b.completedAt) - time(a.completedAt))[0]
  if (finished) {
    const parts = [`"${finished.name}" reached ${count(finished.deliveredCount, "person", "people")}.`]
    if (finished.deliveredCount > 0) {
      const replied = finished.repliedCount ?? 0
      // Counts, not a rate: the campaigns page gives rates as a share of sent.
      parts.push(`${finished.readCount.toLocaleString()} read it${replied > 0 ? ` and ${replied.toLocaleString()} replied` : ""}.`)
    }
    notes.push({ id: "finished", text: parts.join(" "), href: `/dashboard/campaigns/${finished.id}` })
  }

  const scheduled = campaigns
    .filter((c) => c.status === "scheduled" && time(c.scheduledAt) > now)
    .sort((a, b) => time(a.scheduledAt) - time(b.scheduledAt))[0]
  if (scheduled) {
    const when = new Date(time(scheduled.scheduledAt)).toLocaleString(undefined, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    })
    notes.push({
      id: "scheduled",
      text: `"${scheduled.name}" goes out ${when}.`,
      href: `/dashboard/campaigns/${scheduled.id}`,
    })
  }

  if (ai?.enabled && ai.usage) {
    const { replies, handoffs } = ai.usage
    notes.push({
      id: "ai",
      text:
        replies + handoffs === 0
          ? "AI replies are on. No customer has needed one yet this month."
          : `The AI sent ${count(replies, "answer")} this month and passed ${count(handoffs, "chat")} to your team.`,
      href: "/dashboard/ai",
    })
  } else if (ai && !ai.enabled && ai.planAllows) {
    notes.push({
      id: "ai-off",
      text: "AI replies are off. Turn them on to answer customers when your team is away.",
      href: "/dashboard/ai",
    })
  }

  return notes
}
