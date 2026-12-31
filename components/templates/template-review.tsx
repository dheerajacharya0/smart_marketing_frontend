import { Sparkles } from "lucide-react"
import { DetailSection } from "@/components/detail-pane"
import { Button } from "@/components/ui/button"
import { rejectionReason } from "@/lib/template-status"
import type { WhatsappTemplate } from "@/services/api"

const MEANS: Record<string, string> = {
  PENDING: "Meta is looking at it, usually for minutes. It can be sent as soon as it is approved, and this page updates itself.",
  IN_APPEAL: "Meta is looking at it again after an appeal.",
  PAUSED: "Meta paused it because people blocked or reported it. It can't be sent until Meta resumes it.",
  DISABLED: "Meta turned it off for good. It can't be sent any more.",
}

/** What Meta's review means for this template. Nothing to say about an approved one. */
export function TemplateReview({
  template,
  onFix,
}: {
  template: WhatsappTemplate
  /** Offered on a rejected template: the AI suggests what to change. */
  onFix?: () => void
}) {
  const status = template.status ?? ""
  if (status !== "REJECTED") {
    return MEANS[status] ? (
      <DetailSection>
        <p className="text-sm text-foreground-secondary">{MEANS[status]}</p>
      </DetailSection>
    ) : null
  }
  // Only a rejected template has a cause to show: a paused or pending one can
  // still carry an old reason.
  const reason = rejectionReason(template)
  return (
    <DetailSection
      title={reason ? `Rejected: ${reason.toLowerCase().replace(/_/g, " ")}` : "Rejected"}
      description="It can't be sent. Change it and Meta reviews it again."
    >
      {onFix && (
        <Button className="h-11 sm:h-10" onClick={onFix}>
          <Sparkles /> Fix with AI
        </Button>
      )}
    </DetailSection>
  )
}
