import type { ReactNode } from "react"
import type { Viewport } from "next"

/**
 * An open chat gets shorter when a phone's keyboard opens, so its header stays
 * in view and the message box sits right above the keys. Chrome otherwise lays
 * the keyboard over the page. Only here: other pages have a tab bar that would
 * ride up with it.
 */
export const viewport: Viewport = { interactiveWidget: "resizes-content" }

export default function OpenChatLayout({ children }: { children: ReactNode }) {
  return children
}
