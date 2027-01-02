"use client"

import { swallow } from "@/lib/observability"
import { useCallback, useEffect, useMemo, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  AlertTriangle,
  Loader2,
  Megaphone,
  MoreHorizontal,
  PauseCircle,
  PlayCircle,
  PlugZap,
  Repeat,
  SearchX,
  Sparkles,
  X,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { getCampaignStarter } from "@/lib/campaign-starters"
import { InsightBanner } from "@/components/insight-banner"
import { campaignsInsight } from "@/lib/insights"
import { useCampaigns } from "@/hooks/use-queries"
import { useActiveNumber } from "@/hooks/use-active-number"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { forActiveNumber } from "@/lib/active-number-scope"
import { sortCampaigns, type CampaignSort } from "@/lib/campaign-stage"
import { CampaignRow } from "./campaign-row"
import { EmptyState } from "@/components/empty-state"
import { Chip, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { ListNew, ListPane, ListSearch, ListShortcut, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { toast } from "react-hot-toast"
import {
  listSegments,
  listWhatsappPhoneNumbers,
  cancelCampaign,
  pauseCampaign,
  resumeCampaign,
  type Campaign,
  type Segment,
} from "@/services/api"
import { isFlaggedQuality } from "@/components/quality-badge"
import {
  canCancelCampaign,
  canPauseCampaign,
  canResumeCampaign,
  isCampaignActive,
} from "./campaign-badges"
import { NewCampaignDialog } from "./new-campaign-dialog"
import { useRepeatingBroadcasts } from "./repeating-broadcasts"
import { FOLLOW_UP_FILTER_LABELS } from "@/lib/campaign-prefill"
import { describeStoredRules } from "@/lib/audience-tags"
import { useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/hooks/use-queries"

const STATUS_FILTERS = ["scheduled", "running", "paused", "completed", "cancelled"] as const
const STATUS_LABEL: Record<Campaign["status"], string> = {
  scheduled: "Scheduled",
  running: "Running",
  paused: "Paused",
  completed: "Done",
  cancelled: "Cancelled",
}
const SORTS: readonly (readonly [CampaignSort, string])[] = [
  ["newest", "Newest first"],
  ["read", "Best read rate"],
  ["sent", "Most sent"],
  ["name", "Name"],
]

/**
 * The campaigns list: search and filters, what needs saying, then every
 * campaign as a row. Lives in the layout, so it stays put, scroll and filters
 * included, while campaigns open beside it. The new-campaign dialog is here
 * because links from all over the app open it on this address.
 */
export function CampaignSidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const statusParam = searchParams.get("status")
  const [statusFilter, setStatusFilter] = useState<Campaign["status"] | null>(null)
  // A link can ask for one status (Results does). After that it is the reader's.
  useEffect(() => {
    if ((STATUS_FILTERS as readonly string[]).includes(statusParam ?? "")) setStatusFilter(statusParam as Campaign["status"])
  }, [statusParam])
  const pickStatus = (status: Campaign["status"] | null) => {
    setStatusFilter(status)
    // Or the same link would do nothing the next time.
    if (statusParam) router.replace("/dashboard/campaigns")
  }
  const [query, setQuery] = useState("")
  const search = query.trim().toLowerCase()

  // Times move on while the list stays open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])

  // "Create campaign from this segment" deep link
  const segmentParam = searchParams.get("segment")
  // ?new=1 — deep link behind the command palette's "Send a broadcast".
  const newParam = searchParams.get("new")
  // ?starter=<id> — goal-shaped entry from the starter library below.
  const starter = getCampaignStarter(searchParams.get("starter"))
  // A failed number lookup is not "no number": it used to land as a null
  // context and the page told people to go finish WhatsApp setup.
  const {
    active: context,
    error: contextError,
    pending: contextPending,
    retry: retryContext,
  } = useActiveNumber()
  // Polls itself while anything is scheduled or running, and stops when nothing
  // is — the predicate is evaluated against each result inside the hook.
  const { data, isLoading, error, refetch } = useCampaigns(context?.accountId, {
    pollWhile: (rows) => rows.some((c) => isCampaignActive(c.status)),
  })
  const campaigns: Campaign[] = useMemo(
    () => forActiveNumber(Array.isArray(data) ? data : [], context?.phoneNumberId),
    [data, context?.phoneNumberId],
  )
  // One missed refresh while a campaign sends doesn't take the list away.
  const loadFailed = !!error && !data
  const [showWizard, setShowWizard] = useState(false)
  const [sort, setSort] = useState<CampaignSort>("newest")
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [pausingId, setPausingId] = useState<string | null>(null)
  // The phone list's Cancel lives in a menu, which closes before a confirm
  // could open inside it, so the confirm is one dialog at page level.
  const [cancelTarget, setCancelTarget] = useState<Campaign | null>(null)
  const [flaggedNumber, setFlaggedNumber] = useState<{ id: string; label: string } | null>(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [segments, setSegments] = useState<Segment[]>([])

  const { series } = useRepeatingBroadcasts(context?.accountId, context?.phoneNumberId)

  const queryClient = useQueryClient()
  // A repeating broadcast adds to the series list, not (yet) the campaigns.
  const fetchCampaigns = useCallback(() => {
    refetch()
    if (context?.accountId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.campaignSeries(context.accountId) })
      // The one that is open beside the list reads itself separately.
      for (const part of ["campaign", "campaign-recipients", "campaign-analytics"]) {
        void queryClient.invalidateQueries({ queryKey: [part, context.accountId] })
      }
    }
  }, [refetch, queryClient, context?.accountId])

  // Warn when Meta has flagged any of the account's numbers — sending more
  // marketing volume on a flagged number risks restriction.
  useEffect(() => {
    if (!context) return
    listWhatsappPhoneNumbers(context.accountId)
      .then((numbers) => {
        const flagged = (numbers || []).find((n) => isFlaggedQuality(n.qualityRating))
        if (!flagged) return
        const id = flagged.phoneNumberId || flagged.id
        setFlaggedNumber({
          id,
          label: flagged.displayPhoneNumber || flagged.verifiedName || id,
        })
        setBannerDismissed(
          typeof window !== "undefined" && sessionStorage.getItem(`quality-banner-dismissed:${id}`) === "1"
        )
      })
      .catch(swallow("app/dashboard/campaigns/page.tsx"))
  }, [context])

  // Segment names for audience chips; also auto-open the wizard when arriving
  // via "Create campaign from this segment".
  useEffect(() => {
    if (!context) return
    listSegments(context.accountId)
      .then((res) => {
        setSegments(Array.isArray(res) ? res : [])
      })
      .catch(swallow("app/dashboard/campaigns/page.tsx"))
  }, [context])

  useEffect(() => {
    if ((segmentParam || newParam || starter) && context) setShowWizard(true)
  }, [segmentParam, newParam, starter, context])

  const segmentName = (id: string) => segments.find((s) => s.id === id)?.name || "Segment"

  const dismissBanner = () => {
    setBannerDismissed(true)
    if (flaggedNumber && typeof window !== "undefined") {
      try {
        sessionStorage.setItem(`quality-banner-dismissed:${flaggedNumber.id}`, "1")
      } catch {
        // Storage is full or blocked: it stays away on this visit only.
      }
    }
  }


  const handleCancel = async (campaign: Campaign) => {
    if (!context) return
    setCancellingId(campaign.id)
    try {
      await cancelCampaign(campaign.id, context.accountId)
      toast.success("Campaign cancelled")
      fetchCampaigns()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to cancel campaign")
    } finally {
      setCancellingId(null)
    }
  }

  const handlePauseResume = async (campaign: Campaign) => {
    if (!context) return
    setPausingId(campaign.id)
    try {
      if (campaign.status === "paused") {
        const updated = await resumeCampaign(campaign.id, context.accountId)
        toast.success(`Campaign ${updated.status}`)
      } else {
        await pauseCampaign(campaign.id, context.accountId)
        toast.success("Campaign paused")
      }
      fetchCampaigns()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to update campaign")
    } finally {
      setPausingId(null)
    }
  }

  const filtered = !!search || statusFilter !== null
  const visibleCampaigns = sortCampaigns(
    campaigns.filter(
      (c) =>
        (!statusFilter || c.status === statusFilter) &&
        (!search || c.name.toLowerCase().includes(search) || c.templateName.toLowerCase().includes(search)),
    ),
    sort,
  )

  // Reads every campaign, not the filtered view: what the last completed send
  // did is worth knowing while looking at the scheduled ones.
  const insight = useMemo(() => campaignsInsight({ campaigns }), [campaigns])

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of campaigns) counts[c.status] = (counts[c.status] ?? 0) + 1
    return counts
  }, [campaigns])

  // Who it went to, in a few words. A follow-up's audience came from an
  // earlier campaign, not "everyone".
  const audienceOf = (campaign: Campaign) =>
    campaign.followUpCampaignId && campaign.followUpFilter
      ? `Follow-up: ${FOLLOW_UP_FILTER_LABELS[campaign.followUpFilter]}`
      : campaign.segmentId
        ? segmentName(campaign.segmentId)
        : campaign.audienceRules
          ? describeStoredRules(campaign.audienceRules)
          : campaign.audienceTag || "All contacts"

  const campaignMenu = (campaign: Campaign) => {
    const canToggle = canPauseCampaign(campaign.status) || canResumeCampaign(campaign.status)
    const canCancel = canCancelCampaign(campaign.status)
    const busy = pausingId === campaign.id || cancellingId === campaign.id
    if (!canToggle && !canCancel) return null
    return (
      // Non-modal: it opens a dialog, and a modal menu can leave the page ignoring clicks after (Radix).
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Actions for ${campaign.name}`} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canToggle && (
            <DropdownMenuItem onSelect={() => handlePauseResume(campaign)}>
              {canResumeCampaign(campaign.status) ? (
                <PlayCircle className="mr-2 h-4 w-4" />
              ) : (
                <PauseCircle className="mr-2 h-4 w-4" />
              )}
              {canResumeCampaign(campaign.status) ? "Resume" : "Pause"}
            </DropdownMenuItem>
          )}
          {canToggle && canCancel && <DropdownMenuSeparator />}
          {canCancel && (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setCancelTarget(campaign)}
            >
              <XCircle className="mr-2 h-4 w-4" />
              Cancel campaign
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  const newButton = (
    <Button variant="outline" onClick={() => setShowWizard(true)}>
      New campaign
    </Button>
  )

  return (
    <>
      <h1 className="sr-only">Campaigns</h1>
      <ListPane
        top={
          <div className="space-y-2 px-3 pb-2 pt-3">
            <div className="flex items-center gap-2">
              <ListSearch label="Search campaigns" placeholder="Search campaigns" value={query} onChange={setQuery} />
              <ListNew
                label="New campaign"
                onClick={() => setShowWizard(true)}
                disabledReason={context ? undefined : "Connect a WhatsApp number first"}
              />
            </div>
            {campaigns.length > 0 && (
              <FilterChips label="Which campaigns">
                <Chip on={!statusFilter} onClick={() => pickStatus(null)}>
                  All
                </Chip>
                {(["scheduled", "completed"] as const).map((status) => (
                  <Chip key={status} on={statusFilter === status} onClick={() => pickStatus(statusFilter === status ? null : status)}>
                    {STATUS_LABEL[status]}
                  </Chip>
                ))}
                <MoreFilters>
                  <FilterGroup
                    title="Show"
                    value={statusFilter ?? "all"}
                    options={[
                      ["all", "All campaigns", campaigns.length],
                      ...STATUS_FILTERS.map((s) => [s, STATUS_LABEL[s], statusCounts[s] ?? 0] as const),
                    ]}
                    onChange={(value) => pickStatus(value === "all" ? null : (value as Campaign["status"]))}
                  />
                  <DropdownMenuSeparator />
                  <FilterGroup title="Sort by" value={sort} options={SORTS} onChange={(value) => setSort(value as CampaignSort)} />
                </MoreFilters>
                {statusFilter && statusFilter !== "scheduled" && statusFilter !== "completed" && (
                  <PickedChip onClear={() => pickStatus(null)}>{STATUS_LABEL[statusFilter]}</PickedChip>
                )}
                {sort !== "newest" && (
                  <PickedChip onClear={() => setSort("newest")}>{SORTS.find(([v]) => v === sort)?.[1] ?? sort}</PickedChip>
                )}
              </FilterChips>
            )}
          </div>
        }
      >
        {flaggedNumber && !bannerDismissed && (
          <div className="flex items-start gap-3 bg-destructive-soft py-2 pl-4 pr-1 text-destructive">
            <AlertTriangle className="mt-1 h-5 w-5 shrink-0" aria-hidden />
            <p className="flex-1 py-1 text-sm">
              Your number <span className="font-semibold">{flaggedNumber.label}</span> is flagged by Meta. Sending more marketing
              messages may get it restricted.
            </p>
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={dismissBanner} aria-label="Dismiss warning">
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
        {/* Below the flagged-number banner on purpose: a restricted number is a
            harder problem than anything a suggestion can be about. */}
        <InsightBanner insight={insight} className="mx-3 my-2" />

        {!filtered && (
          <>
            {/* On a computer this is already beside the list. */}
            <ListShortcut icon={Sparkles} href="/dashboard/campaigns/start" className="lg:hidden">
              Find people to message
            </ListShortcut>
            {series.length > 0 && (
              <ListShortcut
                icon={Repeat}
                href="/dashboard/campaigns/repeating"
                count={series.length}
                active={pathname === "/dashboard/campaigns/repeating"}
              >
                Repeating broadcasts
              </ListShortcut>
            )}
          </>
        )}

        {isLoading || contextPending ? (
          <ListSkeleton label="Loading campaigns" />
        ) : loadFailed ? (
          <LoadFailed
            className="px-4 py-10"
            message="Couldn't load your campaigns. A running broadcast keeps sending."
            onRetry={() => void refetch()}
          />
        ) : !context && contextError ? (
          <LoadFailed
            className="px-4 py-10"
            message="Couldn't load your WhatsApp number. A running broadcast keeps sending."
            onRetry={() => void retryContext()}
          />
        ) : visibleCampaigns.length > 0 ? (
          <ul>
            {visibleCampaigns.map((c) => (
              <CampaignRow
                key={c.id}
                campaign={c}
                audience={audienceOf(c)}
                active={pathname === `/dashboard/campaigns/${c.id}`}
                now={now}
                menu={campaignMenu(c)}
              />
            ))}
          </ul>
        ) : !context ? (
          <EmptyState
            plain
            icon={PlugZap}
            title="No registered WhatsApp number yet"
            description="Finish the WhatsApp setup flow before sending a broadcast."
            className="px-4 py-10"
            action={
              <Button asChild variant="outline">
                <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
              </Button>
            }
          />
        ) : campaigns.length === 0 ? (
          <EmptyState
            plain
            icon={Megaphone}
            title="No campaigns yet"
            description="Create your first broadcast to reach your contacts. You'll see the cost before anything sends."
            className="px-4 py-10"
            action={newButton}
          />
        ) : (
          <EmptyState
            plain
            icon={SearchX}
            title="No campaigns match"
            description={search ? "Try part of a campaign's name or its template's." : "Nothing here right now."}
            className="px-4 py-10"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("")
                  pickStatus(null)
                }}
              >
                Show all campaigns
              </Button>
            }
          />
        )}
      </ListPane>

      <AlertDialog open={!!cancelTarget} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel &quot;{cancelTarget?.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              Pending recipients will be skipped. Messages already sent are unaffected. This can&apos;t
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep campaign</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (cancelTarget) handleCancel(cancelTarget)
                setCancelTarget(null)
              }}
            >
              Cancel campaign
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {context && (
        <NewCampaignDialog
          open={showWizard}
          onOpenChange={(open) => {
            setShowWizard(open)
            // Drop the deep-link param once the wizard closes so reopening
            // doesn't re-preselect the segment.
            if (!open && (segmentParam || newParam || starter)) {
              router.replace("/dashboard/campaigns")
            }
          }}
          context={context}
          onCreated={() => fetchCampaigns()}
          initialSegmentId={segmentParam ?? undefined}
          starter={starter}
        />
      )}
    </>
  )
}
