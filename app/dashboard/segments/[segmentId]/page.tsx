"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { ChevronLeft, ChevronRight, Loader2, Megaphone, MoreVertical, Plus, UsersRound, X } from "lucide-react"
import { toast } from "react-hot-toast"
import { ContactPicker } from "@/components/contact-picker"
import { DetailHeader, DetailMissing, DetailPane, DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { ListIcon, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { PersonRow } from "@/components/person-row"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAccountId } from "@/hooks/use-account-id"
import { useRealPage } from "@/hooks/use-real-page"
import { queryKeys, useAds, useCampaigns, useSegment, useSegmentContacts } from "@/hooks/use-queries"
import { AD_PICKER_DAYS, adNameResolver } from "@/lib/ads"
import { contactLabel } from "@/lib/contact-name"
import { getErrorMessage, isGone } from "@/lib/errors"
import { describeCondition } from "@/lib/segment-rules"
import {
  addSegmentMembers,
  isSegmentGroup,
  removeSegmentMembers,
  type Campaign,
  type Contact,
  type SegmentRules,
} from "@/services/api"
import { useSegmentActions } from "../use-segment-actions"

const PAGE_SIZE = 20

/**
 * Renders a rule tree as nested badge rows. Indentation carries the grouping:
 * flattening "(A and B) or C" into one line of badges would read as three
 * conditions joined by a single operator, which is a different audience.
 */
function RulesTree({
  group,
  campaignName,
  adName,
  depth = 0,
}: {
  group: SegmentRules
  campaignName: (id: string) => string | undefined
  adName?: (adKey: string) => string | undefined
  depth?: number
}) {
  const joiner = group.combinator === "and" ? "AND" : "OR"
  return (
    <div className={depth > 0 ? "rounded-md border border-dashed p-2" : ""}>
      <div className="flex flex-wrap items-center gap-2">
        {group.conditions.map((node, i) => (
          <span key={i} className="flex items-center gap-2">
            {i > 0 && <span className="text-xs font-semibold text-muted-foreground">{joiner}</span>}
            {isSegmentGroup(node) ? (
              <RulesTree group={node} campaignName={campaignName} adName={adName} depth={depth + 1} />
            ) : (
              <Badge variant="outline" className="text-sm font-normal py-1">
                {describeCondition(node, campaignName, adName)}
              </Badge>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
export default function SegmentDetailPage() {
  const params = useParams<{ segmentId: string }>()
  const segmentId = params.segmentId
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const actions = useSegmentActions(accountId)

  const queryClient = useQueryClient()
  const [offset, setOffset] = useState(0)
  const [showAddMembers, setShowAddMembers] = useState(false)
  const [pendingIds, setPendingIds] = useState<string[]>([])
  const [isAdding, setIsAdding] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const {
    data: segment,
    isLoading,
    error: segmentError,
    refetch: refetchSegment,
  } = useSegment(accountId, segmentId)

  // Campaign names for the rule chips ("replied to July Promo within 7 days").
  // Shares the campaigns list cache with /dashboard/campaigns, so arriving from
  // there costs nothing.
  const { data: campaignsData } = useCampaigns(accountId)
  const campaigns: Campaign[] = Array.isArray(campaignsData) ? campaignsData : []
  // Ad names for "messaged from the ad …" chips; only fetched when a rule names one.
  const { data: adsData } = useAds(accountId, AD_PICKER_DAYS, Boolean(segment?.rules && JSON.stringify(segment.rules).includes('"type":"ad"')))

  const {
    data: membersPage,
    isLoading: membersLoading,
    error: membersError,
    refetch: refetchMembers,
  } = useSegmentContacts(accountId, segmentId, { limit: PAGE_SIZE, offset })
  const members: Contact[] = Array.isArray(membersPage?.items) ? membersPage.items : []
  const membersTotal = membersPage?.total ?? 0
  useRealPage({ offset, setOffset, pageSize: PAGE_SIZE, total: membersPage?.total }, ["segment-contacts", accountId, segmentId])

  // Every page of the membership, not just the one on screen: removing a
  // contact shifts every page after it, so patching the current one would leave
  // the rest stale behind it.
  const invalidateMembers = useCallback(() => {
    if (!accountId) return
    queryClient.invalidateQueries({ queryKey: ["segment-contacts", accountId, segmentId] })
    // The counts here and in the list beside it.
    queryClient.invalidateQueries({ queryKey: queryKeys.segments(accountId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.segment(accountId, segmentId) })
  }, [queryClient, accountId, segmentId])

  // Static membership edits. Both calls are rejected server-side on a dynamic
  // segment, so the controls only render for a static one.
  const handleAddMembers = async () => {
    if (!accountId || pendingIds.length === 0) return
    setIsAdding(true)
    try {
      const res = await addSegmentMembers(segmentId, accountId, pendingIds)
      toast.success(
        res.skipped
          ? `Added ${res.added}, skipped ${res.skipped} already on the list`
          : `Added ${res.added} contact${res.added === 1 ? "" : "s"}`
      )
      setShowAddMembers(false)
      setPendingIds([])
      invalidateMembers()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to add contacts")
    } finally {
      setIsAdding(false)
    }
  }

  const handleRemoveMember = async (contact: Contact) => {
    if (!accountId) return
    setRemovingId(contact.id)
    try {
      await removeSegmentMembers(segmentId, accountId, [contact.id])
      toast.success(`Removed ${contactLabel(contact.name, contact.waId)}`)
      // The last one on a page takes the page with them.
      if (members.length === 1 && offset > 0) setOffset(offset - PAGE_SIZE)
      invalidateMembers()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to remove contact")
    } finally {
      setRemovingId(null)
    }
  }

  if (!resolved || isLoading) return <DetailSkeleton label="Loading segment…" />

  // A load failure and a deleted segment are different answers: a segment is an
  // audience definition someone may be about to rebuild by hand.
  if (!segment || isGone(segmentError)) {
    const failed = accountError || (segmentError && !isGone(segmentError))
    return (
      <DetailMissing
        back="/dashboard/segments"
        backLabel="Back to segments"
        title="Segment"
        failed={failed ? "Couldn't load this segment." : null}
        onRetry={() => void (accountId ? refetchSegment() : retryAccount())}
      >
        Segment not found.
      </DetailMissing>
    )
  }

  const campaignName = (id: string) => campaigns.find((c) => c.id === id)?.name
  const isStatic = segment.type === "static"
  const busy = actions.busyId === segment.id
  const people = `${segment.memberCount.toLocaleString()} ${segment.memberCount === 1 ? "person" : "people"}`

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/segments"
          backLabel="Back to segments"
          picture={<ListIcon icon={UsersRound} className="h-10 w-10" />}
          title={segment.name}
          line={`${people}, ${isStatic ? "a fixed list" : "kept up to date"}`}
          actions={
            <>
              <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" asChild>
                <Link href={`/dashboard/campaigns?segment=${segment.id}`}>
                  <Megaphone aria-hidden /> <span className="sr-only sm:not-sr-only">Message them</span>
                </Link>
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this segment" disabled={busy}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {actions.menu(segment)}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      <DetailSection
        title={isStatic ? "A fixed list" : "Who belongs"}
        description={
          isStatic
            ? "It only changes when someone is added or removed."
            : `Anyone who matches ${segment.rules?.combinator === "and" ? "all" : "any"} of these, checked again every time it is used.`
        }
      >
        {segment.description && <p className="mb-3 text-sm">{segment.description}</p>}
        {segment.rules && <RulesTree group={segment.rules} campaignName={campaignName} adName={adNameResolver(adsData)} />}
      </DetailSection>

      <DetailSection
        title="People"
        description="Anyone who opted out never receives campaigns."
        aside={
          isStatic && (
            <Button variant="outline" className="h-11 shrink-0 sm:h-10" onClick={() => setShowAddMembers(true)}>
              <Plus /> Add contacts
            </Button>
          )
        }
      >
        {membersError && !membersPage ? (
          // Nobody listed would be a claim someone acts on by adding people.
          <LoadFailed message="Couldn't load the people in this segment." onRetry={() => void refetchMembers()} />
        ) : membersLoading ? (
          <ListSkeleton label="Loading people" />
        ) : members.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {isStatic ? "Nobody is on this list yet." : "Nobody matches right now."}
          </p>
        ) : (
          <ul aria-label="People in this segment" className="divide-y divide-border-subtle">
            {members.map((contact) => (
              <PersonRow
                key={contact.id}
                contact={contact}
                href={`/dashboard/contacts/${contact.id}`}
                action={
                  isStatic && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="-mr-2 h-11 w-11 shrink-0 sm:h-10 sm:w-10"
                      disabled={removingId === contact.id}
                      onClick={() => handleRemoveMember(contact)}
                      aria-label={`Remove ${contactLabel(contact.name, contact.waId)} from this list`}
                    >
                      {removingId === contact.id ? <Loader2 className="animate-spin" /> : <X />}
                    </Button>
                  )
                }
              />
            ))}
          </ul>
        )}
        {membersTotal > PAGE_SIZE && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              {(offset + 1).toLocaleString()} to {Math.min(offset + PAGE_SIZE, membersTotal).toLocaleString()} of{" "}
              {membersTotal.toLocaleString()}
            </p>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 sm:h-10 sm:w-10"
                aria-label="Previous people"
                disabled={offset === 0 || membersLoading}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 sm:h-10 sm:w-10"
                aria-label="Next people"
                disabled={offset + PAGE_SIZE >= membersTotal || membersLoading}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </DetailSection>
      {actions.dialogs}

      <Dialog
        open={showAddMembers}
        onOpenChange={(open) => {
          setShowAddMembers(open)
          if (!open) setPendingIds([])
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add contacts to {segment.name}</DialogTitle>
            <DialogDescription>
              Opted-out contacts can be on the list. They just won&apos;t receive campaigns.
            </DialogDescription>
          </DialogHeader>
          {accountId && (
            <ContactPicker
              accountId={accountId}
              selectedIds={pendingIds}
              onChange={setPendingIds}
              // Everyone on the current page is already a member; ticking them
              // again would be a no-op the server silently skips.
              excludeIds={members.map((m) => m.id)}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddMembers(false)} disabled={isAdding}>
              Cancel
            </Button>
            <Button onClick={handleAddMembers} disabled={pendingIds.length === 0 || isAdding}>
              {isAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Add {pendingIds.length || ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DetailPane>
  )
}
