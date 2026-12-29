"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { getChatMessages, markChatConversationRead, reactToMessage, starMessage } from "@/services/api"
import {
  publishConversationUpdate,
  setOpenConversation,
} from "@/hooks/use-whatsapp-conversations"
import { getErrorMessage } from "@/lib/errors"
import { failureFromPayload, isTerminalFailure, mergeStatus } from "@/lib/message-status"
import { toast } from "react-hot-toast"
import { useChatSocket, type ChatSocketMessage } from "@/hooks/use-chat-socket"
import { useLooking } from "@/hooks/use-looking"
import { queryKeys } from "@/hooks/use-queries"
import { reportSilent, swallow } from "@/lib/observability"

const PAGE_SIZE = 50

/**
 * Where to load older messages from: the oldest one here, itself included.
 * WhatsApp gives whole seconds, so photos sent together share one, and a page
 * can end between them. The ones that come again are dropped.
 */
const upTo = (receivedAt: string) => new Date(Date.parse(receivedAt) + 1).toISOString()
/** The most the backend gives at once, for going back to an old message. */
const BIG_PAGE = 200
const MAX_BIG_PAGES = 15

/**
 * Marking a thread read is a write whose only visible effect is a badge
 * disappearing — so when it fails, nothing looks wrong. It just quietly
 * doesn't stick, and the badge is back on the next visit with no clue why.
 *
 * Say so once per session: enough for the user to know the read state isn't
 * being saved, without a toast every time they open a conversation.
 */
let reportedReadFailure = false

function reportReadFailure(err: unknown) {
  const detail = getErrorMessage(err) || "Unknown error"
  console.error("Failed to mark conversation read:", err)
  if (reportedReadFailure) return
  reportedReadFailure = true
  toast.error(`Couldn't save your read position: ${detail}. Unread counts may come back.`)
}

const MEDIA_TYPES = ["image", "video", "audio", "document", "sticker"] as const
export type MessageMediaType = (typeof MEDIA_TYPES)[number]

export interface MessageMedia {
  type: MessageMediaType
  id?: string // Cloud API media id — fetch through the auth download proxy
  link?: string // outbound-by-link — user-supplied public URL, safe to render directly
  caption?: string
  filename?: string
  mimeType?: string
  /** Recorded in a chat, not a sound file somebody attached. */
  voice?: boolean
  /** What the customer said, once written out; empty when nobody spoke. */
  transcript?: string
}

export interface MessageLocation {
  latitude: number
  longitude: number
  name?: string
  address?: string
}

export interface MessageContact {
  name: string
  phones: string[]
  /** Their number on WhatsApp, digits only; not there when they aren't on it. */
  waId?: string
}

export interface MessageInteractive {
  kind: "buttons" | "list" | "cta_url"
  bodyText: string
  headerText?: string
  footerText?: string
  buttons?: { id: string; title: string }[]
  buttonText?: string
  sections?: { title?: string; rows: { id: string; title: string; description?: string }[] }[]
  /** `cta_url`: the one button's label and where it opens (a payment link's "Pay now"). */
  ctaText?: string
  ctaUrl?: string
}

export interface MessageReaction {
  emoji: string
  sender: "me" | "them"
}

export interface ConversationMessage {
  id: string
  content: string
  sender: "me" | "them"
  timestamp: Date
  status?: string
  // Final failure detail read straight off the outbound record (no status-row
  // join): Meta error code + human title when status is "failed".
  errorCode?: number | null
  errorTitle?: string | null
  // The specific half of the failure. `errorTitle` is often generic
  // ("Message undeliverable"); this is the sentence worth showing when Meta
  // sends one. See `failureReason` in lib/message-status.ts.
  errorDetails?: string | null
  waMessageId?: string | null
  templateName?: string
  templateLanguage?: string
  templateParams?: string[]
  media?: MessageMedia
  interactive?: MessageInteractive
  // Inbound button/list reply — rendered as text with a "replied to menu" note
  isMenuReply?: boolean
  /** Emoji put on this message, at most one from each side. */
  reactions?: MessageReaction[]
  /** This row is itself a reaction: see `foldReactions`. Null emoji = taken back. */
  reactionTo?: { waMessageId: string; emoji: string | null }
  // Sent by the AI auto-reply outside business hours, not by a person.
  sentByAi?: boolean
  /** The WhatsApp id of the message this one answers. */
  replyTo?: string
  /** That message, when it is in this chat. */
  quote?: ConversationMessage
  /** The customer passed this on from another chat. */
  forwarded?: boolean
  /** By the signed-in user. */
  starred?: boolean
  /** Text, a file, a place or a contact card: can go to another chat as it is. */
  forwardable?: boolean
  location?: MessageLocation
  contacts?: MessageContact[]
  edited?: boolean
  /** For everyone, by whoever sent it. Its content is gone. */
  deleted?: boolean
  /** Sent from this screen: the pending message whose bubble it goes on in. */
  shownAs?: string
}

// Media details live under payload.<type> for both directions (Meta echoes the
// send request shape back on outbound rows).
function extractMedia(payload: any): MessageMedia | undefined {
  for (const type of MEDIA_TYPES) {
    const m = payload?.[type]
    if (!m || typeof m !== "object") continue
    return {
      type,
      id: m.id || undefined,
      link: m.link || undefined,
      caption: m.caption || undefined,
      filename: m.filename || undefined,
      mimeType: m.mime_type || m.mimeType || undefined,
      voice: (type === "audio" && m.voice) || undefined,
      transcript: typeof m.transcript === "string" ? m.transcript : undefined,
    }
  }
  return undefined
}

/** Numbers from Meta, text in what we send. */
function extractLocation(payload: any): MessageLocation | undefined {
  const { latitude, longitude, name, address } = payload?.location ?? {}
  if (latitude == null || longitude == null || !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) return undefined
  return { latitude: Number(latitude), longitude: Number(longitude), name: name || undefined, address: address || undefined }
}

function extractContacts(payload: any): MessageContact[] | undefined {
  if (!Array.isArray(payload?.contacts) || !payload.contacts.length) return undefined
  return payload.contacts.map((c: any) => ({
    name: c?.name?.formatted_name || "Contact",
    phones: (Array.isArray(c?.phones) ? c.phones : []).map((p: any) => p?.phone || (p?.wa_id ? `+${p.wa_id}` : "")).filter(Boolean),
    waId: (Array.isArray(c?.phones) ? c.phones : []).find((p: any) => p?.wa_id)?.wa_id,
  }))
}

/** Rows stored before the backend applied a delete keep WhatsApp's own shape. */
const isDeleted = (e: any) => e.payload?.revoked === true || e.payload?.type === "revoke"

// Outbound interactive payloads: Meta request shape (interactive.type,
// body.text, action.*) or our backend input shape (kind, bodyText, ...).
function extractInteractive(payload: any): MessageInteractive | undefined {
  const i = payload?.interactive
  if (i && i.type === "cta_url") {
    return {
      kind: "cta_url",
      bodyText: i.body?.text || "",
      headerText: i.header?.text || undefined,
      footerText: i.footer?.text || undefined,
      ctaText: i.action?.parameters?.display_text || undefined,
      ctaUrl: i.action?.parameters?.url || undefined,
    }
  }
  if (i && (i.type === "button" || i.type === "list")) {
    return {
      kind: i.type === "button" ? "buttons" : "list",
      bodyText: i.body?.text || "",
      headerText: i.header?.text || undefined,
      footerText: i.footer?.text || undefined,
      buttons: Array.isArray(i.action?.buttons)
        ? i.action.buttons.map((b: any) => ({ id: b.reply?.id || "", title: b.reply?.title || "" }))
        : undefined,
      buttonText: i.action?.button || undefined,
      sections: Array.isArray(i.action?.sections)
        ? i.action.sections.map((s: any) => ({
            title: s.title || undefined,
            rows: (s.rows || []).map((r: any) => ({
              id: r.id || "",
              title: r.title || "",
              description: r.description || undefined,
            })),
          }))
        : undefined,
    }
  }
  if (payload?.kind === "buttons" || payload?.kind === "list") {
    return {
      kind: payload.kind,
      bodyText: payload.bodyText || "",
      headerText: payload.headerText || undefined,
      footerText: payload.footerText || undefined,
      buttons: payload.buttons,
      buttonText: payload.buttonText || undefined,
      sections: payload.sections,
    }
  }
  return undefined
}

// Inbound reply to an interactive message — the chosen option's title.
function extractMenuReply(payload: any): string | undefined {
  return (
    payload?.interactive?.button_reply?.title ||
    payload?.interactive?.list_reply?.title ||
    payload?.button?.text ||
    undefined
  )
}

/**
 * Inbound message types that are not text and not media. Cloud API delivers
 * all of these and we were rendering every one of them as a bare `[type]`
 * tag — or, for anything Meta itself couldn't represent, as a flat
 * "unsupported" line that told the reader nothing about what they had been
 * sent.
 */
function extractOtherInbound(payload: any): string | undefined {
  // A location share. The name/address are optional; the coordinates are not.
  if (payload?.location) {
    const { name, address, latitude, longitude } = payload.location
    const place = name || address
    return place ? `📍 ${place}` : `📍 Location (${latitude}, ${longitude})`
  }

  // A shared contact card — one or several.
  if (Array.isArray(payload?.contacts) && payload.contacts.length > 0) {
    const first = payload.contacts[0]?.name?.formatted_name
    const rest = payload.contacts.length - 1
    const who = first || "a contact"
    return rest > 0 ? `👤 Shared ${who} and ${rest} more` : `👤 Shared ${who}`
  }

  // A reaction to an earlier message. An empty emoji means the reaction was
  // removed, which is a real event and not an error.
  if (payload?.reaction) {
    return payload.reaction.emoji
      ? `Reacted ${payload.reaction.emoji}`
      : "Removed their reaction"
  }

  // Order / product enquiry from a catalogue.
  if (payload?.order) {
    const count = Array.isArray(payload.order.product_items)
      ? payload.order.product_items.length
      : 0
    return count > 0 ? `🛒 Sent an order of ${count} item${count === 1 ? "" : "s"}` : "🛒 Sent an order"
  }

  // System notices: the contact changed their number, or their display name.
  if (payload?.system?.body) return payload.system.body

  return undefined
}

/**
 * Meta couldn't pass it on (view-once, a poll, a payment), and says so with
 * nothing of what it was. New ones aren't kept; these came before that.
 */
const UNREADABLE_TEXT = "WhatsApp didn't share this message with us. If this number is also on your phone, you can see it there."

/** The customer's answer to "may we call you?", in words. */
function extractCallPermissionReply(
  payload:
    | { interactive?: { type?: string; call_permission_reply?: { response?: string; is_permanent?: boolean } } }
    | null
    | undefined,
): string | undefined {
  const reply = payload?.interactive?.call_permission_reply
  if (payload?.interactive?.type !== "call_permission_reply" && !reply) return undefined
  if (reply?.response === "accept") {
    return reply.is_permanent ? "Allowed calls from your business" : "Allowed calls from your business for 7 days"
  }
  if (reply?.response === "reject") return "Declined calls from your business"
  return "Answered your call request"
}

function extractInboundContent(payload: any): string {
  if (payload?.text?.body) return payload.text.body
  const callReply = extractCallPermissionReply(payload)
  if (callReply) return callReply
  const menuReply = extractMenuReply(payload)
  if (menuReply) return menuReply
  const media = extractMedia(payload)
  if (media) return media.caption || media.filename || `[${media.type}]`
  const other = extractOtherInbound(payload)
  if (other) return other
  if (payload?.type === "unsupported" || payload?.type === "errors") return UNREADABLE_TEXT
  if (payload?.type === "media_placeholder") return MEDIA_PLACEHOLDER_TEXT
  if (payload?.type) return `[${payload.type}]`
  return "[message]"
}

function extractOutboundContent(payload: any): string {
  if (payload?.body) return payload.body
  if (payload?.text?.body) return payload.text.body
  if (payload?.template?.name) return `[template: ${payload.template.name}]`
  if (payload?.interactive?.type === "call_permission_request") {
    const body = payload.interactive.body?.text
    return body ? `Asked for permission to call: ${body}` : "Asked for permission to call"
  }
  const interactive = extractInteractive(payload)
  if (interactive) return interactive.bodyText || "[interactive]"
  const media = extractMedia(payload)
  if (media) return media.caption || media.filename || `[${media.type}]`
  if (payload?.type === "media_placeholder") return MEDIA_PLACEHOLDER_TEXT
  if (payload?.type === "unsupported" || payload?.type === "errors") return UNREADABLE_TEXT
  return extractOtherInbound(payload) ?? "[message]"
}

/**
 * A photo, video or file imported from the WhatsApp Business app's history
 * whose file Meta hasn't delivered (it sends the media separately, and not for
 * everything).
 */
const MEDIA_PLACEHOLDER_TEXT = "📎 Media from WhatsApp Business app history"

// Meta's send payload uses lowercase component types ("body"); template
// definitions fetched from the list endpoint use uppercase ("BODY").
function extractOutboundTemplateParams(payload: any): string[] | undefined {
  const bodyComponent = (payload?.template?.components || []).find(
    (c: any) => String(c.type).toUpperCase() === "BODY"
  )
  const params = bodyComponent?.parameters
  if (!Array.isArray(params)) return undefined
  return params.map((p: any) => p.text ?? p.value ?? "")
}

/** What the backend can send again; see its forward. */
function isForwardable(payload: any): boolean {
  if (payload?.template) return false
  const interactive = extractInteractive(payload)
  return Boolean(
    payload?.text?.body ||
      (typeof payload?.body === "string" && payload.body) ||
      extractMenuReply(payload) ||
      (interactive && interactive.kind !== "cta_url" && payload?.interactive) ||
      extractMedia(payload) ||
      extractLocation(payload) ||
      extractContacts(payload),
  )
}

function mapSingleEvent(e: any): ConversationMessage {
  const inbound = e.direction === "inbound"
  // Meta's own shape names it `id`, what we send `message_id`.
  const context = e.payload?.context
  const deleted = isDeleted(e)
  return {
    id: e.id,
    content: deleted
      ? inbound
        ? "This message was deleted"
        : "You deleted this message"
      : inbound
        ? extractInboundContent(e.payload)
        : extractOutboundContent(e.payload),
    sender: inbound ? ("them" as const) : ("me" as const),
    timestamp: new Date(e.receivedAt),
    // A message sent from the WhatsApp Business app (coexistence echo) has
    // already left the phone, and Meta sends no status for it. Rows stored
    // before the backend began writing `sent` on them are null, which would
    // read "Sending…" forever.
    status: e.status ?? (!inbound && e.source === "business_app" ? "sent" : undefined),
    errorCode: e.errorCode ?? undefined,
    errorTitle: e.errorTitle ?? undefined,
    errorDetails: e.errorDetails ?? undefined,
    waMessageId: e.waMessageId,
    templateName: !inbound ? e.payload?.template?.name : undefined,
    templateLanguage: !inbound ? e.payload?.template?.language?.code : undefined,
    templateParams: !inbound ? extractOutboundTemplateParams(e.payload) : undefined,
    media: extractMedia(e.payload),
    interactive: !inbound ? extractInteractive(e.payload) : undefined,
    isMenuReply: inbound ? !!extractMenuReply(e.payload) : undefined,
    sentByAi: !inbound && e.source === "ai" ? true : undefined,
    replyTo: context?.id || context?.message_id || undefined,
    quote: e.quoted ? mapSingleEvent(e.quoted) : undefined,
    forwarded: context?.forwarded || context?.frequently_forwarded ? true : undefined,
    starred: e.starred ? true : undefined,
    forwardable: isForwardable(e.payload) ? true : undefined,
    location: extractLocation(e.payload),
    contacts: extractContacts(e.payload),
    edited: e.payload?.editedAt ? true : undefined,
    deleted: deleted ? true : undefined,
    reactionTo: e.payload?.reaction
      ? { waMessageId: e.payload.reaction.message_id ?? "", emoji: e.payload.reaction.emoji || null }
      : undefined,
  }
}

/**
 * Puts each reaction on the message it is about, instead of in the thread as a
 * message of its own. Each side has one reaction per message: a new one
 * replaces it, an empty one takes it back. One whose message isn't loaded yet
 * waits: it appears with that message.
 */
export function foldReactions(messages: ConversationMessage[]): ConversationMessage[] {
  const byMessage = new Map<string, Map<"me" | "them", string | null>>()
  for (const { reactionTo, sender, status } of messages) {
    // One of ours that WhatsApp refused never reached the message.
    if (!reactionTo || isTerminalFailure(status)) continue
    const reactions = byMessage.get(reactionTo.waMessageId) ?? new Map()
    byMessage.set(reactionTo.waMessageId, reactions.set(sender, reactionTo.emoji))
  }
  if (!messages.some((m) => m.reactionTo)) return messages
  return messages
    .filter((m) => !m.reactionTo)
    .map((m) => {
      const found = m.waMessageId && !m.deleted ? byMessage.get(m.waMessageId) : undefined
      const reactions = [...(found ?? [])].flatMap(([sender, emoji]) => (emoji ? [{ sender, emoji }] : []))
      return reactions.length ? { ...m, reactions } : m
    })
}

/** Finds the message each reply answers among the loaded ones, when the row came without it. */
function withQuotes(messages: ConversationMessage[]): ConversationMessage[] {
  if (!messages.some((m) => m.replyTo && !m.quote)) return messages
  const byId = new Map(messages.map((m) => [m.waMessageId, m]))
  return messages.map((m) => (m.replyTo && !m.quote ? { ...m, quote: byId.get(m.replyTo) } : m))
}

// What the status rows for one outbound message add up to. Meta redelivers
// webhooks and they arrive out of order, so the rows are folded together by
// rank (see lib/message-status.ts) rather than last-write-wins — otherwise a
// late `delivered` un-reads a message that was already read.
interface StatusRollup {
  status?: string
  errorCode?: number | null
  errorTitle?: string | null
  errorDetails?: string | null
}

function foldStatusRow(current: StatusRollup | undefined, row: any): StatusRollup {
  const merged = mergeStatus(current?.status, row.status)
  // Status rows carry the reason in Meta's `errors[]` rather than in columns —
  // the backend mirrors those onto the outbound row instead. Read both.
  const failure = failureFromPayload(row.payload)
  return {
    status: merged,
    // Failure detail only ever comes from the row that reported the failure,
    // so keep whatever we have rather than letting a later row blank it.
    errorCode: row.errorCode ?? failure.code ?? current?.errorCode,
    errorTitle: row.errorTitle ?? failure.title ?? current?.errorTitle,
    errorDetails: row.errorDetails ?? failure.details ?? current?.errorDetails,
  }
}

/** Raw chat events as the messages to show, reactions on the ones they're about. */
export function mapChatEvents(events: any[]): ConversationMessage[] {
  return foldReactions(mapChatRows(events))
}

/**
 * Raw chat events → one row each: drops `status` rows, folds their
 * delivered/read progression back into the outbound record they belong to, and
 * sorts oldest-first.
 *
 * Exported so the contact profile timeline reads message history through the
 * same mapping as the inbox — the payload shapes (media under `payload.<type>`,
 * templates, interactive replies, Meta's "unsupported") are fiddly enough that a
 * second implementation would drift.
 */
export function mapChatRows(events: any[]): ConversationMessage[] {
  const rollupByWaMessageId = new Map<string, StatusRollup>()
  for (const e of events) {
    if (e.direction === "status" && e.waMessageId) {
      rollupByWaMessageId.set(e.waMessageId, foldStatusRow(rollupByWaMessageId.get(e.waMessageId), e))
    }
  }

  return events
    .filter((e) => e.direction === "inbound" || e.direction === "outbound")
    .map((e) => {
      const mapped = mapSingleEvent(e)
      const rollup = e.waMessageId ? rollupByWaMessageId.get(e.waMessageId) : undefined
      if (!rollup) return mapped
      return {
        ...mapped,
        status: mergeStatus(mapped.status, rollup.status),
        errorCode: mapped.errorCode ?? rollup.errorCode ?? undefined,
        errorTitle: mapped.errorTitle ?? rollup.errorTitle ?? undefined,
        errorDetails: mapped.errorDetails ?? rollup.errorDetails ?? undefined,
      }
    })
    .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
}

/**
 * Loaded messages added to the ones here. Something can come in live while they
 * load, so what is here stays, and is not taken back to how it was.
 */
function withLoaded(prev: ConversationMessage[], fresh: ConversationMessage[]): ConversationMessage[] {
  const byId = new Map(prev.map((m) => [m.id, m]))
  fresh.forEach((m) => {
    const existing = byId.get(m.id)
    // Deleted or edited since this was asked for.
    if (existing?.deleted) return
    if (existing?.edited && !m.edited) {
      byId.set(m.id, { ...existing, status: mergeStatus(existing.status, m.status) })
      return
    }
    // A socket status can be ahead of what this fetch returns, so the
    // refetched row must not walk the bubble back down the progression.
    byId.set(
      m.id,
      existing
        ? {
            ...m,
            status: mergeStatus(existing.status, m.status),
            quote: m.quote ?? existing.quote,
            errorCode: m.errorCode ?? existing.errorCode,
            errorTitle: m.errorTitle ?? existing.errorTitle,
            errorDetails: m.errorDetails ?? existing.errorDetails,
          }
        : m
    )
  })
  return Array.from(byId.values()).sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
}

export function useChatMessages(conversationId: string | null, accountId: string | null) {
  const [messages, setMessages] = useState<ConversationMessage[]>([])
  const messagesRef = useRef(messages)
  messagesRef.current = messages
  const [loading, setLoading] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [olderFailed, setOlderFailed] = useState(false)
  /** The chat whose older messages are on their way. */
  const olderFor = useRef<string | null>(null)
  const [hasMore, setHasMore] = useState(true)
  // How far this person had read before opening (or coming back to) the thread.
  const [readBefore, setReadBefore] = useState<{ at: Date | null } | null>(null)
  const oldestLoadedRef = useRef<string | null>(null)
  const queryClient = useQueryClient()
  // A failed first load of the thread. Kept apart from `messages`, which is
  // empty then too — the thread used to read "No messages yet".
  const [error, setError] = useState<unknown>(null)
  // The thread a load was for may not be the one open by the time it lands.
  const currentKeyRef = useRef(`${conversationId}:${accountId}`)
  currentKeyRef.current = `${conversationId}:${accountId}`

  const loadLatest = useCallback(async () => {
    if (!conversationId || !accountId) {
      setMessages([])
      return
    }
    const key = `${conversationId}:${accountId}`
    const res: any = await getChatMessages(conversationId, accountId, undefined, PAGE_SIZE)
    if (currentKeyRef.current !== key) return
    const list: any[] = Array.isArray(res) ? res : []
    oldestLoadedRef.current = list.length ? list[list.length - 1].receivedAt : null
    setHasMore(list.length === PAGE_SIZE)
    const fresh = mapChatRows(list)
    setMessages((prev) => withLoaded(prev, fresh))
  }, [conversationId, accountId])

  /** How far back is loaded. Two loads can overlap: the shorter one changes nothing. */
  const reachedBackTo = useCallback((oldest: string, more: boolean) => {
    if (oldestLoadedRef.current && Date.parse(oldest) > Date.parse(oldestLoadedRef.current)) return
    oldestLoadedRef.current = oldest
    setHasMore(more)
  }, [])

  const loadOlder = useCallback(async () => {
    const key = `${conversationId}:${accountId}`
    if (!conversationId || !accountId || !oldestLoadedRef.current || olderFor.current === key) return
    olderFor.current = key
    setLoadingOlder(true)
    setOlderFailed(false)
    try {
      const from = oldestLoadedRef.current
      const res: any = await getChatMessages(conversationId, accountId, upTo(from), PAGE_SIZE)
      // Another chat was opened meanwhile.
      if (currentKeyRef.current !== key) return
      const list: any[] = Array.isArray(res) ? res : []
      reachedBackTo(list.at(-1)?.receivedAt ?? from, list.length === PAGE_SIZE)
      if (list.length) {
        const loaded = mapChatRows(list)
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id))
          return [...loaded.filter((m) => !seen.has(m.id)), ...prev]
        })
      }
    } catch (err) {
      reportSilent(err, { source: "hooks/use-chat-messages.ts", step: "older" })
      // Shown at the top of the thread, with a way to try again.
      if (currentKeyRef.current === key) setOlderFailed(true)
    } finally {
      if (olderFor.current === key) {
        olderFor.current = null
        setLoadingOlder(false)
      }
    }
  }, [conversationId, accountId, reachedBackTo])

  /**
   * Loads back to an older message, for opening the chat at it. False when it
   * isn't there, or is too far back to load.
   */
  const loadBackTo = useCallback(
    async (messageId: string, receivedAt: string) => {
      if (messagesRef.current.some((m) => m.id === messageId)) return true
      if (!conversationId || !accountId) return false
      const key = `${conversationId}:${accountId}`
      const target = Date.parse(receivedAt)
      const found: any[] = []
      let before = oldestLoadedRef.current
      let more = true
      for (let i = 0; i < MAX_BIG_PAGES && before && more; i++) {
        const list: any[] = await getChatMessages(conversationId, accountId, upTo(before), BIG_PAGE)
        if (currentKeyRef.current !== key) return false
        found.push(...list.filter((e) => !found.some((f) => f.id === e.id)))
        more = list.length === BIG_PAGE
        before = list.at(-1)?.receivedAt ?? before
        if (list.some((e) => e.id === messageId) || (before && Date.parse(before) < target)) break
      }
      if (found.length && before) {
        reachedBackTo(before, more)
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id))
          return [...mapChatRows(found).filter((m) => !seen.has(m.id)), ...prev]
        })
      }
      return found.some((e) => e.id === messageId)
    },
    [conversationId, accountId, reachedBackTo],
  )

  // The thread's first load: the only one whose failure takes over the view.
  const latestFirstLoad = useRef(0)
  const firstLoad = useCallback(() => {
    const id = ++latestFirstLoad.current
    setLoading(true)
    setError(null)
    loadLatest()
      .catch((err) => {
        if (id !== latestFirstLoad.current) return
        setError(err)
        // Nothing loaded, so there's no "older" to page back from: without
        // this, a "Load older messages" button sat above the error and did
        // nothing (loadOlder needs the oldest loaded message to start from).
        // A successful retry or refresh sets it properly again.
        setHasMore(false)
      })
      .finally(() => {
        if (id === latestFirstLoad.current) setLoading(false)
      })
  }, [loadLatest])

  useEffect(() => {
    // Another thread's messages must not stay on screen while (or if) this
    // one's fail to load.
    setMessages([])
    setReadBefore(null)
    oldestLoadedRef.current = null
    firstLoad()
  }, [firstLoad])

  const looking = useLooking()
  const lookingRef = useRef(looking)
  lookingRef.current = looking
  // The thread everything so far was read in; null once something new arrives
  // with nobody at the page.
  const readKeyRef = useRef<string | null>(null)

  // Advances this user's read cursor, which is per (conversation, user), so it
  // clears the badge for the person reading and nobody else — then invalidates
  // the sidebar total, which the server computes and can't know to recount.
  const markRead = useCallback(
    async (opening: boolean) => {
      if (!conversationId || !accountId) return
      const key = `${conversationId}:${accountId}`
      readKeyRef.current = key
      try {
        const conversation = await markChatConversationRead(conversationId, accountId)
        // If the response carries the updated row, fold it in for the rest
        // of its fields — but the badge does not depend on it.
        if (conversation?.id) publishConversationUpdate(conversation)
        queryClient.invalidateQueries({ queryKey: queryKeys.unreadTotal(accountId) })
        const before = conversation?.previousReadAt
        if (opening && before !== undefined && currentKeyRef.current === key) {
          setReadBefore({ at: before ? new Date(before) : null })
        }
      } catch (err) {
        reportReadFailure(err)
      }
    },
    [conversationId, accountId, queryClient],
  )

  // Read when someone opens the thread, and again when they come back to it
  // after something arrived. Not while it sits open with nobody there: the
  // customer would see blue ticks for a message no one has read.
  useEffect(() => {
    if (!conversationId || !accountId || !looking) return
    // Clear the badge immediately, whatever the request does next. This also
    // registers the open thread so a later socket event or refetch can't put
    // the badge back.
    setOpenConversation(conversationId)
    if (readKeyRef.current !== `${conversationId}:${accountId}`) void markRead(true)
    return () => setOpenConversation(null)
  }, [conversationId, accountId, looking, markRead])

  // Merges the latest page into whatever's already loaded (incl. older pages
  // pulled in via loadOlder) instead of blowing them away, unlike loadLatest.
  const mergeLatest = useCallback(async () => {
    if (!conversationId || !accountId) return
    const key = `${conversationId}:${accountId}`
    const res: any = await getChatMessages(conversationId, accountId, undefined, PAGE_SIZE)
    // Opened another thread meanwhile: don't merge this one's page into it.
    if (currentKeyRef.current !== key) return
    const events = Array.isArray(res) ? res : []
    const list = Array.isArray(events) ? events : []
    const fresh = mapChatRows(list)
    setMessages((prev) => withLoaded(prev, fresh))
  }, [conversationId, accountId])

  // Refresh after a send and the like: best effort. A failure keeps the thread
  // on screen (callers fire and forget — it was an unhandled rejection), and a
  // success also answers an earlier failed first load.
  const refresh = useCallback(() => {
    // Added to what is here: a message can come in while this loads, and the
    // older ones already loaded are still being read.
    const load = oldestLoadedRef.current ? mergeLatest : loadLatest
    load()
      .then(() => setError(null))
      .catch(swallow("hooks/use-chat-messages.ts"))
  }, [loadLatest, mergeLatest])

  // Live updates over the WS for the currently-open thread. Other
  // conversations' events are handled by useWhatsappConversations instead.
  const handleSocketMessage = useCallback(
    (msg: ChatSocketMessage) => {
      if (msg.type !== "message" && msg.type !== "status" && msg.type !== "message_updated") return
      if (msg.conversation?.id !== conversationId) return
      const event = msg.event
      if (msg.type === "message_updated") {
        const now = mapSingleEvent(event)
        // Its star went with it.
        if (now.deleted && accountId) queryClient.invalidateQueries({ queryKey: queryKeys.starred(accountId) })
        setMessages((prev) =>
          prev.map((m) => {
            // The event has neither the message it answers nor whose star it has.
            if (m.id === now.id) return { ...now, status: mergeStatus(m.status, now.status), quote: m.quote, starred: !now.deleted && m.starred }
            return m.quote?.id === now.id ? { ...m, quote: now } : m
          }),
        )
        return
      }
      if (event.direction === "status") {
        if (!event.waMessageId) return
        // The socket delivers the *status* row, and the backend mirrors the
        // error columns onto the *outbound* row in a separate UPDATE — so
        // errorCode/Title/Details are null here and Meta's `errors[]` inside
        // the payload is the only copy of the reason we get in realtime.
        const failure = failureFromPayload(event.payload)
        // Its emoji goes away with no bubble to say why.
        if (
          isTerminalFailure(event.status) &&
          messagesRef.current.some((m) => m.waMessageId === event.waMessageId && m.reactionTo)
        ) {
          toast.error("WhatsApp didn't take the reaction")
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.waMessageId === event.waMessageId
              ? {
                  ...m,
                  // Rank-ordered: a redelivered `delivered` arriving after a
                  // `read` is dropped, and nothing outranks `failed`.
                  status: mergeStatus(m.status, event.status),
                  errorCode: event.errorCode ?? failure.code ?? m.errorCode,
                  errorTitle: event.errorTitle ?? failure.title ?? m.errorTitle,
                  errorDetails: event.errorDetails ?? failure.details ?? m.errorDetails,
                }
              : m
          )
        )
        return
      }
      setMessages((prev) => {
        if (prev.some((m) => m.id === event.id)) return prev
        return [...prev, mapSingleEvent(event)].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
      })
      // It answers something older than what is loaded; the backend adds that.
      const answers = mapSingleEvent(event).replyTo
      if (answers && !messagesRef.current.some((m) => m.waMessageId === answers)) {
        mergeLatest().catch(swallow("hooks/use-chat-messages.ts"))
      }
      if (event.direction === "inbound") {
        // A message arriving on the thread you're looking at is already read, so
        // advance the cursor rather than letting the badge tick up and back down.
        if (lookingRef.current) void markRead(false)
        else readKeyRef.current = null
      }
    },
    [conversationId, accountId, queryClient, markRead, mergeLatest]
  )

  // Events during a disconnect aren't replayed server-side — re-fetch on reconnect.
  const errorRef = useRef<unknown>(null)
  errorRef.current = error
  const handleReconnect = useCallback(() => {
    // Something may have arrived in between.
    if (lookingRef.current) void markRead(false)
    else readKeyRef.current = null
    // The first load failed: a reconnect is a good moment to try it again.
    // A full reload (merging into an empty thread would skip paging setup),
    // but quietly — no skeleton swapping the composer out mid-typing for
    // something nobody clicked.
    if (errorRef.current) {
      refresh()
      return
    }
    // Otherwise best effort; the thread stays if it fails (was unhandled).
    mergeLatest().catch(swallow("hooks/use-chat-messages.ts"))
  }, [mergeLatest, refresh, markRead])

  useChatSocket(accountId, handleSocketMessage, handleReconnect)

  /** Shows at once; goes back to how it was, with the reason, when it fails. */
  const react = useCallback(
    async (message: ConversationMessage, emoji: string) => {
      if (!conversationId || !accountId || !message.waMessageId) return
      const key = `${conversationId}:${accountId}`
      const row: ConversationMessage = {
        id: `pending-reaction-${message.id}-${Date.now()}`,
        content: "",
        sender: "me",
        timestamp: new Date(),
        reactionTo: { waMessageId: message.waMessageId, emoji: emoji || null },
      }
      setMessages((prev) => [...prev, row])
      try {
        await reactToMessage(conversationId, message.id, accountId, emoji)
        // The stored row takes over from the one drawn here.
        await mergeLatest().catch(swallow("hooks/use-chat-messages.ts"))
      } catch (err) {
        toast.error(getErrorMessage(err) || "Couldn't send the reaction")
      }
      if (currentKeyRef.current === key) setMessages((prev) => prev.filter((m) => m.id !== row.id))
    },
    [conversationId, accountId, mergeLatest],
  )

  const star = useCallback(
    async (message: ConversationMessage, starred: boolean) => {
      if (!conversationId || !accountId) return
      const mark = (on: boolean) =>
        setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, starred: on || undefined } : m)))
      mark(starred)
      try {
        await starMessage(conversationId, message.id, accountId, starred)
        mark(starred)
        queryClient.invalidateQueries({ queryKey: queryKeys.starred(accountId) })
      } catch (err) {
        mark(!starred)
        toast.error(getErrorMessage(err) || "Couldn't save the star")
      }
    },
    [conversationId, accountId, queryClient],
  )

  const folded = useMemo(() => withQuotes(foldReactions(messages)), [messages])
  return { messages: folded, readBefore, loading, error, retry: firstLoad, loadingOlder, olderFailed, hasMore, loadOlder, loadBackTo, react, star, refetch: refresh }
}
