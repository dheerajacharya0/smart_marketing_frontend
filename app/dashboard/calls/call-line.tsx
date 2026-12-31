import { ArrowDownLeft, ArrowUpRight } from "lucide-react"
import { callOutcome } from "@/lib/calls"
import { cn } from "@/lib/utils"
import type { WhatsappCall } from "@/services/api"

/** Which way it went and how it ended, as WhatsApp's call list says it: an arrow, red when nobody got through. */
export function CallLine({ call }: { call: WhatsappCall }) {
  const { label, tone } = callOutcome(call)
  const outbound = call.direction === "outbound"
  const Arrow = outbound ? ArrowUpRight : ArrowDownLeft
  const missed = tone === "missed"
  return (
    <span className="flex min-w-0 items-center gap-1">
      <Arrow aria-hidden className={cn("h-4 w-4 shrink-0", missed ? "text-destructive" : "text-primary-emphasis")} />
      <span className={cn("truncate", missed && "text-destructive")}>
        {/* "Missed" is only ever said of a call that came in. */}
        {missed && !outbound ? label : `${outbound ? "Outgoing" : "Incoming"}, ${label.toLowerCase()}`}
      </span>
    </span>
  )
}
