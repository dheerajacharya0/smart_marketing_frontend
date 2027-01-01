import type { WhatsappFlowStatus } from "@/services/api"

/**
 * Meta's status, mirrored rather than tracked by us. Meta slows or blocks a
 * form without telling us, so ours can be old until someone checks.
 */
const STATUS: Record<WhatsappFlowStatus, { label: string; tone?: string; hint: string }> = {
  DRAFT: { label: "Draft", hint: "You can change it, and only your own testers can get it until you publish it." },
  PUBLISHED: { label: "Live", tone: "text-success", hint: "Live. Publishing froze its design, so a change means a new form." },
  DEPRECATED: { label: "Retired", hint: "It can't be sent any more." },
  BLOCKED: {
    label: "Blocked by Meta",
    tone: "text-destructive",
    hint: "Meta has stopped it from being delivered. Your WhatsApp Manager says why.",
  },
  THROTTLED: {
    label: "Slowed by Meta",
    tone: "text-warning",
    hint: "Meta is limiting its delivery, usually after quality or error signals.",
  },
}

export function formStatus(status: WhatsappFlowStatus): { label: string; tone?: string; hint: string } {
  return STATUS[status] ?? { label: status, hint: "" }
}

export const categoryNames = (categories: readonly string[]) => {
  const names = categories.map((c) => c.replace(/_/g, " ").toLowerCase()).join(", ")
  return names && names[0].toUpperCase() + names.slice(1)
}
