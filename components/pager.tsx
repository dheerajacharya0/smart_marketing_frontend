"use client"

import { Button } from "@/components/ui/button"

/** Previous and Next under a list read a page at a time. Nothing while it all fits on one. */
export function Pager({
  label,
  offset,
  pageSize,
  total,
  onChange,
}: {
  label: string
  offset: number
  pageSize: number
  total: number
  onChange: (offset: number) => void
}) {
  if (total <= pageSize) return null
  return (
    <nav aria-label={label} className="mt-3 flex items-center justify-between gap-3">
      <Button variant="outline" className="h-11 sm:h-9" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - pageSize))}>
        Previous
      </Button>
      <p className="text-sm tabular-nums text-muted-foreground">
        {(offset + 1).toLocaleString()} to {Math.min(offset + pageSize, total).toLocaleString()} of {total.toLocaleString()}
      </p>
      <Button variant="outline" className="h-11 sm:h-9" disabled={offset + pageSize >= total} onClick={() => onChange(offset + pageSize)}>
        Next
      </Button>
    </nav>
  )
}
