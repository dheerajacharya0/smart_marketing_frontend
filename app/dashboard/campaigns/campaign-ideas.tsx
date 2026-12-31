"use client"

import Link from "next/link"
import { ArrowRight, Megaphone } from "lucide-react"
import { RestPane } from "@/components/detail-pane"
import { Button } from "@/components/ui/button"
import { Explain } from "@/components/explain"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useCampaigns } from "@/hooks/use-queries"
import { forActiveNumber } from "@/lib/active-number-scope"
import { featuredCampaign } from "@/lib/campaign-stage"
import { AudienceAsk } from "./audience-ask"

/** Beside the list while no campaign is open: a place to start the next one. */
export function CampaignIdeas() {
  const { active, error, pending } = useActiveNumber()
  const { data } = useCampaigns(active?.accountId)
  const latest = featuredCampaign(forActiveNumber(Array.isArray(data) ? data : [], active?.phoneNumberId))
  const quietReaders =
    latest?.repliedCount != null && latest.readCount > latest.repliedCount ? latest.readCount - latest.repliedCount : 0

  return (
    <RestPane
      icon={Megaphone}
      title="Who do you want to reach?"
      description="Describe them and AI finds them in your customers. You see who it picked before anything is sent."
    >
        <div className="mt-6 w-full">
          <AudienceAsk
            disabledReason={
              active
                ? undefined
                : error
                  ? "Couldn't load your WhatsApp number."
                  : pending
                    ? "Loading your WhatsApp number…"
                    : "Connect a WhatsApp number first."
            }
          />
        </div>
        {latest && quietReaders > 0 && (
          <div className="mt-8 w-full rounded-lg bg-card p-4 text-left shadow-xs">
            <p className="text-sm">
              {quietReaders.toLocaleString()} {quietReaders === 1 ? "person" : "people"} read{" "}
              <span className="font-medium">{latest.name}</span> and didn&apos;t reply.
            </p>
            <Button asChild variant="link" className="mt-1 h-auto min-h-11 whitespace-normal px-0 text-left sm:min-h-0">
              <Link href={`/dashboard/segments/new?readNoReply=${latest.id}`}>
                Reach those who read it but didn&apos;t reply <ArrowRight className="shrink-0" />
              </Link>
            </Button>
          </div>
        )}
        <p className="mt-8 text-xs text-foreground-secondary">
          Campaigns go out as approved <Explain term="template">templates</Explain>. People who{" "}
          <Explain term="opt-in">opted out</Explain> are never messaged.
        </p>
    </RestPane>
  )
}
