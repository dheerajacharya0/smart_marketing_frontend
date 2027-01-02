"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Bot, Loader2, SendHorizontal, Smile } from "lucide-react"
import { toast } from "react-hot-toast"

import { ChatAvatar } from "@/components/chat/chat-row"
import { EmojiGrid } from "@/components/chat/emoji-picker"
import { DaySeparator } from "@/components/chat/message-bubble"
import { ReplySuggestions } from "@/components/chat/reply-suggestions"
import { DetailHeader } from "@/components/detail-pane"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { isTouchDevice } from "@/hooks/use-looking"
import { SEND_TEXT_MAX } from "@/lib/automation-rules"
import { formatTimeLeft, type WaitingChat } from "@/lib/briefing"
import { readDrafts, saveDraft } from "@/lib/chat-drafts"
import { getErrorMessage } from "@/lib/errors"
import { formatTime } from "@/lib/format-date"
import { firstPlaceholder, toComposerText } from "@/lib/reply-draft"
import { cn } from "@/lib/utils"
import { getUserDataFromCookie, sendWhatsappMessage } from "@/services/api"
import { isUrgent } from "./home-list"

/**
 * One waiting customer, as their chat: the last message and a box to answer in.
 * Only what the list already knows is shown. Reading the chat itself would
 * turn the customer's ticks blue, and nobody has chosen to open it yet.
 */
export function HomeChat({
  chat,
  accountId,
  focus,
  onSkip,
  onReplied,
}: {
  chat: WaitingChat
  accountId: string
  /** Came here by answering the one before, so go on typing. */
  focus: boolean
  onSkip: () => void
  onReplied: () => void
}) {
  const full = `/dashboard/chat/${chat.id}`
  return (
    <div className="flex h-full flex-col">
      <DetailHeader
        back="/dashboard"
        backLabel="Back to Home"
        titleBelow
        picture={<ChatAvatar name={chat.name} className="h-10 w-10" />}
        title={chat.name}
        line={
          <span className={cn(isUrgent(chat) && "font-medium text-warning")}>
            {chat.timeLeft !== null
              ? `${formatTimeLeft(chat.timeLeft)} left to reply`
              : chat.templateOnly
                ? "Past 24 hours"
                : "Waiting for your team"}
          </span>
        }
        actions={
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Button variant="ghost" className="h-11 px-3 sm:h-10" onClick={onSkip}>
              Skip
            </Button>
            <Button asChild variant="outline" className="h-11 rounded-full px-3 sm:h-10 sm:px-4">
              <Link href={full}>
                <span className="sm:hidden">Open</span>
                <span className="max-sm:hidden">Open full chat</span>
              </Link>
            </Button>
          </div>
        }
      />
      <div className="chat-thread-ground min-h-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col justify-end px-5 pb-3 sm:px-10">
          <DaySeparator date={new Date(chat.lastAt)} />
          {chat.message && (
            <div className="chat-bubble chat-bubble-in chat-bubble-tail relative w-fit">
              <p className="wa-text whitespace-pre-wrap break-words">{chat.message}</p>
              <span className="mt-0.5 block text-right text-[11px] leading-4 text-foreground-secondary">{formatTime(new Date(chat.lastAt).toISOString())}</span>
            </div>
          )}
          {chat.handedOver && (
            <p className="chat-day-chip mt-2 flex max-w-full items-start gap-1.5 self-center rounded-lg px-3 py-1.5 text-[13px] leading-5 text-foreground-secondary shadow-xs">
              <Bot className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 break-words">
                {chat.wants ? `AI passed this to your team: ${chat.wants}` : "The AI passed this chat to your team."}
              </span>
            </p>
          )}
        </div>
      </div>
      {chat.templateOnly ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-subtle bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <p className="min-w-0 flex-1 basis-56 text-sm text-foreground-secondary">
            WhatsApp only allows an approved template after 24 hours.
          </p>
          <Button asChild className="h-11">
            <Link href={full}>Send a template</Link>
          </Button>
        </div>
      ) : (
        <ReplyBox chat={chat} accountId={accountId} focus={focus} onReplied={onReplied} />
      )}
    </div>
  )
}

function ReplyBox({
  chat,
  accountId,
  focus,
  onReplied,
}: {
  chat: WaitingChat
  accountId: string
  focus: boolean
  onReplied: () => void
}) {
  const userId = getUserDataFromCookie()?.id
  // The inbox's own draft: started here, it goes on there, and the other way round.
  const [text, setText] = useState(() => readDrafts(userId)[chat.id] ?? "")
  const [sending, setSending] = useState(false)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (focus && !isTouchDevice()) box.current?.focus({ preventScroll: true })
  }, [focus])

  // As tall as its words.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [text])

  const type = (value: string) => {
    setText(value)
    saveDraft(userId, chat.id, value)
  }

  const send = async () => {
    const message = text.trim()
    if (!message || sending) return
    if (message.length > SEND_TEXT_MAX) {
      toast.error(`WhatsApp takes up to ${SEND_TEXT_MAX.toLocaleString()} characters. Shorten it or send it in parts.`)
      return
    }
    setSending(true)
    try {
      await sendWhatsappMessage({ accountId, phoneNumberId: chat.phoneNumberId, to: chat.contactWaId, message })
      saveDraft(userId, chat.id, "")
      toast.success(`Sent to ${chat.name}`)
      onReplied()
    } catch (err) {
      // What they wrote stays in the box.
      toast.error(getErrorMessage(err, "Couldn't send your reply."))
      setSending(false)
    }
  }

  return (
    <div className="chat-thread-ground space-y-1.5 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-3">
      {/* Hidden, not removed: drafts already fetched used up a suggestion. */}
      <div className={text ? "hidden" : undefined}>
        <ReplySuggestions
          accountId={accountId}
          conversationId={chat.id}
          onPick={(picked) => {
            const draft = toComposerText(picked)
            type(draft)
            // Select the first [placeholder] so typing replaces it.
            requestAnimationFrame(() => {
              box.current?.focus()
              const slot = firstPlaceholder(draft)
              if (slot) box.current?.setSelectionRange(slot.start, slot.end)
            })
          }}
        />
      </div>
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 items-end rounded-3xl bg-card px-1 shadow-xs">
          <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Insert emoji" className="h-11 w-11 shrink-0 rounded-full">
                <Smile className="h-5 w-5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" side="top" collisionPadding={8} className="w-[22rem] max-w-[calc(100vw-1rem)] p-0">
              <EmojiGrid
                onPick={(emoji: string) => {
                  const start = box.current?.selectionStart ?? text.length
                  type(text.slice(0, start) + emoji + text.slice(box.current?.selectionEnd ?? start))
                  requestAnimationFrame(() => box.current?.setSelectionRange(start + emoji.length, start + emoji.length))
                }}
              />
            </PopoverContent>
          </Popover>
          <textarea
            ref={box}
            rows={1}
            value={text}
            readOnly={sending}
            placeholder="Message"
            aria-label={`Reply to ${chat.name}`}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              // As in the inbox: a phone's Enter starts a new line, and Enter
              // while composing a word (Hindi, Japanese) picks the word.
              const composing = e.nativeEvent.isComposing || e.keyCode === 229
              if (e.key !== "Enter" || e.shiftKey || composing || isTouchDevice()) return
              e.preventDefault()
              void send()
            }}
            className="wa-text max-h-36 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-[0.7rem] text-[16px] text-foreground outline-none placeholder:text-muted-foreground md:text-[15px]"
          />
        </div>
        <Button
          size="icon"
          aria-label="Send reply"
          disabled={!text.trim() || sending}
          onClick={() => void send()}
          className="h-11 w-11 shrink-0 rounded-full !bg-primary !bg-none"
        >
          {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-5 w-5" />}
        </Button>
      </div>
    </div>
  )
}
