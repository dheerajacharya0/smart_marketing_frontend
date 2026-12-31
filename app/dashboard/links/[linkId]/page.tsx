"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { Copy, ExternalLink, Link2, Megaphone, MessageCirclePlus } from "lucide-react"
import { DetailFacts, DetailHeader, DetailMissing, DetailPane, DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { ListIcon } from "@/components/list-pane"
import { Button } from "@/components/ui/button"
import { useAccountId } from "@/hooks/use-account-id"
import { useCampaigns, useTrackedLinks } from "@/hooks/use-queries"
import { copyToClipboard as copy } from "@/lib/copy-to-clipboard"
import { formatDateTime } from "@/lib/format-date"
import { groupOfLink, readableDestination, withoutScheme } from "@/lib/link-groups"
import { readOptInLink } from "@/lib/opt-in-link"
import { OptInScene } from "../opt-in-scene"

const BACK = { back: "/dashboard/links", backLabel: "Back to links" }

/** One link and who tapped it: made by hand, or all of a campaign's links to one address. */
export default function LinkPage() {
  const { linkId } = useParams<{ linkId: string }>()
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const { data, isLoading, refetch } = useTrackedLinks(accountId)
  const { data: campaigns } = useCampaigns(accountId)

  if (!resolved || isLoading) return <DetailSkeleton label="Loading link…" />

  const group = groupOfLink(data?.links ?? [], linkId)
  if (!group) {
    const failed = !data && (accountId || accountError)
    return (
      <DetailMissing
        {...BACK}
        title="Link"
        failed={failed ? "Couldn't load this link. It still works." : null}
        onRetry={() => void (accountId ? refetch() : retryAccount())}
      >
        This link isn&apos;t among your latest {data?.links.length ?? 0}.
      </DetailMissing>
    )
  }

  const optIn = readOptInLink(group.destination)
  const url = group.url

  return (
    <DetailPane
      header={
        <DetailHeader
          {...BACK}
          picture={<ListIcon icon={group.campaignId ? Megaphone : optIn ? MessageCirclePlus : Link2} className="h-10 w-10" />}
          title={optIn ? `Opt-in link, ${optIn.text}` : readableDestination(group.destination)}
          line={`${group.clicks.toLocaleString()} ${group.clicks === 1 ? "click" : "clicks"}`}
          actions={
            url && (
              <Button className="h-11 shrink-0 sm:h-10" onClick={() => void copy(url, "Link")}>
                <Copy /> Copy link
              </Button>
            )
          }
        />
      }
    >
      {url && (
        <DetailSection title="Short link" description="Share this one, so taps are counted.">
          <p className="break-all text-lg">{withoutScheme(url)}</p>
        </DetailSection>
      )}
      <DetailSection title="So far">
        <DetailFacts
          facts={[
            ["Clicks", group.clicks.toLocaleString()],
            ...(group.campaignId
              ? [
                  [
                    "Campaign",
                    <Link
                      key="campaign"
                      href={`/dashboard/campaigns/${group.campaignId}`}
                      className="font-medium text-primary-emphasis underline-offset-4 hover:underline"
                    >
                      {campaigns?.find((c) => c.id === group.campaignId)?.name ?? "Open campaign"}
                    </Link>,
                  ] as const,
                  ["Opened by", `${group.opened.toLocaleString()} of ${group.links.toLocaleString()}`] as const,
                ]
              : []),
            ["Last click", group.lastClickedAt ? formatDateTime(group.lastClickedAt) : "Not clicked yet"],
            ["Created", formatDateTime(group.createdAt)],
          ]}
        />
      </DetailSection>
      {optIn ? (
        <DetailSection title="What they see" description="Your chat, with the word typed. Sending it records their consent.">
          <OptInScene number={`+${optIn.number}`} word={optIn.text} />
        </DetailSection>
      ) : (
        <DetailSection title="Where it goes">
          <a
            href={group.destination}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-start gap-1.5 break-all text-primary-emphasis underline-offset-4 hover:underline"
          >
            {group.destination} <ExternalLink aria-label="(opens in a new tab)" className="mt-1 h-3.5 w-3.5 shrink-0" />
          </a>
        </DetailSection>
      )}
    </DetailPane>
  )
}
