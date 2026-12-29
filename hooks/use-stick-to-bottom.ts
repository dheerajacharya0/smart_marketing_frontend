"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"

/** How close to the bottom, in px, still counts as "at the bottom". */
export const STICK_THRESHOLD_PX = 80

function awayStore() {
  let now = false
  const listeners = new Set<() => void>()
  return {
    set: (next: boolean) => {
      if (next === now) return
      now = next
      listeners.forEach((l) => l())
    },
    get: () => now,
    subscribe: (l: () => void) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
  }
}
export type Away = ReturnType<typeof awayStore>

export const useAway = (away: Away) => useSyncExternalStore(away.subscribe, away.get, () => false)

/**
 * Keep a chat thread pinned to its newest message.
 *
 * A one-off scroll when the messages arrive is not enough: images load after
 * it, and the composer below grows once the reply window, templates and
 * suggestions load, so the bottom slides out of view with nothing to bring
 * it back. Instead, while the reader is at the bottom, any change in the
 * size of the thread or its content re-pins it. Once they scroll up to read,
 * nothing moves under them until they come back down.
 *
 * - `resetKey` (the conversation id): a new thread always opens at the bottom.
 * - `ready`: the thread is rendered (not a loading state), so there is an
 *   element to watch; becoming ready also starts at the bottom.
 * - `stick()`: pin again now, for the agent's own sent message.
 * - `keepPlaceOnPrepend()`: call before loading older messages, so the rows
 *   added above leave the reader where they were instead of jumping.
 * - `reveal()`: scroll up to an element above the view, such as the "unread
 *   messages" line, and stay there.
 * - `show()`: bring any loaded message to the middle, and stay there.
 * - `away`: whether the reader is up in the thread, not at the newest message.
 *   For `useAway()` in the part that shows it, so that scrolling doesn't draw
 *   the whole thread again.
 */
export function useStickToBottom(resetKey: string, ready: boolean) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const stuck = useRef(true)
  const [away] = useState(awayStore)
  /** Distance from the bottom to restore after a prepend; null when none. */
  const restoreFromBottom = useRef<number | null>(null)

  const toBottom = useCallback(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])

  const settle = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    if (restoreFromBottom.current !== null) {
      el.scrollTop = el.scrollHeight - el.clientHeight - restoreFromBottom.current
      restoreFromBottom.current = null
      return
    }
    if (stuck.current) toBottom()
  }, [toBottom])

  const stick = useCallback(() => {
    stuck.current = true
    away.set(false)
    toBottom()
  }, [toBottom, away])

  const reveal = useCallback((target: HTMLElement) => {
    const el = scrollRef.current
    if (!el || !stuck.current) return
    // Room above it for the day chip that sticks to the top.
    const hidden = el.getBoundingClientRect().top + 56 - target.getBoundingClientRect().top
    if (hidden <= 0) return
    stuck.current = false
    el.scrollTop -= hidden
  }, [])

  const show = useCallback((target: HTMLElement) => {
    const el = scrollRef.current
    if (!el) return
    stuck.current = false
    restoreFromBottom.current = null
    const box = target.getBoundingClientRect()
    const view = el.getBoundingClientRect()
    // A message taller than the view shows from its start.
    el.scrollTop += box.top - view.top - Math.max(56, (view.height - box.height) / 2)
  }, [])

  /** settle() once the next render has been painted. */
  const settleAfterRender = useCallback(() => {
    requestAnimationFrame(() => requestAnimationFrame(settle))
  }, [settle])

  const keepPlaceOnPrepend = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    restoreFromBottom.current = el.scrollHeight - el.clientHeight - el.scrollTop
  }, [])

  // A new conversation opens at its newest message.
  useLayoutEffect(() => {
    stuck.current = true
    away.set(false)
    restoreFromBottom.current = null
    toBottom()
  }, [resetKey, ready, toBottom, away])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      // A prepend in progress moves scrollTop itself; not the reader's doing.
      if (restoreFromBottom.current !== null) return
      stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_THRESHOLD_PX
      away.set(!stuck.current)
    }
    el.addEventListener("scroll", onScroll, { passive: true })
    if (typeof ResizeObserver === "undefined") {
      return () => el.removeEventListener("scroll", onScroll)
    }
    const observer = new ResizeObserver(settle)
    observer.observe(el)
    if (contentRef.current) observer.observe(contentRef.current)
    return () => {
      el.removeEventListener("scroll", onScroll)
      observer.disconnect()
    }
    // Re-attached per conversation: the elements are new after a loading state.
  }, [resetKey, ready, settle, away])

  return { scrollRef, contentRef, stick, reveal, show, away, keepPlaceOnPrepend, settle, settleAfterRender }
}
