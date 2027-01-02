"use client"

import { useEffect, useRef, useState } from "react"
import { BadgeCheck, CheckCheck, ChevronLeft, Phone as PhoneIcon, Video } from "lucide-react"
import { chatInitials } from "@/lib/chat-initials"
import { cn } from "@/lib/utils"
import type { ChatMessage } from "@/components/landing/use-cases-data"

const TYPING_MS = 1000
const GAP_MS = 1150

/**
 * A WhatsApp chat. Shows the whole script, so it reads without any script
 * running; with `play` the messages arrive one by one, typing dots before each
 * business reply, then `onDone` is called. Remount (via `key`) to play again.
 */
export function PhoneChat({
  business,
  script,
  className,
  play = false,
  onDone,
}: {
  business: string
  script: ChatMessage[]
  className?: string
  play?: boolean
  onDone?: () => void
}) {
  const [count, setCount] = useState(play ? 0 : script.length)
  const [typing, setTyping] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!play) return
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setCount(script.length)
      onDone?.()
      return
    }
    let timer: ReturnType<typeof setTimeout>
    if (count >= script.length) {
      onDone?.()
      return
    }
    if (script[count].from === "biz") {
      setTyping(true)
      timer = setTimeout(() => {
        setTyping(false)
        setCount((c) => c + 1)
      }, count === 0 ? 700 : TYPING_MS)
    } else {
      timer = setTimeout(() => setCount((c) => c + 1), GAP_MS)
    }
    return () => clearTimeout(timer)
    // `script` and `onDone` are fixed per mount (callers remount via `key`);
    // listing them would restart playback whenever a parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, play])

  useEffect(() => {
    const el = scroller.current
    if (el && play) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
  }, [count, typing, play])

  return (
    <div
      className={cn(
        "relative aspect-[296/600] w-[min(296px,calc(100vw-2rem))] shrink-0 rounded-[3rem] border border-white/15 bg-[#0d0f14] p-2.5",
        "shadow-[0_0_0_1px_rgba(255,255,255,0.04),0_30px_50px_-30px_rgba(0,0,0,0.5)]",
        className,
      )}
    >
      {/* Side buttons */}
      <span aria-hidden="true" className="absolute -left-[3px] top-28 h-10 w-[3px] rounded-l bg-white/15" />
      <span aria-hidden="true" className="absolute -left-[3px] top-44 h-16 w-[3px] rounded-l bg-white/15" />
      <span aria-hidden="true" className="absolute -right-[3px] top-36 h-20 w-[3px] rounded-r bg-white/15" />

      <div className="relative flex h-full flex-col overflow-hidden rounded-[2.4rem] bg-[var(--wa-wall)]">
        {/* Dynamic island */}
        <div aria-hidden="true" className="absolute left-1/2 top-2.5 z-20 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />

        {/* WhatsApp header */}
        <div className="relative z-10 flex items-center gap-2 bg-[var(--wa-head)] px-3 pb-2.5 pt-10">
          <ChevronLeft className="size-5 text-[color:var(--wa-meta)]" />
          <span className="grid size-8 place-items-center rounded-full bg-lp-btn text-[0.7rem] font-bold text-white">
            {chatInitials(business)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-[0.8rem] font-semibold text-[color:var(--wa-text)]">
              <span className="truncate">{business}</span>
              <BadgeCheck className="size-3.5 shrink-0 fill-emerald-500 text-[color:var(--wa-head)]" />
            </p>
            <p className="text-[0.65rem] text-[color:var(--wa-meta)]">{typing ? "typing…" : "Business account"}</p>
          </div>
          <Video className="size-4 shrink-0 text-[color:var(--wa-meta)]" />
          <PhoneIcon className="ml-3 size-4 shrink-0 text-[color:var(--wa-meta)]" />
        </div>

        {/* Messages */}
        <div ref={scroller} tabIndex={0} role="group" aria-label={`Example chat with ${business}`} className="lp-wa-wall flex-1 space-y-2 overflow-y-auto px-2.5 [scrollbar-width:none] py-3" aria-live="polite">
          <p className="mx-auto w-fit rounded-md bg-[var(--wa-chip)] px-2 py-0.5 text-[0.6rem] font-medium text-[color:var(--wa-meta)] shadow-sm">TODAY</p>
          {script.slice(0, count).map((m, i) => (
            <Bubble key={i} message={m} />
          ))}
          {typing && (
            <div className="lp-pop flex w-fit items-center gap-1 rounded-2xl rounded-tl-sm bg-[var(--wa-in)] px-3 py-2.5 shadow-sm">
              {[0, 1, 2].map((d) => (
                <span key={d} className="lp-dot size-1.5 rounded-full bg-[var(--wa-meta)]" style={{ animationDelay: `${d * 150}ms` }} />
              ))}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="flex items-center gap-2 bg-[var(--wa-wall)] px-2.5 pb-4 pt-2">
          <div className="h-9 flex-1 rounded-full bg-[var(--wa-in)] px-4 text-[0.7rem] leading-9 text-[color:var(--wa-meta)]">Message</div>
          <span className="grid size-9 place-items-center rounded-full bg-emerald-500 text-white">
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
              <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z" />
            </svg>
          </span>
        </div>
      </div>
    </div>
  )
}

function Bubble({ message: m }: { message: ChatMessage }) {
  if (m.from === "user") {
    return (
      <div className="lp-pop ml-auto w-fit max-w-[78%] rounded-xl rounded-tr-sm bg-[var(--wa-out)] px-2.5 py-1.5 text-[0.74rem] leading-snug [overflow-wrap:anywhere] text-[color:var(--wa-text)] shadow-sm">
        {m.text}
        <span className="ml-2 inline-flex translate-y-0.5 items-center gap-0.5 text-[0.55rem] text-[color:var(--wa-meta)]">
          {m.time}
          <CheckCheck className="size-3 text-sky-400" />
        </span>
      </div>
    )
  }
  return (
    <div className="lp-pop w-[86%]">
      <div className="overflow-hidden rounded-xl rounded-tl-sm bg-[var(--wa-in)] shadow-sm">
        {m.media && (
          <div className={cn("relative m-1 mb-0 h-24 overflow-hidden rounded-lg bg-gradient-to-br p-2.5", m.media.gradient)}>
            <div aria-hidden="true" className="absolute -right-6 -top-6 size-20 rounded-full bg-white/25 blur-xl" />
            <p className="relative text-[0.85rem] font-bold leading-tight text-white drop-shadow">{m.media.title}</p>
            <p className="relative mt-0.5 text-[0.62rem] font-medium text-white/90">{m.media.subtitle}</p>
          </div>
        )}
        <p className="px-2.5 pb-1 pt-1.5 text-[0.74rem] leading-snug [overflow-wrap:anywhere] text-[color:var(--wa-text)]">{m.text}</p>
        <p className="px-2.5 pb-1.5 text-right text-[0.55rem] text-[color:var(--wa-meta)]">{m.time}</p>
      </div>
      {m.buttons?.map((b) => (
        <div
          key={b}
          className="mt-0.5 rounded-lg bg-[var(--wa-in)] py-1.5 text-center text-[0.72rem] font-medium text-[color:var(--wa-btn)] shadow-sm"
        >
          {b}
        </div>
      ))}
    </div>
  )
}
