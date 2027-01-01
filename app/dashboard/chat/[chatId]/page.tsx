"use client"

import React, { useCallback, useState, useRef, useEffect, useMemo } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { getErrorMessage } from "@/lib/errors"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Bot, FileUp, LayoutTemplate, Loader2, MessagesSquare, PlugZap, X } from "lucide-react"
import {
  ApiError,
  sendWhatsappMessage,
  sendWhatsappMedia,
  sendWhatsappInteractive,
  sendWhatsappLocation,
  sendWhatsappContact,
  uploadWhatsappMedia,
  forwardMessage,
  listWhatsappTemplates,
  isOutside24hWindow,
  type WhatsappTemplate,
  type WhatsappMediaType,
  type WhatsappSendResult,
  type ReusableSticker,
  type InteractiveInput,
} from "@/services/api"
import { fitPhoto } from "@/lib/shrink-photo"
import { checkMediaFile, MAX_FILES, supportedMediaSummary } from "@/lib/media-upload"
import { useQueryClient } from "@tanstack/react-query"
import { useAiAutoReply, useContactTags, useRazorpayConnection, useSessionWindow, queryKeys } from "@/hooks/use-queries"
import type { PickedFile } from "@/components/chat/attachment-dialog"
import {
  AttachmentDialog,
  BlockDialog,
  ContactCardDialog,
  CustomerPanel,
  InteractiveDialog,
  loadTheRest,
  LocationDialog,
  PaymentRequestDialog,
  SharedMedia,
} from "@/components/chat/opened-later"
import { ChatMenu } from "@/components/chat/chat-menu"
import { ChatSearch } from "@/components/chat/chat-search"
import type { InteractiveKind } from "@/components/chat/interactive-dialog"
import { DaySeparator, groupMessages, MessageBubble, UnreadDivider } from "@/components/chat/message-bubble"
import { ChatAvatar } from "@/components/chat/chat-row"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { AnsweringBar } from "@/components/chat/answering-bar"
import { Composer } from "@/components/chat/composer"
import type { CardToSend } from "@/components/chat/contact-card-dialog"
import { ForwardDialog } from "@/components/chat/forward-dialog"
import type { PlaceToSend } from "@/components/chat/location-dialog"
import { MessageInfoDialog } from "@/components/chat/message-info-dialog"
import { MessageMenu } from "@/components/chat/message-menu"
import type { ContactAction } from "@/components/chat/place-bubble"
import { ToNewest } from "@/components/chat/to-newest"
import { TemplateDialog } from "@/components/chat/template-dialog"
import { CallButton } from "@/components/calls/call-button"
import { Explain } from "@/components/explain"
import { NoApprovedTemplates } from "@/components/no-approved-templates"
import { toast } from "react-hot-toast"
import { handleFacebookError } from "@/services/facebook-error-handler"
import { publishConversationUpdate, useWhatsappConversations } from "@/hooks/use-whatsapp-conversations"
import { useChatMessages, type ConversationMessage, type MessageContact } from "@/hooks/use-chat-messages"
import { useLatestCallback } from "@/hooks/use-latest-callback"
import { useFlowHandoffs } from "@/hooks/use-flow-handoffs"
import { AiPausedBanner } from "@/components/chat/ai-paused-banner"
import { AI_HANDOFF_PAUSE_MS, aiPausedUntil, handoffSummaryFor } from "@/lib/ai-auto-reply"
import type { PaymentRequestInput } from "@/components/chat/payment-request-dialog"
import { ChatThreadSkeleton } from "@/components/chat/chat-thread-skeleton"
import { useStickToBottom } from "@/hooks/use-stick-to-bottom"
import { showsPaymentLinks } from "@/lib/payment-links"
import { startChatWith } from "@/lib/new-chat-number"
import { createContact, createPaymentLink } from "@/services/api"
import { useAccountRole } from "@/hooks/use-account-role"
import { useTeamMembers } from "@/hooks/use-team-members"
import { formatTimeLeft } from "@/lib/briefing"
import { formatDateTimeShort, lastMessageLabel } from "@/lib/format-date"
import { quoteText } from "@/lib/message-actions"
import { askForMessage, useMessageAsk } from "@/lib/open-at-message"
import { replyWindow } from "@/lib/reply-window"
import { unreadLine, type UnreadLine } from "@/lib/unread-line"
import { withPending, type PendingMessage } from "@/lib/pending-messages"
import { cn } from "@/lib/utils"
import { whoAnswers } from "@/lib/who-answers"

interface VoiceToSend {
  id: string
  file: File
  voice: boolean
  answers?: string
}

export default function ChatDetailPage({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = React.use(params)
  const [pendingMessages, setPendingMessages] = useState<PendingMessage[]>([])
  /** WhatsApp id of what was sent from here, to the pending message it was. */
  const [sentAs, setSentAs] = useState<ReadonlyMap<string, string>>(new Map())

  const {
    context,
    conversations,
    loading: conversationsLoading,
    error: conversationsError,
    retry: retryConversations,
  } = useWhatsappConversations()
  const conversation = conversations.find((c) => c.id === chatId)
  /** Beside the chat: who this is, or what was shared with them. */
  const [panel, setPanel] = useState<"customer" | "shared" | null>(null)
  /** Back from what was shared goes to where it was opened. */
  const sharedFrom = useRef<"customer" | null>(null)
  const openShared = (from: "customer" | null) => {
    sharedFrom.current = from
    setPanel("shared")
  }
  const [searchOpen, setSearchOpen] = useState(false)
  const [blockOpen, setBlockOpen] = useState(false)
  const router = useRouter()

  // Every label in the account feeds the label autocomplete.
  const { data: accountLabels } = useContactTags(context?.accountId)
  const knownLabels = useMemo(() => {
    const set = new Set<string>(accountLabels?.map((t) => t.tag))
    conversations.forEach((c) => c.labels.forEach((l) => set.add(l)))
    return [...set].sort()
  }, [accountLabels, conversations])
  const {
    messages: threadMessages,
    readBefore,
    loading: messagesLoading,
    error: messagesError,
    retry: retryMessages,
    loadingOlder,
    olderFailed,
    hasMore,
    loadOlder,
    loadBackTo,
    react,
    star,
    refetch,
  } = useChatMessages(chatId, context?.accountId ?? null)
  const loading = conversationsLoading || messagesLoading
  useEffect(() => {
    if (loading) return
    const id = setTimeout(loadTheRest, 1500)
    return () => clearTimeout(id)
  }, [loading])
  const [replyingTo, setReplyTo] = useState<ConversationMessage | null>(null)
  const [forwardId, setForwardId] = useState<string | null>(null)
  const [infoId, setInfoId] = useState<string | null>(null)
  const messages = useMemo(
    () => withPending(threadMessages, pendingMessages, sentAs),
    [threadMessages, pendingMessages, sentAs],
  )
  // As it reads now: the customer may edit or delete it meanwhile.
  const replyNow = replyingTo && (messages.find((m) => m.id === replyingTo.id) ?? replyingTo)
  const replyTo = replyNow?.deleted ? null : replyNow
  // AI reply suggestions answer the customer, so they need something from
  // them; the backend refuses otherwise, and the click would be wasted.
  const hasCustomerMessage = useMemo(
    () => threadMessages.some((m) => m.sender === "them" && !m.deleted),
    [threadMessages],
  )

  const { handoffFor, dismiss: dismissHandoff } = useFlowHandoffs(context?.accountId ?? null)
  const handoff = handoffFor(chatId)
  const isAiHandoff = handoff?.ai === true
  // The latest handoff each chat was resumed from: a handoff after it (realtime,
  // or a refetched row) shows the banner again. Handoff times, not this
  // browser's clock, so a skewed clock can't bring back the banner just resumed.
  const [aiResumedAt, setAiResumedAt] = useState<Record<string, number>>({})

  // Every status: past messages render from these. Only approved ones can be
  // sent, so the picker uses `approvedTemplates`.
  const [templates, setTemplates] = useState<WhatsappTemplate[]>([])
  const [templatesLoaded, setTemplatesLoaded] = useState(false)
  const [templatesFailed, setTemplatesFailed] = useState(false)
  const approvedTemplates = useMemo(() => templates.filter((t) => t.status === "APPROVED"), [templates])
  const [templateOpen, setTemplateOpen] = useState(false)

  const [linkOpen, setLinkOpen] = useState(false)
  // Files picked, pasted or dropped onto the thread. Looked over in a dialog
  // rather than sent straight away — a caption or the wrong file dropped by
  // accident both need a confirmation step.
  const [picked, setPicked] = useState<PickedFile[]>([])
  /** How many are being made ready. */
  const [preparing, setPreparing] = useState(0)
  const fitting = useRef<Promise<void>>(Promise.resolve())
  /** Picked and not yet sent or taken out, ready or not. */
  const held = useRef(0)
  /** Changes when the dialog closes: what is still being made ready is dropped. */
  const pickRound = useRef(0)
  const pickCount = useRef(0)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [interactiveKind, setInteractiveKind] = useState<InteractiveKind | null>(null)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [locationOpen, setLocationOpen] = useState(false)
  const [contactOpen, setContactOpen] = useState(false)
  /** Recordings that didn't go out, kept to send again. */
  const [unsentVoice, setUnsentVoice] = useState<VoiceToSend[]>([])
  // The "Request payment" button shows only once the account has connected
  // its own Razorpay (Integrations → Payments).
  const { data: razorpay } = useRazorpayConnection(context?.accountId)
  const paymentsReady = razorpay?.connected === true

  // 24-hour service window for this recipient. Free-form sends are only legal
  // while it's open; outside it, an approved template is the only way through.
  const queryClient = useQueryClient()
  const { data: sessionWindow } = useSessionWindow(
    context?.accountId,
    context?.phoneNumberId,
    conversation?.contactWaId
  )
  // Only gate on a definite `false` — while the check is in flight we don't
  // disable a composer that may well be legal.
  const windowClosed = sessionWindow?.open === false

  // Re-render once a minute: the reply time runs down, and the AI steps in or
  // out with the business hours, on a wall clock, not on any event we receive.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  const aiPausedTill = aiPausedUntil(
    [conversation?.aiHandoffAt, isAiHandoff ? handoff?.at : null],
    now,
    aiResumedAt[chatId],
  )
  // Wake exactly when the pause runs out, not up to a minute later.
  const aiPausedTillMs = aiPausedTill?.getTime()
  useEffect(() => {
    if (aiPausedTillMs === undefined) return
    const ms = Math.min(aiPausedTillMs - Date.now() + 1000, 2 ** 31 - 1)
    const id = setTimeout(() => setNow(Date.now()), Math.max(ms, 0))
    return () => clearTimeout(id)
  }, [aiPausedTillMs])

  const replyLeft = sessionWindow?.open && sessionWindow.expiresAt ? replyWindow(new Date(sessionWindow.expiresAt).getTime(), now) : null

  // Owners and admins can read the AI settings; an agent still sees who a
  // chat belongs to, not whether the AI would step in.
  const { can } = useAccountRole()
  const { data: aiSettings } = useAiAutoReply(can("manager") ? context?.accountId : null, context?.phoneNumberId)
  const { currentUserId } = useTeamMembers(context?.accountId ?? null)
  const answering = conversation
    ? whoAnswers({
        ai: aiSettings,
        aiPaused: aiPausedTill !== null,
        assigneeId: conversation.assigneeId,
        assigneeName: conversation.assigneeName,
        currentUserId,
        windowClosed,
        now,
      })
    : null

  // "3 unread messages" stays where it was put: messages that arrive while
  // someone is reading are not added to it. Their own reply takes it away.
  const [unread, setUnread] = useState<UnreadLine | null>(null)
  const placedFor = useRef<typeof readBefore>(null)
  useEffect(() => {
    if (loading || !readBefore || placedFor.current === readBefore) return
    placedFor.current = readBefore
    setUnread(unreadLine(threadMessages, readBefore.at))
  }, [loading, readBefore, threadMessages])

  // The customer writing starts the 24 hours again, and the bottom bar with it.
  const customerWroteAt = threadMessages.findLast((m) => m.sender === "them")?.timestamp.getTime()
  const windowFrom = sessionWindow && new Date(sessionWindow.lastInboundAt ?? 0).getTime()
  useEffect(() => {
    if (windowFrom !== undefined && customerWroteAt && customerWroteAt > windowFrom) invalidateSessionWindow()
    // Once per message: a window read that still lags must not be asked for in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerWroteAt])

  /** Re-read the window: they wrote again, or the backend refused a send as too late. */
  const invalidateSessionWindow = () => {
    if (!context || !conversation) return
    queryClient.invalidateQueries({
      queryKey: queryKeys.sessionWindow(
        context.accountId,
        context.phoneNumberId,
        conversation.contactWaId
      ),
    })
  }

  // Dialog onSend handlers throw on failure so the dialog shows the API
  // message inline (400s are validation errors worth reading).
  const handleSendMedia = (
    details: { type: WhatsappMediaType; link?: string; mediaId?: string; caption?: string; filename?: string },
    first: boolean,
  ) => sendOther(({ replyTo: answers, ...to }) => sendWhatsappMedia({ ...to, ...details, ...(first && answers && { replyTo: answers }) }))

  /** Sends one of the other kinds, answering the picked message if there is one. */
  const sendOther = async (
    send: (to: { accountId: string; phoneNumberId: string; to: string; replyTo?: string }) => Promise<unknown>,
  ) => {
    if (!context || !conversation) throw new Error("No conversation selected")
    try {
      await send({
        accountId: context.accountId,
        phoneNumberId: context.phoneNumberId,
        to: conversation.contactWaId,
        ...(replyTo?.waMessageId && { replyTo: replyTo.waMessageId }),
      })
    } catch (err) {
      // The window may have closed since the page last checked.
      if (isOutside24hWindow(err)) invalidateSessionWindow()
      throw err
    }
    setReplyTo(null)
    setUnread(null)
    thread.stick()
    refetch()
  }

  const handleSendSticker = (sticker: ReusableSticker | File) =>
    sendOther(async (to) => {
      if (sticker instanceof File) {
        const { id } = await uploadWhatsappMedia({ ...to, type: "sticker", file: sticker })
        return sendWhatsappMedia({ ...to, type: "sticker", mediaId: id })
      }
      const [result] = await forwardMessage(sticker.conversationId, sticker.id, to.accountId, [chatId], to.replyTo)
      if (!result?.sent) throw new Error(result?.message || "Couldn't send the sticker")
    })

  const handleSendLocation = async (place: PlaceToSend) => {
    await sendOther((to) => sendWhatsappLocation({ ...to, ...place }))
    if (context) void queryClient.invalidateQueries({ queryKey: ["sent-places", context.accountId, context.phoneNumberId] })
  }

  const handleSendContact = (card: CardToSend) => sendOther((to) => sendWhatsappContact({ ...to, ...card }))

  const handleSendPaymentLink = async (input: PaymentRequestInput) => {
    if (!context || !conversation) throw new Error("No conversation selected")
    try {
      await createPaymentLink({
        accountId: context.accountId,
        phoneNumberId: context.phoneNumberId,
        to: conversation.contactWaId,
        ...input,
      })
    } catch (err) {
      // The window may have closed since the page last checked.
      invalidateSessionWindow()
      throw err
    }
    toast.success("Payment link sent")
    queryClient.invalidateQueries({
      queryKey: queryKeys.chatPaymentLinks(context.accountId, context.phoneNumberId, conversation.contactWaId),
    })
    refetch()
  }

  const handleSendInteractive = async (input: InteractiveInput) => {
    if (!context || !conversation) throw new Error("No conversation selected")
    await sendWhatsappInteractive({
      accountId: context.accountId,
      phoneNumberId: context.phoneNumberId,
      to: conversation.contactWaId,
      ...input,
    })
    toast.success("Message sent")
    refetch()
  }

  const loadTemplates = useCallback(() => {
    if (!context) return
    setTemplatesFailed(false)
    listWhatsappTemplates(context.accountId, context.wabaId)
      .then((response) => {
        setTemplates(Array.isArray(response) ? response : [])
        setTemplatesLoaded(true)
      })
      .catch((err) => {
        console.error("Failed to load templates:", err)
        setTemplatesFailed(true)
      })
  }, [context])
  useEffect(loadTemplates, [loadTemplates])

  // Outbound template events only carry the template name + raw parameters,
  // not the resolved text — look up the fetched template definition and
  // substitute {{n}} placeholders with the values actually sent.
  const renderMessageContent = useCallback((msg: ConversationMessage) => {
    if (!msg.templateName) return msg.content
    const template = templates.find(
      (t) => t.name === msg.templateName && (!msg.templateLanguage || t.language === msg.templateLanguage)
    )
    const bodyComponent = (template?.components || []).find((c) => c.type === "BODY")
    if (!bodyComponent?.text) return msg.content
    if (!msg.templateParams?.length) return bodyComponent.text
    const tokens = [...bodyComponent.text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)]
      .map((m) => m[1])
      .filter((t, i, arr) => arr.indexOf(t) === i)
      .sort((a, b) => Number(a) - Number(b))
    return bodyComponent.text.replace(/\{\{\s*(\d+)\s*\}\}/g, (match: string, tok: string) => {
      const index = tokens.indexOf(tok)
      return index >= 0 && msg.templateParams?.[index] !== undefined ? msg.templateParams[index] : match
    })
  }, [templates])

  const shownText = (msg: ConversationMessage) => {
    const content = renderMessageContent(msg)
    return typeof content === "string" ? content : msg.content
  }

  // Pinned to the newest message while the agent is at the bottom, including
  // while images and the composer finish loading; see useStickToBottom.
  const thread = useStickToBottom(chatId, !loading && Boolean(context), messages[0]?.id, () => {
    if (!hasMore || loadingOlder || olderFailed || messages.length === 0) return null
    return loadOlder()
  })
  // The agent's own send (its optimistic bubble) always brings the thread
  // back down. Anything else arriving, from the customer or sent by
  // automation, AI auto-reply or the Business app, does not pull them away
  // from what they're reading higher up.
  const pendingCount = pendingMessages.length
  const previousPendingCount = useRef(pendingCount)
  useEffect(() => {
    if (pendingCount > previousPendingCount.current) thread.stick()
    previousPendingCount.current = pendingCount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCount])

  const jumped = useRef(false)
  // Someone with messages to catch up on starts at the first one.
  useEffect(() => {
    // Opened at one message on purpose: stay there.
    if (!unread || jumped.current) return
    const line = thread.contentRef.current?.querySelector<HTMLElement>("[data-unread-line]")
    if (line) thread.reveal(line)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread])

  // Opening the chat at one message: from a quote, a search or a star.
  const [goingTo, setGoingTo] = useState<string | null>(null)
  const [flashId, setFlashId] = useState<string | null>(null)
  const lastAsked = useRef<string | null>(null)
  const goTo = async (target: { id: string; receivedAt: string }) => {
    lastAsked.current = target.id
    try {
      const load = loadBackTo(target.id, target.receivedAt)
      thread.untilLoaded(load)
      const found = await load
      // Another was asked for while this one loaded.
      if (lastAsked.current !== target.id) return
      if (found) setGoingTo(target.id)
      else toast.error("That message couldn't be found in this chat")
    } catch (err) {
      if (lastAsked.current === target.id) toast.error(getErrorMessage(err) || "Couldn't load that message")
    }
  }
  const openQuote = useLatestCallback((quoted: ConversationMessage) => {
    // Answered while it was still being sent, it has another id by now.
    const { id, timestamp } = threadMessages.find((m) => m.waMessageId === quoted.waMessageId) ?? quoted
    void goTo({ id, receivedAt: timestamp.toISOString() })
  })
  const ask = useMessageAsk(chatId)
  useEffect(() => {
    if (!ask || loading || messagesError || !context) return
    askForMessage(null)
    void goTo(ask)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, loading, messagesError, context])
  // Once it is on the page.
  useEffect(() => {
    if (!goingTo) return
    const row = thread.contentRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(goingTo)}"]`)
    if (!row) return
    setGoingTo(null)
    jumped.current = true
    thread.show(row)
    setFlashId(goingTo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goingTo, messages])
  useEffect(() => {
    if (!flashId) return
    const id = setTimeout(() => setFlashId(null), 1600)
    return () => clearTimeout(id)
  }, [flashId])

  // Forget a pending message once the saved one is here. Never drawn twice
  // meanwhile: see withPending.
  useEffect(() => {
    const known = new Set(threadMessages.map((m) => m.waMessageId))
    const landed = (m: PendingMessage) => !!m.waMessageId && known.has(m.waMessageId)
    if (pendingMessages.some(landed)) setPendingMessages((prev) => prev.filter((m) => !landed(m)))
  }, [threadMessages, pendingMessages])
  const threadNow = useRef(threadMessages)
  threadNow.current = threadMessages

  // One at a time, in the order written: two sent side by side can arrive swapped.
  const sending = useRef<Promise<void>>(Promise.resolve())
  const sentCount = useRef(0)
  const handleSendMessage = (content: string) => {
    if (!context || !conversation) {
      toast.error("This chat isn't loaded yet. Try again in a moment.")
      return false
    }
    const pendingId = `pending-${Date.now()}-${++sentCount.current}`
    setUnread(null)
    setPendingMessages((prev) => [
      ...prev,
      { id: pendingId, content, sender: "me", timestamp: new Date(), quote: replyTo ?? undefined },
    ])
    const answers = replyTo?.waMessageId ?? undefined
    setReplyTo(null)
    sending.current = sending.current.then(() =>
      deliver(pendingId, (to) => sendWhatsappMessage({ ...to, message: content, ...(answers && { replyTo: answers }) })),
    )
    return true
  }

  const handleSendVoice = (file: File, voice: boolean) => {
    const answers = replyTo?.waMessageId ?? undefined
    sendVoice({ id: `pending-voice-${Date.now()}-${++sentCount.current}`, file, voice, answers }, replyTo ?? undefined)
    setReplyTo(null)
  }
  const sendVoice = (note: VoiceToSend, quote?: ConversationMessage) => {
    const { id, file, voice, answers } = note
    setUnread(null)
    setUnsentVoice((prev) => prev.filter((v) => v.id !== id))
    setPendingMessages((prev) => [
      ...prev,
      {
        id,
        content: "[audio]",
        sender: "me",
        timestamp: new Date(),
        media: { type: "audio", voice: true, link: URL.createObjectURL(file) },
        quote: quote ?? threadMessages.find((m) => answers && m.waMessageId === answers),
      },
    ])
    sending.current = sending.current.then(() =>
      deliver(
        id,
        async (to) => {
          const uploaded = await uploadWhatsappMedia({ ...to, type: "audio", file })
          return sendWhatsappMedia({ ...to, type: "audio", mediaId: uploaded.id, ...(voice && { voice }), ...(answers && { replyTo: answers }) })
        },
        () => {
          // Out of the thread and above the box, where it can be sent again.
          setPendingMessages((prev) => prev.filter((m) => m.id !== id))
          setUnsentVoice((prev) => [...prev, note])
        },
      ),
    )
  }

  const deliver = async (
    pendingId: string,
    send: (to: { accountId: string; phoneNumberId: string; to: string }) => Promise<WhatsappSendResult>,
    onFailed?: () => void,
  ) => {
    if (!context || !conversation) return
    const sentAfter = threadNow.current.at(-1)?.timestamp.getTime() ?? 0
    setPendingMessages((prev) => prev.map((m) => (m.id === pendingId ? { ...m, sentAfter } : m)))
    try {
      const result = await send({
        accountId: context.accountId,
        phoneNumberId: context.phoneNumberId,
        to: conversation.contactWaId,
      })
      // `accepted` means Meta queued it — NOT delivered. Carry that status onto
      // the bubble and hold it until the delivery webhook replaces this row with
      // the real one (matched on waMessageId).
      const { messageId } = result
      if (messageId) setSentAs((prev) => new Map(prev).set(messageId, pendingId))
      setPendingMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId
            ? { ...m, status: result.deliveryStatus ?? "accepted", waMessageId: messageId ?? null, sentAfter: messageId ? undefined : m.sentAfter }
            : m
        )
      )
      refetch()
    } catch (err) {
      // Carry the reason onto the bubble, not only into the toast — the toast
      // is gone in four seconds and the failed message is still sitting there.
      setPendingMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId
            ? {
                ...m,
                sentAfter: undefined,
                status: "failed",
                errorCode: err instanceof ApiError ? (err.metaCode ?? null) : null,
                errorDetails: getErrorMessage(err) || null,
              }
            : m
        )
      )
      onFailed?.()
      if (isOutside24hWindow(err)) {
        // Branch on the code, never the message text. The window state we had
        // was stale, so re-read it — that flips the composer to the template UI.
        invalidateSessionWindow()
        toast.error(
          "This contact's 24-hour window has closed. Send an approved template instead."
        )
      } else if (!handleFacebookError(err)) {
        toast.error(getErrorMessage(err) || "Failed to send message")
      }
    }
  }

  const onContact = useLatestCallback(async (contact: MessageContact, action: ContactAction) => {
    if (!contact.waId || !context) return
    if (action === "message") {
      const known = conversations.find((c) => c.contactWaId === contact.waId)
      if (!known) startChatWith(contact.waId)
      router.push(known ? `/dashboard/chat/${known.id}` : "/dashboard/chat/new")
      return
    }
    try {
      await createContact({ accountId: context.accountId, waId: contact.waId, name: contact.name })
      void queryClient.invalidateQueries({ queryKey: ["contacts"] })
      void queryClient.invalidateQueries({ queryKey: ["contact-by-number", context.accountId, contact.waId] })
      toast.success(`${contact.name} is in your contacts`)
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) toast.success(`${contact.name} was already in your contacts`)
      else toast.error(getErrorMessage(err) || "Couldn't save the contact")
    }
  })

  // Day sections, each split into runs by sender — see components/chat/message-bubble.tsx.
  const messageGroups = useMemo(() => groupMessages(messages, unread?.messageId), [messages, unread])

  if (loading) {
    // The same skeleton as this route's loading.tsx, so the swap from one to
    // the other is invisible instead of two different shapes in a row.
    return <ChatThreadSkeleton />
  }

  if (!context && conversationsError) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <LoadFailed
          message="Couldn't load your WhatsApp account. Messages still arrive and nothing was lost."
          onRetry={retryConversations}
        />
      </div>
    )
  }

  if (!context) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <EmptyState
          icon={PlugZap}
          title="No WhatsApp account connected"
          description="Finish the WhatsApp setup flow and your conversations appear here in real time."
          action={
            <Button asChild>
              <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
            </Button>
          }
        />
      </div>
    )
  }

  // Drop a file anywhere on the thread to attach it. `dragenter/leave` fire on
  // every child element, so the overlay is driven by whether the pointer is
  // still inside the container rather than by a counter that gets out of step.
  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDraggingFile(false)
    const files = [...e.dataTransfer.files]
    if (files.length && !blocked) attachFiles(files)
  }

  // As they are now: a window about a message closes when that is deleted.
  const stillThere = (id: string | null) => (id ? messages.find((m) => m.id === id && !m.deleted) : undefined)
  const infoMessage = stillThere(infoId)
  const forwarding = stillThere(forwardId)

  // One at a time: a phone can't open thirty photos at once. Each shows as
  // soon as it is ready.
  const attachFiles = (files: File[]) => {
    const round = pickRound.current
    const taken = files.slice(0, MAX_FILES - held.current)
    if (files.length > taken.length) toast.error(`Only ${MAX_FILES} files can go at once. The rest were left out.`)
    held.current += taken.length
    setPreparing((n) => n + taken.length)
    // After any picked just before, so they stay in order.
    fitting.current = fitting.current.then(async () => {
      let refused = false
      for (const original of taken) {
        if (round !== pickRound.current) return
        const file = await fitPhoto(original)
        if (round !== pickRound.current) return
        setPreparing((n) => n - 1)
        if (checkMediaFile(file)) setPicked((prev) => [...prev, { id: `file-${++pickCount.current}`, file }])
        else {
          held.current--
          refused = true
        }
      }
      if (refused) toast.error(`WhatsApp can't send ${files.length > 1 ? "some of those files" : "that file type"}. Supported: ${supportedMediaSummary()}.`)
    })
  }

  const blocked = Boolean(conversation?.blockedAt)

  return (
    <div className="relative flex h-full min-h-0">
      <div
        className="relative flex flex-col flex-1 min-w-0 h-full"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return
          e.preventDefault()
          setIsDraggingFile(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDraggingFile(false)
        }}
        onDrop={handleFileDrop}
      >
        {isDraggingFile && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-2 border-dashed border-primary bg-background/80">
            <div className="text-center">
              <FileUp className="mx-auto mb-2 h-8 w-8 text-primary" />
              <p className="text-sm font-medium">Drop to attach</p>
              <p className="text-xs text-muted-foreground">{supportedMediaSummary()}</p>
            </div>
          </div>
        )}
      {searchOpen && (
        <ChatSearch
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          conversationId={chatId}
          onShow={(hit) => void goTo(hit)}
          onClose={() => setSearchOpen(false)}
        />
      )}
      <header className={cn("min-h-[3.75rem] items-center gap-1 border-b border-border-subtle bg-card px-2 sm:px-3", searchOpen ? "hidden" : "flex")}>
        {/* Back to the list — the list pane is hidden at this width. */}
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 lg:hidden" aria-label="Back to conversations" asChild>
          <Link href="/dashboard/chat">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <button
          type="button"
          onClick={() => setPanel((v) => (v ? null : "customer"))}
          disabled={!conversation}
          aria-expanded={panel !== null}
          className="focus-ring flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md px-1 text-left lg:px-2"
        >
          <ChatAvatar name={conversation?.name || "?"} className="h-10 w-10" />
          <span className="min-w-0">
            <span className="block truncate text-base font-medium leading-snug">{conversation?.name || "Unknown contact"}</span>
            {/* Where WhatsApp says "last seen", which it doesn't tell a business. */}
            <span className={cn("block truncate text-[13px] leading-5", replyLeft?.urgent ? "font-medium text-warning" : "text-foreground-secondary")}>
              {replyLeft?.urgent
                ? `${formatTimeLeft(replyLeft.leftMs)} left to reply`
                : sessionWindow?.lastInboundAt
                  ? lastMessageLabel(sessionWindow.lastInboundAt)
                  : conversation?.contactWaId
                    ? `+${conversation.contactWaId}`
                    : "WhatsApp"}
            </span>
          </span>
        </button>
        {conversation?.contactWaId && !blocked ? (
          <CallButton
            accountId={context.accountId}
            phoneNumberId={context.phoneNumberId}
            customerWaId={conversation.contactWaId}
            customerName={conversation.name}
            conversationId={chatId}
          />
        ) : null}
        {conversation && (
          <ChatMenu
            blocked={blocked}
            onInfo={() => setPanel("customer")}
            onSearch={() => setSearchOpen(true)}
            onShared={() => openShared(null)}
            onBlock={() => setBlockOpen(true)}
          />
        )}
      </header>

      {/* One notice at a time, the most pressing: a bot that gave up, then the
          AI's handoff, then who is answering. */}
      {handoff && !isAiHandoff && conversation?.needsPersonAt ? (
        <div className="flex items-start gap-3 border-b bg-warning-soft p-3 text-warning">
          <Bot className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-medium">The chatbot &ldquo;{handoff.flowName}&rdquo; passed this chat to you.</p>
            {Object.keys(handoff.variables).length > 0 && (
              <p className="break-words text-sm text-foreground">
                {Object.entries(handoff.variables)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(", ")}
              </p>
            )}
          </div>
          <Button variant="ghost" size="icon" className="-my-1 h-11 w-11 shrink-0" onClick={() => dismissHandoff(chatId)} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : aiPausedTill ? (
        <AiPausedBanner
          conversationId={chatId}
          accountId={context.accountId}
          pausedUntil={aiPausedTill}
          summary={handoffSummaryFor(conversation, isAiHandoff ? handoff : null)}
          onResumed={(updated) => {
            const resumedFrom = aiPausedTill.getTime() - AI_HANDOFF_PAUSE_MS
            setAiResumedAt((prev) => ({ ...prev, [chatId]: resumedFrom }))
            dismissHandoff(chatId)
            if (updated?.id) publishConversationUpdate(updated)
          }}
        />
      ) : answering ? (
        <AnsweringBar
          answering={answering}
          conversationId={chatId}
          accountId={context.accountId}
          currentUserId={currentUserId}
        />
      ) : null}

      {/* Chat messages */}
      <div className="chat-thread-ground relative flex min-h-0 flex-1 flex-col">
      <div
        ref={thread.scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-2 sm:px-[6%]"
      >
        <div ref={thread.contentRef}>
        {hasMore && messages.length > 0 && (
          // Always as tall, so nothing moves when it starts or stops.
          <div className="flex h-12 items-center justify-center" role="status">
            {olderFailed ? (
              <Button variant="ghost" size="sm" className="h-11" onClick={() => void loadOlder()}>
                Couldn&apos;t load older messages. Try again
              </Button>
            ) : loadingOlder ? (
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading older messages" />
            ) : null}
          </div>
        )}

        {/* Not "No messages yet": we couldn't read the thread, and saying it's
            empty invites a "hello" to someone mid-conversation. Shown above
            whatever is there, not only when empty: a message arriving live
            after the failure would otherwise hide it, and the thread would
            look like it holds just that one message. */}
        {messagesError ? (
          <LoadFailed
            className={messages.length === 0 ? "py-16" : "py-3"}
            message="Couldn't load this conversation's earlier messages. New messages still arrive."
            onRetry={retryMessages}
          />
        ) : null}
        {messages.length === 0 && messagesError ? null : messages.length === 0 ? (
          <EmptyState
            doodle
            icon={MessagesSquare}
            title="No messages yet"
            description={
              windowClosed
                ? "This contact hasn\u2019t written recently, so start with an approved template."
                : "Say hello \u2014 anything you send lands on their phone as a WhatsApp message."
            }
            hint="Outside the 24-hour reply window only approved templates can start a conversation."
          />
        ) : (
          <MessageMenu
            find={(id) => messages.find((m) => m.id === id)}
            textOf={shownText}
            canWrite={!windowClosed}
            onReply={setReplyTo}
            onReact={(message, emoji) => void react(message, emoji)}
            onForward={(message) => setForwardId(message.id)}
            onStar={(message) => void star(message, !message.starred)}
            onInfo={(message) => setInfoId(message.id)}
          >
          {messageGroups.map((group) => (
            <div key={group.date.toDateString()} className="relative">
              <DaySeparator date={group.date} />
              {/* One flat list: a run split by the unread line must not redraw its messages. */}
              {group.runs.flatMap((run) =>
                run.map((msg, i) => (
                  <React.Fragment key={msg.shownAs ?? msg.id}>
                    {unread?.messageId === msg.id && (
                      // Every loaded message is unread and there are older ones: at least this many.
                      <UnreadDivider count={unread.count} more={hasMore && messages[0].id === msg.id} />
                    )}
                    <MessageBubble
                      message={msg}
                      contactName={conversation?.name || "?"}
                      accountId={context.accountId}
                      conversationId={chatId}
                      isFirstOfGroup={i === 0}
                      renderContent={renderMessageContent}
                      canWrite={!windowClosed}
                      flash={flashId === msg.id}
                      onContact={onContact}
                      onOpenQuote={openQuote}
                    />
                  </React.Fragment>
                )),
              )}
            </div>
          ))}
          </MessageMenu>
        )}
        <div className="h-2" />
        </div>
      </div>
      <ToNewest away={thread.away} onClick={thread.stick} messages={messages} />
      </div>
      {blocked ? (
        <div className="border-t border-border-subtle bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-center">
          <Button variant="ghost" className="h-auto min-h-11 whitespace-normal text-foreground-secondary" onClick={() => setBlockOpen(true)}>
            You blocked {conversation?.name || "this customer"}. Tap to unblock.
          </Button>
        </div>
      ) : windowClosed ? (
        <div className="space-y-3 border-t border-border-subtle bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="text-sm text-foreground-secondary">
            {sessionWindow?.lastInboundAt
              ? `${conversation?.name || "This customer"} last wrote on ${formatDateTimeShort(sessionWindow.lastInboundAt)}. `
              : ""}
            The <Explain term="service-window">24-hour reply time</Explain> is over, so WhatsApp only takes an approved
            template.
          </p>
          {templatesFailed ? (
            <LoadFailed className="py-2" message="Couldn't load your templates." onRetry={loadTemplates} />
          ) : templatesLoaded && approvedTemplates.length === 0 ? (
            <NoApprovedTemplates templates={templates} returnTo={`/dashboard/chat/${chatId}`} />
          ) : (
            <Button className="h-12 w-full" disabled={!templatesLoaded} onClick={() => setTemplateOpen(true)}>
              <LayoutTemplate /> Send a template
            </Button>
          )}
        </div>
      ) : (
        <>
        {unsentVoice.map((note) => (
          <div key={note.id} role="alert" className="flex items-center gap-2 border-t border-border-subtle bg-card py-1 pl-4 pr-2 text-sm">
            <span className="min-w-0 flex-1 text-destructive">Voice message not sent</span>
            <Button variant="ghost" className="h-11" onClick={() => setUnsentVoice((prev) => prev.filter((v) => v.id !== note.id))}>
              Discard
            </Button>
            <Button variant="outline" className="h-11" onClick={() => sendVoice(note)}>
              Send again
            </Button>
          </div>
        ))}
        <Composer
          key={chatId}
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          conversationId={chatId}
          canSuggest={hasCustomerMessage}
          replyingTo={
            replyTo && {
              id: replyTo.id,
              name: replyTo.sender === "me" ? "You" : conversation?.name || "Customer",
              text: quoteText(replyTo, shownText(replyTo)),
            }
          }
          onCancelReply={() => setReplyTo(null)}
          lastSentId={threadMessages.findLast((m) => m.sender === "me")?.id}
          onSend={handleSendMessage}
          onFiles={attachFiles}
          onVoice={handleSendVoice}
          onSticker={handleSendSticker}
          onLocation={() => setLocationOpen(true)}
          onContact={() => setContactOpen(true)}
          onLink={() => setLinkOpen(true)}
          onInteractive={setInteractiveKind}
          onTemplate={() => setTemplateOpen(true)}
          onPayment={paymentsReady ? () => setPaymentOpen(true) : undefined}
        />
        </>
      )}
      {locationOpen && (
        <LocationDialog
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          contactPhone={conversation?.contactWaId}
          onSend={handleSendLocation}
          onClose={() => setLocationOpen(false)}
        />
      )}
      {contactOpen && (
        <ContactCardDialog accountId={context.accountId} onSend={handleSendContact} onClose={() => setContactOpen(false)} />
      )}

      {conversation && (
        <TemplateDialog
          open={templateOpen}
          onOpenChange={setTemplateOpen}
          templates={approvedTemplates}
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          to={conversation.contactWaId}
          onSent={refetch}
        />
      )}
      {(picked.length > 0 || linkOpen) && (
        <AttachmentDialog
          files={linkOpen ? null : picked}
          preparing={preparing > 0}
          onAdd={attachFiles}
          onRemove={(id) => {
            held.current--
            setPicked((prev) => prev.filter((f) => f.id !== id))
          }}
          onClose={() => {
            pickRound.current++
            setPreparing(0)
            held.current = 0
            setLinkOpen(false)
            setPicked([])
          }}
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          onSend={handleSendMedia}
        />
      )}
      {forwarding && (
        <ForwardDialog
          message={forwarding}
          conversationId={chatId}
          accountId={context.accountId}
          chats={conversations}
          onClose={() => setForwardId(null)}
        />
      )}
      {infoMessage && (
        <MessageInfoDialog message={infoMessage} conversationId={chatId} accountId={context.accountId} onClose={() => setInfoId(null)} />
      )}
      {paymentOpen && (
        <PaymentRequestDialog
          open={paymentOpen}
          onOpenChange={setPaymentOpen}
          testMode={razorpay?.connected === true && razorpay.mode === "test"}
          onSend={handleSendPaymentLink}
        />
      )}
      {interactiveKind && (
        <InteractiveDialog
          open={!!interactiveKind}
          onOpenChange={(open) => !open && setInteractiveKind(null)}
          kind={interactiveKind}
          onSend={handleSendInteractive}
        />
      )}
      </div>

      {blockOpen && conversation && (
        <BlockDialog conversation={conversation} accountId={context.accountId} windowClosed={windowClosed} onClose={() => setBlockOpen(false)} />
      )}
      {panel === "shared" && (
        <SharedMedia
          conversationId={chatId}
          accountId={context.accountId}
          onShowInChat={(message) => {
            setPanel(null)
            void goTo(message)
          }}
          onClose={() => setPanel(sharedFrom.current)}
        />
      )}
      {panel === "customer" && conversation && (
        <CustomerPanel
          conversation={conversation}
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          knownLabels={knownLabels}
          payments={showsPaymentLinks(razorpay) ? { connected: paymentsReady } : null}
          onSearch={() => {
            setPanel(null)
            setSearchOpen(true)
          }}
          onShared={() => openShared("customer")}
          onBlock={() => setBlockOpen(true)}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  )
}
