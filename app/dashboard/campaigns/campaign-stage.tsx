"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { StreamPicture } from "@/components/stream-picture"
import { AnimatedNumber } from "@/components/ui/animated-number"
import { Button } from "@/components/ui/button"
import { featuredCampaign, streamStages } from "@/lib/campaign-stage"
import type { Campaign } from "@/services/api"
import { isCampaignDeferred } from "./campaign-badges"

/**
 * The top of the campaigns page: its title and main action, then the campaign
 * that matters now, drawn as threads that fall away from sent to replied.
 */
export function CampaignStage({
  campaigns,
  description,
  action,
  ask,
}: {
  campaigns: Campaign[]
  description: ReactNode
  action: ReactNode
  ask: ReactNode
}) {
  const featured = featuredCampaign(campaigns)
  const sent = campaigns.reduce((n, c) => n + c.sentCount, 0)
  const read = campaigns.reduce((n, c) => n + c.readCount, 0)
  const running = campaigns.filter((c) => c.status === "running").length
  const scheduled = campaigns.filter((c) => c.status === "scheduled").length

  return (
    <section className="stage overflow-hidden rounded-xl shadow-lg">
      {/* Kept low on a phone, so the campaigns themselves start on the first screen. */}
      <div className="flex items-center justify-between gap-4 p-4 sm:items-start sm:gap-5 sm:p-7 lg:px-8">
        <div>
          <h1 className="text-2xl sm:text-3xl">Campaigns</h1>
          <p className="stage-muted mt-2 hidden max-w-[60ch] text-base sm:block">{description}</p>
        </div>
        <div className="shrink-0">{action}</div>
      </div>

      <div className="px-4 pb-4 sm:px-7 sm:pb-8 lg:px-8">{ask}</div>

      {featured && <Featured campaign={featured} />}

      {campaigns.length > 0 && (
        <p className="stage-muted hidden border-t border-stage-paper/15 px-5 py-4 text-sm tabular-nums sm:block sm:px-7 lg:px-8">
          {sent.toLocaleString()} {sent === 1 ? "message" : "messages"} sent across {campaigns.length.toLocaleString()}{" "}
          {campaigns.length === 1 ? "campaign" : "campaigns"}
          {sent > 0 && `, ${Math.round((read / sent) * 100)}% read`}. {running} running, {scheduled} scheduled.
        </p>
      )}
    </section>
  )
}

function Featured({ campaign }: { campaign: Campaign }) {
  const stages = streamStages(campaign)
  const state =
    campaign.status !== "running"
      ? "Your latest finished campaign"
      : isCampaignDeferred(campaign)
        ? "On hold. Open it to see why"
        : `Sending now: ${campaign.sentCount.toLocaleString()} of ${campaign.totalRecipients.toLocaleString()}`

  return (
    <div className="pb-4 sm:pb-6 sm:pt-1">
      <div className="flex items-end justify-between gap-x-4 gap-y-2 px-4 sm:px-7 lg:px-8">
        <div className="min-w-0">
          <h2 className="truncate text-lg sm:text-xl">{campaign.name}</h2>
          <p className="stage-muted text-sm tabular-nums sm:mt-1">{state}</p>
        </div>
        <Button asChild variant="link" className="h-11 shrink-0 px-0 text-stage-paper hover:text-stage-paper">
          <Link href={`/dashboard/campaigns/${campaign.id}`}>
            <span>
              Open<span className="sr-only sm:not-sr-only"> campaign</span>
            </span>
            <ArrowRight />
          </Link>
        </Button>
      </div>

      <StreamPicture stages={stages} className="mt-1 h-20 sm:mt-4 sm:h-44 lg:h-52" />

      <dl className="mt-2 grid sm:mt-4" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
        {stages.map((s) => (
          <div key={s.label} className="flex flex-col px-1 text-center">
            <dt className="stage-muted text-xs sm:text-sm">
              {s.label}
              {s.label !== "Sent" && <span className="hidden tabular-nums sm:block">{s.share}% of sent</span>}
            </dt>
            <dd className="order-first font-mono text-lg font-semibold tabular-nums sm:text-2xl">
              <AnimatedNumber value={s.value} />
            </dd>
          </div>
        ))}
      </dl>
      {campaign.readCount > 0 && campaign.repliedCount != null && campaign.readCount > campaign.repliedCount && (
        <div className="mt-3 px-4 sm:mt-5 sm:px-7 lg:px-8">
          <Button asChild variant="stage-outline" className="h-11 w-full sm:w-auto">
            <Link href={`/dashboard/segments/new?readNoReply=${campaign.id}`}>Reach those who read it but didn&apos;t reply</Link>
          </Button>
        </div>
      )}
    </div>
  )
}
