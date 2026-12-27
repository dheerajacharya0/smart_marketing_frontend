import { strand } from "@/lib/campaign-stage"
import { cn } from "@/lib/utils"

const MOST = 18

/**
 * A quantity as a bundle of threads: the biggest in the list is the thickest.
 * Decorative, so the number always stands beside it as text.
 */
export function Bundle({ value, max, className }: { value: number; max: number; className?: string }) {
  if (value <= 0 || max <= 0) return null
  const share = Math.min(1, value / max)
  const count = Math.max(1, Math.round(share * MOST))
  return (
    <svg viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden fill="none" className={cn("stream block h-10 w-full", className)}>
      {Array.from({ length: count }, (_, i) => {
        const offset = (i - (count - 1) / 2) * 1.9
        const colour = i / Math.max(1, count - 1)
        return (
          <path
            key={i}
            d={`M0,${20 + offset} C70,${20 + offset} 110,${20 - offset * 0.35} 200,${20 + offset * 0.12}`}
            vectorEffect="non-scaling-stroke"
            style={{ stroke: `color-mix(in srgb, var(--stream-${colour < 0.5 ? 1 : 3}) ${Math.round(Math.abs(colour - 0.5) * 200)}%, var(--stream-2))` }}
            {...strand(i, count)}
          />
        )
      })}
    </svg>
  )
}
