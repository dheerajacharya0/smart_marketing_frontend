"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { FileText, Loader2, Send, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getErrorMessage, getErrorStatus } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { testAiAutoReply, type AiTestMessage, type AiTestReply, type WeeklyHours } from "@/services/api"
import { LinkedText } from "@/components/linked-text"

/** The same length a real chat line is cut to on the server. */
const MAX_TEST_TEXT = 600
/** Messages sent as context, as in a real chat. */
const CONTEXT_MESSAGES = 20

interface ChatEntry extends AiTestMessage {
  /** Set on the AI's answer when it handed the chat to the team. */
  handoff?: boolean
  /** For a handoff: what the team would see the customer wants. */
  summary?: string | null
  /** What the AI's own answer had that the business info doesn't. */
  heldBack?: string
  /** Website photos the AI would send after its reply. */
  photos?: { url: string; alt: string }[]
  /** PDFs the AI would send after the photos. */
  files?: { name: string }[]
  /** What became of reading the booking page for this answer. */
  live?: AiTestReply["liveAvailability"]
  /** The "checking availability now" line before an answer. */
  checking?: boolean
}

interface Props {
  accountId: string
  phoneNumberId: string
  /** The form's current values, saved or not. */
  businessInfo: string
  timeZone: string
  /** Left out while the hours in the form aren't valid: the saved ones are used. */
  hours?: WeeklyHours
  handoffMessage: string
  /** The form's wait during business hours; left out for an older backend. */
  duringHoursWaitMinutes?: number | null
  /** The form's booking link; left out for an older backend. */
  bookingUrl?: string
  /** The form's live availability switch; left out for an older backend. */
  bookingLookup?: boolean
  /** Why the test can't run yet, shown instead of sending. */
  blocked?: string | null
  /** Whether the AI is switched on (saved): off, customers get none of this. */
  aiOn?: boolean
}

/**
 * A chat with the AI auto-reply as a customer would have it, before turning
 * it on. Uses what's in the form, saved or not, and the saved websites and
 * PDFs. Nothing is sent on WhatsApp and the chat isn't kept.
 */
export function AiTestChat({
  accountId,
  phoneNumberId,
  businessInfo,
  timeZone,
  hours,
  handoffMessage,
  duringHoursWaitMinutes,
  bookingUrl,
  bookingLookup,
  blocked,
  aiOn = true,
}: Props) {
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [text, setText] = useState("")
  const [asking, setAsking] = useState(false)
  const [answersNow, setAnswersNow] = useState<boolean | null>(null)
  const [waitNow, setWaitNow] = useState<number | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  // Set synchronously, so a second Enter before the re-render can't send twice.
  const busy = useRef(false)
  const wasAsking = useRef(false)

  // Keep the newest message in view by scrolling the chat's own box only:
  // scrollIntoView would also scroll the page, and on load jumped it down
  // to this chat from the top of the Automation page.
  useEffect(() => {
    const box = log.current
    if (box && (chat.length || asking)) box.scrollTop = box.scrollHeight
  }, [chat, asking])

  // The box is disabled while the AI answers, which drops the focus: give it
  // back when the answer (or an error) comes, so the next message, or the one
  // put back after a failure, can be typed straight away.
  useEffect(() => {
    if (wasAsking.current && !asking) input.current?.focus()
    wasAsking.current = asking
  }, [asking])

  const send = async (e: FormEvent) => {
    e.preventDefault()
    const message = text.trim()
    if (!message || busy.current || blocked) return
    busy.current = true
    const next: ChatEntry[] = [...chat, { from: "customer", text: message }]
    setChat(next)
    setText("")
    setAsking(true)
    try {
      const answer = await testAiAutoReply(phoneNumberId, accountId, {
        // Photos and files sent go in as a real chat has them, so the AI knows which it sent.
        messages: next
          .flatMap(({ from, text, photos, files }) => [
            { from, text },
            ...(photos ?? []).map((photo) => ({ from: "business" as const, text: `[Sent a photo: ${photo.alt}]` })),
            ...(files ?? []).map((file) => ({ from: "business" as const, text: `[Sent a file: ${file.name}]` })),
          ])
          .slice(-CONTEXT_MESSAGES),
        businessInfo,
        timeZone,
        ...(hours ? { hours } : {}),
        handoffMessage,
        ...(duringHoursWaitMinutes !== undefined ? { duringHoursWaitMinutes } : {}),
        ...(bookingUrl !== undefined ? { bookingUrl } : {}),
        ...(bookingLookup !== undefined ? { bookingLookup } : {}),
      })
      setChat([
        ...next,
        // Sent first while the AI read the booking page.
        ...(answer.checking ? [{ from: "business" as const, text: answer.checking, checking: true }] : []),
        {
          from: "business",
          text: answer.text,
          handoff: answer.action === "handoff",
          summary: answer.action === "handoff" ? answer.summary?.trim() || null : null,
          heldBack: answer.heldBack?.value,
          photos: answer.photos,
          files: answer.files,
          live: answer.liveAvailability,
        },
      ])
      setAnswersNow(answer.aiAnswersNow)
      setWaitNow(answer.waitMinutes ?? null)
    } catch (err) {
      // Put the message back to send again.
      setChat(chat)
      setText(message)
      // The per-minute limit answers with the rate limiter's own text
      // ("ThrottlerException: Too Many Requests"); the daily cap has its own.
      const tooFast = getErrorStatus(err) === 429 && /throttler/i.test(getErrorMessage(err))
      toastActionError(
        tooFast ? new Error("That's a lot of test messages at once. Wait a minute and send it again.") : err,
        "Couldn't get an answer from the AI",
      )
    } finally {
      busy.current = false
      setAsking(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={`ai-test-${phoneNumberId}`}>Try it as a customer</Label>
        {chat.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            disabled={asking}
            onClick={() => {
              setChat([])
              setAnswersNow(null)
              setWaitNow(null)
            }}
          >
            Clear chat
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        See what the AI would answer, before you turn it on. It uses what&apos;s in this form, saved or not, and your
        websites and PDFs. Nothing is sent on WhatsApp.
      </p>

      <div className="rounded-md border">
        <div ref={log} className="max-h-80 space-y-2 overflow-y-auto p-3" aria-live="polite">
          {chat.length === 0 && !asking && (
            <p className="text-sm text-muted-foreground">
              For example: &ldquo;Do you deliver to Pune?&rdquo; or &ldquo;Koi reply kab karega?&rdquo;
            </p>
          )}
          {chat.map((entry, i) =>
            entry.from === "customer" ? (
              <div key={i} className="flex justify-start">
                <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-sm">
                  <LinkedText text={entry.text} />
                </p>
              </div>
            ) : (
              <div key={i} className="flex flex-col items-end gap-1">
                <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-primary/10 px-3 py-2 text-sm">
                  <LinkedText text={entry.text} />
                </p>
                {entry.photos && entry.photos.length > 0 && (
                  <ul className="flex max-w-[85%] flex-wrap justify-end gap-2" aria-label="Photos the AI sends">
                    {entry.photos.map((photo) => (
                      <li key={photo.url} className="w-28">
                        <figure>
                          <a href={photo.url} target="_blank" rel="noopener noreferrer nofollow">
                            {/* A photo from the business's own website, any host: not next/image. */}
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photo.url}
                              alt={photo.alt}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="h-28 w-28 rounded-md border object-cover"
                            />
                          </a>
                          {/* The caption the customer sees with it on WhatsApp; the
                              image's alt already reads it out, so said once. */}
                          <figcaption aria-hidden="true" className="mt-1 line-clamp-2 text-xs text-muted-foreground">{photo.alt}</figcaption>
                        </figure>
                      </li>
                    ))}
                  </ul>
                )}
                {entry.files && entry.files.length > 0 && (
                  <ul className="flex max-w-[85%] flex-col items-end gap-1" aria-label="Files the AI sends">
                    {entry.files.map((file, i) => (
                      <li
                        key={`${i}-${file.name}`}
                        className="flex max-w-full items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate" title={file.name}>
                          {file.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {entry.live && liveNote(entry.live) && (
                  <span className="max-w-[85%] text-right text-xs text-muted-foreground">{liveNote(entry.live)}</span>
                )}
                {entry.heldBack && (
                  <span className="max-w-[85%] text-right text-xs text-muted-foreground">
                    The AI&apos;s answer had &ldquo;{entry.heldBack}&rdquo;, which isn&apos;t in your business info,
                    websites or PDFs, so it handed over instead. If it&apos;s right, add it there.
                  </span>
                )}
                {entry.handoff && entry.summary && (
                  <span className="max-w-[85%] text-right text-xs text-muted-foreground">
                    Your team would see: &ldquo;{entry.summary}&rdquo;
                  </span>
                )}
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {entry.handoff ? (
                    <>
                      <UserRound className="h-3 w-3" aria-hidden />
                      Handed to your team. In a real chat it's marked Needs a person and the AI stays out of it for 24
                      hours, or until someone taps Resume AI.
                    </>
                  ) : (
                    sentWith(entry)
                  )}
                </span>
              </div>
            ),
          )}
          {asking && (
            <p className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              The AI is answering…
            </p>
          )}
        </div>
        <form onSubmit={(e) => void send(e)} className="flex gap-2 border-t p-2">
          <Input
            ref={input}
            id={`ai-test-${phoneNumberId}`}
            value={text}
            maxLength={MAX_TEST_TEXT}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write as a customer…"
            disabled={asking || Boolean(blocked)}
            className="min-w-0"
          />
          <Button type="submit" disabled={!text.trim() || asking || Boolean(blocked)} aria-label="Send test message">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>

      {blocked ? (
        <p className="text-xs text-muted-foreground">{blocked}</p>
      ) : answersNow !== null && !aiOn ? (
        <p className="text-xs text-muted-foreground">
          AI auto-reply is off, so customers don&apos;t get these answers until you switch it on and save.
        </p>
      ) : answersNow === false ? (
        <p className="text-xs text-muted-foreground">
          It&apos;s within your business hours now, so a real customer writing now gets your team, not the AI.
        </p>
      ) : (
        answersNow === true &&
        waitNow !== null &&
        waitNow > 0 && (
          <p className="text-xs text-muted-foreground">
            It&apos;s within your business hours now, so a real customer writing now gets this only if your team
            doesn&apos;t reply within {waitNow} minutes.
          </p>
        )
      )}
    </div>
  )
}

/** What a reply is sent with: "AI reply, then 2 photos from your website and 1 file". */
function sentWith(entry: ChatEntry): string {
  if (entry.checking) return "AI reply, sent while it reads your booking page"
  const photos = entry.photos?.length ?? 0
  const files = entry.files?.length ?? 0
  const parts = [
    ...(photos ? [`${photos} ${photos === 1 ? "photo" : "photos"} from your website`] : []),
    ...(files ? [`${files} ${files === 1 ? "file" : "files"}`] : []),
  ]
  return parts.length ? `AI reply, then ${parts.join(" and ")}` : "AI reply"
}

/**
 * What became of the live availability lookup for an answer, when it was
 * asked for; nothing when it was off or the customer gave no date.
 */
export function liveNote(live: NonNullable<AiTestReply["liveAvailability"]>): string | null {
  switch (live) {
    case "found":
      return "Checked live on your booking page for these dates."
    case "off":
    case "no-dates":
      return null
    case "link-without-dates":
      return "The customer's dates didn't fit your booking link (a stay needs a check-out date too), so it wasn't checked live."
    case "blocked":
      return "Your booking page didn't let the AI read it, so the customer gets the link instead."
    default:
      return "Couldn't read your booking page just now, so the customer gets the link instead."
  }
}
