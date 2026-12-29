"use client"

import { useRef } from "react"

/** Movement under this is still a tap or a press. */
const SLOP = 10
/** How far the message travels before letting go replies. */
const TRIGGER = 56
const FURTHEST = 72
/** A swipe from the very edge of the screen is the phone's own "back". */
const EDGE = 24

/**
 * Swiping a message right, on a touch screen. The message is moved directly,
 * through `--swipe` on its row, so following the finger doesn't draw the
 * whole thread again.
 */
export function useSwipeToReply(onReply: (messageId: string) => void) {
  const swipe = useRef<{ row: HTMLElement; id: number; x: number; y: number; dx: number; locked: boolean } | null>(null)
  const swallowClick = useRef(false)

  const end = () => {
    const s = swipe.current
    swipe.current = null
    if (!s?.locked) return
    delete s.row.dataset.swiping
    s.row.style.removeProperty("--swipe")
  }

  return {
    onPointerDown: (e: React.PointerEvent) => {
      end()
      swallowClick.current = false
      const target = e.target as Element
      const row = target.closest<HTMLElement>("[data-can-reply]")
      // A slider in a player is dragged sideways too.
      if (e.pointerType !== "touch" || !row || e.clientX < EDGE || target.closest("audio, video, input")) return
      swipe.current = { row, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, locked: false }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = swipe.current
      if (!s || e.pointerId !== s.id) return
      const dx = e.clientX - s.x
      const dy = Math.abs(e.clientY - s.y)
      if (!s.locked) {
        if (Math.abs(dx) < SLOP && dy < SLOP) return
        // Scrolling, or swiping the other way.
        if (dx <= dy) {
          swipe.current = null
          return
        }
        s.locked = true
        s.row.dataset.swiping = ""
        s.row.setPointerCapture?.(e.pointerId)
      }
      const next = Math.min(Math.max(dx - SLOP, 0), FURTHEST)
      if (next >= TRIGGER && s.dx < TRIGGER) navigator.vibrate?.(8)
      s.dx = next
      s.row.style.setProperty("--swipe", String(next / TRIGGER))
    },
    onPointerUp: () => {
      const s = swipe.current
      end()
      if (!s?.locked) return
      swallowClick.current = true
      if (s.dx >= TRIGGER && s.row.dataset.messageId) onReply(s.row.dataset.messageId)
    },
    onPointerCancel: end,
    onClickCapture: (e: React.MouseEvent) => {
      if (!swallowClick.current) return
      swallowClick.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
