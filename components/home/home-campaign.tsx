"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"

import { CampaignMessage } from "@/app/dashboard/campaigns/[campaignId]/campaign-message"
import { CampaignResults, RESULT_ICON, type ResultRow } from "@/app/dashboard/campaigns/[campaignId]/campaign-results"
import { campaignState } from "@/app/dashboard/campaigns/campaign-badges"
import { CampaignPicture } from "@/app/dashboard/campaigns/campaign-row"
import { DetailHeader } from "@/components/detail-pane"
import { Tick } from "@/components/status-pill"
import { Button } from "@/components/ui/button"
import { useWhatsappTemplates } from "@/hooks/use-queries"
import { cn } from "@/lib/utils"
import type { Campaign } from "@/services/api"

/** A campaign as the message it sent, and how far it got, like WhatsApp's "Message info". */
export function HomeCampaign({ campaign, accountId }: { campaign: Campaign; accountId: string }) {
  const router = useRouter()
  const { data: templates, isLoading } = useWhatsappTemplates(accountId, campaign.wabaId)
  const template = templates?.find((t) => t.name === campaign.templateName && t.language === campaign.templateLanguage)
  const page = `/dashboard/campaigns/${campaign.id}`

  const row = (key: "read" | "replied", label: string, value: number, icon: ResultRow["icon"]): ResultRow => ({
    key,
    label,
    value,
    icon,
    share: `${campaign.sentCount > 0 ? Math.min(100, Math.round((value / campaign.sentCount) * 100)) : 0}% of sent`,
    onOpen: value > 0 ? () => router.push(`${page}?people=${key}`) : undefined,
  })
  const rows: ResultRow[] = [
    {
      key: "delivered",
      label: "Delivered",
      value: campaign.deliveredCount,
      icon: <Tick state="delivered" />,
      share: `of ${campaign.sentCount.toLocaleString()} sent`,
    },
    row("read", "Read", campaign.readCount, <Tick state="read" />),
    row("replied", "Replied", campaign.repliedCount ?? 0, RESULT_ICON.replied),
  ]

  return (
    <div className="flex h-full flex-col">
      <DetailHeader
        back="/dashboard"
        backLabel="Back to Home"
        titleBelow
        picture={<CampaignPicture status={campaign.status} className={cn("h-10 w-10", campaign.sentCount > 0 && "bg-primary text-primary-foreground")} />}
        title={campaign.name}
        line={
          campaign.sentCount > 0
            ? `Sent to ${campaign.sentCount.toLocaleString()} ${campaign.sentCount === 1 ? "customer" : "customers"}`
            : campaignState(campaign).label
        }
        actions={
          <Button asChild variant="outline" className="h-11 shrink-0 rounded-full px-3 sm:h-10 sm:px-4">
            <Link href={page}>
              <span className="sm:hidden">Open</span>
              <span className="max-sm:hidden">Open campaign</span>
            </Link>
          </Button>
        }
      />
      <div className="chat-thread-ground min-h-0 flex-1 overflow-y-auto">
        <CampaignMessage campaign={campaign} template={template} loading={isLoading} />
        {campaign.sentCount > 0 && (
          <div className="px-4 pb-6 sm:px-6">
            <div className="mx-auto flex max-w-3xl justify-end pr-2">
              <div className="w-full max-w-sm rounded-lg bg-card px-4 py-1 shadow-xs">
                <CampaignResults rows={rows} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
