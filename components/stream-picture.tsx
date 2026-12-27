import { useId } from "react"

import { strand, streamThreads, type StreamStage } from "@/lib/campaign-stage"
import { cn } from "@/lib/utils"

const W = 400
const H = 100
const THREADS = 56

/** The main gradient's colour partway along, so a falling thread starts in it. */
const colourAt = (p: number) =>
  p < 0.55
    ? `color-mix(in srgb, var(--stream-2) ${Math.round((p / 0.55) * 100)}%, var(--stream-1))`
    : `color-mix(in srgb, var(--stream-3) ${Math.round(((p - 0.55) / 0.45) * 100)}%, var(--stream-2))`

/**
 * Messages as threads that fall away from one stage to the next. Decorative:
 * always show the same numbers as text under it, one column per stage.
 * Colours come from the `.stage` or `.stream` around it.
 */
export function StreamPicture({ stages, className }: { stages: readonly StreamStage[]; className?: string }) {
  const gradient = useId()
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden
      className={cn("stream-in stream-fibre block w-full", className)}
      fill="none"
    >
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2={W}>
          <stop offset="0%" style={{ stopColor: "var(--stream-1)" }} />
          <stop offset="55%" style={{ stopColor: "var(--stream-2)" }} />
          <stop offset="100%" style={{ stopColor: "var(--stream-3)" }} />
        </linearGradient>
        {stages.map((s, i) => (
          <linearGradient
            key={s.label}
            id={`${gradient}-${i}`}
            gradientUnits="userSpaceOnUse"
            x1={(W / stages.length) * (i + 0.5)}
            x2={(W / stages.length) * (i + 1.35)}
          >
            <stop offset="0%" style={{ stopColor: colourAt((i + 0.5) / stages.length) }} />
            <stop offset="100%" style={{ stopColor: colourAt((i + 0.5) / stages.length) }} stopOpacity={0} />
          </linearGradient>
        ))}
      </defs>
      {streamThreads(stages.map((s) => s.share), THREADS, W, H).map((t, i) => (
        <g key={i} {...strand(i, THREADS)}>
          <path d={t.path} stroke={`url(#${gradient})`} vectorEffect="non-scaling-stroke" />
          {t.fall && (
            <path d={t.fall.path} stroke={`url(#${gradient}-${t.fall.join})`} vectorEffect="non-scaling-stroke" />
          )}
        </g>
      ))}
    </svg>
  )
}
