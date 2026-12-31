"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Link2, Megaphone, MessageCirclePlus, SearchX } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { ListIcon, ListNew, ListPane, ListRow, ListSearch, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { useAccountId } from "@/hooks/use-account-id"
import { useCampaigns, useTrackedLinks } from "@/hooks/use-queries"
import { campaignTime } from "@/lib/campaign-time"
import { groupLinks, groupOfLink, readableDestination, withoutScheme } from "@/lib/link-groups"
import { readOptInLink } from "@/lib/opt-in-link"

/** Every link, with its clicks. Lives in the layout, so scroll and search stay while links open beside it. */
export function LinkSidebar() {
  const pathname = usePathname()
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const { data, isError, refetch } = useTrackedLinks(accountId)
  const { data: campaigns } = useCampaigns(accountId)
  const [query, setQuery] = useState("")
  const now = Date.now()

  const links = data?.links ?? []
  const open = groupOfLink(links, pathname.split("/")[3] ?? "")?.key
  const campaignName = (id: string) => campaigns?.find((c) => c.id === id)?.name ?? "Campaign"
  const groups = groupLinks(links)
  const wanted = query.trim().toLowerCase()
  const shown = groups.filter((g) =>
    `${g.destination} ${g.url ?? ""} ${g.campaignId ? campaignName(g.campaignId) : ""}`.toLowerCase().includes(wanted),
  )

  return (
    <>
      <h1 className="sr-only">Links</h1>
      <ListPane
        top={
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <ListSearch label="Search links" placeholder="Search links" value={query} onChange={setQuery} />
            <ListNew label="New link" href="/dashboard/links/new" />
          </div>
        }
      >
        {!accountId && resolved ? (
          accountError ? (
            <LoadFailed
              className="px-4 py-10"
              message="Couldn't check your linked accounts. Your links still work."
              onRetry={() => void retryAccount()}
            />
          ) : (
            <EmptyState
              plain
              icon={Link2}
              title="No connected account yet"
              description="Connect a WhatsApp number and your links live here."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/whatsapp/new">Connect an account</Link>
                </Button>
              }
            />
          )
        ) : isError && !data ? (
          <LoadFailed
            className="px-4 py-10"
            message="Couldn't load your links. Nothing has been deleted."
            onRetry={() => void refetch()}
          />
        ) : !data ? (
          <ListSkeleton label="Loading links" />
        ) : shown.length > 0 ? (
          <>
            <ul aria-label="Your links">
              {shown.map((group) => {
                const optIn = readOptInLink(group.destination)
                return (
                  <ListRow
                    key={group.key}
                    href={`/dashboard/links/${group.id}`}
                    active={group.key === open}
                    picture={<ListIcon icon={group.campaignId ? Megaphone : optIn ? MessageCirclePlus : Link2} />}
                    title={
                      group.campaignId
                        ? campaignName(group.campaignId)
                        : optIn
                          ? `Opt-in link, ${optIn.text}`
                          : readableDestination(group.destination)
                    }
                    time={campaignTime(group.createdAt, now)}
                    line={
                      <span className="truncate">
                        {group.url ? withoutScheme(group.url) : readableDestination(group.destination)}
                      </span>
                    }
                    aside={`${group.clicks.toLocaleString()} ${group.clicks === 1 ? "click" : "clicks"}`}
                  />
                )
              })}
            </ul>
            {data.total > links.length && !wanted && (
              <p className="p-4 text-center text-xs text-foreground-secondary">
                Your latest {links.length} of {data.total.toLocaleString()} short links. A campaign makes one per person.
              </p>
            )}
          </>
        ) : wanted ? (
          <EmptyState
            plain
            icon={SearchX}
            title="No links match"
            description="Try part of the address, or a campaign's name."
            className="px-4 py-10"
            action={
              <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                Show all links
              </Button>
            }
          />
        ) : (
          <EmptyState
            plain
            icon={Link2}
            title="No links yet"
            description="Make one people can tap to say yes, or turn on link tracking when you send a campaign."
            className="px-4 py-10"
            action={
              <Button variant="outline" asChild>
                <Link href="/dashboard/links/new">New link</Link>
              </Button>
            }
          />
        )}
      </ListPane>
    </>
  )
}
