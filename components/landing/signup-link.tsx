"use client"

import { useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from "react"

/**
 * True from the tap until the signup page takes over, so a slow connection
 * doesn't look like a dead button. Comes back on the Back button (the browser
 * restores the page as it was) and after ten seconds, if the page never opened.
 */
export function useOpening() {
  const [opening, setOpening] = useState(false)
  useEffect(() => {
    if (!opening) return
    const reset = () => setOpening(false)
    const timer = setTimeout(reset, 10_000)
    window.addEventListener("pagehide", reset)
    window.addEventListener("pageshow", reset)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("pagehide", reset)
      window.removeEventListener("pageshow", reset)
    }
  }, [opening])
  return [opening, () => setOpening(true)] as const
}

/** Link to the signup form that says "Opening…" once tapped. */
export function SignupLink({ children, ...props }: { children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick">) {
  const [opening, start] = useOpening()
  return (
    <a
      href="/login?mode=signup"
      {...props}
      onClick={(e) => {
        // Opening in a new tab leaves this page where it is.
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) start()
      }}
    >
      {opening ? "Opening…" : children}
    </a>
  )
}
