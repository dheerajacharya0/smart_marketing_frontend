import type { ReactNode } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/**
 * A page of figures in the inbox's look: a plain header, then white sections
 * (`DetailSection`) from edge to edge. The dashboard's `main` scrolls it, so
 * coming back lands where you left.
 */
export function SheetPage({
  title,
  line,
  actions,
  narrow,
  children,
}: {
  title: ReactNode
  line?: ReactNode
  actions?: ReactNode
  /** Rows and settings. Without it, room for charts. */
  narrow?: boolean
  children: ReactNode
}) {
  return (
    <>
      <header className="border-b border-border-subtle bg-card px-4 py-3 sm:px-6">
        <div className={cn("mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2", narrow ? "max-w-3xl" : "max-w-6xl")}>
          <div className="min-w-0 flex-1 basis-60">
            <h1 className="break-words text-xl font-medium leading-snug">{title}</h1>
            {line && <p className="mt-0.5 text-sm text-foreground-secondary">{line}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      </header>
      <div className="space-y-2 py-2">{children}</div>
    </>
  )
}

/** The numbers a page is about, each with its words under it. */
export function Figures({ figures, className }: { figures: { value: ReactNode; label: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("flex flex-wrap gap-x-10 gap-y-3", className)}>
      {figures.map((f, i) => (
        <div key={i} className="flex min-w-0 flex-col">
          <dt className="text-sm text-foreground-secondary">{f.label}</dt>
          <dd className="order-first text-2xl font-semibold tabular-nums">{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function SheetSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="border-b border-border-subtle bg-card px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      </div>
      {[48, 24, 24].map((h, i) => (
        <div key={i} className="mt-2 bg-card px-4 py-4 sm:px-6">
          <div className="mx-auto max-w-6xl space-y-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="w-full" style={{ height: h * 4 }} />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  )
}
