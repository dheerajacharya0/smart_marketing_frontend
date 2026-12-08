import type { WhatsappTemplate } from "@/services/api"
import { digitsOf } from "@/lib/phone-number"
import { EMPTY_TEMPLATE_INPUTS, templateInputProblems, templateSpec } from "@/lib/template-spec"

/**
 * Meta creates this template in every new WhatsApp Business account, already
 * approved and with nothing to fill in, so a brand-new number can send one.
 */
export const META_SAMPLE_TEMPLATE = "hello_world"

/**
 * The template the onboarding test send uses: an approved one that needs no
 * values (no variables, no header media), so the person only types their own
 * number. Meta's hello_world first, then the first other such template.
 * Null when none qualifies.
 */
export function pickTestTemplate(templates: WhatsappTemplate[] | null | undefined): WhatsappTemplate | null {
  if (!Array.isArray(templates)) return null
  const ready = templates.filter(
    (t) => t.status === "APPROVED" && templateInputProblems(templateSpec(t), EMPTY_TEMPLATE_INPUTS).length === 0,
  )
  return ready.find((t) => t.name === META_SAMPLE_TEMPLATE) ?? ready[0] ?? null
}

/**
 * Whether the recipient is the business number itself. A number can't message
 * itself on WhatsApp, and the test is meant to land on the person's own phone.
 */
export function isBusinessNumber(recipientDigits: string, businessNumber: string | null | undefined): boolean {
  if (!businessNumber) return false
  const business = digitsOf(businessNumber)
  return business.length > 0 && digitsOf(recipientDigits) === business
}
