import { REPLY_WINDOW_MS, URGENT_MS } from "@/lib/briefing"

/** How much of the 24-hour reply time is left on a chat. */
export interface ReplyWindow {
  leftMs: number
  /** 1 just after they wrote, 0 when it has run out. */
  share: number
  urgent: boolean
}

/** Null when unknown or over. `endsAt` is when WhatsApp stops taking free-form replies. */
export function replyWindow(endsAt: number | null | undefined, now: number): ReplyWindow | null {
  if (endsAt == null || !Number.isFinite(endsAt)) return null
  const leftMs = endsAt - now
  if (leftMs <= 0) return null
  return { leftMs, share: Math.min(1, leftMs / REPLY_WINDOW_MS), urgent: leftMs < URGENT_MS }
}

/**
 * When a list row's window ends. The row only says when the *last* message
 * was, so this is known only while that message is the customer's.
 */
export function windowEndOfRow(row: { lastMessageAt: Date; lastMessageDirection: "inbound" | "outbound" | null }): number | null {
  const at = row.lastMessageAt.getTime()
  return row.lastMessageDirection === "inbound" && at > 0 ? at + REPLY_WINDOW_MS : null
}
