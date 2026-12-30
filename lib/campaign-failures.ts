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
  if (group.category === "billing" || group.category === "account") return `Resend to ${people}`
  // Some of the ones this would send already failed the same way after a
  // retry: still allowed, but not presented as the obvious next step.
  return readyRepeats(group) > 0 ? `Retry ${people} anyway` : `Retry ${people}`
}

/** Everyone in the group who still hasn't got the message. */
function open(group: CampaignFailureGroup): number {
  return Math.max(0, group.count - (group.receivedCount ?? 0))
}

/** Under a group where another campaign has since reached some people, or null. */
export function receivedNote(group: CampaignFailureGroup): string | null {
  const n = Math.min(group.receivedCount ?? 0, group.count)
  if (n === 0) return null
  return n === 1
    ? "1 person got this template from another campaign since, so they aren't sent it again."
    : `${n.toLocaleString()} people got this template from another campaign since, so they aren't sent it again.`
}

/** How many in the group failed again after already being resent. */
function repeats(group: CampaignFailureGroup): number {
  return group.resendable ? Math.min(group.repeatCount ?? 0, open(group)) : 0
}

/**
 * Of the ones a resend would send now, how many were already resent. A
 * backend from before `readyRepeatCount` only gives the group total, which is
 * the best guess then.
 */
function readyRepeats(group: CampaignFailureGroup): number {
  if (!group.resendable) return 0
  return Math.min(group.readyRepeatCount ?? repeats(group), group.readyCount)
}

/**
 * The warning under a group where some failed again after a retry, or null.
 * For Meta's marketing limit a second refusal means Meta still judges these
 * people unlikely to engage, and Meta's docs say repeated resends to a capped
 * person cause more failures; time alone won't fix it.
 */
export function repeatWarning(group: CampaignFailureGroup): string | null {
  return warningFor(group, repeats(group), open(group))
}

/** The repeat warning for `n` of `total` people. */
function warningFor(group: CampaignFailureGroup, n: number, total: number): string | null {
  if (n === 0) return null
  const who =
    n === total
      ? n === 1
        ? "This person was"
        : `All ${n.toLocaleString()} were`
      : `${n.toLocaleString()} of these ${n === 1 ? "was" : "were"}`
  if (group.category === "marketing_limit") {
    return `${who} already retried and Meta refused again. Meta keeps holding back marketing to people it expects won't engage, and repeated retries can keep them blocked longer. Reach them with a message they start instead, such as a click-to-WhatsApp ad or a QR code.`
  }
  return `${who} already retried and failed the same way again. Retrying without changing anything will likely fail again.`
}

/**
 * The line under a group that is resendable but has some (or all) still
 * waiting, e.g. Meta's marketing limit, retried no sooner than 24h after.
 */
export function waitingNote(group: CampaignFailureGroup): string | null {
  if (!group.resendable || !group.readyAt) return null
  const waiting = open(group) - group.readyCount
  if (waiting <= 0) return null
  const at = new Date(group.readyAt)
  if (Number.isNaN(at.getTime())) return null
  const who = waiting === 1 ? "1 more" : `${waiting.toLocaleString()} more`
  return group.readyCount > 0
    ? `${who} can be retried from ${formatDateTime(group.readyAt)}.`
    : `Can be retried from ${formatDateTime(group.readyAt)}, 24 hours after Meta refused.`
}

/**
 * On a campaign with automatic retry: the line saying Meta's marketing-limit
 * failures that were never resent will go once more by themselves, replacing
 * the waiting note. Null when it doesn't apply.
 */
export function autoRetryNote(
  group: CampaignFailureGroup,
  autoRetry: boolean | undefined,
  now: number = Date.now()
): string | null {
  if (!autoRetry || group.category !== "marketing_limit" || !group.resendable) return null
  const pending = open(group) - repeats(group)
  if (pending <= 0) return null
  const who = pending === 1 ? "1 person" : `${pending.toLocaleString()} people`
  const at = group.autoRetryAt ? new Date(group.autoRetryAt) : null
  return at && !Number.isNaN(at.getTime()) && at.getTime() > now
    ? `Automatic retry is on: ${who} will be sent again from ${formatDateTime(group.autoRetryAt!)}, 24 hours after Meta refused.`
    : `Automatic retry is on: ${who} will be sent again shortly.`
}

/** What the confirm dialog warns before a resend. */
export function resendConfirmText(group: CampaignFailureGroup): string {
  const n = group.readyCount
  const them = n === 1 ? "this person" : `these ${n.toLocaleString()} people`
  const fixFirst =
    group.category === "billing" || group.category === "account"
      ? " Fix the problem in Meta first, or they will fail the same way."
      : ""
  // Only about the people this resend sends, not repeats still waiting.
  const warning = warningFor(group, readyRepeats(group), n)
  const again = warning ? ` ${warning}` : ""
  return `The campaign's message goes to ${them} again, and the campaign shows as running until they are sent. Meta charges for each delivered message.${fixFirst}${again}`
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
