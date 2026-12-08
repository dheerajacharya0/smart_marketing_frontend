"use client"

import { ExternalLink } from "lucide-react"
import { metaFixUrl } from "@/lib/meta-errors"
import { sendFailureView } from "@/lib/send-failure"
import { cn } from "@/lib/utils"

/**
 * A failed (or skipped / held) send, explained: a short label, the plain
 * reason underneath, and a link to the Meta page that fixes it. Meta's own
 * wording stays available on hover.
 *
 * Inline rather than tooltip-only: tooltips don't open on touch, and the
 * reason is the part a customer needs.
 */
export function SendFailureCell({
  error,
  errorCode,
  errorCategory,
  muted = false,
  wabaId,
  className,
}: {
  error: string | null | undefined
  errorCode?: number | null
  errorCategory?: string | null
  /** For skips: a reason, not a failure. */
  muted?: boolean
  /** The sender's WhatsApp Business account: "Fix in Meta" opens that one. */
  wabaId?: string | null
  className?: string
}) {
  const view = sendFailureView(error, errorCode, errorCategory)
  if (!view) return <span className="text-muted-foreground">-</span>

  const tooltip = view.hint && view.raw !== view.label ? `Meta says: ${view.raw}` : view.raw

  return (
    <div className={cn("min-w-0 space-y-0.5", className)} title={tooltip}>
      <span
        className={cn(
          "block text-sm",
          view.hint ? "font-medium" : "truncate",
          muted ? "text-muted-foreground" : "text-destructive"
        )}
      >
        {view.label}
        {view.code != null && view.hint && (
          <span className="ml-1 font-normal text-muted-foreground">({view.code})</span>
        )}
      </span>
      {view.hint && <span className="block text-xs text-muted-foreground line-clamp-3">{view.hint}</span>}
      {view.fixUrl && (
        <a
          href={metaFixUrl(view.fixUrl, { wabaId })}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          Fix in Meta
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      )}
    </div>
  )
}
