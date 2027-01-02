import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { mapUrl } from "@/lib/map-link"
import { readablePreview } from "@/lib/message-preview"
import { withoutBold } from "@/lib/whatsapp-bold"
import { isTerminalFailure } from "@/lib/message-status"

/** The row WhatsApp shows first. */
export const QUICK_EMOJI = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

/** WhatsApp refuses a reaction on an older message. */
const REACT_MAX_AGE_MS = 30 * 24 * 3_600_000

/** Stored on our server, not only drawn here while it is being sent. */
const isSaved = (m: ConversationMessage) => !m.id.startsWith("pending-")

export const canReply = (m: ConversationMessage) => !!m.waMessageId && !m.deleted && !isTerminalFailure(m.status)

/** WhatsApp lets a business react only to what the customer sent. */
export const canReact = (m: ConversationMessage, now: number) =>
  m.sender === "them" && !!m.waMessageId && !m.deleted && now - m.timestamp.getTime() < REACT_MAX_AGE_MS

/** Text, files, places and contact cards. Not a template or a payment link. */
export const canForward = (m: ConversationMessage) => isSaved(m) && !!m.forwardable && !isTerminalFailure(m.status)

export const canStar = (m: ConversationMessage) => isSaved(m) && !m.deleted

export const hasInfo = (m: ConversationMessage) => m.sender === "me" && isSaved(m) && !m.deleted

/** The words to copy; none for a photo without a caption. */
export function copyTextOf(m: ConversationMessage, shown: string): string {
  if (m.deleted) return ""
  if (m.media) return m.media.caption ?? m.media.transcript ?? ""
  if (m.location) return mapUrl(m.location)
  if (m.contacts) return m.contacts.map((c) => [c.name, ...c.phones].join(" ")).join("\n")
  return shown
}

/** One line for a quote: "Photo: the blue one". */
export const quoteText = (m: ConversationMessage, shown: string) =>
  m.media ? readablePreview(`[${m.media.voice ? "voice" : m.media.type}] ${m.media.caption || m.media.filename || ""}`) : withoutBold(shown)
