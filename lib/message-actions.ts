import type { ConversationMessage } from "@/hooks/use-chat-messages"
import { readablePreview } from "@/lib/message-preview"
import { isTerminalFailure } from "@/lib/message-status"

/** The row WhatsApp shows first. */
export const QUICK_EMOJI = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

/** WhatsApp refuses a reaction on an older message. */
const REACT_MAX_AGE_MS = 30 * 24 * 3_600_000

/** Stored on our server, not only drawn here while it is being sent. */
const isSaved = (m: ConversationMessage) => !m.id.startsWith("pending-")

export const canReply = (m: ConversationMessage) => !!m.waMessageId && !isTerminalFailure(m.status)

/** WhatsApp lets a business react only to what the customer sent. */
export const canReact = (m: ConversationMessage, now: number) =>
  m.sender === "them" && !!m.waMessageId && now - m.timestamp.getTime() < REACT_MAX_AGE_MS

/** Text and files. Not a template, a location, a contact card or a payment link. */
export const canForward = (m: ConversationMessage) => isSaved(m) && !!m.forwardable && !isTerminalFailure(m.status)

export const canStar = isSaved

export const hasInfo = (m: ConversationMessage) => m.sender === "me" && isSaved(m)

/** The words to copy; none for a photo without a caption. */
export const copyTextOf = (m: ConversationMessage, shown: string) => (m.media ? (m.media.caption ?? "") : shown)

/** One line for a quote: "Photo: the blue one". */
export const quoteText = (m: ConversationMessage, shown: string) =>
  m.media ? readablePreview(`[${m.media.type}] ${m.media.caption || m.media.filename || ""}`) : shown
