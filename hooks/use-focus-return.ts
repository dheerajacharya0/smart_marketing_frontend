import { useRef } from "react"

/**
 * Radix only gives the keyboard back to a dialog's own trigger. Most of ours are opened by state:
 * from a button elsewhere, or a menu whose rows are gone by the time the dialog closes. Then it
 * goes back to that button, or to the menu's.
 */
export function useFocusReturn(own: { onOpenAutoFocus?: (e: Event) => void; onCloseAutoFocus?: (e: Event) => void }) {
  const cameFrom = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: (e: Event) => {
      const at = document.activeElement as HTMLElement | null
      const menu = at?.closest("[role=menu]")
      const back = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : at
      // Not to a text box: on a phone that would open the keyboard.
      cameFrom.current = back === document.body || back?.matches("input, textarea, [contenteditable]") ? null : back
      own.onOpenAutoFocus?.(e)
    },
    onCloseAutoFocus: (e: Event) => {
      own.onCloseAutoFocus?.(e)
      if (e.defaultPrevented || !cameFrom.current?.isConnected) return
      e.preventDefault()
      cameFrom.current.focus({ preventScroll: true })
    },
  }
}
