"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { SendHorizontal, X } from "lucide-react"
import { toast } from "react-hot-toast"

import { ComposerMenu } from "@/components/chat/composer-menu"
import { EmojiPicker } from "@/components/chat/emoji-picker"
import { Quote } from "@/components/chat/quote"
import { ReplySuggestions } from "@/components/chat/reply-suggestions"
import { Button } from "@/components/ui/button"
import { isTouchDevice } from "@/hooks/use-looking"
import { readDrafts, saveDraft } from "@/lib/chat-drafts"
import { swallow } from "@/lib/observability"
import { firstPlaceholder, toComposerText } from "@/lib/reply-draft"
import { getUserDataFromCookie, sendTyping } from "@/services/api"

/** Meta clears "typing…" after 25 seconds; say it again before that. */
const TYPING_EVERY_MS = 20_000
const SAVE_DRAFT_AFTER_MS = 400
/** WhatsApp's limit for one text message. */
const MAX_LENGTH = 4096

/**
 * The bottom bar: emoji, a text box that grows, attach, send. What's typed is
 * kept as this chat's draft until it is sent.
 *
 * The parent keys this by conversation.
 */
export function Composer({
  accountId,
  conversationId,
  canSuggest,
  replyingTo,
  onCancelReply,
  lastSentId,
  onSend,
  onFile,
  ...menu
}: {
  accountId: string
  conversationId: string
  /** The customer has written, so the AI has something to answer. */
  canSuggest: boolean
  /** The message being answered, shown above the box. */
  replyingTo?: { id: string; name: string; text: string } | null
  onCancelReply?: () => void
  /** The newest message from our side, whoever or whatever sent it. */
  lastSentId?: string
  /** False when it could not be taken: the text stays in the box. */
  onSend: (text: string) => boolean
  /** A picture or file pasted into the box. */
  onFile: (file: File) => void
} & React.ComponentProps<typeof ComposerMenu>) {
  const [userId] = useState<string | undefined>(() => getUserDataFromCookie()?.id)
  const [text, setText] = useState(() => readDrafts(userId)[conversationId] ?? "")
  const box = useRef<HTMLTextAreaElement>(null)
  const typingSaidAt = useRef(0)

  // As tall as its text; the CSS stops it at a few lines, then it scrolls.
  const fit = useCallback(() => {
    const el = box.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [])
  useLayoutEffect(fit, [fit, text])

  // Turning the phone or opening the customer panel wraps the text differently.
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === "undefined") return
    let width = el.clientWidth
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fit()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [fit])

  // Ready to type, except on a phone, where it would throw the keyboard up.
  useEffect(() => {
    const el = box.current
    if (!el || isTouchDevice()) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  // Picked something to answer: go on typing.
  const replyingId = replyingTo?.id
  useEffect(() => {
    if (replyingId) box.current?.focus({ preventScroll: true })
  }, [replyingId])

  // Any message of ours, the AI's too, ends "typing…" on their phone: the next
  // key says it again.
  useEffect(() => {
    typingSaidAt.current = 0
  }, [lastSentId])

  const latest = useRef(text)
  latest.current = text
  // Only what changed here since the last save. Leaving must not write an old
  // text over a newer one from another tab, or bring it back after signing out.
  const saved = useRef(text)
  const keepDraft = useCallback(() => {
    if (latest.current === saved.current) return
    saved.current = latest.current
    saveDraft(userId, conversationId, latest.current)
  }, [userId, conversationId])
  useEffect(() => {
    const id = setTimeout(keepDraft, SAVE_DRAFT_AFTER_MS)
    return () => clearTimeout(id)
  }, [text, keepDraft])
  useEffect(() => {
    window.addEventListener("pagehide", keepDraft)
    return () => {
      window.removeEventListener("pagehide", keepDraft)
      keepDraft()
    }
  }, [keepDraft])

  const type = (value: string) => {
    setText(value)
    if (!value.trim() || Date.now() - typingSaidAt.current < TYPING_EVERY_MS) return
    typingSaidAt.current = Date.now()
    sendTyping(conversationId, accountId).catch(swallow("components/chat/composer.tsx"))
  }

  const send = () => {
    if (!text.trim()) return
    if (text.length > MAX_LENGTH) {
      toast.error(`WhatsApp takes up to ${MAX_LENGTH.toLocaleString()} characters. Remove ${(text.length - MAX_LENGTH).toLocaleString()} or send it in parts.`)
      return
    }
    if (!onSend(text)) return
    setText("")
    latest.current = ""
    keepDraft()
    typingSaidAt.current = 0
  }

  /** At the caret: someone who clicked back into a sentence means it to go there. */
  const insertEmoji = (emoji: string) => {
    const el = box.current
    const start = el?.selectionStart ?? text.length
    type(text.slice(0, start) + emoji + text.slice(el?.selectionEnd ?? start))
    // The value lands on the next render, so move the caret after it.
    requestAnimationFrame(() => el?.setSelectionRange(start + emoji.length, start + emoji.length))
  }

  return (
    <div className="chat-thread-ground space-y-1.5 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 sm:px-3">
      {/* Out of the way once you start writing your own. Hidden, not
          removed: drafts already fetched used up a suggestion. */}
      {canSuggest && (
        <div className={text ? "hidden" : undefined}>
          <ReplySuggestions
            accountId={accountId}
            conversationId={conversationId}
            onPick={(picked) => {
              const draft = toComposerText(picked)
              setText(draft)
              // Select the first [placeholder] so typing replaces it.
              requestAnimationFrame(() => {
                box.current?.focus()
                const slot = firstPlaceholder(draft)
                if (slot) box.current?.setSelectionRange(slot.start, slot.end)
              })
            }}
          />
        </div>
      )}
      {replyingTo && (
        <div className="flex items-center gap-1 rounded-xl bg-card p-1.5 shadow-xs" role="group" aria-label={`Replying to ${replyingTo.name}`}>
          <Quote name={replyingTo.name} text={replyingTo.text} lines={1} className="flex-1" />
          <Button type="button" variant="ghost" size="icon" aria-label="Cancel reply" onClick={onCancelReply} className="h-11 w-11 shrink-0 rounded-full">
            <X className="h-5 w-5" />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 items-end rounded-3xl bg-card px-1 shadow-xs">
          {/* A phone's keyboard has its own emoji key. */}
          <span className="hidden sm:block">
            <EmojiPicker onSelect={insertEmoji} onClosed={() => box.current?.focus()} />
          </span>
          <textarea
            ref={box}
            rows={1}
            value={text}
            placeholder="Message"
            aria-label="Message"
            onChange={(e) => type(e.target.value)}
            onPaste={(e) => {
              const file = e.clipboardData.files[0]
              // Text copied from a document comes with a picture of itself.
              if (!file || e.clipboardData.types.includes("text/plain")) return
              e.preventDefault()
              onFile(file)
            }}
            onKeyDown={(e) => {
              // On a phone Enter starts a new line, as in WhatsApp. While a
              // word is being composed (Hindi, Japanese) it picks the word;
              // Safari only says so with key code 229.
              const composing = e.nativeEvent.isComposing || e.keyCode === 229
              if (e.key === "Escape" && !composing && replyingTo) onCancelReply?.()
              if (e.key !== "Enter" || e.shiftKey || composing || isTouchDevice()) return
              e.preventDefault()
              send()
            }}
            className="wa-text max-h-36 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-[0.7rem] text-[16px] text-foreground outline-none placeholder:text-muted-foreground md:text-[15px]"
          />
          <ComposerMenu {...menu} />
        </div>
        <Button
          type="button"
          size="icon"
          aria-label="Send message"
          disabled={!text.trim()}
          // Keeps the box focused, so a phone's keyboard stays open.
          onMouseDown={(e) => e.preventDefault()}
          onClick={send}
          className="h-11 w-11 shrink-0 rounded-full !bg-primary !bg-none"
        >
          <SendHorizontal className="h-5 w-5" />
        </Button>
      </div>
    </div>
  )
}
