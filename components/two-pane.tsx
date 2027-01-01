import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * WhatsApp's own layout: a list, and what is open beside it. Below `lg` one at a
 * time, since side by side at 390px (or beside the open menu at 768px) neither
 * has room: the list is the page, and an open item covers the whole screen.
 */
export function TwoPane({
  list,
  open,
  wide,
  children,
}: {
  list: ReactNode
  open: boolean
  /** What is open needs the whole width: the list steps aside, keeping its scroll and search. */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className="wa-look flex h-full min-h-0">
      <aside className={cn(!wide && "lg:flex lg:w-auto lg:shrink-0", open ? "hidden" : "flex w-full")}>{list}</aside>
      <main className={cn("min-w-0 flex-1 overflow-hidden lg:block", !open && "hidden")}>{children}</main>
    </div>
  )
}
