"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

/** A wheel's line (Firefox reports lines, not pixels). */
const LINE_PX = 32

/**
 * Ref for a row that scrolls sideways: an ordinary mouse wheel moves it, since
 * a wheel only turns up and down. At either end the wheel goes back to the page.
 */
export function wheelSideways(el: HTMLElement | null) {
  if (!el) return
  const onWheel = (e: WheelEvent) => {
    // Zooming, or already sideways (trackpad, shift + wheel): the browser's own job.
    if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    const by = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * LINE_PX
    const before = el.scrollLeft
    el.scrollLeft += by
    if (el.scrollLeft !== before) e.preventDefault()
  }
  el.addEventListener("wheel", onWheel, { passive: false })
  return () => el.removeEventListener("wheel", onWheel)
}

type Side = "left" | "right"

/**
 * One row of chips that may be wider than its column. A finger swipes it; a
 * mouse gets the wheel and an arrow at whichever end has more.
 */
export function ScrollRow({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement | null>(null)
  const [more, setMore] = useState({ left: false, right: false })
  // An arrow stays while the mouse is on it, so a quick second click at the end doesn't land on the chip beneath.
  const [held, setHeld] = useState<Side | null>(null)

  const attach = useCallback((el: HTMLDivElement | null) => {
    row.current = el
    if (!el) return
    const measure = () => {
      const left = el.scrollLeft > 1
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setMore((was) => (was.left === left && was.right === right ? was : { left, right }))
    }
    const stopWheel = wheelSideways(el)
    // The row and what is in it: counts and chosen labels change the width.
    const resized = new ResizeObserver(measure)
    resized.observe(el)
    if (el.firstElementChild) resized.observe(el.firstElementChild)
    el.addEventListener("scroll", measure, { passive: true })
    return () => {
      stopWheel?.()
      resized.disconnect()
      el.removeEventListener("scroll", measure)
      row.current = null
    }
  }, [])

  const arrow = (side: Side) => {
    if (!more[side] && held !== side) return null
    const Icon = side === "left" ? ChevronLeft : ChevronRight
    return (
      <div
        className={cn(
          "pointer-events-none absolute inset-y-0 hidden w-14 items-center from-card from-60% to-transparent [@media(hover:hover)_and_(pointer:fine)]:flex",
          side === "left" ? "left-0 justify-start bg-gradient-to-r pl-1.5" : "right-0 justify-end bg-gradient-to-l pr-1.5",
        )}
      >
        {/* Mouse only: the keyboard and screen readers reach every chip directly. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          data-scroll={side}
          onPointerEnter={() => setHeld(side)}
          onPointerLeave={() => setHeld(null)}
          onClick={() => {
            const el = row.current
            if (!el) return
            const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
            el.scrollBy({ left: (side === "left" ? -0.7 : 0.7) * el.clientWidth, behavior: still ? "auto" : "smooth" })
          }}
          className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-border-subtle bg-card text-foreground-secondary shadow-sm hover:bg-accent hover:text-foreground"
        >
          <Icon className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <div className={cn("relative", className)}>
      <div ref={attach} role="group" aria-label={label} className="scroll-px-14 overflow-x-auto [scrollbar-width:none]">
        <div className="flex w-max min-w-full gap-2 px-3 py-0.5">{children}</div>
      </div>
      {arrow("left")}
      {arrow("right")}
    </div>
  )
}
