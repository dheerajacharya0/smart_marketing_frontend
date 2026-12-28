import type { ConversationMessage } from "@/hooks/use-chat-messages"

export interface UnreadLine {
  /** The first message this person hadn't seen; the line goes above it. */
  messageId: string
  count: number
}

/**
 * Where "3 unread messages" goes. `readAt` is how far they had read before
 * opening the chat, null when they never had.
 */
export function unreadLine(messages: ConversationMessage[], readAt: Date | null): UnreadLine | null {
  const unread = messages.filter((m) => m.sender === "them" && (!readAt || m.timestamp > readAt))
  return unread.length ? { messageId: unread[0].id, count: unread.length } : null
}
