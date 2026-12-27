import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { formatTimeLeft } from "@/lib/briefing"
import type { ReplyWindow } from "@/lib/reply-window"
import { cn } from "@/lib/utils"

/** Two letters for someone's initials; the number's last two digits without a name. */
export function chatInitials(name: string): string {
  const words = name.replace(/^\+/, "").trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return "?"
  if (/^\d+$/.test(words[0])) return words[0].slice(-2)
  return words
    .slice(0, 2)
    .map((w) => [...w][0].toUpperCase())
    .join("")
}

/**
 * A customer's initials inside a ring that runs down with the 24-hour reply
 * time. No ring: the time is over, or not known from what the list has.
 */
export function ReplyRing({
  name,
  left,
  className,
}: {
  name: string
  left: ReplyWindow | null
  className?: string
}) {
  return (
    <span className={cn("relative block h-12 w-12 shrink-0", className)}>
      <Avatar className="absolute inset-1 h-auto w-auto">
        <AvatarFallback className="bg-primary-soft text-sm font-semibold text-primary-emphasis">
          {chatInitials(name)}
        </AvatarFallback>
      </Avatar>
      {left && (
        <svg viewBox="0 0 48 48" aria-hidden className="absolute inset-0 -rotate-90" fill="none" strokeWidth={2.5}>
          <circle cx={24} cy={24} r={22} className="stroke-border" />
          <circle
            cx={24}
            cy={24}
            r={22}
            pathLength={1}
            strokeDasharray={`${left.share} 1`}
            strokeLinecap="round"
            className={left.urgent ? "stroke-warning" : "stroke-whatsapp"}
          />
        </svg>
      )}
      {left && <span className="sr-only">{formatTimeLeft(left.leftMs)} left to reply.</span>}
    </span>
  )
}
