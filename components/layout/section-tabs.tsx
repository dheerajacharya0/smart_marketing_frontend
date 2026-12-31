"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { wheelSideways } from "@/components/scroll-row"
import { useSidebar } from "@/components/ui/sidebar"
import { useAccountId } from "@/hooks/use-account-id"
import { useMissedCallCount } from "@/hooks/use-missed-calls"
import { useNavPrefetch } from "@/hooks/use-nav-prefetch"
import { useNavVisibility } from "@/hooks/use-nav-visibility"
import { isPageActive, sectionFor, showsSectionTabs } from "@/lib/nav"
import { cn } from "@/lib/utils"

/**
 * The pages of the current section, side by side. Scrolls sideways on a phone.
 * An open sidebar lists the same pages, so the tabs step aside for it.
 */
export function SectionTabs() {
  const pathname = usePathname() ?? ""
  const { accountId } = useAccountId()
  const { data: missedCalls } = useMissedCallCount(accountId)
  const visible = useNavVisibility()
  const { state } = useSidebar()
  const prefetch = useNavPrefetch(accountId)
  const activeRef = useRef<HTMLAnchorElement>(null)

  // On a phone the current tab can be past the edge.
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" })
  }, [pathname])

  if (!showsSectionTabs(pathname)) return null
  const section = sectionFor(pathname)
  const pages = section?.pages.filter((p) => visible(p.href)) ?? []
  if (!section || pages.length < 2) return null

  return (
    <nav aria-label={section.label} className={cn("on-stage relative z-20 shrink-0", state === "expanded" && "md:hidden")}>
      <ul ref={wheelSideways} className="mx-auto flex max-w-[1400px] overflow-x-auto px-1 [scrollbar-width:none] min-[375px]:gap-1 min-[375px]:px-3 sm:px-5 lg:px-7">
        {pages.map((page) => {
          const active = isPageActive(pathname, page)
          const count = page.badge === "missedCalls" ? (missedCalls ?? 0) : 0
          return (
            <li key={page.href} className="shrink-0">
              <Link
                ref={active ? activeRef : undefined}
                href={page.href}
                aria-current={active ? "page" : undefined}
                onMouseEnter={() => prefetch(page.href)}
                onTouchStart={() => prefetch(page.href)}
                className={cn(
                  "focus-ring relative flex h-12 items-center gap-1.5 rounded-sm px-2 text-sm transition-colors duration-fast ease-out-soft min-[375px]:px-3",
                  active
                    ? "font-semibold text-foreground after:absolute after:inset-x-2 min-[375px]:after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-whatsapp"
                    : "text-foreground-secondary hover:text-foreground",
                )}
              >
                {page.label}
                {count > 0 && (
                  <span className="rounded-full bg-destructive px-1.5 text-xs font-semibold text-destructive-foreground">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
