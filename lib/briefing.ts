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
  /** Messages the signed-in person hasn't opened. */
  unread: number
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
 * Chats where the team has the next move: those running out of time, then the
 * newest message first as in WhatsApp, then those only a template can reach.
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
        unread: customerWroteLast ? c.unreadCount : 0,
        wants: recentHandoff || onlyHandoffSince ? c.aiHandoffSummary?.trim() || null : null,
        handedOver: recentHandoff || onlyHandoffSince,
        timeLeft: customerWroteLast && !templateOnly ? endsAt - now : null,
        templateOnly,
      },
    })
  }

  // 0: time is running out, 1: still open, 2: the 24 hours are over.
  const group = ({ chat, endsAt }: (typeof rows)[number]) => (chat.templateOnly ? 2 : endsAt - now < URGENT_MS ? 0 : 1)
  return rows
    .sort((a, b) => group(a) - group(b) || (group(a) === 0 ? a.endsAt - b.endsAt : b.chat.lastAt - a.chat.lastAt))
    .map((row) => row.chat)
}

/** `45 min`, `3 h`. Rounded down, so it never promises time that isn't there. */
export function formatTimeLeft(ms: number): string {
  if (ms < HOUR_MS) return `${Math.max(1, Math.floor(ms / 60_000))} min`
  return `${Math.floor(ms / HOUR_MS)} h`
}

export interface BriefingHeadline {
  title: string
  detail?: string
}

export function briefingHeadline(waiting: readonly WaitingChat[], totalChats: number): BriefingHeadline {
  const open = waiting.filter((c) => !c.templateOnly)
  const late = waiting.length - open.length

  if (open.length > 0) {
    return {
      title: open.length === 1 ? `${open[0].name} is waiting` : `${open.length} customers waiting`,
      detail: late > 0 ? `${late} more ${late === 1 ? "is" : "are"} past 24 hours.` : undefined,
    }
  }
  if (late > 0) {
    return {
      title: late === 1 ? `${waiting[0].name} never got a reply` : `${late} customers never got a reply`,
      detail: "Their 24 hours are over, so WhatsApp only allows an approved template now.",
    }
  }
  if (totalChats === 0) {
    return {
      title: "No customer chats yet",
      detail: "When someone messages your number, they show up here first.",
    }
  }
  return { title: "Every customer has a reply", detail: "New messages show up here as they arrive." }
}

/** When the last waiting chat has been replied to or skipped. */
export function clearedHeadline(replied: number, skipped: number): BriefingHeadline {
  const parts = [
    replied > 0 ? `You replied to ${count(replied, "customer")}` : null,
    skipped > 0 ? `${replied > 0 ? "" : "You "}skipped ${skipped.toLocaleString()}` : null,
  ].filter(Boolean)
  return { title: "You're done for now", detail: `${parts.join(" and ")}. New messages show up here as they arrive.` }
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`
}

/** The campaigns worth a row on Home: the one going out, the last one that went out, and the next one. */
export function homeCampaigns(campaigns: readonly Campaign[], now: number): { running?: Campaign; latest?: Campaign; next?: Campaign } {
  const went = (c: Campaign) => time(c.startedAt ?? c.completedAt ?? c.createdAt)
  return {
    running: campaigns.filter((c) => c.status === "running").sort((a, b) => went(b) - went(a))[0],
    latest: campaigns.filter((c) => c.status !== "running" && c.sentCount > 0).sort((a, b) => went(b) - went(a))[0],
    next: campaigns
      .filter((c) => c.status === "scheduled" && c.sentCount === 0 && time(c.scheduledAt) > now)
      .sort((a, b) => time(a.scheduledAt) - time(b.scheduledAt))[0],
  }
}

/** The AI assistant's line, or null when there is nothing to offer this person. */
export function aiLine(ai: Pick<AiAutoReplySettings, "enabled" | "planAllows" | "usage"> | null): string | null {
  if (!ai) return null
  if (!ai.enabled) return ai.planAllows ? "Off. Turn it on to answer when your team is away" : null
  if (!ai.usage) return "On"
  const { replies, handoffs } = ai.usage
  return replies + handoffs === 0
    ? "On. No customer has needed it yet this month"
    : `${count(replies, "answer")} this month, passed ${handoffs.toLocaleString()} to you`
}
