"use client"

import type { ReactNode } from "react"
import { ChevronRight, Info, MousePointerClick, Reply, UserX } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

export interface ResultRow {
  key: string
  label: string
  value: number
  /** What the number is out of, in words. */
  share: string
  icon: ReactNode
  /** What it counts, then how good it is and what to do. */
  info?: string[]
  onOpen?: () => void
}

export const RESULT_ICON = {
  replied: <Reply className="h-4 w-4 text-foreground-secondary" aria-hidden />,
  clicked: <MousePointerClick className="h-4 w-4 text-foreground-secondary" aria-hidden />,
  skipped: <UserX className="h-4 w-4 text-foreground-secondary" aria-hidden />,
}

/** How far the message got, like WhatsApp's message info. A step that the people list can show in full opens it. */
export function CampaignResults({ rows }: { rows: ResultRow[] }) {
  return (
    <ul className="-mx-2 divide-y divide-border-subtle">
      {rows.map((row) => {
        const inside = (
          <>
            <span className="flex w-6 shrink-0 justify-center">{row.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-base leading-snug">{row.label}</span>
              <span className="block text-[13px] text-foreground-secondary">{row.share}</span>
            </span>
            <span className="text-base font-medium tabular-nums">{row.value.toLocaleString()}</span>
            <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground", !row.onOpen && "invisible")} aria-hidden />
          </>
        )
        const look = "flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md py-2 pl-2 pr-1 text-left"
        return (
          <li key={row.key} className="flex items-center">
            {row.onOpen ? (
              <button type="button" onClick={row.onOpen} className={cn(look, "focus-ring hover:bg-accent")}>
                {inside}
              </button>
            ) : (
              <div className={look}>{inside}</div>
            )}
            {row.info ? (
              <Popover>
                <PopoverTrigger
                  aria-label={`What ${row.label.toLowerCase()} means`}
                  className="focus-ring flex h-11 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                >
                  <Info className="h-4 w-4" />
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-1.5 text-sm leading-relaxed">
                  {row.info.map((line, i) => (
                    <p key={i} className={i === 0 ? "font-medium" : "text-muted-foreground"}>
                      {line}
                    </p>
                  ))}
                </PopoverContent>
              </Popover>
            ) : (
              rows.some((r) => r.info) && <span className="w-10 shrink-0" />
            )}
          </li>
        )
      })}
    </ul>
  )
}
