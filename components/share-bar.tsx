import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** How full a bar is, 0 to 100. Nothing odd in the numbers may push it past its ends. */
export function barWidth(value: number, max: number): number {
  const width = (value / max) * 100
  return max > 0 && width > 0 ? Math.min(100, width) : 0
}

/** One plain bar. Decorative, so the number always stands beside it as text. */
export function ShareBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const width = barWidth(value, max)
  return (
    <span aria-hidden className={cn("block h-2 overflow-hidden rounded-full bg-muted", className)}>
      {/* Anything above zero stays visible, however small its share. */}
      {width > 0 && <span className="block h-full min-w-2 rounded-full bg-primary" style={{ width: `${width}%` }} />}
    </span>
  )
}

export interface BarRow {
  label: string
  /** The number as people read it. */
  value: ReactNode
  /** Percent of the first row. */
  share: number
  note?: ReactNode
}

/** Parts of one whole, each with its name, its number and a bar. */
export function BarRows({ rows, className }: { rows: readonly BarRow[]; className?: string }) {
  return (
    <dl className={cn("max-w-3xl space-y-4", className)}>
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
          <dt>{row.label}</dt>
          <dd className="text-right text-lg font-semibold tabular-nums">{row.value}</dd>
          <dd className="col-span-2 mt-1">
            <ShareBar value={row.share} max={100} />
            {row.note && <span className="mt-1.5 block text-sm tabular-nums text-foreground-secondary">{row.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}
