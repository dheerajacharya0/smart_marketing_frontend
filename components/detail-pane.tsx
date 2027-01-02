import type { ComponentType, ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LoadFailed } from "@/components/load-failed"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** The open item of a two-pane page: a header like an open chat's, and sections that scroll under it. */
export function DetailPane({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col bg-muted">
      {header}
      {/* `relative`: screen-reader text is positioned, and must scroll with its row instead of stretching the page. */}
      <div data-detail-scroll className="relative min-h-0 flex-1 space-y-2 overflow-y-auto pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </div>
  )
}

export function DetailHeader({
  back,
  backLabel,
  picture,
  title,
  line,
  actions,
  titleBelow,
  alone,
}: {
  back: string
  backLabel: string
  picture?: ReactNode
  title: string
  line?: ReactNode
  actions?: ReactNode
  /** The page names itself further down, so this is no heading. */
  titleBelow?: boolean
  /** The way back isn't on screen at any width: no list beside it, or it is a page of the open item. */
  alone?: boolean
}) {
  const Title = titleBelow ? "p" : "h1"
  return (
    <header className="flex min-h-[3.75rem] items-center gap-2 border-b border-border-subtle bg-card px-2 sm:px-3">
      {/* Below `lg` the list is off screen. */}
      <Button variant="ghost" size="icon" className={cn("-mr-1 h-11 w-11 shrink-0", !alone && "lg:hidden")} aria-label={backLabel} asChild>
        <Link href={back}>
          <ArrowLeft className="h-5 w-5" />
        </Link>
      </Button>
      {picture}
      <div className="min-w-0 flex-1 px-1">
        <Title className="truncate text-base font-medium leading-snug">{title}</Title>
        {line && <p className="truncate text-[13px] leading-5 text-foreground-secondary">{line}</p>}
      </div>
      {actions}
    </header>
  )
}

/** One block of an open item, as WhatsApp's contact info is divided. */
export function DetailSection({
  title,
  description,
  aside,
  id,
  className,
  wide,
  children,
}: {
  title?: ReactNode
  description?: ReactNode
  aside?: ReactNode
  id?: string
  className?: string
  /** On a page with no list beside it: room for charts. */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <section id={id} className={cn("bg-card px-4 py-4 sm:px-6", className)}>
      <div className={cn("mx-auto", wide ? "max-w-6xl" : "max-w-3xl")}>
        {title && (
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-medium leading-snug">{title}</h2>
              {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
            </div>
            {aside}
          </div>
        )}
        {children}
      </div>
    </section>
  )
}

/** Names and what they are, one line each, as WhatsApp lists what it knows. */
export function DetailFacts({ facts }: { facts: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <dl className="divide-y divide-border-subtle text-sm">
      {/* A customer's own attribute may share a name with one of ours. */}
      {facts.map(([label, value], i) => (
        <div key={`${i} ${label}`} className="flex justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-foreground-secondary">{label}</dt>
          <dd className="min-w-0 break-words text-right">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Nothing to show: it couldn't be loaded, or it isn't there. The two are never said alike. */
export function DetailMissing({
  back,
  backLabel,
  title,
  failed,
  onRetry,
  alone,
  children,
}: {
  back: string
  backLabel: string
  title: string
  /** What couldn't be loaded. Without it, the item is gone. */
  failed?: string | null
  onRetry?: () => void
  /** As for `DetailHeader`. */
  alone?: boolean
  /** Said when it is gone. */
  children: ReactNode
}) {
  return (
    <DetailPane header={<DetailHeader back={back} backLabel={backLabel} title={title} alone={alone} />}>
      <DetailSection>
        {failed ? (
          <LoadFailed message={failed} onRetry={onRetry} />
        ) : (
          <div className="py-6 text-center text-muted-foreground">{children}</div>
        )}
      </DetailSection>
    </DetailPane>
  )
}

/**
 * An open item while it loads. `message`: one that starts with a WhatsApp
 * message. `plain`: one whose header has only a title, no picture.
 */
export function DetailSkeleton({ label, message, plain }: { label: string; message?: boolean; plain?: boolean }) {
  return (
    <div className="flex h-full flex-col overflow-hidden bg-muted" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="flex min-h-[3.75rem] items-center gap-3 border-b border-border-subtle bg-card px-4">
        {!plain && <Skeleton className="h-10 w-10 rounded-full" />}
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          {!plain && <Skeleton className="h-3 w-24" />}
        </div>
      </div>
      {message && (
        <div className="chat-thread-ground flex justify-end p-6">
          <Skeleton className="h-28 w-64 max-w-[85%] rounded-lg" />
        </div>
      )}
      {/* Sections under each other, each with its title, as they will be. */}
      {[3, 4].map((rows, i) => (
        <div key={i} className={cn("bg-card px-4 py-4 last:flex-1 sm:px-6", (i > 0 || message) && "mt-2")}>
          <div className="mx-auto max-w-3xl space-y-4">
            <Skeleton className="h-5 w-32" />
            {Array.from({ length: rows }, (_, row) => (
              <div key={row} className="flex items-center justify-between gap-6">
                <Skeleton className={cn("h-4", ["w-2/5", "w-1/3", "w-1/2"][row % 3])} />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** The same place while it is on its way. */
export function RestSkeleton() {
  return (
    <div className="chat-thread-ground flex h-full flex-col items-center justify-center px-4" role="status" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-16 w-16 rounded-full" />
      <Skeleton className="mt-5 h-5 w-44" />
      <Skeleton className="mt-3 h-4 w-72 max-w-full" />
    </div>
  )
}

/** Beside the list while nothing is open: what this place is for, and a way to begin. */
export function RestPane({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  description: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="chat-thread-ground h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center px-4 py-8 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-card text-primary shadow-xs">
          <Icon className="h-7 w-7" aria-hidden />
        </span>
        <h2 className="mt-5 text-xl font-medium">{title}</h2>
        <p className="mt-1.5 max-w-md text-sm text-foreground-secondary">{description}</p>
        {children}
      </div>
    </div>
  )
}
