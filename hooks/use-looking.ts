"use client"

import { useSyncExternalStore } from "react"

const EVENTS = ["focus", "blur", "pageshow"] as const

function subscribe(listener: () => void) {
  EVENTS.forEach((e) => window.addEventListener(e, listener))
  document.addEventListener("visibilitychange", listener)
  return () => {
    EVENTS.forEach((e) => window.removeEventListener(e, listener))
    document.removeEventListener("visibilitychange", listener)
  }
}

/** A phone or tablet: no mouse, and one app on screen at a time. */
export const isTouchDevice = () => window.matchMedia?.("(hover: none) and (pointer: coarse)").matches === true

function isLooking() {
  if (document.visibilityState !== "visible") return false
  // On a computer the window can sit in view behind another one. A phone shows
  // one app at a time, and an installed web app there may not report focus.
  return document.hasFocus() || isTouchDevice()
}

/**
 * Whether someone is at this page right now. The customer sees blue ticks when
 * a message is read, so a chat left open in the background must not count.
 */
export function useLooking(): boolean {
  return useSyncExternalStore(subscribe, isLooking, () => false)
}
