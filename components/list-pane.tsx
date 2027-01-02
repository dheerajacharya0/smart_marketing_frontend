"use client"

import { useEffect, useRef, type ComponentType, type ReactNode } from "react"
import Link from "next/link"
import { Check, Loader2, MoreHorizontal, Plus, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** The left pane of a two-pane page: search and filters on top, rows that scroll below. */
export function ListPane({ top, children }: { top: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full w-full flex-col border-r border-border-subtle bg-card lg:w-80 xl:w-96">
      {top}
      <ListScroll>{children}</ListScroll>
    </div>
  )
}

/** Radix's viewport lays its content out as a table, which would let one long name widen every row. */
export function ListScroll({ children }: { children: ReactNode }) {
  return <ScrollArea className="min-h-0 flex-1 [&_[data-radix-scroll-area-viewport]>div]:!block">{children}</ScrollArea>
}

export function ListSearch({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="relative flex-1">
      <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        className="h-11 rounded-full border-transparent bg-muted pl-10 pr-10 sm:h-10 [&::-webkit-search-cancel-button]:hidden"
        value={value}
        maxLength={100}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="focus-ring absolute right-0 top-0 flex h-full w-11 items-center justify-center rounded-full text-muted-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}

const NEW = "h-11 w-11 shrink-0 rounded-full !bg-primary !bg-none sm:h-10 sm:w-10"

/** The round button beside the search that starts a new one. */
export function ListNew({
  label,
  disabledReason,
  ...to
}: {
  label: string
  /** Why it can't be used now. */
  disabledReason?: string
} & ({ href: string } | { onClick: () => void })) {
  if ("href" in to && !disabledReason) {
    return (
      <Button size="icon" className={NEW} asChild>
        <Link href={to.href} aria-label={label} title={label}>
          <Plus className="h-5 w-5" />
        </Link>
      </Button>
    )
  }
  return (
    <Button
      size="icon"
      className={NEW}
      aria-label={label}
      title={disabledReason ?? label}
      disabled={!!disabledReason}
      onClick={"onClick" in to ? to.onClick : undefined}
    >
      <Plus className="h-5 w-5" />
    </Button>
  )
}

/** Everything else a row can do. Goes in `ListRow`'s `menu`. */
export function ListRowMenu({ label, busy, children }: { label: string; busy?: boolean; children: ReactNode }) {
  return (
    // Non-modal: a modal menu that opens a dialog leaves the page ignoring the
    // next click once that dialog closes (Radix).
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={label} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Brings the next rows as the end of the list comes near. */
export function ListMore({ loading, failed, onMore }: { loading: boolean; failed?: boolean; onMore: () => void }) {
  const end = useRef<HTMLDivElement>(null)
  const more = useRef(onMore)
  useEffect(() => {
    more.current = onMore
  })
  useEffect(() => {
    if (!end.current || loading || failed) return
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && more.current(), {
      root: end.current.closest("[data-radix-scroll-area-viewport]"),
      rootMargin: "400px",
    })
    watch.observe(end.current)
    return () => watch.disconnect()
  }, [loading, failed])
  return (
    <div ref={end} className="flex min-h-14 items-center justify-center p-2">
      {failed ? (
        <Button variant="outline" size="sm" onClick={onMore}>
          Couldn&apos;t load more. Try again
        </Button>
      ) : (
        <Loader2 className="h-4 w-4 animate-spin text-primary" role="img" aria-label="Loading more" />
      )}
    </div>
  )
}

/** The round picture of a thing that isn't a person. */
export function ListIcon({ icon: Icon, className }: { icon: ComponentType<{ className?: string }>; className?: string }) {
  return (
    <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-border/60 text-foreground-secondary", className)}>
      <Icon className="h-5 w-5" aria-hidden />
    </span>
  )
}

/** One row, laid out as a chat is: picture, name and time, a line of words, a quieter note. */
export function ListRow({
  href,
  active,
  picture,
  title,
  time,
  line,
  aside,
  note,
  menu,
  action,
  tick,
  strong,
}: {
  href: string
  active?: boolean
  picture: ReactNode
  title: string
  time?: ReactNode
  line: ReactNode
  /** At the right end of the line, where a chat has its unread count. */
  aside?: ReactNode
  note?: ReactNode
  /** Sits above the link. */
  menu?: ReactNode
  /** A button at the right end of the row, as WhatsApp has to call back. */
  action?: ReactNode
  /** While picking several: a tap ticks the row instead of opening it. */
  tick?: { on: boolean; onChange: () => void }
  /** Something new in it, as an unread chat has. */
  strong?: boolean
}) {
  const covers =
    "after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
  return (
    <li
      className={cn(
        "group relative flex items-center gap-3 px-3 transition-colors duration-fast",
        tick?.on ? "bg-muted" : "hover:bg-accent",
        // Only beside what is open: on a phone the list is alone.
        !tick && active && "lg:bg-muted",
      )}
    >
      {tick && (
        <span
          aria-hidden
          className={cn(
            "flex h-5 w-5 shrink-0 items-center justify-center rounded border-2",
            tick.on ? "border-primary bg-primary text-primary-foreground" : "border-border-strong",
          )}
        >
          {tick.on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
        </span>
      )}
      {picture}
      <div className="min-w-0 flex-1 border-b border-border-subtle py-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className={cn("min-w-0 truncate text-base", strong ? "font-semibold" : "font-normal")}>
            {tick ? (
              <button type="button" role="checkbox" aria-checked={tick.on} onClick={tick.onChange} className={covers}>
                {title}
              </button>
            ) : (
              <Link href={href} aria-current={active ? "page" : undefined} className={covers}>
                {title}
              </Link>
            )}
          </h3>
          {time && <span className="shrink-0 text-xs tabular-nums text-foreground-secondary">{time}</span>}
        </div>
        <div className="mt-0.5 flex h-5 items-center gap-1 text-sm text-foreground-secondary">
          <span className="flex min-w-0 flex-1 items-center gap-1">{line}</span>
          {aside}
        </div>
        {note && <p className={cn("mt-0.5 truncate text-xs text-muted-foreground", menu && "pr-9")}>{note}</p>}
      </div>
      {action && <div className="relative z-10 -mr-1 shrink-0">{action}</div>}
      {menu && !tick && <div className="absolute -bottom-0.5 right-0.5 z-10">{menu}</div>}
    </li>
  )
}

const SHORTCUT = "focus-ring flex min-h-12 w-full items-center gap-3 px-3 text-left hover:bg-accent"

/** A way into something kept apart from the rows, as WhatsApp does with "Archived". */
export function ListShortcut({
  icon: Icon,
  count,
  countLabel,
  active,
  className,
  children,
  ...to
}: {
  icon: ComponentType<{ className?: string }>
  count?: number
  /** Read out after the count. */
  countLabel?: string
  active?: boolean
  className?: string
  children: string
} & ({ href: string } | { onClick: () => void })) {
  const inside = (
    <>
      <span className="flex w-12 justify-center text-primary">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex-1 text-base">{children}</span>
      {!!count && (
        <span className="text-xs font-semibold tabular-nums text-primary-emphasis">
          {count}
          {countLabel && <span className="sr-only"> {countLabel}</span>}
        </span>
      )}
    </>
  )
  const look = cn(SHORTCUT, active && "bg-muted", className)
  return "href" in to ? (
    <Link href={to.href} aria-current={active ? "page" : undefined} className={look}>
      {inside}
    </Link>
  ) : (
    <button type="button" onClick={to.onClick} className={look}>
      {inside}
    </button>
  )
}

/** How many messages nobody here has read. Without a number: marked unread by hand. */
export function UnreadBadge({ count }: { count: number | null }) {
  return (
    <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary-emphasis px-1.5 text-xs font-semibold tabular-nums text-card">
      {count}
      <span className="sr-only">{count ? " unread" : "Marked unread"}</span>
    </span>
  )
}

/** The search box and the round button, while the list they belong to is on its way. */
export function ListTopSkeleton() {
  return (
    <div className="flex items-center gap-2 px-3 py-3" aria-hidden>
      <Skeleton className="h-11 flex-1 rounded-full sm:h-10" />
      <Skeleton className="h-11 w-11 shrink-0 rounded-full sm:h-10 sm:w-10" />
    </div>
  )
}

export function ListSkeleton({ label, rows = 6 }: { label: string; rows?: number }) {
  return (
    <div aria-busy="true" role="status" aria-label={label} className="relative">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-full max-w-44" />
          </div>
        </div>
      ))}
    </div>
  )
}
