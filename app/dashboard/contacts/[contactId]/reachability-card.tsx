"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, PhoneOff, RotateCcw } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base text-destructive">
          <PhoneOff className="h-4 w-4" aria-hidden />
          Not reachable on WhatsApp
        </CardTitle>
        <CardDescription>{since ? `Last failed ${since}` : "Meta couldn't deliver recent messages"}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{unreachableExplanation(contact)}</p>
        <p className="text-xs text-muted-foreground">
          You can still reply to them in the inbox. If you know the number works now, include them again; two
          more failures mark them again.
        </p>
        <Button variant="outline" size="sm" onClick={tryAgain} disabled={busy || !accountId}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          Include in campaigns again
        </Button>
      </CardContent>
    </Card>
  )
}
