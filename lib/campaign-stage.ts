import type { Campaign } from "@/services/api"

/** The campaign that leads the campaigns page: the one sending now, else the last to finish. */
export function featuredCampaign(campaigns: readonly Campaign[]): Campaign | null {
  const at = (iso: string | null) => (iso ? new Date(iso).getTime() || 0 : 0)
  const withSends = campaigns.filter((c) => c.sentCount > 0)
  const running = withSends
    .filter((c) => c.status === "running")
    .sort((a, b) => at(b.startedAt) - at(a.startedAt))[0]
  if (running) return running
  return (
    withSends.filter((c) => c.status === "completed").sort((a, b) => at(b.completedAt) - at(a.completedAt))[0] ?? null
  )
}

export interface CampaignStage {
  label: string
  value: number
  /** Whole percent of messages sent. */
  share: number
}

/** Sent, delivered, read, replied. Replies are left out when the backend didn't send them. */
export function campaignStages(
  c: Pick<Campaign, "sentCount" | "deliveredCount" | "readCount" | "repliedCount">,
): CampaignStage[] {
  const stage = (label: string, value: number): CampaignStage => ({
    label,
    value,
    // Clamped: a late webhook can briefly count more delivered than sent.
    share: c.sentCount > 0 ? Math.min(100, Math.round((value / c.sentCount) * 100)) : 0,
  })
  return [
    stage("Sent", c.sentCount),
    stage("Delivered", c.deliveredCount),
    stage("Read", c.readCount),
    ...(c.repliedCount == null ? [] : [stage("Replied", c.repliedCount)]),
  ]
}

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? "person" : "people"}`

/** What happened to a campaign, in one sentence for its row in the list. */
export function campaignSentence(
  c: Pick<Campaign, "status" | "totalRecipients" | "sentCount" | "deliveredCount" | "readCount" | "repliedCount">,
): string {
  const sentOfTotal = `${c.sentCount.toLocaleString()} of ${c.totalRecipients.toLocaleString()}`
  switch (c.status) {
    case "scheduled":
      return c.totalRecipients > 0
        ? `Going to ${people(c.totalRecipients)}.`
        : "Its audience is picked when it sends."
    case "running":
      return `${sentOfTotal} sent so far.`
    case "paused":
      return `Stopped at ${sentOfTotal}.`
    case "cancelled":
      return c.sentCount > 0 ? `Cancelled after ${sentOfTotal}.` : "Cancelled before anything was sent."
    default:
      return c.sentCount === 0
        ? "Nothing was sent."
        : `Reached ${people(c.deliveredCount)}.${c.repliedCount ? ` ${c.repliedCount.toLocaleString()} replied.` : ""}`
  }
}

export type CampaignSort = "newest" | "read" | "sent" | "name"

/** Sorted copy. A campaign with no read rate yet goes last under "read". */
export function sortCampaigns(campaigns: readonly Campaign[], sort: CampaignSort): Campaign[] {
  const when = (c: Campaign) => new Date(c.startedAt || c.scheduledAt || c.createdAt).getTime() || 0
  const rate = (c: Campaign) => (c.sentCount > 0 ? c.readCount / c.sentCount : -1)
  const by: Record<CampaignSort, (a: Campaign, b: Campaign) => number> = {
    newest: (a, b) => when(b) - when(a),
    read: (a, b) => rate(b) - rate(a),
    sent: (a, b) => b.sentCount - a.sentCount,
    name: (a, b) => a.name.localeCompare(b.name),
  }
  return [...campaigns].sort(by[sort])
}
