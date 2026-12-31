import type { ReactNode } from "react"
import { Ban, Clock, Megaphone, Pause } from "lucide-react"
import { ListIcon, ListRow } from "@/components/list-pane"
import { Tick } from "@/components/status-pill"
import { campaignSentence } from "@/lib/campaign-stage"
import { campaignTime } from "@/lib/campaign-time"
import { cn } from "@/lib/utils"
import type { Campaign } from "@/services/api"
import { campaignState, STATE_TEXT } from "./campaign-badges"

const PICTURE = { scheduled: Clock, paused: Pause, cancelled: Ban, running: Megaphone, completed: Megaphone }

export function CampaignPicture({ status, className }: { status: Campaign["status"]; className?: string }) {
  return (
    <ListIcon
      icon={PICTURE[status] ?? Megaphone}
      className={cn(status === "running" && "bg-primary-soft text-primary-emphasis", className)}
    />
  )
}

/** One campaign, read as a chat is: its name and time, what happened, and who it was for. */
export function CampaignRow({
  campaign,
  audience,
  active,
  now,
  menu,
}: {
  campaign: Campaign
  audience: string
  active: boolean
  now: number
  menu: ReactNode
}) {
  const at = campaign.startedAt || campaign.scheduledAt || campaign.createdAt
  const state = campaignState(campaign)
  const readRate = campaign.sentCount > 0 ? Math.min(100, Math.round((campaign.readCount / campaign.sentCount) * 100)) : null

  return (
    <ListRow
      href={`/dashboard/campaigns/${campaign.id}`}
      active={active}
      picture={<CampaignPicture status={campaign.status} />}
      title={campaign.name}
      time={campaignTime(at, now)}
      line={
        <>
          {campaign.sentCount > 0 && <Tick state={campaign.deliveredCount > 0 ? "delivered" : "sent"} />}
          <span className="truncate">{campaignSentence(campaign)}</span>
        </>
      }
      aside={
        readRate !== null && <span className="shrink-0 text-xs font-medium tabular-nums text-primary-emphasis">{readRate}% read</span>
      }
      note={
        <>
          {/* Finished is what a campaign is expected to be, so only the others say so. */}
          {campaign.status !== "completed" && <span className={cn("font-medium", STATE_TEXT[state.tone])}>{state.label}, </span>}
          {campaign.failedCount > 0 && (
            <span className="text-destructive">{campaign.failedCount.toLocaleString()} failed, </span>
          )}
          {audience}
        </>
      }
      menu={menu}
    />
  )
}
