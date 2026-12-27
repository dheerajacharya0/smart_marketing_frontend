"use client"

import { swallow } from "@/lib/observability"
import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  AlertTriangle,
  Loader2,
  Megaphone,
  MoreHorizontal,
  PauseCircle,
  PlayCircle,
  Plus,
  X,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { getCampaignStarter } from "@/lib/campaign-starters"
import { InsightBanner } from "@/components/insight-banner"
import { Explain } from "@/components/explain"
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
import { cn } from "@/lib/utils"
import { forActiveNumber } from "@/lib/active-number-scope"
import { sortCampaigns, type CampaignSort } from "@/lib/campaign-stage"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AudienceAsk } from "./audience-ask"
import { CampaignList, CampaignListSkeleton } from "./campaign-list"
import { CampaignStage } from "./campaign-stage"
import { EmptyState } from "@/components/empty-state"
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
import { RepeatingBroadcasts } from "./repeating-broadcasts"
import { FOLLOW_UP_FILTER_LABELS } from "@/lib/campaign-prefill"
import { describeStoredRules } from "@/lib/audience-tags"
import { useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/hooks/use-queries"

const STATUS_FILTERS = ["scheduled", "running", "paused", "completed", "cancelled"] as const

export default function CampaignsPage() {
  return (
    <Suspense>
      <CampaignsPageInner />
    </Suspense>
  )
}

function CampaignsPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const statusParam = searchParams.get("status")
  const statusFilter = (STATUS_FILTERS as readonly string[]).includes(statusParam || "")
    ? (statusParam as Campaign["status"])
    : null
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
  const loadError = error ? getErrorMessage(error, "Failed to load campaigns") : null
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

  const queryClient = useQueryClient()
  // A repeating broadcast adds to the series list, not (yet) the campaigns.
  const fetchCampaigns = useCallback(() => {
    refetch()
    if (context?.accountId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.campaignSeries(context.accountId) })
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
      sessionStorage.setItem(`quality-banner-dismissed:${flaggedNumber.id}`, "1")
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

  const visibleCampaigns = sortCampaigns(
    statusFilter ? campaigns.filter((c) => c.status === statusFilter) : campaigns,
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
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${campaign.name}`} disabled={busy}>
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

  const numberProblem = context
    ? undefined
    : contextError
      ? "Couldn't load your WhatsApp number."
      : contextPending
        ? "Loading your WhatsApp number…"
        : "Connect a WhatsApp number first."

  return (
    <div className="space-y-8">
      <CampaignStage
        campaigns={campaigns}
        ask={<AudienceAsk disabledReason={numberProblem} />}
        description={
          <>
            Broadcast <Explain term="template">template messages</Explain> to your contacts. People who{" "}
            <Explain term="opt-in">opted out</Explain> are never messaged.
          </>
        }
        action={
          <Button variant="stage" className="h-11" onClick={() => setShowWizard(true)} disabled={!context}>
            <Plus />
            <span>
              New<span className="hidden sm:inline"> campaign</span>
            </span>
          </Button>
        }
      />

      {flaggedNumber && !bannerDismissed && (
        <div className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive-soft p-4 text-destructive ">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          <p className="flex-1 text-sm">
            Your number <span className="font-semibold">{flaggedNumber.label}</span> is flagged by Meta.
            Sending more marketing messages may get it restricted.
          </p>
          <button onClick={dismissBanner} aria-label="Dismiss warning" className="shrink-0 hover:opacity-70">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Below the flagged-number banner on purpose: a restricted number is a
          harder problem than anything a suggestion can be about. */}
      <InsightBanner insight={insight} />

      {/* Renders nothing until the account has a repeating broadcast. */}
      {context && <RepeatingBroadcasts accountId={context.accountId} phoneNumberId={context.phoneNumberId} />}

      <section aria-labelledby="all-campaigns">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="all-campaigns" className="text-xl">
            All campaigns
          </h2>
          {campaigns.length > 1 && (
            <Select value={sort} onValueChange={(value) => setSort(value as CampaignSort)}>
              <SelectTrigger className="w-44" aria-label="Sort campaigns">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="read">Best read rate</SelectItem>
                <SelectItem value="sent">Most sent</SelectItem>
                <SelectItem value="name">Name</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
          {campaigns.length > 0 && (
            // The filter was a URL parameter with no control on the page;
            // chips make every state one tap away, with its count.
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pt-3 pb-1">
              {([null, ...STATUS_FILTERS] as const).map((status) => {
                const active = statusFilter === status
                const count = status ? (statusCounts[status] ?? 0) : campaigns.length
                if (status && count === 0 && !active) return null
                return (
                  <button
                    key={status ?? "all"}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      router.push(status ? `/dashboard/campaigns?status=${status}` : "/dashboard/campaigns")
                    }
                    className={cn(
                      "focus-ring inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors duration-fast ease-out-soft",
                      active
                        ? "border-primary/40 bg-primary-soft text-primary-emphasis"
                        : "border-border-subtle text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {status ?? "All"}
                    <span className="tabular-nums opacity-70">{count}</span>
                  </button>
                )
              })}
            </div>
          )}
        <div className="mt-4">
          {!isLoading && context && campaigns.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No campaigns yet"
              description="Create your first broadcast to reach your contacts."
              action={
                <Button onClick={() => setShowWizard(true)}>
                  <Plus className="mr-2 h-4 w-4" /> New campaign
                </Button>
              }
              hint={
                <>
                  Broadcasts go out as approved <Explain term="template">templates</Explain>, and
                  each one is charged per message. You&apos;ll see the cost before anything sends.
                </>
              }
            />
          ) : isLoading || contextPending ? (
            <CampaignListSkeleton />
          ) : loadError ? (
            <EmptyState
              plain
              icon={Megaphone}
              title="Couldn't load your campaigns"
              description={`${loadError}. A running broadcast keeps sending. This is a problem reading the list, not sending from it.`}
              action={
                <Button variant="outline" onClick={() => refetch()}>
                  Try again
                </Button>
              }
            />
          ) : !context && contextError ? (
            <EmptyState
              plain
              icon={Megaphone}
              title="Couldn't load your WhatsApp number"
              description="Your campaigns are unaffected. A running broadcast keeps sending. This is a problem reading your number, not sending from it."
              action={
                <Button variant="outline" onClick={() => void retryContext()}>
                  Try again
                </Button>
              }
            />
          ) : visibleCampaigns.length > 0 ? (
            <CampaignList campaigns={visibleCampaigns} audience={audienceOf} menu={campaignMenu} />
          ) : !context ? (
            <EmptyState
              plain
              icon={Megaphone}
              title="No registered WhatsApp number yet"
              description="Finish the WhatsApp setup flow before sending a broadcast."
              action={
                <Button asChild>
                  <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              plain
              icon={Megaphone}
              title={`No ${statusFilter} campaigns`}
              description="Nothing in this state right now."
              action={
                <Button variant="outline" onClick={() => router.push("/dashboard/campaigns")}>
                  Show all campaigns
                </Button>
              }
            />
          )}
        </div>
      </section>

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
    </div>
  )
}
