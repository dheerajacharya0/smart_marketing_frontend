"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, PhoneOff, RotateCcw } from "lucide-react"
import { toast } from "react-hot-toast"
import { DetailSection } from "@/components/detail-pane"
import { Button } from "@/components/ui/button"
import { queryKeys } from "@/hooks/use-queries"
import { isUnreachable, unreachableExplanation } from "@/lib/contact-reachability"
import { formatOptTimestamp } from "@/lib/contact-consent"
import { getErrorMessage } from "@/lib/errors"
import { markContactReachable, type Contact } from "@/services/api"

/**
 * Shown only while Meta can't deliver to this contact (131026 twice in a row):
 * why campaigns and drips skip them, and a way to include them again.
 */
export function ReachabilityCard({ contact, accountId }: { contact: Contact; accountId: string | null }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  if (!isUnreachable(contact)) return null

  const tryAgain = async () => {
    if (!accountId) return
    setBusy(true)
    try {
      const updated = await markContactReachable(contact.id, accountId)
      queryClient.setQueryData(queryKeys.contact(accountId, contact.id), { ...contact, ...updated })
      toast.success("Campaigns and drips will include this contact again")
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't update the contact"))
    } finally {
      setBusy(false)
    }
  }

  const since = formatOptTimestamp(contact.undeliverableAt)
  return (
    <DetailSection
      title="Not reachable on WhatsApp"
      description={since ? `Last failed ${since}` : "Meta couldn't deliver recent messages"}
      aside={<PhoneOff className="h-5 w-5 shrink-0 text-destructive" aria-hidden />}
    >
      <p className="text-sm text-foreground-secondary">{unreachableExplanation(contact)}</p>
      <p className="mt-2 text-sm text-foreground-secondary">
        You can still reply to them in the inbox. If you know the number works now, include them again. Two more failures
        mark them again.
      </p>
      <Button variant="outline" className="mt-3 h-11 sm:h-10" onClick={tryAgain} disabled={busy || !accountId}>
        {busy ? <Loader2 className="animate-spin" /> : <RotateCcw />} Include in campaigns again
      </Button>
    </DetailSection>
  )
}
