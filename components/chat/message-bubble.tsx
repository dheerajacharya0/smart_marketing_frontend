"use client"

import { useEffect, useState, type ReactNode } from "react"
import { MousePointerClick, AlertTriangle, Sparkles } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Tick, tickStateOf, statusLabelOf } from "@/components/status-pill"
import { MediaBubble } from "@/components/chat/media-bubble"
import { InteractiveBubble } from "@/components/chat/interactive-bubble"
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
import { chatInitials } from "@/components/chat/reply-ring"
import { cn } from "@/lib/utils"

/**
 * One message in the thread.
 *
 * Grouping is the point of the `isFirstOfGroup` / `isLastOfGroup` flags: a run
 * of messages from the same sender inside a few minutes reads as one block —
 * only the first shows an avatar, only the last gets the bubble tail and the
 * timestamp. A thread where every line repeats the same avatar and clock is
 * noisier to read and says nothing extra.
 */

/** Text with its links clickable; anything else (a template, an element) as it is. */
function withLinks(content: ReactNode): ReactNode {
  return typeof content === "string" ? <LinkedText text={content} /> : content
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
}

interface MessageBubbleProps {
  message: ConversationMessage
  /** Fallback initials for the inbound avatar. */
  contactName: string
  accountId: string
  isFirstOfGroup: boolean
  isLastOfGroup: boolean
  /** Resolves template placeholders — the raw row only carries the parameters. */
  renderContent: (message: ConversationMessage) => ReactNode
}

export function MessageBubble({
  message,
  contactName,
  accountId,
  isFirstOfGroup,
  isLastOfGroup,
  renderContent,
}: MessageBubbleProps) {
  const isOut = message.sender === "me"
  const hasFailed = isOut && isTerminalFailure(message.status)
  // In flight: an optimistic bubble, or one Meta has only `accepted` — queued,
  // not delivered. Both are "sending", and neither has earned a tick.
  const isPending = !hasFailed && message.id.startsWith("pending-")

  return (
    <div
      className={cn(
        "flex items-end gap-2",
        isOut ? "justify-end" : "justify-start",
        // Tight inside a group, roomier between groups.
        isFirstOfGroup ? "mt-3" : "mt-0.5",
      )}
    >
      {!isOut &&
        (isLastOfGroup ? (
          <Avatar className="h-7 w-7 shrink-0">
            <AvatarFallback className="bg-whatsapp/10 text-[10px] font-semibold text-foreground-secondary">
              {chatInitials(contactName)}
            </AvatarFallback>
          </Avatar>
        ) : (
          // Keeps the run flush with the avatar above it.
          <span aria-hidden className="h-7 w-7 shrink-0" />
        ))}

      <div
        className={cn(
          "chat-bubble signal-fade",
          isOut ? "chat-bubble-out" : "chat-bubble-in",
          isLastOfGroup && "chat-bubble-tail",
          isPending && "chat-bubble-pending",
          hasFailed && "chat-bubble-failed",
          // Room for the reaction hanging off the bottom edge.
          message.reactions && "mb-5",
        )}
      >
        {message.media ? (
          <MediaBubble
            media={message.media}
            accountId={accountId}
            sentAt={message.timestamp}
            fromCustomer={!isOut}
          />
        ) : message.interactive ? (
          <InteractiveBubble interactive={message.interactive} />
        ) : (
          <>
            {message.sentByAi && (
              <p className="mb-0.5 flex items-center gap-1 text-xs opacity-80">
                <Sparkles className="h-3 w-3" aria-hidden /> Sent by AI auto-reply
              </p>
            )}
            {message.isMenuReply && (
              <p className="mb-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                <MousePointerClick className="h-3 w-3" /> replied to menu
              </p>
            )}
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
              {withLinks(renderContent(message))}
            </p>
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

        {/* Time and delivery state on every bubble. Both are per-message —
            three messages sent together can end up sent, delivered and
            failed — so grouping must not collapse them. */}
        <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
          <span className="tabular-nums">{formatTime(message.timestamp)}</span>
          {isOut && <DeliveryState message={message} />}
        </div>

        {message.reactions && (
          <span
            role="img"
            aria-label={message.reactions
              .map((r) => `${r.sender === "me" ? "You" : contactName} reacted ${r.emoji}`)
              .join(", ")}
            className={cn(
              "absolute -bottom-4 flex h-6 items-center gap-0.5 rounded-full border border-border bg-surface-2 px-1.5 text-sm leading-none shadow-xs",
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
}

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
      <Tick state="queued" />
      Sending…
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

/**
 * Date divider. Sticks to the top of the thread while its day scrolls past, so
 * "when was this" stays answerable without scrolling back up.
 */
export function DaySeparator({ date }: { date: Date }) {
  return (
    <div className="sticky top-0 z-10 flex justify-center py-2">
      <span className="chat-day-chip rounded-full px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">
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

export function groupMessages(messages: ConversationMessage[]): MessageGroup[] {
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
      previous.sender === message.sender &&
      message.timestamp.getTime() - previous.timestamp.getTime() < RUN_GAP_MS

    if (continues) lastRun.push(message)
    else last.runs.push([message])
  }

  return groups
}
