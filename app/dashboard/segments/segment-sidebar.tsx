"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { PencilLine, SearchX, Sparkles, UsersRound } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { Explain } from "@/components/explain"
import { ListIcon, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { useAccountId } from "@/hooks/use-account-id"
import { useCampaigns, useSegments } from "@/hooks/use-queries"
import { useFormDraftIds } from "@/hooks/use-form-draft"
import { segmentDraftId } from "@/lib/form-drafts"
import { describeGroup } from "@/lib/segment-rules"
import { useSegmentActions } from "./use-segment-actions"
import { useSegmentsBlocked } from "./use-segments-blocked"

/** Every saved group. Lives in the layout, so scroll and search stay while groups open beside it. */
export function SegmentSidebar() {
  const pathname = usePathname()
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const blocked = useSegmentsBlocked()
  const { data: segments, isError, refetch } = useSegments(accountId)
  const { data: campaigns } = useCampaigns(accountId)
  const actions = useSegmentActions(accountId)
  const drafts = useFormDraftIds()
  const [query, setQuery] = useState("")

  const wanted = query.trim().toLowerCase()
  const shown = segments?.filter((s) => `${s.name} ${s.description ?? ""}`.toLowerCase().includes(wanted))
  const campaignName = (id: string) => campaigns?.find((c) => c.id === id)?.name

  return (
    <>
      <h1 className="sr-only">Segments</h1>
      <ListPane
        top={
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <ListSearch label="Search segments" placeholder="Search segments" value={query} onChange={setQuery} />
            <ListNew label="New segment" href="/dashboard/segments/new" disabledReason={blocked} />
          </div>
        }
      >
        {/* On a computer this is already beside the list. */}
        {!wanted && accountId && (
          <ListShortcut icon={Sparkles} href="/dashboard/segments/start" className="lg:hidden">
            Describe who you want
          </ListShortcut>
        )}
        {!wanted && accountId && drafts.has(segmentDraftId(accountId)) && (
          <ListShortcut icon={PencilLine} href="/dashboard/segments/new" active={pathname === "/dashboard/segments/new"}>
            Unfinished segment
          </ListShortcut>
        )}
        {!accountId && resolved ? (
          accountError ? (
            <LoadFailed
              className="px-4 py-10"
              message="Couldn't check your linked accounts. Your segments are safe."
              onRetry={() => void retryAccount()}
            />
          ) : (
            <EmptyState
              plain
              icon={UsersRound}
              title="No connected account yet"
              description="A segment filters the customers of a connected account. Link one and your segments live here."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/whatsapp/new">Connect an account</Link>
                </Button>
              }
            />
          )
        ) : isError && !segments ? (
          <LoadFailed className="px-4 py-10" message="Couldn't load your segments." onRetry={() => void refetch()} />
        ) : !segments || !shown ? (
          <ListSkeleton label="Loading segments" />
        ) : shown.length > 0 ? (
          <ul aria-label="Your segments">
            {shown.map((segment) => (
              <ListRow
                key={segment.id}
                href={`/dashboard/segments/${segment.id}`}
                active={pathname.startsWith(`/dashboard/segments/${segment.id}`)}
                picture={<ListIcon icon={UsersRound} />}
                title={segment.name}
                line={`${segment.memberCount.toLocaleString()} ${segment.memberCount === 1 ? "person" : "people"}`}
                note={
                  <>
                    {accountId && drafts.has(segmentDraftId(accountId, segment.id)) && (
                      <span className="text-primary-emphasis">Draft, </span>
                    )}
                    {segment.description ||
                      (segment.type === "static" || !segment.rules
                        ? "Fixed list"
                        : `Everyone who: ${describeGroup(segment.rules, campaignName)}`)}
                  </>
                }
                menu={
                  <ListRowMenu label={`Actions for ${segment.name}`} busy={actions.busyId === segment.id}>
                    {actions.menu(segment)}
                  </ListRowMenu>
                }
              />
            ))}
          </ul>
        ) : wanted ? (
          <EmptyState
            plain
            icon={SearchX}
            title="No segments match"
            description="Try part of its name."
            className="px-4 py-10"
            action={
              <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                Show all segments
              </Button>
            }
          />
        ) : (
          <EmptyState
            plain
            icon={UsersRound}
            title="No segments yet"
            description={
              <>
                A segment is a saved group: by labels, <Explain term="attribute">attributes</Explain>, how lately they wrote,
                or what they did with a campaign.
              </>
            }
            className="px-4 py-10"
            action={
              <Button variant="outline" asChild>
                <Link href="/dashboard/segments/new">New segment</Link>
              </Button>
            }
          />
        )}
      </ListPane>
      {actions.dialogs}
    </>
  )
}
