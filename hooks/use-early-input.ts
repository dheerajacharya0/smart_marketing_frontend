import { useEffect, useRef } from "react"

/**
 * Reads what a control already holds once React takes over the page. The HTML
 * works before React does, so on a slow phone a visitor (or a password
 * manager) can fill or tap it first: the control shows it, but React never got
 * the event and keeps its default. Put the returned ref on the control, or on
 * a form to read several.
 */
export function useEarlyInput<T extends HTMLElement>(read: (el: T) => void) {
  const ref = useRef<T | null>(null)
  const first = useRef(read)
  useEffect(() => {
    if (ref.current) first.current(ref.current)
  }, [])
  return ref
}
