import { mergeStatus } from "@/lib/message-status"
import type { UnreadTotal } from "@/services/api"
import type { Conversation } from "@/hooks/use-whatsapp-conversations"

/** Which chats the list shows. Archived chats have a list of their own. */
export interface ChatView {
  show: "all" | "unread" | "needs-person" | "archived"
  /** A teammate's id, or chats nobody has taken. */
  assignee?: string | "unassigned"
  label?: string
}

export const ALL_CHATS: ChatView = { show: "all" }

export const isUnread = (c: Conversation) => c.unreadCount > 0 || c.markedUnread

export const isMuted = (c: Pick<Conversation, "mutedUntil">, now: number) =>
  c.mutedUntil !== null && new Date(c.mutedUntil).getTime() > now

export function inView(c: Conversation, view: ChatView): boolean {
  // A customer waiting for a person must not be missed because the chat was
  // archived, so that list shows those too.
  if (view.show !== "needs-person" && (c.archivedAt !== null) !== (view.show === "archived")) return false
  if (view.show === "unread" && !isUnread(c)) return false
  if (view.show === "needs-person" && !c.needsPersonAt) return false
  if (view.assignee === "unassigned" ? c.assigneeId !== null : view.assignee && c.assigneeId !== view.assignee) return false
  return !view.label || c.labels.includes(view.label)
}

/** Pinned chats on top, then the newest message first. */
export const byPinnedThenNewest = (a: Conversation, b: Conversation) =>
  Number(b.pinnedAt !== null) - Number(a.pinnedAt !== null) || b.lastMessageAt.getTime() - a.lastMessageAt.getTime()

/** By name, or by any part of the number however it is typed ("+91 98000"). */
export function matchesSearch(c: Pick<Conversation, "name" | "contactWaId">, query: string): boolean {
  const text = query.trim().toLowerCase()
  if (c.name.toLowerCase().includes(text)) return true
  const digits = text.replace(/[\s()+-]/g, "")
  return /^\d+$/.test(digits) && c.contactWaId.includes(digits)
}

/** The time for today, then "Yesterday", the weekday for a week, then the date. */
export function chatTime(date: Date, now: number): string {
  if (date.getTime() <= 0) return ""
  const midnight = (t: Date) => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
  // Rounded: a day is 23 or 25 hours long when the clocks change.
  const days = Math.round((midnight(new Date(now)) - midnight(date)) / 86_400_000)
  if (days <= 0) return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  if (days === 1) return "Yesterday"
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "long" })
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "2-digit", year: "numeric" })
}

/** A found message, cut to start near the match so the match is on screen. */
export function searchSnippet(text: string, query: string): { before: string; match: string; after: string } {
  const flat = text.replace(/\s+/g, " ")
  const needle = query.trim().replace(/\s+/g, " ")
  const at = flat.toLowerCase().indexOf(needle.toLowerCase())
  if (at < 0) return { before: flat, match: "", after: "" }
  const from = at > 24 ? at - 16 : 0
  return {
    before: (from ? "…" : "") + flat.slice(from, at),
    match: flat.slice(at, at + needle.length),
    after: flat.slice(at + needle.length),
  }
}

/** Whether the signed-in user muted or archived this chat, so it must stay quiet. */
export function isSilenced(unread: UnreadTotal | undefined, conversationId: string | undefined, now: number): boolean {
  const own = unread?.silenced?.find((s) => s.id === conversationId)
  return own !== undefined && (own.until === null || new Date(own.until).getTime() > now)
}

interface MessageEvent {
  direction?: string
  messageType?: string | null
  waMessageId?: string | null
  status?: string | null
  source?: string | null
}

/**
 * Whose ticks the row shows after a realtime event: the newest message, and
 * only when we wrote it.
 */
export function ticksAfter(
  row: Conversation,
  type: "message" | "status",
  event: MessageEvent | undefined,
): Pick<Conversation, "lastMessageId" | "lastMessageStatus"> {
  if (row.lastMessageDirection !== "outbound") return { lastMessageId: null, lastMessageStatus: null }
  if (type === "message" && event?.direction === "outbound" && event.messageType !== "reaction") {
    return {
      lastMessageId: event.waMessageId ?? null,
      lastMessageStatus: event.status ?? (event.source === "business_app" ? "sent" : null),
    }
  }
  const { lastMessageId, lastMessageStatus } = row
  if (type === "status" && lastMessageId && event?.waMessageId === lastMessageId) {
    return { lastMessageId, lastMessageStatus: mergeStatus(lastMessageStatus, event.status) ?? null }
  }
  return { lastMessageId, lastMessageStatus }
}
