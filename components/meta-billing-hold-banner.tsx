"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "react-hot-toast"
import { AlertTriangle, ExternalLink } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { checkMetaPaymentNow } from "@/lib/meta-payment-check"
import { queryKeys, useWabaHealth } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { META_BILLING_URL, metaFixUrl } from "@/lib/meta-errors"
import { adminMessage } from "@/lib/meta-admin-message"
import { MetaAdminHelp } from "@/components/meta-admin-help"

const COPY = {
  campaign: {
    what: "this campaign",
    rest: "The rest of the campaign is on hold, and everyone Meta rejected is back in the queue.",
    resumed: "Thanks. The campaign resumes within a few seconds.",
  },
  drip: {
    what: "this sequence",
    rest: "Every step is on hold, and anyone whose step Meta rejected is back on that step.",
    resumed: "Thanks. The sequence resumes on its next run.",
  },
} as const

/**
 * Meta refused sends with 131042: the WhatsApp Business account's payment
 * method or tax details are incomplete. The backend holds the campaign or drip
 * sequence (one probe message every 30 minutes) and puts back whoever Meta
 * refused, so nobody is lost while the customer fixes it.
 *
 * "Check again" asks Meta (the number's health_status). If Meta says billing
 * works, the hold lifts on the next dispatcher run; if not, the customer is
 * told so. Only when Meta can't be asked does it record the customer's word,
 * as the button did before (see checkMetaPaymentNow).
 */
export function MetaBillingHoldBanner({
  subject,
  accountId,
  wabaId,
  phoneNumberId,
  onResolved,
}: {
  subject: keyof typeof COPY
  accountId?: string | null
  /** The sender's WhatsApp Business account: the link opens its billing, not the last one used. */
  wabaId?: string | null
  /** The sender, so the message for the admin names the right number. */
  phoneNumberId?: string | null
  onResolved?: () => void
}) {
  const copy = COPY[subject]
  const health = useWabaHealth(accountId)
  const known = health.data?.find((n) => n.wabaId === wabaId)
  // Only the sender itself: another number on the same WABA isn't the one held.
  const sender = phoneNumberId ? health.data?.find((n) => n.phoneNumberId === phoneNumberId) : undefined
  const billingUrl = metaFixUrl(META_BILLING_URL, { wabaId, businessId: known?.businessId })
  const accountName = wabaId ? (known?.wabaName ? `${known.wabaName} (ID ${wabaId})` : `ID ${wabaId}`) : null
  const queryClient = useQueryClient()
  const { mutate, isPending } = useMutation({
    mutationFn: () => checkMetaPaymentNow(accountId as string),
    onSuccess: (status) => {
      queryClient.setQueryData(queryKeys.metaPaymentStatus(accountId ?? ""), status)
      void queryClient.invalidateQueries({ queryKey: queryKeys.wabaHealth(accountId ?? "") })
      if (status.hasPaymentMethod === false) {
        toast.error(
          "Meta still reports a payment problem on this WhatsApp Business account. After you add a card, Meta can take a few minutes to update."
        )
        return
      }
      toast.success(copy.resumed)
      onResolved?.()
    },
    onError: (error) => {
      toast.error(`Couldn't check with Meta: ${getErrorMessage(error)}. Try again in a moment.`)
    },
  })

  return (
    <Alert className="border-destructive/40 bg-destructive-soft">
      <AlertTriangle className="h-4 w-4 text-destructive" />
      <AlertTitle className="text-destructive">Held: Meta refused to bill your messages</AlertTitle>
      <AlertDescription className="text-destructive/80">
        <p>
          Meta rejected messages from {copy.what} (error 131042) because the payment method or tax
          details on your WhatsApp Business account are incomplete. {copy.rest} Nobody has been
          dropped.
        </p>
        <p className="mt-2">
          Complete them in Meta&apos;s billing settings
          {accountName && (
            <>
              {" "}
              for WhatsApp Business account <span className="font-medium">{accountName}</span>
            </>
          )}
          . Only a full admin of the Meta business can. We check with Meta every few minutes and
          resume by ourselves as soon as Meta allows it.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <a href={billingUrl} target="_blank" rel="noopener noreferrer">
              Open Meta billing
              <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden />
            </a>
          </Button>
          {accountId && (
            <Button size="sm" onClick={() => mutate()} disabled={isPending}>
              {isPending ? "Asking Meta…" : "I've fixed it, check again"}
            </Button>
          )}
        </div>
        <MetaAdminHelp
          message={adminMessage({
            number: sender?.displayPhoneNumber ?? "our WhatsApp number",
            wabaId,
            wabaName: known?.wabaName,
            businessName: known?.businessName,
            fixes: [{ label: "Add a working payment method (and tax details)", url: billingUrl ?? META_BILLING_URL }],
          })}
        />
      </AlertDescription>
    </Alert>
  )
}
