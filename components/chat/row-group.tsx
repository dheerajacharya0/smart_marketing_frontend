"use client"

import { startTransition, useEffect, useRef, useState, type ReactNode } from "react"

/** Few enough that drawing one more group never holds up a scroll. */
export const GROUP_SIZE = 8

/**
 * A few rows of a long list, drawn only while they are near the screen. An
 * inbox can hold a thousand chats, and a phone stalls with all of them drawn.
 */
export function RowGroup({
  count,
  estimate,
  startsDrawn,
  children,
}: {
  count: number
  /** How tall it is, for as long as it hasn't been drawn. */
  estimate: number
  startsDrawn: boolean
  children: () => ReactNode
}) {
  const [drawn, setDrawn] = useState(startsDrawn)
  const measured = useRef<{ count: number; height: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1]
        // The whole list is hidden, as behind an open chat on a phone: it must
        // be where it was on the way back.
        if (last.boundingClientRect.height === 0) return
        // Keyboard focus would be lost with its row.
        if (!last.isIntersecting && el.contains(document.activeElement)) return
        startTransition(() => setDrawn(last.isIntersecting))
      },
      { root: el.closest("[data-radix-scroll-area-viewport]"), rootMargin: "1000px 0px" },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const height = drawn ? box.current?.offsetHeight : 0
    if (height) measured.current = { count, height }
  })

  const known = measured.current?.count === count ? measured.current.height : estimate
  return (
    <div ref={box} style={drawn ? undefined : { height: known }}>
      {drawn && children()}
    </div>
  )
}
