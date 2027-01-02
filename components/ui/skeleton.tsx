import type React from "react"
import { cn } from "@/lib/utils"

/**
 * Loading placeholder. A sweep rather than a blink — it reads as content on
 * the way in instead of as something broken. A tint of the theme's own text,
 * so it shows on every surface of every theme. Falls back to a static block under
 * `prefers-reduced-motion` (handled in globals.css).
 */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("signal-shimmer rounded-md bg-foreground/10 dark:bg-foreground/[0.08]", className)} {...props} />
}

/** A few lines of words on their way, said out loud to a screen reader. */
function LinesSkeleton({ label, rows = 3, className }: { label: string; rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={cn("relative space-y-3 py-1", className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cn("h-4", ["w-3/4", "w-full", "w-1/2"][i % 3])} />
      ))}
    </div>
  )
}

export { LinesSkeleton, Skeleton }
