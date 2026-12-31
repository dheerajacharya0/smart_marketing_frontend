import type { WhatsappTemplate } from "@/services/api"

/** A review status in Meta's words made plain, and the colour that goes with it. */
const STATUS: Record<string, { label: string; text: string }> = {
  APPROVED: { label: "Approved", text: "text-success" },
  PENDING: { label: "In review", text: "text-warning" },
  IN_APPEAL: { label: "In appeal", text: "text-warning" },
  REJECTED: { label: "Rejected", text: "text-destructive" },
  PAUSED: { label: "Paused", text: "text-info" },
  DISABLED: { label: "Disabled", text: "text-muted-foreground" },
}

export function templateStatus(status: string | undefined): { label: string; text: string } {
  if (!status) return { label: "Status unknown", text: "text-muted-foreground" }
  const words = status.toLowerCase().replace(/_/g, " ")
  return STATUS[status] ?? { label: words.charAt(0).toUpperCase() + words.slice(1), text: "text-muted-foreground" }
}

/** Meta takes changes to these only. */
export const canEditTemplate = (template: WhatsappTemplate) => template.status === "APPROVED" || template.status === "REJECTED"

/**
 * Meta's rejection reason. The templates list gives our stored copy as
 * `rejectedReason`; Meta's own field is `rejected_reason`. "NONE" is no reason.
 */
export function rejectionReason(template: WhatsappTemplate): string | null {
  for (const value of [template.rejectedReason, template.rejected_reason]) {
    if (typeof value === "string" && value.trim() && value.toUpperCase() !== "NONE") return value
  }
  return null
}

/** Its id, or its name while Meta has given none. What its page's address holds. */
export const templateKey = (template: WhatsappTemplate) => template.id || template.name

export const templateBody = (template: WhatsappTemplate) => template.components?.find((c) => c.type === "BODY")
