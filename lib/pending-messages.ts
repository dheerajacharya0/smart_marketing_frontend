import type { ConversationMessage } from "@/hooks/use-chat-messages"

/** A message drawn the moment it is sent, before the backend has it. */
export interface PendingMessage extends ConversationMessage {
  /**
   * While its request is out: the time of the newest message here when it left.
   * By the backend's clock, as this device's may be wrong.
   */
  sentAfter?: number
}

const sameContent = (saved: ConversationMessage, pending: ConversationMessage) =>
  pending.media
    ? saved.media?.type === pending.media.type
    : !saved.media && !saved.interactive && saved.content.trim() === pending.content.trim()

/**
 * The thread with what is being sent at its end, each message once.
 *
 * The backend saves a message and tells every open screen before it answers
 * the request that sent it, so for a moment the saved one is here and nothing
 * says it is ours. Until the answer brings its id it is known by its words.
 *
 * `sentAs` has, for each WhatsApp id we were answered with, the pending
 * message it belongs to. A saved message keeps that one's place on screen
 * (`shownAs`), so it changes there instead of appearing a second time.
 */
export function withPending(
  thread: ConversationMessage[],
  pending: PendingMessage[],
  sentAs: ReadonlyMap<string, string>,
): ConversationMessage[] {
  if (!pending.length && !sentAs.size) return thread
  const shownAs = new Map<string, string>()
  for (const m of thread) {
    const ours = m.waMessageId && sentAs.get(m.waMessageId)
    if (ours) shownAs.set(m.id, ours)
  }
  for (const p of pending) {
    const { sentAfter } = p
    if (sentAfter === undefined) continue
    const saved = thread.find(
      (m) => m.sender === "me" && !m.sentByAi && !m.reactionTo && !shownAs.has(m.id) && m.timestamp.getTime() > sentAfter && sameContent(m, p),
    )
    if (saved) shownAs.set(saved.id, p.id)
  }
  const landed = new Set(shownAs.values())
  return [
    ...thread.map((m) => (shownAs.has(m.id) ? { ...m, shownAs: shownAs.get(m.id) } : m)),
    ...pending.filter((p) => !landed.has(p.id)),
  ]
}
