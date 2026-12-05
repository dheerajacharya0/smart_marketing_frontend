import { checkMetaPayment, confirmMetaPayment, type MetaPaymentStatus } from "@/services/api"

/**
 * "Check again" for Meta billing: ask Meta (the backend reads the number's
 * health_status) instead of taking the customer's word for it.
 *
 * Only when Meta couldn't be asked (the answer didn't come from the health
 * check: unknown, or an older guess from past messages) does it fall back to
 * recording the customer's word, which is what the button did before — a
 * wrong click there still costs nothing, since a fresh refusal from Meta holds
 * sending again.
 */
export async function checkMetaPaymentNow(accountId: string): Promise<MetaPaymentStatus> {
  const status = await checkMetaPayment(accountId)
  if (status.basis === "health") return status
  return confirmMetaPayment(accountId)
}
