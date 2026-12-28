"use client"

import React, { useState, useRef, useEffect, useMemo } from "react"
import Link from "next/link"
import { getErrorMessage } from "@/lib/errors"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ArrowLeft, Bot, FileUp, LayoutTemplate, Loader2, MessagesSquare, PlugZap, Send, X } from "lucide-react"
import {
  ApiError,
  sendWhatsappMessage,
  sendWhatsappMedia,
  sendWhatsappInteractive,
  listWhatsappTemplates,
  isOutside24hWindow,
  type WhatsappTemplate,
  type WhatsappMediaType,
  type InteractiveInput,
} from "@/services/api"
import { checkMediaFile, supportedMediaSummary } from "@/lib/media-upload"
import { useQueryClient } from "@tanstack/react-query"
import { useAiAutoReply, useContactTags, useRazorpayConnection, useSessionWindow, queryKeys } from "@/hooks/use-queries"
import { AttachmentDialog, type AttachmentType } from "@/components/chat/attachment-dialog"
import { InteractiveDialog, type InteractiveKind } from "@/components/chat/interactive-dialog"
import { MessageBubble, DaySeparator, groupMessages } from "@/components/chat/message-bubble"
import { EmojiPicker } from "@/components/chat/emoji-picker"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { AnsweringBar } from "@/components/chat/answering-bar"
import { ComposerMenu } from "@/components/chat/composer-menu"
import { CustomerPanel } from "@/components/chat/customer-panel"
import { ReplyRing } from "@/components/chat/reply-ring"
import { TemplateDialog } from "@/components/chat/template-dialog"
import { CallButton } from "@/components/calls/call-button"
import { Explain } from "@/components/explain"
import { NoApprovedTemplates } from "@/components/no-approved-templates"
import { toast } from "react-hot-toast"
import { handleFacebookError } from "@/services/facebook-error-handler"
import { publishConversationUpdate, useWhatsappConversations } from "@/hooks/use-whatsapp-conversations"
import { useChatMessages, type ConversationMessage } from "@/hooks/use-chat-messages"
import { useFlowHandoffs } from "@/hooks/use-flow-handoffs"
import { AiPausedBanner } from "@/components/chat/ai-paused-banner"
import { AI_HANDOFF_PAUSE_MS, aiPausedUntil, handoffSummaryFor } from "@/lib/ai-auto-reply"
import { PaymentRequestDialog, type PaymentRequestInput } from "@/components/chat/payment-request-dialog"
import { ReplySuggestions } from "@/components/chat/reply-suggestions"
import { ChatThreadSkeleton } from "@/components/chat/chat-thread-skeleton"
import { useStickToBottom } from "@/hooks/use-stick-to-bottom"
import { firstPlaceholder, toComposerText } from "@/lib/reply-draft"
import { showsPaymentLinks } from "@/lib/payment-links"
import { createPaymentLink } from "@/services/api"
import { useAccountRole } from "@/hooks/use-account-role"
import { useTeamMembers } from "@/hooks/use-team-members"
import { formatTimeLeft } from "@/lib/briefing"
import { formatDateTimeShort } from "@/lib/format-date"
import { replyWindow } from "@/lib/reply-window"
import { cn } from "@/lib/utils"
import { whoAnswers } from "@/lib/who-answers"

export default function ChatDetailPage({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = React.use(params)
  const [message, setMessage] = useState("")
  const [pendingMessages, setPendingMessages] = useState<ConversationMessage[]>([])
  const [isSending, setIsSending] = useState(false)
  const messageInputRef = useRef<HTMLInputElement>(null)

  const {
    context,
    conversations,
    loading: conversationsLoading,
    error: conversationsError,
    retry: retryConversations,
  } = useWhatsappConversations()
  const conversation = conversations.find((c) => c.id === chatId)
  const [showCustomer, setShowCustomer] = useState(false)

  // Every label in the account feeds the label autocomplete.
  const { data: accountLabels } = useContactTags(context?.accountId)
  const knownLabels = useMemo(() => {
    const set = new Set<string>(accountLabels?.map((t) => t.tag))
    conversations.forEach((c) => c.labels.forEach((l) => set.add(l)))
    return [...set].sort()
  }, [accountLabels, conversations])
  const {
    messages: threadMessages,
    loading: messagesLoading,
    error: messagesError,
    retry: retryMessages,
    loadingOlder,
    hasMore,
    loadOlder,
    refetch,
  } = useChatMessages(chatId, context?.accountId ?? null)
  const loading = conversationsLoading || messagesLoading
  // Memoised: this feeds the grouping memo below, and a fresh array every
  // render would re-group the whole thread on every keystroke in the composer.
  const messages = useMemo(
    () => [...threadMessages, ...pendingMessages],
    [threadMessages, pendingMessages],
  )
  // AI reply suggestions answer the customer, so they need something from
  // them; the backend refuses otherwise, and the click would be wasted.
  const hasCustomerMessage = useMemo(
    () => threadMessages.some((m) => m.sender === "them"),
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
  const approvedTemplates = useMemo(() => templates.filter((t) => t.status === "APPROVED"), [templates])
  const [templateOpen, setTemplateOpen] = useState(false)

  const [attachmentType, setAttachmentType] = useState<AttachmentType | null>(null)
  // A file dropped onto the thread. Opens the attachment dialog pre-filled
  // rather than sending straight away — a caption or the wrong file dropped by
  // accident both need a confirmation step.
  const [droppedFile, setDroppedFile] = useState<File | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [interactiveKind, setInteractiveKind] = useState<InteractiveKind | null>(null)
  const [paymentOpen, setPaymentOpen] = useState(false)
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

  /** Re-read the window after a send that the backend rejected as out-of-window. */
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
  const handleSendMedia = async (details: {
    type: WhatsappMediaType
    link?: string
    mediaId?: string
    caption?: string
    filename?: string
  }) => {
    if (!context || !conversation) throw new Error("No conversation selected")
    await sendWhatsappMedia({
      accountId: context.accountId,
      phoneNumberId: context.phoneNumberId,
      to: conversation.contactWaId,
      ...details,
    })
    toast.success("Media sent")
    refetch()
  }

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

  useEffect(() => {
    if (!context) return
    listWhatsappTemplates(context.accountId, context.wabaId)
      .then((response) => {
        setTemplates(Array.isArray(response) ? response : [])
        setTemplatesLoaded(true)
      })
      .catch((err) => console.error("Failed to load templates:", err))
  }, [context])

  // Outbound template events only carry the template name + raw parameters,
  // not the resolved text — look up the fetched template definition and
  // substitute {{n}} placeholders with the values actually sent.
  const renderMessageContent = (msg: ConversationMessage) => {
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
  }

  // Pinned to the newest message while the agent is at the bottom, including
  // while images and the composer finish loading; see useStickToBottom.
  const thread = useStickToBottom(chatId, !loading && Boolean(context))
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

  // Drop an optimistic bubble once the real outbound row for it lands (webhook
  // -> refetch). Without this the thread shows the message twice, once stuck on
  // "accepted" forever.
  useEffect(() => {
    if (pendingMessages.length === 0) return
    const known = new Set(
      threadMessages.map((m) => m.waMessageId).filter((id): id is string => Boolean(id))
    )
    if (known.size === 0) return
    setPendingMessages((prev) =>
      prev.filter((m) => !(m.waMessageId && known.has(m.waMessageId)))
    )
  }, [threadMessages, pendingMessages.length])

  const handleSendMessage = async () => {
    if (!message.trim() || !context || !conversation) return
    const content = message
    const pendingId = `pending-${Date.now()}`
    setMessage("")
    setIsSending(true)
    setPendingMessages((prev) => [
      ...prev,
      { id: pendingId, content, sender: "me", timestamp: new Date() },
    ])

    try {
      const result = await sendWhatsappMessage({
        accountId: context.accountId,
        phoneNumberId: context.phoneNumberId,
        to: conversation.contactWaId,
        message: content,
      })
      // `accepted` means Meta queued it — NOT delivered. Carry that status onto
      // the bubble and hold it until the delivery webhook replaces this row with
      // the real one (matched on waMessageId).
      setPendingMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId
            ? { ...m, status: result.deliveryStatus ?? "accepted", waMessageId: result.messageId ?? null }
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
                status: "failed",
                errorCode: err instanceof ApiError ? (err.metaCode ?? null) : null,
                errorDetails: getErrorMessage(err) || null,
              }
            : m
        )
      )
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
    } finally {
      setIsSending(false)
    }
  }

  // Day sections, each split into runs by sender — see components/chat/message-bubble.tsx.
  const messageGroups = useMemo(() => groupMessages(messages), [messages])

  /**
   * Insert at the caret rather than appending: someone who clicked back into
   * the middle of a sentence to add an emoji means it to go there.
   */
  const insertEmoji = (emoji: string) => {
    const input = messageInputRef.current
    if (!input) {
      setMessage((prev) => prev + emoji)
      return
    }
    const start = input.selectionStart ?? message.length
    const end = input.selectionEnd ?? message.length
    const next = message.slice(0, start) + emoji + message.slice(end)
    setMessage(next)
    // The value lands on the next render, so move the caret after it.
    requestAnimationFrame(() => {
      input.focus()
      const caret = start + emoji.length
      input.setSelectionRange(caret, caret)
    })
  }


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
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const check = checkMediaFile(file)
    if (!check) {
      toast.error(`WhatsApp can't send that file type. Supported: ${supportedMediaSummary()}.`)
      return
    }
    setDroppedFile(file)
    // The dialog re-derives the category from the file; a sticker has no menu
    // entry, so open it under "image" and let it correct itself.
    setAttachmentType(check.category === "sticker" ? "image" : check.category)
  }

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
      <header className="flex min-h-16 items-center gap-1 border-b border-border-subtle bg-card px-2 sm:px-3">
        {/* Back to the list — the list pane is hidden at this width. */}
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 lg:hidden" aria-label="Back to conversations" asChild>
          <Link href="/dashboard/chat">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <button
          type="button"
          onClick={() => setShowCustomer((v) => !v)}
          disabled={!conversation}
          aria-expanded={showCustomer}
          className="focus-ring flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md px-1 text-left lg:px-2"
        >
          <ReplyRing name={conversation?.name || "?"} left={replyLeft} />
          <span className="min-w-0">
            <span className="block truncate font-display font-semibold">{conversation?.name || "Unknown contact"}</span>
            <span className={cn("block truncate text-sm tabular-nums", replyLeft?.urgent ? "font-medium text-warning" : "text-foreground-secondary")}>
              {replyLeft
                ? `${formatTimeLeft(replyLeft.leftMs)} left to reply`
                : windowClosed
                  ? "Reply time is over"
                  : conversation?.contactWaId
                    ? `+${conversation.contactWaId}`
                    : "WhatsApp"}
            </span>
          </span>
        </button>
        {conversation?.contactWaId ? (
          <CallButton
            accountId={context.accountId}
            phoneNumberId={context.phoneNumberId}
            customerWaId={conversation.contactWaId}
            customerName={conversation.name}
            conversationId={chatId}
          />
        ) : null}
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
      <div ref={thread.scrollRef} className="chat-thread flex-1 overflow-y-auto px-3 py-2 sm:px-4">
        <div ref={thread.contentRef}>
        {hasMore && (
          <div className="flex justify-center py-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                // Older rows land above: keep the reader where they are.
                thread.keepPlaceOnPrepend()
                try {
                  await loadOlder()
                } finally {
                  // React commits the older rows after this await resolves;
                  // the resize they cause restores the place. This only
                  // clears the request when nothing came back.
                  thread.settleAfterRender()
                }
              }}
              disabled={loadingOlder}
            >
              {loadingOlder ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Load older messages
            </Button>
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
          messageGroups.map((group) => (
            <div key={group.date.toDateString()} className="relative">
              <DaySeparator date={group.date} />
              {group.runs.map((run) =>
                run.map((msg, i) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    contactName={conversation?.name || "?"}
                    accountId={context.accountId}
                    isFirstOfGroup={i === 0}
                    isLastOfGroup={i === run.length - 1}
                    renderContent={renderMessageContent}
                  />
                )),
              )}
            </div>
          ))
        )}
        <div className="h-2" />
        </div>
      </div>
      {windowClosed ? (
        <div className="space-y-3 border-t border-border-subtle bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="text-sm text-foreground-secondary">
            {sessionWindow?.lastInboundAt
              ? `${conversation?.name || "This customer"} last wrote on ${formatDateTimeShort(sessionWindow.lastInboundAt)}. `
              : ""}
            The <Explain term="service-window">24-hour reply time</Explain> is over, so WhatsApp only takes an approved
            template.
          </p>
          {templatesLoaded && approvedTemplates.length === 0 ? (
            <NoApprovedTemplates templates={templates} returnTo={`/dashboard/chat/${chatId}`} />
          ) : (
            <Button className="h-12 w-full" disabled={!templatesLoaded} onClick={() => setTemplateOpen(true)}>
              <LayoutTemplate /> Send a template
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2 border-t border-border-subtle bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3">
          {/* Out of the way once you start writing your own. Hidden, not
              removed: drafts already fetched used up a suggestion. */}
          {hasCustomerMessage && (
            <div className={message ? "hidden" : "px-1"}>
              <ReplySuggestions
                key={chatId}
                accountId={context.accountId}
                conversationId={chatId}
                onPick={(text) => {
                  const draft = toComposerText(text)
                  setMessage(draft)
                  // Select the first [placeholder] so typing replaces it.
                  requestAnimationFrame(() => {
                    const input = messageInputRef.current
                    if (!input) return
                    input.focus()
                    const slot = firstPlaceholder(draft)
                    if (slot) input.setSelectionRange(slot.start, slot.end)
                  })
                }}
              />
            </div>
          )}
          <div className="flex items-center gap-1">
            <ComposerMenu
              onAttach={setAttachmentType}
              onInteractive={setInteractiveKind}
              onTemplate={() => setTemplateOpen(true)}
              onPayment={paymentsReady ? () => setPaymentOpen(true) : undefined}
            />
            {/* A phone's keyboard has its own emoji key. */}
            <span className="hidden sm:block">
              <EmojiPicker onSelect={insertEmoji} />
            </span>
            <Input
              ref={messageInputRef}
              placeholder="Message"
              aria-label="Message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  handleSendMessage()
                }
              }}
              className="h-11 flex-1 rounded-full px-4"
            />
            <Button
              onClick={handleSendMessage}
              disabled={!message.trim() || isSending}
              size="icon"
              aria-label="Send message"
              className="ml-1 h-11 w-11 shrink-0 rounded-full bg-whatsapp text-white hover:bg-whatsapp-dark"
            >
              {isSending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            </Button>
          </div>
        </div>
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
      {attachmentType && (
        <AttachmentDialog
          open={!!attachmentType}
          onOpenChange={(open) => {
            if (!open) {
              setAttachmentType(null)
              setDroppedFile(null)
            }
          }}
          type={attachmentType}
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          initialFile={droppedFile}
          onSend={handleSendMedia}
        />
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

      {showCustomer && conversation && (
        <CustomerPanel
          conversation={conversation}
          accountId={context.accountId}
          phoneNumberId={context.phoneNumberId}
          knownLabels={knownLabels}
          payments={showsPaymentLinks(razorpay) ? { connected: paymentsReady } : null}
          onClose={() => setShowCustomer(false)}
        />
      )}
    </div>
  )
}
