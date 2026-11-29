"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

/**
 * Links between the platform-admin pages. They sit outside the dashboard and
 * its sidebar (bookmark-only, AdminGuard on every call), so without this each
 * one was a dead end you reached by typing the URL.
 */
const LINKS = [
  { href: "/admin/accounts", label: "Accounts & numbers" },
  { href: "/admin/number-recovery", label: "Number recovery" },
  { href: "/admin/support", label: "Support tickets" },
] as const

export function AdminNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Admin pages" className="flex flex-wrap items-center gap-1 border-b pb-2 text-sm">
      <Link
        href="/dashboard"
        className="mr-2 rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:text-foreground"
      >
        ← Dashboard
      </Link>
      {LINKS.map((l) => {
        const active = pathname === l.href
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 transition-colors",
              active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
