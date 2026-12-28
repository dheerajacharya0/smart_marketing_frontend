"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  getUserDataFromCookie,
  getActiveWhatsappContext,
  getAvailableWhatsappContexts,

  getChatConversations,
  type WhatsappContext,
  type ConversationFilters,
} from "@/services/api"
import { useActiveNumber } from "@/hooks/use-active-number"
import { contactLabel } from "@/lib/contact-name"
import { readablePreview } from "@/lib/message-preview"
import { reportSilent, swallow } from "@/lib/observability"
import { useChatSocket, type ChatSocketMessage } from "@/hooks/use-chat-socket"

export interface Conversation {
  id: string
  wabaId: string
  phoneNumberId: string
  contactWaId: string
  name: string
  lastMessage: string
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
}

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
    ...(raw.labels == null && { labels: prev.labels }),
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
type ReadSubscriber = (conversationId: string) => void
const readSubscribers = new Set<ReadSubscriber>()
let openConversationId: string | null = null

export function setOpenConversation(conversationId: string | null) {
  openConversationId = conversationId
  if (conversationId) readSubscribers.forEach((fn) => fn(conversationId))
}

// Does a conversation still belong in the list under the active filter? Used
// to drop rows when a WS update pushes them out of the current filter (e.g. a
// conversation gets assigned while "Unassigned" is selected).
function matchesFilter(c: Conversation, filters: ConversationFilters): boolean {
  if (filters.unassigned && c.assigneeId != null) return false
  if (filters.needsPerson && !c.needsPersonAt) return false
  if (filters.assigneeId && c.assigneeId !== filters.assigneeId) return false
  if (filters.label && !c.labels.includes(filters.label.toLowerCase())) return false
  return true
}

export function useWhatsappConversations() {
  const [context, setContext] = useState<WhatsappContext | null>(null)
  const [availableContexts, setAvailableContexts] = useState<WhatsappContext[]>([])
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  // A failed lookup or list read. Kept apart from `context`/`conversations`:
  // both are empty then, and the inbox used to read that as "No account
  // connected" / "No conversations yet".
  const [error, setError] = useState<unknown>(null)
  const [filters, setFiltersState] = useState<ConversationFilters>({})
  const contextRef = useRef<WhatsappContext | null>(null)
  const filtersRef = useRef<ConversationFilters>({})
  const rowsRef = useRef<Conversation[]>([])
  useEffect(() => {
    rowsRef.current = conversations
  }, [conversations])

  // Only the newest list read may write: two quick filter changes used to let
  // the first one's answer, landing last, replace the second's.
  const latestList = useRef(0)
  const loadConversationsFor = useCallback(async (ctx: WhatsappContext | null) => {
    const id = ++latestList.current
    if (!ctx) {
      setConversations([])
      return []
    }
    const res: any = await getChatConversations(ctx.accountId, filtersRef.current)
    const list = Array.isArray(res) ? res : res?.data
    const mapped = (Array.isArray(list) ? list : [])
      .map(mapConversation)
      .filter((c) => c.phoneNumberId === ctx.phoneNumberId)
      // Same rule as the socket path: a refetch shouldn't bring the badge
      // back on the thread the user is reading.
      .map((c) => (c.id === openConversationId ? { ...c, unreadCount: 0 } : c))
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
    // Superseded: still hand the rows to a caller polling for them, but leave
    // the list on screen to the newer read.
    if (id !== latestList.current) return mapped
    setConversations(mapped)
    // A list that loaded answers any earlier failure (a reconnect or poll
    // recovering from one).
    setError(null)
    return mapped
  }, [])

  const setFilters = useCallback(
    (next: ConversationFilters) => {
      filtersRef.current = next
      setFiltersState(next)
      setLoading(true)
      // The rows on screen are the previous filter's; a failure must say so
      // rather than leave them under the new filter (it was also unhandled).
      // A newer filter change owns the error and the spinner: an older one
      // failing or finishing late must not touch either.
      loadConversationsFor(contextRef.current)
        .catch((err) => {
          if (filtersRef.current === next) setError(err)
        })
        .finally(() => {
          if (filtersRef.current === next) setLoading(false)
        })
    },
    [loadConversationsFor]
  )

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
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, needsPersonAt: since } : c)))
      } else if (id && filtersRef.current.needsPerson) {
        // Not on screen under this filter until now: read it in.
        loadConversationsFor(contextRef.current).catch(swallow("hooks/use-whatsapp-conversations.ts"))
      }
      return
    }
    if (msg.type !== "message" && msg.type !== "status") return
    if (contextRef.current && msg.conversation.phoneNumberId !== contextRef.current.phoneNumberId) return
    const updated = mapConversation(msg.conversation)
    // Being read wins over the server's count for the open thread.
    if (updated.id === openConversationId) updated.unreadCount = 0
    setConversations((prev) => {
      // If an assignee/label change pushes this row out of the active filter,
      // drop it; otherwise upsert and re-sort.
      // Judged on the merged row: a payload may leave out labels or the wait.
      const merged = keepHandoff(updated, msg.conversation, prev.find((c) => c.id === updated.id))
      if (!matchesFilter(merged, filtersRef.current)) {
        return prev.filter((c) => c.id !== updated.id)
      }
      const next = [merged, ...prev.filter((c) => c.id !== updated.id)]
      return next.sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
    })
  }, [loadConversationsFor])

  // Row updates published from elsewhere in the inbox (see above).
  useEffect(() => {
    const apply = (raw: RawConversation) => {
      const updated = mapConversation(raw)
      if (contextRef.current && updated.phoneNumberId !== contextRef.current.phoneNumberId) return
      if (updated.id === openConversationId) updated.unreadCount = 0
      // Same rule as the socket path: a chat just assigned leaves "Needs a
      // person", one that lost the label leaves that label's list.
      setConversations((prev) =>
        prev.flatMap((c) => {
          if (c.id !== updated.id) return [c]
          const merged = keepHandoff(updated, raw, c)
          return matchesFilter(merged, filtersRef.current) ? [merged] : []
        }),
      )
    }
    conversationSubscribers.add(apply)
    return () => {
      conversationSubscribers.delete(apply)
    }
  }, [])

  // A thread being opened clears its badge here and now.
  useEffect(() => {
    const markRead = (conversationId: string) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
      )
    }
    readSubscribers.add(markRead)
    // A list that mounts while a thread is already open (navigating back to
    // the inbox on a phone) starts with that row already cleared.
    if (openConversationId) markRead(openConversationId)
    return () => {
      readSubscribers.delete(markRead)
    }
  }, [])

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
    filters,
    setFilters,
    refetch,
    refetchConversations,
    switchContext,
  }
}
