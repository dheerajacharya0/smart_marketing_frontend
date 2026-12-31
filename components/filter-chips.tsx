"use client"

import type { ReactNode } from "react"
import { ChevronDown, X } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/**
 * The filters over a list: the few people use most, then one "More" menu for
 * the rest. What is picked in there shows as a chip of its own. Nothing runs
 * off the edge, so there is nothing to scroll sideways.
 */
export function FilterChips({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {children}
    </div>
  )
}

const chipClass = (on: boolean) =>
  cn(
    "focus-ring flex h-11 min-w-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium sm:h-8",
    on ? "border-primary/30 bg-primary-soft text-primary-emphasis" : "border-border text-foreground-secondary hover:bg-accent",
  )

export function Chip({ on, count = 0, onClick, children }: { on: boolean; count?: number; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={chipClass(on)}>
      {children}
      {count > 0 && <span className="tabular-nums">{count > 99 ? "99+" : count}</span>}
    </button>
  )
}

/** Something picked under "More". A tap takes it off again. */
export function PickedChip({ onClear, children }: { onClear: () => void; children: string }) {
  return (
    <button type="button" aria-label={`Clear filter: ${children}`} onClick={onClear} className={cn(chipClass(true), "max-w-full")}>
      <span className="truncate">{children}</span>
      <X className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </button>
  )
}

export function MoreFilters({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={chipClass(false)} aria-label="More filters">
        More <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** For every item in the menu: tall enough for a finger. */
export const FILTER_ITEM = "min-h-11 sm:min-h-9"

/** A set of choices under "More", one at a time. */
export function FilterGroup({
  title,
  value,
  options,
  onChange,
}: {
  title: string
  value: string
  options: readonly (readonly [value: string, label: string, count?: number])[]
  onChange: (value: string) => void
}) {
  return (
    <DropdownMenuRadioGroup aria-label={title} value={value} onValueChange={onChange}>
      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{title}</DropdownMenuLabel>
      {options.map(([v, label, count]) => (
        <DropdownMenuRadioItem key={v} value={v} className={FILTER_ITEM}>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {count !== undefined && <span className="ml-2 tabular-nums text-muted-foreground">{count}</span>}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}
