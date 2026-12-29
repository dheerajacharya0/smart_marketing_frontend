"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"

/** How close to the bottom, in px, still counts as "at the bottom". */
export const STICK_THRESHOLD_PX = 80

/** Loading older messages starts this far from the top, so they are there in time. */
export const NEAR_TOP_PX = 1500

/** Long enough for what was loaded to be on screen. */
const DRAWN_MS = 200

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
 * - `topKey`: the oldest message here. When it changes, older ones were added
 *   above, and the reader stays where they were.
 * - `onNearTop`: the reader is getting near the oldest message here; also asked
 *   again whenever the thread has grown. Gives the load it started, if any.
 * - `untilLoaded()`: older messages are being loaded some other way.
 * - `reveal()`: scroll up to an element above the view, such as the "unread
 *   messages" line, and stay there.
 * - `show()`: bring any loaded message to the middle, and stay there.
 * - `away`: whether the reader is up in the thread, not at the newest message.
 *   For `useAway()` in the part that shows it, so that scrolling doesn't draw
 *   the whole thread again.
 */
export function useStickToBottom(resetKey: string, ready: boolean, topKey?: string, onNearTop?: () => Promise<unknown> | null) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const stuck = useRef(true)
  const [away] = useState(awayStore)
  /** How tall the thread was when last looked at. */
  const height = useRef(0)
  const nearTop = useRef(onNearTop)
  nearTop.current = onNearTop
  /** How many loads of older messages are out. */
  const loads = useRef(0)
  /**
   * The browser would move the reader too when older ones go in above, so it is
   * told not to until every load is done and drawn.
   */
  const untilLoaded = useCallback((load: Promise<unknown>) => {
    const el = scrollRef.current
    if (el) el.style.overflowAnchor = "none"
    loads.current++
    const done = () =>
      setTimeout(() => {
        if (--loads.current === 0 && el) el.style.overflowAnchor = ""
      }, DRAWN_MS)
    load.then(done, done)
  }, [])
  const askOlder = useCallback((el: HTMLElement) => {
    const load = el.scrollTop < NEAR_TOP_PX && nearTop.current?.()
    if (load) untilLoaded(load)
  }, [untilLoaded])

  const toBottom = useCallback(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])

  const settle = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    height.current = el.scrollHeight
    if (stuck.current) toBottom()
    askOlder(el)
  }, [toBottom, askOlder])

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
    const box = target.getBoundingClientRect()
    const view = el.getBoundingClientRect()
    // A message taller than the view shows from its start.
    el.scrollTop += box.top - view.top - Math.max(56, (view.height - box.height) / 2)
  }, [])

  // Older messages went in above. Before anything is painted, and wherever the
  // reader has scrolled to while they loaded.
  const shown = useRef({ resetKey, topKey })
  useLayoutEffect(() => {
    const before = shown.current
    shown.current = { resetKey, topKey }
    const el = scrollRef.current
    if (!el || before.topKey === topKey) return
    // The first page of a chat: nothing went in above anything.
    if (before.resetKey !== resetKey || !before.topKey) return
    if (!stuck.current) {
      el.scrollTop += el.scrollHeight - height.current
      height.current = el.scrollHeight
    }
  }, [resetKey, topKey])

  // A new conversation opens at its newest message.
  useLayoutEffect(() => {
    stuck.current = true
    away.set(false)
    toBottom()
  }, [resetKey, ready, toBottom, away])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      height.current = el.scrollHeight
      stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_THRESHOLD_PX
      away.set(!stuck.current)
      askOlder(el)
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
  }, [resetKey, ready, settle, away, askOlder])

  return { scrollRef, contentRef, stick, reveal, show, untilLoaded, away }
}
