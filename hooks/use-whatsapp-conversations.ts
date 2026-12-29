"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  getUserDataFromCookie,
  getActiveWhatsappContext,
  getAvailableWhatsappContexts,

  getChatConversations,
  type WhatsappContext,
} from "@/services/api"
import { useActiveNumber } from "@/hooks/use-active-number"
import { contactLabel } from "@/lib/contact-name"
import { ticksAfter } from "@/lib/chat-list"
import { isReactionPreview, readablePreview } from "@/lib/message-preview"
import { reportSilent, swallow } from "@/lib/observability"
import { useChatSocket, type ChatSocketMessage } from "@/hooks/use-chat-socket"

export interface Conversation {
  id: string
  wabaId: string
  phoneNumberId: string
  contactWaId: string
  name: string
  lastMessage: string
  /** `lastMessage` is the customer's reaction, not our message with its ticks. */
  lastIsReaction: boolean
  lastMessageAt: Date
  /** Who wrote last; null from a payload that doesn't say. */
  lastMessageDirection: "inbound" | "outbound" | null
  unreadCount: number
  assigneeId: string | null
  assigneeName: string | null
  labels: string[]
  /** When AI auto-reply last handed this chat to the team, or null. */
  aiHandoffAt: string | null
  /** What the AI told the team the customer wants at that handoff, or null. */
  aiHandoffSummary: string | null
  /** Waiting for a person since: the AI or a chatbot handed it over. */
  needsPersonAt: string | null
  /** Blocked by us in WhatsApp since. */
  blockedAt: string | null
  /** The signed-in user's own settings for this chat; nobody else sees them. */
  pinnedAt: string | null
  archivedAt: string | null
  mutedUntil: string | null
  markedUnread: boolean
  /** Our newest message and how far it got; null when they wrote last. */
  lastMessageId: string | null
  lastMessageStatus: string | null
}

/**
 * The conversation row as the API list and the socket both send it. Named so
 * the mapper and the update subscriber below share one shape instead of each
 * taking `any`.
 */
export interface RawConversation {
  id: string
  wabaId: string
  phoneNumberId: string
  contactWaId: string
  contactName?: string | null
  lastMessagePreview?: string | null
  lastMessageAt?: string | null
  lastMessageDirection?: "inbound" | "outbound" | null
  unreadCount?: number | null
  assigneeId?: string | null
  assigneeName?: string | null
  labels?: string[] | null
  aiHandoffAt?: string | null
  aiHandoffSummary?: string | null
  needsPersonAt?: string | null
  blockedAt?: string | null
  pinnedAt?: string | null
  archivedAt?: string | null
  mutedUntil?: string | null
  markedUnread?: boolean
  lastMessageId?: string | null
  lastMessageStatus?: string | null
}

/** Only the list request knows whose list it is; every other payload omits these. */
const LIST_ONLY = ["pinnedAt", "archivedAt", "mutedUntil", "markedUnread", "lastMessageId", "lastMessageStatus"] as const

/**
 * A realtime payload from a backend that doesn't send `aiHandoffAt` leaves
 * the field out; mapping that to null would hide the Resume AI banner on
 * every new message while the AI is still paused. The handoff summary, the
 * wait for a person and the labels are kept the same way, each on its own.
 */
export function keepHandoff(updated: Conversation, raw: RawConversation, prev?: Conversation): Conversation {
  if (!prev) return updated
  return {
    ...updated,
    ...(raw.aiHandoffAt === undefined && { aiHandoffAt: prev.aiHandoffAt }),
    ...(raw.aiHandoffSummary === undefined && { aiHandoffSummary: prev.aiHandoffSummary }),
    ...(raw.needsPersonAt === undefined && { needsPersonAt: prev.needsPersonAt }),
    ...(raw.blockedAt === undefined && { blockedAt: prev.blockedAt }),
    ...(raw.labels == null && { labels: prev.labels }),
    ...Object.fromEntries(LIST_ONLY.filter((key) => raw[key] === undefined).map((key) => [key, prev[key]])),
  }
}

function mapConversation(raw: RawConversation): Conversation {
  return {
    id: raw.id,
    wabaId: raw.wabaId,
    phoneNumberId: raw.phoneNumberId,
    contactWaId: raw.contactWaId,
    name: contactLabel(raw.contactName, raw.contactWaId),
    lastMessage: readablePreview(raw.lastMessagePreview),
    lastIsReaction: isReactionPreview(raw.lastMessagePreview),
    // A row with no timestamp sorts to the bottom rather than becoming an
    // Invalid Date that breaks every comparison it touches.
    lastMessageAt: raw.lastMessageAt ? new Date(raw.lastMessageAt) : new Date(0),
    lastMessageDirection: raw.lastMessageDirection ?? null,
    unreadCount: raw.unreadCount || 0,
    assigneeId: raw.assigneeId ?? null,
    assigneeName: raw.assigneeName ?? null,
    labels: Array.isArray(raw.labels) ? raw.labels : [],
    aiHandoffAt: raw.aiHandoffAt ?? null,
    aiHandoffSummary: raw.aiHandoffSummary ?? null,
    needsPersonAt: raw.needsPersonAt ?? null,
    blockedAt: raw.blockedAt ?? null,
    pinnedAt: raw.pinnedAt ?? null,
    archivedAt: raw.archivedAt ?? null,
    mutedUntil: raw.mutedUntil ?? null,
    markedUnread: raw.markedUnread ?? false,
    lastMessageId: raw.lastMessageId ?? null,
    lastMessageStatus: raw.lastMessageStatus ?? null,
  }
}

/**
 * Conversation-row updates that don't come from the socket.
 *
 * The inbox mounts this hook twice — once in the conversation list, once in
 * the open thread — and each instance keeps its own state, so there is no
 * shared cache one can write to for the other to notice. This is that shared
 * point: publish once, every mounted instance patches the row it holds.
 */
type ConversationSubscriber = (raw: RawConversation) => void
const conversationSubscribers = new Set<ConversationSubscriber>()

export function publishConversationUpdate(raw: RawConversation) {
  if (!raw?.id) return
  conversationSubscribers.forEach((fn) => fn(raw))
}

/**
 * The thread currently on screen, and the rows known to be read.
 *
 * The unread badge is cleared here rather than from whatever the mark-read
 * response happens to contain. Two reasons. The response shape is the
 * server's business and an envelope change would silently stop the badge
 * clearing again. And more importantly the badge is a statement about the
 * person looking at the screen: they have the thread open, so for them it is
 * read, and that is true before any request comes back.
 *
 * Keeping the open id also stops a socket update from putting the badge back
 * — a `message` event carries the row as the server sees it, and the server
 * does not know this user is staring at that thread right now.
 */
type PatchSubscriber = (conversationId: string, changes: Partial<Conversation>) => void
const patchSubscribers = new Set<PatchSubscriber>()
let openConversationId: string | null = null
const READ = { unreadCount: 0, markedUnread: false }

/** Changes fields of one row everywhere it is on screen. */
export function patchConversation(conversationId: string, changes: Partial<Conversation>) {
  patchSubscribers.forEach((fn) => fn(conversationId, changes))
}

export function setOpenConversation(conversationId: string | null) {
  openConversationId = conversationId
  if (conversationId) patchConversation(conversationId, READ)
}

/**
 * A live change to the rows. `replayed`: put on a list that was read around
 * the same time, so that list may have it already, or something newer.
 */
type Change = (rows: Conversation[], replayed: boolean) => Conversation[]

export function useWhatsappConversations() {
  const [context, setContext] = useState<WhatsappContext | null>(null)
  const [availableContexts, setAvailableContexts] = useState<WhatsappContext[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  // A failed lookup or list read. Kept apart from `context`/`conversations`:
  // both are empty then, and the inbox used to read that as "No account
  // connected" / "No conversations yet".
  const [error, setError] = useState<unknown>(null)
  const contextRef = useRef<WhatsappContext | null>(null)
  const rowsRef = useRef<Conversation[]>([])
  useEffect(() => {
    rowsRef.current = conversations
  }, [conversations])

  // A list takes a moment to arrive, and what changes meanwhile isn't in it.
  const loads = useRef(new Set<Change[]>())
  const change = useCallback((apply: Change) => {
    loads.current.forEach((missed) => missed.push(apply))
    setConversations((prev) => apply(prev, false))
  }, [])

  // Only the newest list read may write: an older one landing last would put
  // stale rows back.
  const latestList = useRef(0)
  const loadConversationsFor = useCallback(async (ctx: WhatsappContext | null) => {
    const id = ++latestList.current
    if (!ctx) {
      setConversations([])
      return []
    }
    const missed: Change[] = []
    loads.current.add(missed)
    const res: any = await getChatConversations(ctx.accountId).finally(() => loads.current.delete(missed))
    const list = Array.isArray(res) ? res : res?.data
    const mapped = (Array.isArray(list) ? list : [])
      .map(mapConversation)
      .filter((c) => c.phoneNumberId === ctx.phoneNumberId)
      // Same rule as the socket path: a refetch shouldn't bring the badge
      // back on the thread the user is reading.
      .map((c) => (c.id === openConversationId ? { ...c, ...READ } : c))
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
    // Superseded: still hand the rows to a caller polling for them, but leave
    // the list on screen to the newer read.
    if (id !== latestList.current) return mapped
    setConversations(missed.reduce((rows, apply) => apply(rows, true), mapped))
    // A list that loaded answers any earlier failure (a reconnect or poll
    // recovering from one).
    setError(null)
    return mapped
  }, [])

  // Re-fetches just the conversation list for the current context (cheap poll,
  // skips re-resolving the account/context like the full refetch() below does).
  const refetchConversations = useCallback(() => {
    return loadConversationsFor(contextRef.current)
  }, [loadConversationsFor])

  const refetch = useCallback(async () => {
    const user = getUserDataFromCookie()
    if (!user?.id) {
      setLoading(false)
      return
    }
    try {
      const [ctx, all] = await Promise.all([
        getActiveWhatsappContext(),
        getAvailableWhatsappContexts(),
      ])
      setContext(ctx)
      contextRef.current = ctx
      setAvailableContexts(all)
      await loadConversationsFor(ctx)
      // No number at all is an answer, not a failure (loadConversationsFor
      // only clears the error when it actually read a list).
      if (!ctx) setError(null)
    } catch (err) {
      reportSilent(err, { source: "hooks/use-whatsapp-conversations.ts", step: "load" })
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [loadConversationsFor])

  // For the error state's "Try again": show the loading state while it runs.
  const retry = useCallback(() => {
    setLoading(true)
    void refetch()
  }, [refetch])

  // The inbox's own number picker is the global switch: switching here
  // moves the whole dashboard (and re-mounts this page on the new number),
  // so the inbox can never show one number while campaigns send from another.
  const { switchNumber } = useActiveNumber()
  const switchContext = useCallback(
    async (phoneNumberId: string) => {
      if (!availableContexts.some((c) => c.phoneNumberId === phoneNumberId)) return
      switchNumber(phoneNumberId)
    },
    [availableContexts, switchNumber]
  )

  useEffect(() => {
    refetch()
  }, [refetch])

  // Realtime updates over the WS: every 'message'/'status' event carries the
  // updated Conversation row — patch it in place instead of refetching the list.
  const handleSocketMessage = useCallback((msg: ChatSocketMessage) => {
    if (msg.type === "flow_handoff") {
      const id = msg.conversation?.id ?? msg.conversationId
      const since = msg.at ?? new Date().toISOString()
      const known = id && rowsRef.current.some((c) => c.id === id)
      if (known) {
        change((prev) => prev.map((c) => (c.id === id ? { ...c, needsPersonAt: since } : c)))
      } else if (id) {
        // A chat the list doesn't have yet: read it in.
        loadConversationsFor(contextRef.current).catch(swallow("hooks/use-whatsapp-conversations.ts"))
      }
      return
    }
    if (msg.type === "message_updated") {
      // Nothing new to read and no new place in the list: only the words change.
      const { lastMessage, lastIsReaction, lastMessageAt } = mapConversation(msg.conversation)
      change((prev) => prev.map((c) => (c.id === msg.conversation.id && c.lastMessageAt <= lastMessageAt ? { ...c, lastMessage, lastIsReaction } : c)))
      return
    }
    if (msg.type !== "message" && msg.type !== "status") return
    if (contextRef.current && msg.conversation.phoneNumberId !== contextRef.current.phoneNumberId) return
    const updated = mapConversation(msg.conversation)
    // The count in a payload is one number for the whole team. This user's own
    // goes up by one for a new message from the customer; a reaction isn't one.
    const isNew = msg.type === "message" && msg.event?.direction === "inbound" && msg.event.messageType !== "reaction"
    change((prev, replayed) => {
      const before = prev.find((c) => c.id === updated.id)
      if (replayed && before && before.lastMessageAt > updated.lastMessageAt) return prev
      const counted = replayed && before?.lastMessageAt.getTime() === updated.lastMessageAt.getTime()
      const merged = keepHandoff(updated, msg.conversation, before)
      Object.assign(merged, ticksAfter(merged, msg.type, msg.event))
      if (before) merged.unreadCount = before.unreadCount + (isNew && !counted ? 1 : 0)
      // Being read wins over any count for the open thread.
      if (merged.id === openConversationId) Object.assign(merged, READ)
      const next = [merged, ...prev.filter((c) => c.id !== updated.id)]
      return next.sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
    })
  }, [loadConversationsFor, change])

  // Row updates published from elsewhere in the inbox (see above).
  useEffect(() => {
    const apply = (raw: RawConversation) => {
      const updated = mapConversation(raw)
      if (contextRef.current && updated.phoneNumberId !== contextRef.current.phoneNumberId) return
      // Its unread count is the whole team's; this user's own stays.
      change((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...keepHandoff(updated, raw, c), unreadCount: c.unreadCount } : c)),
      )
    }
    conversationSubscribers.add(apply)
    return () => {
      conversationSubscribers.delete(apply)
    }
  }, [change])

  // A thread being opened clears its badge here and now; a pin, archive, mute
  // or unread mark shows before the server has answered.
  useEffect(() => {
    const patch: PatchSubscriber = (conversationId, changes) => {
      change((prev) => prev.map((c) => (c.id === conversationId ? { ...c, ...changes } : c)))
    }
    patchSubscribers.add(patch)
    // A list that mounts while a thread is already open (navigating back to
    // the inbox on a phone) starts with that row already cleared.
    if (openConversationId) patch(openConversationId, READ)
    return () => {
      patchSubscribers.delete(patch)
    }
  }, [change])

  // Events during a disconnect aren't replayed server-side — re-fetch on reconnect.
  const handleReconnect = useCallback(() => {
    // Best effort: the list on screen stays if this fails (it used to be an
    // unhandled rejection).
    loadConversationsFor(contextRef.current).catch(swallow("hooks/use-whatsapp-conversations.ts"))
  }, [loadConversationsFor])

  useChatSocket(context?.accountId ?? null, handleSocketMessage, handleReconnect)

  return {
    context,
    availableContexts,
    conversations,
    loading,
    error,
    retry,
    refetch,
    refetchConversations,
    switchContext,
  }
}
