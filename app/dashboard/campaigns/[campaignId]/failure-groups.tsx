"use client"

import { useState } from "react"
import { AlertTriangle, ExternalLink, RotateCw } from "lucide-react"
import { toast } from "react-hot-toast"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { getErrorMessage } from "@/lib/errors"
import {
  autoRetryNote,
  failurePauseText,
  isFailurePaused,
  repeatWarning,
  receivedNote,
  resendConfirmText,
  resendLabel,
  waitingNote,
} from "@/lib/campaign-failures"
import { resendCampaignFailures, type Campaign, type CampaignFailureGroup } from "@/services/api"

/**
 * "Why messages failed": the campaign's failures grouped by Meta's reason,
 * each with what it means, where to fix it, and a resend for the reasons a
 * later send can get past (billing fixed, throttling over, Meta's 24h
 * marketing cap passed). Renders nothing when nothing failed.
 */
export function CampaignFailureGroups({
  campaign,
  accountId,
  groups,
  onResent,
}: {
  campaign: Pick<Campaign, "id" | "status" | "autoRetryMarketingLimit">
  accountId: string | null
  groups: CampaignFailureGroup[] | undefined
  onResent: () => void
}) {
  const [confirming, setConfirming] = useState<CampaignFailureGroup | null>(null)
  const [sending, setSending] = useState(false)

  if (!groups || groups.length === 0) return null
  // Scheduled and cancelled campaigns can't resend (the server refuses too).
  const canResend = ["running", "paused", "completed"].includes(campaign.status)

  const resend = async (group: CampaignFailureGroup) => {
    if (!accountId || group.code == null) return
    setSending(true)
    try {
      const { resent } = await resendCampaignFailures(campaign.id, accountId, group.code)
      toast.success(resent === 1 ? "1 message queued again" : `${resent.toLocaleString()} messages queued again`)
      onResent()
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't resend these messages"))
    } finally {
      setSending(false)
      setConfirming(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Why messages failed</CardTitle>
        <CardDescription>Grouped by Meta&apos;s reason. Each recipient&apos;s own error is in the Failed tab below.</CardDescription>
      </CardHeader>
      <CardContent className="divide-y">
        {groups.map((group) => {
          const label = canResend ? resendLabel(group) : null
          const auto = canResend ? autoRetryNote(group, campaign.autoRetryMarketingLimit) : null
          const waiting = canResend && !auto ? waitingNote(group) : null
          const repeated = canResend ? repeatWarning(group) : null
          const received = receivedNote(group)
          return (
            <div
              key={group.code ?? "other"}
              className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{group.label}</span>
                  <Badge variant="secondary">{group.count.toLocaleString()}</Badge>
                  {group.code != null && (
                    <span className="text-xs text-muted-foreground">Meta code {group.code}</span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{group.hint}</p>
                {received && <p className="text-xs text-muted-foreground">{received}</p>}
                {auto && <p className="text-xs text-muted-foreground">{auto}</p>}
                {waiting && <p className="text-xs text-muted-foreground">{waiting}</p>}
                {repeated && (
                  <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{repeated}</span>
                  </p>
                )}
                {group.fixUrl && (
                  <a
                    href={group.fixUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                  >
                    Open on Meta <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
              {label && (
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  disabled={sending || !accountId}
                  onClick={() => setConfirming(group)}
                >
                  <RotateCw className="mr-1.5 h-3.5 w-3.5" />
                  {label}
                </Button>
              )}
            </div>
          )
        })}
      </CardContent>

      <AlertDialog open={confirming != null} onOpenChange={(open) => !open && !sending && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirming ? resendLabel(confirming) : ""}?</AlertDialogTitle>
            <AlertDialogDescription>{confirming ? resendConfirmText(confirming) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Not now</AlertDialogCancel>
            <AlertDialogAction
              disabled={sending}
              onClick={(e) => {
                // Stay open until the request settles; resend() closes it.
                e.preventDefault()
                if (confirming) void resend(confirming)
              }}
            >
              {sending ? "Queuing…" : "Send again"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

/** Shown while the campaign has paused itself because most messages failed. */
export function FailurePauseBanner({
  campaign,
}: {
  campaign: Pick<Campaign, "status" | "pauseReason" | "failedCount" | "deliveredCount">
}) {
  if (!isFailurePaused(campaign)) return null
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>Paused automatically: most messages are failing</AlertTitle>
      <AlertDescription className="space-y-1">
        <p>{failurePauseText(campaign)}</p>
        <p>
          See why below. Resume to carry on anyway (it won&apos;t pause for this again), or cancel to skip the
          rest.
        </p>
      </AlertDescription>
    </Alert>
  )
}
