"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { Camera, Mic, SendHorizontal, X } from "lucide-react"
import { toast } from "react-hot-toast"

import { CameraDialog } from "@/components/chat/camera-dialog"
import { ComposerMenu } from "@/components/chat/composer-menu"
import { EmojiPicker } from "@/components/chat/emoji-picker"
import { Quote } from "@/components/chat/quote"
import { RecordingBar } from "@/components/chat/recording-bar"
import { ReplySuggestions } from "@/components/chat/reply-suggestions"
import { StickerTray } from "@/components/chat/sticker-tray"
import { Button } from "@/components/ui/button"
import { isTouchDevice } from "@/hooks/use-looking"
import { useVoiceRecorder } from "@/hooks/use-voice-recorder"
import { readDrafts, saveDraft } from "@/lib/chat-drafts"
import { getErrorMessage } from "@/lib/errors"
import { swallow } from "@/lib/observability"
import { firstPlaceholder, toComposerText } from "@/lib/reply-draft"
import { cn } from "@/lib/utils"
import { toVoiceFile } from "@/lib/voice-note"
import { getUserDataFromCookie, sendTyping } from "@/services/api"

/** Meta clears "typing…" after 25 seconds; say it again before that. */
const TYPING_EVERY_MS = 20_000
const SAVE_DRAFT_AFTER_MS = 400
/** WhatsApp's limit for one text message. */
const MAX_LENGTH = 4096
/** Let go sooner and it was a tap: it goes on recording with no finger on it. */
const HOLD_MS = 500
/** How far to slide the held microphone: left to drop it, up to let go of it. */
const CANCEL_PX = 90
const LOCK_PX = 70

/**
 * The bottom bar: emoji and stickers, a text box that grows, attach, camera,
 * and a microphone that turns into send as you type. What's typed is kept as
 * this chat's draft until it is sent.
 *
 * The parent keys this by conversation.
 */
export function Composer({
  accountId,
  phoneNumberId,
  conversationId,
  canSuggest,
  replyingTo,
  onCancelReply,
  lastSentId,
  onSend,
  onFiles,
  onVoice,
  onSticker,
  ...menu
}: {
  accountId: string
  phoneNumberId: string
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
  /** Files picked or pasted into the box, or a photo just taken. */
  onFiles: (files: File[]) => void
  /** `voice` is false where the browser can't make a true voice message. */
  onVoice: (file: File, voice: boolean) => void
  onSticker: React.ComponentProps<typeof StickerTray>["onSend"]
} & Omit<React.ComponentProps<typeof ComposerMenu>, "onCamera" | "onFiles">) {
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

  const recorder = useVoiceRecorder()
  const recording = recorder.state !== "idle"
  /** The finger or button holding the microphone, from where and since when. */
  const [held, setHeld] = useState<{ x: number; y: number; at: number } | null>(null)
  /** The click that ends the press which started a recording must not send it. */
  const pressed = useRef(false)

  const record = () => {
    navigator.vibrate?.(10)
    recorder.start().catch((err) => {
      setHeld(null)
      toast.error(getErrorMessage(err) || "Couldn't start recording")
    })
  }
  const sendRecording = async () => {
    setHeld(null)
    try {
      const recorded = await recorder.finish()
      if (!recorded) return
      const { file, voice } = await toVoiceFile(recorded)
      onVoice(file, voice)
    } catch (err) {
      swallow("components/chat/composer.tsx")(err)
      toast.error("Couldn't save that recording. Please record it again.")
    }
  }
  /** What the round button does now. */
  const action = recording ? "voice" : text.trim() ? "text" : "record"

  const phone = isTouchDevice()
  const cameraInput = useRef<HTMLInputElement>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const openCamera = () => (phone ? cameraInput.current?.click() : setCameraOpen(true))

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
        {recording && <RecordingBar recorder={recorder} held={!!held} />}
        {/* Hidden, not removed: the box keeps its place in the text. */}
        <div className={cn("flex min-w-0 flex-1 items-end rounded-3xl bg-card px-1 shadow-xs", recording && "hidden")}>
          <EmojiPicker
            onSelect={insertEmoji}
            // On a phone it would throw the keyboard up.
            onClosed={phone ? undefined : () => box.current?.focus()}
            stickersOnly={phone}
            stickers={(close) => (
              <StickerTray
                accountId={accountId}
                phoneNumberId={phoneNumberId}
                onSend={async (sticker) => {
                  await onSticker(sticker)
                  close()
                }}
              />
            )}
          />
          <textarea
            ref={box}
            rows={1}
            value={text}
            placeholder="Message"
            aria-label="Message"
            onChange={(e) => type(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files]
              // Text copied from a document comes with a picture of itself.
              if (!files.length || e.clipboardData.types.includes("text/plain")) return
              e.preventDefault()
              onFiles(files)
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
          <ComposerMenu {...menu} onFiles={onFiles} onCamera={openCamera} />
          {phone && !text && (
            <Button type="button" variant="ghost" size="icon" aria-label="Camera" onClick={openCamera} className="h-11 w-11 shrink-0 rounded-full">
              <Camera className="h-5 w-5" />
            </Button>
          )}
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            aria-label="Photo from the camera"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) onFiles([file])
            }}
          />
        </div>
        <Button
          type="button"
          size="icon"
          aria-label={held || action === "record" ? "Record a voice message" : action === "voice" ? "Send voice message" : "Send message"}
          // Keeps the box focused, so a phone's keyboard stays open.
          onMouseDown={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            pressed.current = action === "record" && e.button === 0
            if (!pressed.current) return
            e.currentTarget.setPointerCapture?.(e.pointerId)
            setHeld({ x: e.clientX, y: e.clientY, at: Date.now() })
            record()
          }}
          onPointerMove={(e) => {
            if (!held) return
            if (held.x - e.clientX > CANCEL_PX) {
              setHeld(null)
              recorder.cancel()
            } else if (held.y - e.clientY > LOCK_PX) setHeld(null)
          }}
          onPointerUp={() => {
            if (!held) return
            // Still waiting for the microphone, or only a tap: hands off, it goes on.
            if (recorder.state === "starting" || Date.now() - held.at < HOLD_MS) setHeld(null)
            else void sendRecording()
          }}
          onPointerCancel={() => setHeld(null)}
          onClick={(e) => {
            const mine = pressed.current
            pressed.current = false
            // Zero is the keyboard, which has no press before it.
            if (mine && e.detail !== 0) return
            if (action === "text") send()
            else if (action === "voice") void sendRecording()
            else record()
          }}
          className={cn("h-11 w-11 shrink-0 touch-none select-none rounded-full !bg-primary !bg-none transition-transform", held && "motion-safe:scale-125")}
        >
          {held || action === "record" ? <Mic className="h-5 w-5" /> : <SendHorizontal className="h-5 w-5" />}
        </Button>
      </div>
      {cameraOpen && <CameraDialog onPhoto={(photo) => onFiles([photo])} onClose={() => setCameraOpen(false)} />}
    </div>
  )
}
