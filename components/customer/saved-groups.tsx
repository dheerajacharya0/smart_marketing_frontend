"use client"

import Link from "next/link"
import { Plus } from "lucide-react"

import { useSegments } from "@/hooks/use-queries"

const CHIP =
  "focus-ring inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-card px-4 text-sm shadow-xs transition-colors duration-fast ease-out-soft hover:border-border-strong hover:bg-accent/60 sm:min-h-9"

/** Saved segments as one row above the customer list. Scrolls sideways on a phone. */
export function SavedGroups({ accountId }: { accountId: string | null | undefined }) {
  const { data } = useSegments(accountId)
  // Nothing to show while loading or if it fails: the list below is the page.
  if (!Array.isArray(data) || data.length === 0) return null
  return (
    <nav aria-label="Saved groups">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {data.map((s) => (
          <li key={s.id} className="shrink-0">
            <Link href={`/dashboard/segments/${s.id}`} className={CHIP}>
              <span className="max-w-48 truncate">{s.name}</span>
              <span className="tabular-nums text-foreground-secondary">{s.memberCount.toLocaleString()}</span>
            </Link>
          </li>
        ))}
        <li className="shrink-0">
          <Link href="/dashboard/segments/new" className={CHIP}>
            <Plus aria-hidden className="h-4 w-4" /> New group
          </Link>
        </li>
      </ul>
    </nav>
  )
}
