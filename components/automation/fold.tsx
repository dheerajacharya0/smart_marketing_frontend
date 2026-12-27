"use client"

import { useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

/**
 * One part of a long settings form, closed to a title and what it is set to.
 * The fields stay mounted, so nothing typed is lost by closing it, and it is
 * held open while something inside needs fixing.
 */
export function Fold({
  title,
  summary,
  defaultOpen = false,
  attention = false,
  children,
}: {
  title: string
  /** What it is set to now, in a few words. */
  summary: ReactNode
  defaultOpen?: boolean
  attention?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const shown = open || attention
  return (
    <Collapsible open={shown} onOpenChange={setOpen}>
      <CollapsibleTrigger className="focus-ring flex min-h-14 w-full items-center gap-3 rounded-sm py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          <span className="block text-sm text-foreground-secondary">{summary}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={`h-5 w-5 shrink-0 text-foreground-secondary transition-transform duration-fast ease-out-soft ${shown ? "rotate-180" : ""}`}
        />
      </CollapsibleTrigger>
      <CollapsibleContent forceMount className="space-y-5 pb-5 data-[state=closed]:hidden">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
