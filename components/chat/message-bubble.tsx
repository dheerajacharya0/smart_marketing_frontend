"use client"

import { memo, useEffect, useState, type ReactNode } from "react"
import { AlertTriangle, Ban, ChevronDown, CornerUpLeft, Forward, MousePointerClick, Sparkles, Star } from "lucide-react"
import { Tick, tickStateOf, statusLabelOf } from "@/components/status-pill"
import { LinkCard } from "@/components/chat/link-card"
import { MediaBubble } from "@/components/chat/media-bubble"
import { InteractiveBubble } from "@/components/chat/interactive-bubble"
import { ContactsBubble, LocationBubble } from "@/components/chat/place-bubble"
import { Quote } from "@/components/chat/quote"
import { VoiceText } from "@/components/chat/voice-text"
import { LinkedText } from "@/components/linked-text"
import type { ConversationMessage } from "@/hooks/use-chat-messages"
import {
  failureLink,
  failureReason,
  isQueuedStale,
  isTerminalFailure,
  QUEUED_STALE_MS,
  type MessageFailure,
} from "@/lib/message-status"
import { splitLinks } from "@/lib/links"
import { canReply, quoteText } from "@/lib/message-actions"
import { cn } from "@/lib/utils"

/**
 * One message in the thread.
 *
 * A run of messages from the same sender inside a few minutes reads as one
 * block: they sit close together and only the first has a tail.
 */

/** Text with its links clickable; anything else (a template, an element) as it is. */
function withLinks(content: ReactNode): ReactNode {
  return typeof content === "string" ? <LinkedText text={content} /> : content
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
}

const textOf = (content: ReactNode) => (typeof content === "string" ? content : "")

interface MessageBubbleProps {
  message: ConversationMessage
  /** Who reacted, for a screen reader. */
  contactName: string
  accountId: string
  conversationId: string
  isFirstOfGroup: boolean
  /** Resolves template placeholders — the raw row only carries the parameters. */
  renderContent: (message: ConversationMessage) => ReactNode
  /** The 24 hours are open, so it can be swiped to reply. */
  canWrite: boolean
  /** Just jumped to: it lights up for a moment. */
  flash: boolean
  onOpenQuote: (quoted: ConversationMessage) => void
  /** Write to, or save, someone whose contact card this is. */
  onContact: React.ComponentProps<typeof ContactsBubble>["onContact"]
}

/** Kept as drawn until something about this message changes: a chat can hold hundreds. */
export const MessageBubble = memo(function MessageBubble({
  message,
  contactName,
  accountId,
  conversationId,
  isFirstOfGroup,
  renderContent,
  canWrite,
  flash,
  onOpenQuote,
  onContact,
}: MessageBubbleProps) {
  const isOut = message.sender === "me"
  const hasFailed = isOut && isTerminalFailure(message.status)
  // In flight: an optimistic bubble, or one Meta has only `accepted` — queued,
  // not delivered. Both are "sending", and neither has earned a tick.
  // Time and delivery state on every bubble. Both are per-message — three
  // messages sent together can end up sent, delivered and failed — so
  // grouping must not collapse them. After a text it sits at the end of the
  // last line, or on a line of its own when that one is full.
  const isText = !message.media && !message.interactive && !message.location && !message.contacts
  // Still on its way out, it isn't on our server to look up.
  const saved = !message.id.startsWith("pending-")
  const link =
    isText && saved && !message.deleted && !message.templateName ? splitLinks(message.content).find((part) => part.kind === "link") : undefined
  const meta = (
    <span
      className={cn(
        "flex items-center justify-end gap-1 text-[11px] leading-[15px] text-foreground-secondary",
        isText ? "relative -bottom-1 float-right ml-2.5 mt-1" : "mt-1",
      )}
    >
      {message.starred && <Star role="img" aria-label="Starred" className="h-3 w-3 fill-current" />}
      {message.edited && <span>Edited</span>}
      <span className="tabular-nums">{formatTime(message.timestamp)}</span>
      {isOut && !message.deleted && <DeliveryState message={message} />}
    </span>
  )

  return (
    <div
      data-message-id={message.id}
      data-can-reply={canWrite && canReply(message) ? "" : undefined}
      className={cn(
        "chat-message group/message relative flex",
        flash && "chat-message-flash",
        isOut ? "justify-end" : "justify-start",
        // Tight inside a group, roomier between groups.
        isFirstOfGroup ? "mt-3" : "mt-0.5",
      )}
    >
      <CornerUpLeft aria-hidden className="chat-swipe-icon absolute left-1 top-1/2 h-5 w-5 text-foreground-secondary" />
      <div
        className={cn(
          "chat-bubble signal-fade",
          isOut ? "chat-bubble-out" : "chat-bubble-in",
          isFirstOfGroup && "chat-bubble-tail",
          message.media?.type === "sticker" && "chat-bubble-sticker",
          hasFailed && "chat-bubble-failed",
          // Room for the reaction hanging off the bottom edge.
          message.reactions && "mb-6",
        )}
      >
        {/* A right-click for a mouse that doesn't think of one, and for the keyboard. */}
        {!message.deleted && <button
          type="button"
          aria-label="Message options"
          aria-haspopup="menu"
          onClick={(e) => {
            const at = e.currentTarget.getBoundingClientRect()
            e.currentTarget.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: at.left, clientY: at.bottom }))
          }}
          className={cn(
            // Without a colour until it is wanted, rather than see-through: see .chat-swipe-icon.
            "focus-ring absolute right-0.5 top-0.5 z-[1] hidden h-6 w-7 items-center justify-center rounded-md text-transparent [@media(hover:hover)]:flex",
            "focus-visible:bg-card/90 focus-visible:text-foreground-secondary group-hover/message:bg-card/90 group-hover/message:text-foreground-secondary group-hover/message:shadow-xs",
          )}
        >
          <ChevronDown className="h-4 w-4" aria-hidden />
        </button>}
        {message.forwarded && (
          <p className="mb-0.5 flex items-center gap-1 text-xs italic text-foreground-secondary">
            <Forward className="h-3 w-3" aria-hidden /> Forwarded
          </p>
        )}
        {message.quote && (
          <button type="button" onClick={() => onOpenQuote(message.quote!)} className="focus-ring mb-1 block w-full rounded-md">
            <Quote name={message.quote.sender === "me" ? "You" : contactName} text={quoteText(message.quote, textOf(renderContent(message.quote)))} />
          </button>
        )}
        {message.media ? (
          <>
            <MediaBubble
              media={message.media}
              accountId={accountId}
              sentAt={message.timestamp}
              fromCustomer={!isOut}
            />
            {!isOut && message.media.voice && (
              <VoiceText accountId={accountId} conversationId={conversationId} messageId={message.id} transcript={message.media.transcript} />
            )}
          </>
        ) : message.interactive ? (
          <InteractiveBubble interactive={message.interactive} />
        ) : message.location ? (
          <LocationBubble location={message.location} />
        ) : message.contacts ? (
          <ContactsBubble contacts={message.contacts} onContact={onContact} />
        ) : message.deleted ? (
          <p className="wa-text flow-root italic text-foreground-secondary">
            <Ban className="mr-1.5 inline h-4 w-4 align-[-0.2em]" aria-hidden />
            {message.content}
            <span className="not-italic">{meta}</span>
          </p>
        ) : (
          <>
            {message.sentByAi && (
              <p className="mb-0.5 flex items-center gap-1 text-xs text-foreground-secondary">
                <Sparkles className="h-3 w-3" aria-hidden /> Sent by AI auto-reply
              </p>
            )}
            {message.isMenuReply && (
              <p className="mb-0.5 flex items-center gap-1 text-xs text-foreground-secondary">
                <MousePointerClick className="h-3 w-3" /> replied to menu
              </p>
            )}
            {link?.kind === "link" && <LinkCard accountId={accountId} conversationId={conversationId} messageId={message.id} href={link.href} />}
            <div className="wa-text flow-root whitespace-pre-wrap break-words">
              {withLinks(renderContent(message))}
              {meta}
            </div>
          </>
        )}

        {/* Why it failed, in the bubble rather than in a tooltip. A tooltip
            asks the user to already suspect something is wrong; the whole
            problem here is that a failed send looks like a successful one. */}
        {hasFailed && (
          <p className="mt-1.5 flex items-start gap-1.5 border-t border-destructive/25 pt-1.5 text-xs text-destructive">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <FailureText
              failure={{
                code: message.errorCode,
                title: message.errorTitle,
                details: message.errorDetails,
              }}
            />
          </p>
        )}

        {!isText && meta}

        {message.reactions && (
          <span
            role="img"
            aria-label={message.reactions
              .map((r) => `${r.sender === "me" ? "You" : contactName} reacted ${r.emoji}`)
              .join(", ")}
            className={cn(
              "absolute -bottom-5 flex h-6 items-center gap-0.5 rounded-full border border-border bg-surface-2 px-1.5 text-sm leading-none shadow-xs",
              isOut ? "right-2" : "left-2",
            )}
          >
            {message.reactions.map((r) => (
              <span key={r.sender}>{r.emoji}</span>
            ))}
          </span>
        )}
      </div>
    </div>
  )
})

/**
 * Delivery state as a tick, not as a raw enum. `accepted` is the honest one —
 * WhatsApp has queued the message and nothing more; only a webhook upgrades it
 * to delivered or read, and it can still fail long afterwards.
 */
function FailureText({ failure }: { failure: MessageFailure }) {
  const reason = failureReason(failure)
  const link = failureLink(failure)
  if (!link) return <span>{reason}</span>

  const anchor = (label: string) => (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium underline underline-offset-2 [overflow-wrap:anywhere]"
    >
      {label}
    </a>
  )

  // Meta's own sentence with the URL in it: make that URL the link.
  const at = reason.indexOf(link)
  if (at >= 0) {
    return (
      <span className="[overflow-wrap:anywhere]">
        {reason.slice(0, at)}
        {anchor(link)}
        {reason.slice(at + link.length)}
      </span>
    )
  }
  // Our hint replaced Meta's sentence: the link goes after it.
  return (
    <span>
      {reason} {anchor("Open on Meta")}
    </span>
  )
}

/**
 * Nothing back from Meta yet: "Sending…", until that stops being plausible.
 * See QUEUED_STALE_MS for why it gives up, and why not as a failure.
 */
function QueuedState({ sentAt }: { sentAt: Date }) {
  const [stale, setStale] = useState(() => isQueuedStale(sentAt))

  // Flip once, at the moment it goes stale, for a thread left open.
  useEffect(() => {
    const at = sentAt.getTime()
    if (stale || !Number.isFinite(at)) return
    const wait = at + QUEUED_STALE_MS - Date.now()
    const id = window.setTimeout(() => setStale(true), Math.max(0, wait))
    return () => window.clearTimeout(id)
  }, [sentAt, stale])

  if (stale) {
    return (
      <span
        className="inline-flex items-center gap-1"
        title="WhatsApp accepted this message but hasn't reported sending it. Reports can arrive late; this updates if one does."
      >
        <Tick state="queued" />
        No update yet
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1" title="Sending: waiting for WhatsApp">
      <span className="sr-only">Sending…</span>
      <Tick state="queued" />
    </span>
  )
}

function DeliveryState({ message }: { message: ConversationMessage }) {
  // No status yet means the request hasn't come back — a clock, not a tick.
  // One tick is a claim that WhatsApp has the message, and until the send
  // resolves that isn't known.
  //
  // `accepted` is the send response's own word and it means queued at Meta,
  // nothing more: the delivery webhook that follows is what turns it into
  // `sent`, and it can just as easily turn it into `failed`. Elsewhere in the
  // app `accepted` reads as one tick; in a thread that would be claiming a
  // handover that hasn't been confirmed, so it stays a clock here.
  const raw = message.status ?? "pending"
  const state = raw.toLowerCase() === "accepted" ? "queued" : tickStateOf(raw)

  if (state === "failed") {
    // The reason is spelled out in the bubble above; this is just the label.
    return (
      <span className="inline-flex items-center gap-1 font-medium text-destructive">
        <Tick state="failed" />
        Failed
      </span>
    )
  }

  if (state === "queued") return <QueuedState sentAt={message.timestamp} />


  return (
    <span
      className="inline-flex items-center"
      title={
        state === "sent"
          ? "Sent: WhatsApp has it, not delivered yet"
          : state === "delivered"
            ? "Delivered to their phone"
            : state === "read"
              ? "Read"
              : statusLabelOf(message.status ?? "pending")
      }
    >
      <span className="sr-only">{statusLabelOf(message.status ?? "")}</span>
      <Tick state={state} />
    </span>
  )
}

/** Above the first message that arrived since this person last read the chat. */
export function UnreadDivider({ count, more }: { count: number; more: boolean }) {
  return (
    <div data-unread-line className="-mx-3 my-2 flex justify-center bg-card/50 py-1.5 sm:-mx-[6%]">
      <span className="chat-day-chip rounded-lg px-3 py-1 text-xs font-medium text-foreground-secondary shadow-xs">
        {count}
        {more ? "+" : ""} unread message{count === 1 ? "" : "s"}
      </span>
    </div>
  )
}

/**
 * Date divider. Sticks to the top of the thread while its day scrolls past, so
 * "when was this" stays answerable without scrolling back up.
 */
export function DaySeparator({ date }: { date: Date }) {
  return (
    <div className="pointer-events-none sticky top-0 z-10 flex justify-center py-2">
      <span className="chat-day-chip rounded-lg px-3 py-1 text-xs text-foreground-secondary shadow-xs">
        {formatDay(date)}
      </span>
    </div>
  )
}

function formatDay(date: Date) {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)

  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (sameDay(date, today)) return "Today"
  if (sameDay(date, yesterday)) return "Yesterday"

  // Within the last week, the weekday alone is the most readable label.
  const daysAgo = Math.floor((today.getTime() - date.getTime()) / 86_400_000)
  if (daysAgo < 7) return date.toLocaleDateString(undefined, { weekday: "long" })

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  })
}

/**
 * Splits a thread into day sections, and each section into runs by sender.
 * Done here rather than in the page so the grouping rule lives next to the
 * component that renders it.
 */
export interface MessageGroup {
  date: Date
  runs: ConversationMessage[][]
}

/** Messages this far apart start a new run even from the same sender. */
const RUN_GAP_MS = 5 * 60_000

/** `breakBefore` also starts a new run: something is drawn above that message. */
export function groupMessages(messages: ConversationMessage[], breakBefore?: string): MessageGroup[] {
  const groups: MessageGroup[] = []

  for (const message of messages) {
    const last = groups[groups.length - 1]
    const sameDay = last && last.date.toDateString() === message.timestamp.toDateString()

    if (!sameDay) {
      groups.push({ date: message.timestamp, runs: [[message]] })
      continue
    }

    const lastRun = last.runs[last.runs.length - 1]
    const previous = lastRun[lastRun.length - 1]
    const continues =
      message.id !== breakBefore &&
      previous.sender === message.sender &&
      message.timestamp.getTime() - previous.timestamp.getTime() < RUN_GAP_MS

    if (continues) lastRun.push(message)
    else last.runs.push([message])
  }

  return groups
}
