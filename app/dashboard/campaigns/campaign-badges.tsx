"use client"

import { Badge } from "@/components/ui/badge"
import type { Campaign, CampaignStatus, CampaignRecipientStatus } from "@/services/api"

/**
 * A `running` campaign that the dispatcher can't currently send from — the
 * number hit its messaging-tier daily cap. Status stays `running`
 * server-side, so this is checked separately from `status`.
 *
 * `deferredReason` can also be `"insufficient_balance"` in the type, but the
 * backend's own enforcement switch is permanently off since flat pricing
 * shipped 2026-10-10 (`billing.service.ts`'s `enforcementEnabled` always
 * returns `false`) — nothing can produce that value on a new deferral, and
 * any campaign still ticking self-clears it on its next dispatch pass. Kept
 * handled below, not removed, for the same reason the backend kept it: an
 * already-stale row from before the cutover should still render something
 * sane rather than hit an unhandled case.
 */
export function isCampaignDeferred(campaign: Pick<Campaign, "status" | "deferredReason">): boolean {
  return campaign.status === "running" && Boolean(campaign.deferredReason)
}

type StateTone = "danger" | "warning" | "info" | "success" | "plain" | "quiet"

/** What a campaign is doing, in a word or two, and how loudly to say it. */
export function campaignState({
  status,
  deferredReason,
  pauseReason,
}: Pick<Campaign, "status" | "deferredReason" | "pauseReason">): { label: string; tone: StateTone } {
  // Paused by the failure-rate rule, not by a person: red, so it reads as a
  // problem to look at rather than a choice someone made.
  if (status === "paused" && pauseReason === "high_failure_rate") return { label: "Paused: most failing", tone: "danger" }
  // A deferred campaign is still `running`, but calling something that is
  // sending nothing "Running" reads as a lie.
  if (status === "running" && deferredReason) {
    switch (deferredReason) {
      case "meta_blocked":
        return { label: "Held: Meta blocking", tone: "danger" }
      case "meta_payment":
        return { label: "Held: Meta billing", tone: "danger" }
      case "template_paused":
        return { label: "Waiting: template paused", tone: "warning" }
      // Only a stale pre-cutover row can have this (see isCampaignDeferred).
      case "insufficient_balance":
        return { label: "Paused on billing", tone: "danger" }
      default:
        return { label: "Waiting on daily limit", tone: "warning" }
    }
  }
  switch (status) {
    case "scheduled":
      return { label: "Scheduled", tone: "info" }
    case "running":
      return { label: "Running", tone: "warning" }
    case "paused":
      return { label: "Paused", tone: "plain" }
    case "completed":
      return { label: "Completed", tone: "success" }
    case "cancelled":
      return { label: "Cancelled", tone: "quiet" }
    default:
      return { label: status, tone: "quiet" }
  }
}

const BADGE_TONE: Record<StateTone, string> = {
  danger: "bg-destructive-soft text-destructive hover:bg-destructive-soft",
  warning: "bg-warning-soft text-warning hover:bg-warning-soft",
  info: "bg-info-soft text-info hover:bg-info-soft",
  success: "bg-success-soft text-success hover:bg-success-soft",
  plain: "bg-muted text-foreground hover:bg-muted",
  quiet: "bg-muted text-muted-foreground hover:bg-muted",
}

export const STATE_TEXT: Record<StateTone, string> = {
  danger: "text-destructive",
  warning: "text-warning",
  info: "text-info",
  success: "text-success",
  plain: "text-foreground",
  quiet: "text-muted-foreground",
}

export function CampaignStatusBadge(props: {
  status: CampaignStatus
  deferredReason?: Campaign["deferredReason"]
  pauseReason?: Campaign["pauseReason"]
}) {
  const { label, tone } = campaignState(props)
  return <Badge className={BADGE_TONE[tone]}>{label}</Badge>
}

export function RecipientStatusBadge({ status }: { status: CampaignRecipientStatus }) {
  switch (status) {
    case "pending":
      return <Badge variant="outline">Pending</Badge>
    case "sent":
      return (
        <Badge className="bg-info-soft text-info hover:bg-info-soft">
          Sent
        </Badge>
      )
    case "delivered":
      return (
        <Badge className="bg-success-soft text-success hover:bg-success-soft">
          Delivered
        </Badge>
      )
    case "read":
      return (
        <Badge className="bg-success-soft text-success hover:bg-success-soft">
          Read
        </Badge>
      )
    case "failed":
      return (
        <Badge className="bg-destructive-soft text-destructive hover:bg-destructive-soft">
          Failed
        </Badge>
      )
    case "skipped":
      return <Badge variant="secondary">Skipped</Badge>
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}

/**
 * A campaign still changes server-side only in these states — used to decide
 * polling. `paused` is excluded on purpose: nothing moves until a human resumes
 * it, so polling it is a request per interval that can never return news.
 */
export function isCampaignActive(status: CampaignStatus | undefined): boolean {
  return status === "scheduled" || status === "running"
}

/** States a campaign can still be stopped or restarted from. */
export function canPauseCampaign(status: CampaignStatus | undefined): boolean {
  return status === "scheduled" || status === "running"
}

export function canResumeCampaign(status: CampaignStatus | undefined): boolean {
  return status === "paused"
}

/** `paused` is cancellable directly — no need to resume first just to stop it. */
export function canCancelCampaign(status: CampaignStatus | undefined): boolean {
  return status === "scheduled" || status === "running" || status === "paused"
}
