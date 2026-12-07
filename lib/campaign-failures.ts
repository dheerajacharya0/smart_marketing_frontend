import type { Campaign, CampaignFailureGroup } from "@/services/api"
import { formatDateTime } from "@/lib/format-date"

/**
 * Wording for the campaign page's "Why messages failed" card and the
 * failure-rate pause. Kept out of the components so it can be tested.
 */

/** What the resend button says, or null when the group can't be resent. */
export function resendLabel(group: CampaignFailureGroup): string | null {
  if (!group.resendable) return null
  const n = group.readyCount
  if (n === 0) return null
  const people = n === 1 ? "1 person" : `${n.toLocaleString()} people`
  // Billing and account problems are fixed by the customer first; the rest
  // (throttling, Meta hiccups, the marketing cap) just needed time.
  return group.category === "billing" || group.category === "account"
    ? `Resend to ${people}`
    : `Retry ${people}`
}

/**
 * The line under a group that is resendable but has some (or all) still
 * waiting, e.g. Meta's marketing limit, retried no sooner than 24h after.
 */
export function waitingNote(group: CampaignFailureGroup): string | null {
  if (!group.resendable || !group.readyAt) return null
  const waiting = group.count - group.readyCount
  if (waiting <= 0) return null
  const at = new Date(group.readyAt)
  if (Number.isNaN(at.getTime())) return null
  const who = waiting === 1 ? "1 more" : `${waiting.toLocaleString()} more`
  return group.readyCount > 0
    ? `${who} can be retried from ${formatDateTime(group.readyAt)}.`
    : `Can be retried from ${formatDateTime(group.readyAt)}, 24 hours after Meta refused.`
}

/** What the confirm dialog warns before a resend. */
export function resendConfirmText(group: CampaignFailureGroup): string {
  const n = group.readyCount
  const them = n === 1 ? "this person" : `these ${n.toLocaleString()} people`
  const fixFirst =
    group.category === "billing" || group.category === "account"
      ? " Fix the problem in Meta first, or they will fail the same way."
      : ""
  return `The campaign's message goes to ${them} again, and the campaign shows as running until they are sent. Meta charges for each delivered message.${fixFirst}`
}

/** Whether the campaign paused itself because most of its messages failed. */
export function isFailurePaused(
  campaign: Pick<Campaign, "status" | "pauseReason">
): boolean {
  return campaign.status === "paused" && campaign.pauseReason === "high_failure_rate"
}

/** The banner's sentence for a failure-rate pause. */
export function failurePauseText(
  campaign: Pick<Campaign, "failedCount" | "deliveredCount">
): string {
  const known = campaign.failedCount + campaign.deliveredCount
  const share = known > 0 ? Math.round((campaign.failedCount / known) * 100) : 0
  return `${campaign.failedCount.toLocaleString()} of ${known.toLocaleString()} messages with a result so far failed (${share}%). Sending more to this list risks your number's quality rating, so the rest are on hold.`
}
