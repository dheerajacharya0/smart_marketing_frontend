"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, Bot, Loader2, Send } from "lucide-react"
import { toast } from "react-hot-toast"

import { chatInitials } from "@/components/chat/reply-ring"
import { ReplySuggestions } from "@/components/chat/reply-suggestions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { REPLY_WINDOW_MS, URGENT_MS, formatTimeLeft, type WaitingChat } from "@/lib/briefing"
import { strand } from "@/lib/campaign-stage"
import { getErrorMessage } from "@/lib/errors"
import { toComposerText } from "@/lib/reply-draft"
import { cn } from "@/lib/utils"
import { sendWhatsappMessage } from "@/services/api"

const ROWS = 4

/**
 * Everyone waiting, each as a thread as long as their reply time, and the one
 * you are on underneath: reply or skip, and the next one takes its place.
 */
export function WaitingDesk({
  chats,
  accountId,
  onSkip,
  onReplied,
}: {
  /** Most pressing first, cleared ones already left out. */
  chats: WaitingChat[]
  /** Without it a reply opens the chat instead. */
  accountId: string | null
  onSkip: (chat: WaitingChat) => void
  onReplied: (chat: WaitingChat) => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const current = chats.find((c) => c.id === picked) ?? chats[0]
  if (!current) return null

  // The one you are on is always among the rows, even when picked from further down.
  const rows = chats.slice(0, ROWS)
  const more = chats.length - rows.length

  return (
    <div className="mt-5">
      {chats.length > 1 && (
        <ul className="-mx-2" aria-label="Waiting for a reply, least time first">
          {rows.map((chat, i) => (
            <li key={chat.id}>
              <ThreadRow chat={chat} index={i} active={chat.id === current.id} onPick={() => setPicked(chat.id)} />
            </li>
          ))}
        </ul>
      )}
      <Focus
        key={current.id}
        chat={current}
        accountId={accountId}
        onSkip={() => onSkip(current)}
        onReplied={() => onReplied(current)}
      />
      {more > 0 && (
        <Button asChild variant="link" className="mt-1 h-11 px-0 text-stage-paper hover:text-stage-paper">
          <Link href="/dashboard/chat">
            {more} more in the inbox <ArrowRight />
          </Link>
        </Button>
      )}
    </div>
  )
}

function timeText(chat: WaitingChat): string {
  if (chat.timeLeft != null) return formatTimeLeft(chat.timeLeft)
  return chat.templateOnly ? "Too late" : "From AI"
}

function ThreadRow({ chat, index, active, onPick }: { chat: WaitingChat; index: number; active: boolean; onPick: () => void }) {
  const share = chat.timeLeft == null ? 0 : Math.min(1, chat.timeLeft / REPLY_WINDOW_MS)
  const urgent = chat.timeLeft != null && chat.timeLeft < URGENT_MS
  // A short thread lies flatter, or its strands would bunch into a blot.
  const swing = 4.5 * share
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      style={{ "--signal-index": index } as React.CSSProperties}
      className={cn(
        "signal-rise focus-ring flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm",
        active ? "bg-stage-paper/15" : "hover:bg-stage-paper/10",
      )}
    >
      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-stage-paper text-xs font-semibold text-stage-ink">
        {chatInitials(chat.name)}
      </span>
      <span className="w-24 shrink-0 truncate font-medium sm:w-32">{chat.name}</span>
      {/* The number beside it says the same thing in words. */}
      <span aria-hidden className="relative h-6 min-w-0 flex-1">
        {share > 0 && (
          <svg
            viewBox="0 0 100 24"
            preserveAspectRatio="none"
            fill="none"
            className="stream-fibre absolute inset-y-0 left-0 h-full overflow-visible"
            style={{ width: `${share * 100}%` }}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <path
                key={i}
                {...strand(i, 5)}
                d={`M0,${8 + i * 2} C35,${12 + (i - 2) * swing} 65,${12 - (i - 2) * swing} 100,12`}
                vectorEffect="non-scaling-stroke"
                style={{ stroke: urgent ? "var(--stream-3)" : `var(--stream-${(i % 2) + 1})` }}
              />
            ))}
          </svg>
        )}
        {/* Where their time ends. */}
        {share > 0 && (
          <span
            className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-stage-paper shadow-sm"
            style={{ left: `${share * 100}%` }}
          />
        )}
      </span>
      <span className={cn("w-16 shrink-0 text-right tabular-nums", urgent ? "font-semibold" : "stage-muted")}>
        {timeText(chat)}
        {chat.timeLeft != null && <span className="sr-only"> left to reply</span>}
      </span>
    </button>
  )
}

function Focus({
  chat,
  accountId,
  onSkip,
  onReplied,
}: {
  chat: WaitingChat
  accountId: string | null
  onSkip: () => void
  onReplied: () => void
}) {
  const [writing, setWriting] = useState(false)
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (writing) input.current?.focus()
  }, [writing])

  const send = async () => {
    const message = text.trim()
    if (!accountId || !message || sending) return
    setSending(true)
    try {
      await sendWhatsappMessage({ accountId, phoneNumberId: chat.phoneNumberId, to: chat.contactWaId, message })
      toast.success(`Sent to ${chat.name}`)
      onReplied()
    } catch (err) {
      // What they wrote stays in the box.
      toast.error(getErrorMessage(err, "Couldn't send your reply."))
      setSending(false)
    }
  }

  return (
    <div className="signal-rise mt-4">
      <div className="chat-bubble chat-bubble-in max-w-xl text-sm">
        <Link href={`/dashboard/chat/${chat.id}`} className="font-semibold text-foreground hover:underline hover:underline-offset-4">
          {chat.name}
        </Link>
        {chat.message && <p className="line-clamp-3 break-words text-foreground">{chat.message}</p>}
        {chat.wants ? (
          <p className="mt-1.5 flex items-start gap-2 rounded-sm bg-primary-soft px-2.5 py-2 text-foreground">
            <Bot className="mt-0.5 h-4 w-4 shrink-0 text-primary-emphasis" aria-hidden />
            <span className="line-clamp-3">
              <span className="font-semibold text-primary-emphasis">AI noted:</span> {chat.wants}
            </span>
          </p>
        ) : (
          !chat.message && (
            <p className="text-foreground-secondary">
              {chat.handedOver ? "The AI passed this chat to your team." : "Sent a message."}
            </p>
          )
        )}
      </div>

      {writing && accountId ? (
        <div className="mt-3 max-w-xl space-y-2 rounded-lg bg-card p-2 text-foreground shadow-md">
          <div className={text ? "hidden" : "px-1 pt-1"}>
            <ReplySuggestions
              accountId={accountId}
              conversationId={chat.id}
              onPick={(draft) => {
                setText(toComposerText(draft))
                input.current?.focus()
              }}
            />
          </div>
          <div className="flex items-center gap-2">
            <Input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  void send()
                }
                if (e.key === "Escape" && !text) setWriting(false)
              }}
              aria-label={`Reply to ${chat.name}`}
              placeholder="Write your reply"
              className="h-11 flex-1 rounded-full px-4"
            />
            <Button
              size="icon"
              aria-label="Send reply"
              className="h-11 w-11 shrink-0 rounded-full"
              disabled={!text.trim() || sending}
              onClick={() => void send()}
            >
              {sending ? <Loader2 className="animate-spin" /> : <Send />}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {chat.templateOnly || !accountId ? (
          <Button asChild variant="stage" className="h-11">
            <Link href={`/dashboard/chat/${chat.id}`}>{chat.templateOnly ? "Send a template" : "Open chat"}</Link>
          </Button>
        ) : (
          !writing && (
            <Button variant="stage" className="h-11 px-6" onClick={() => setWriting(true)}>
              Reply
            </Button>
          )
        )}
        <Button variant="stage-outline" className="h-11 px-5" onClick={onSkip} disabled={sending}>
          Skip
        </Button>
        {chat.templateOnly ? null : (
          <Button asChild variant="link" className="h-11 text-stage-paper hover:text-stage-paper">
            <Link href={`/dashboard/chat/${chat.id}`}>Open chat</Link>
          </Button>
        )}
      </div>
    </div>
  )
}
