import { PageHeader } from "@/components/page-header"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * The shape the page settles into: title band, starter pills, search and
 * filters, then one chat ground holding every template.
 *
 * Exported so page.tsx's own Suspense boundary (around unwrapping the
 * `params` promise) can use this exact shape as its fallback instead of
 * `null` — otherwise that boundary flashes blank between this route-level
 * skeleton and the real content, reading as two different loaders in a row.
 */
export function TemplatesSkeleton() {
  return (
    <>
      <PageHeader title="Templates" description="Every conversation you start goes out as an approved message template." />
      <div className="space-y-6" aria-busy="true" aria-live="polite">

      <div className="flex items-center gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-24 shrink-0 rounded-full" />
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Skeleton className="h-9 w-full sm:w-64" />
        <div className="flex gap-1.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-16 shrink-0 rounded-full" />
          ))}
        </div>
      </div>

      <Skeleton className="h-96 w-full rounded-xl" />

      <span className="sr-only">Loading…</span>
      </div>
    </>
  )
}

export default function Loading() {
  return <TemplatesSkeleton />
}
