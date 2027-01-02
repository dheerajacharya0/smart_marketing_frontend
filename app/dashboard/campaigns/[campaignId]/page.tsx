"use client"

import { swallow } from "@/lib/observability"
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { getErrorMessage, isGone } from "@/lib/errors"
import { formatDateTime } from "@/lib/format-date"
import { useParams, useRouter } from "next/navigation"
import {
  Copy,
  Loader2,
  MoreVertical,
  PauseCircle,
  PlayCircle,
  Reply,
  Users,
  XCircle,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
import Link from "next/link"
import {
  getSegment,
  cancelCampaign,
  pauseCampaign,
  resumeCampaign,
  type CampaignRecipient,
  type CampaignRecipientStatus,
  type Segment,
} from "@/services/api"
import { NewCampaignDialog } from "../new-campaign-dialog"
import {
  duplicatePrefill,
  FOLLOW_UP_FILTER_LABELS,
  FOLLOW_UP_FILTER_ORDER,
  followUpCounts,
  followUpPrefill,
  type CampaignPrefill,
} from "@/lib/campaign-prefill"
import {
  STATE_TEXT,
  campaignState,
  canCancelCampaign,
  canPauseCampaign,
  canResumeCampaign,
  isCampaignActive,
} from "../campaign-badges"
import { CampaignDeferredBanner } from "../campaign-deferred-banner"
import {
  DELIVERY_BENCHMARK,
  FAILURE_BENCHMARK,
  READ_BENCHMARK,
  REPLY_BENCHMARK,
  rateInfoLines,
} from "@/lib/benchmarks"
import {
  useCampaign,
  useCampaignAnalytics,
  useCampaignFailures,
  useCampaignRecipients,
  useWhatsappTemplates,
  useIsPlatformAdmin,
  queryKeys,
} from "@/hooks/use-queries"
import { useQueryClient } from "@tanstack/react-query"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useRealPage } from "@/hooks/use-real-page"
import { useStillHere } from "@/hooks/use-still-here"
import { Explain } from "@/components/explain"
import { formatMoney } from "@/lib/money"
import { describeStoredRules } from "@/lib/audience-tags"
import { DetailHeader, DetailMissing, DetailPane, DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { Chip, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { LiveDot, Tick } from "@/components/status-pill"
import { campaignSentence } from "@/lib/campaign-stage"
import { cn } from "@/lib/utils"
import { CampaignPicture } from "../campaign-row"
import { CampaignMessage } from "./campaign-message"
import { CampaignPeople } from "./campaign-people"
import { CampaignResults, RESULT_ICON, type ResultRow } from "./campaign-results"
import { CampaignTimelineChart } from "./campaign-timeline-chart"
import { CampaignFailureGroups, FailurePauseBanner } from "./failure-groups"

const POLL_INTERVAL_MS = 5000
const PAGE_SIZE = 20

type StatusTab = "all" | "replied" | CampaignRecipientStatus

/** `more`: kept in the menu, so the row fits any screen. */
const STATUS_TABS: { value: StatusTab; label: string; more?: true }[] = [
  { value: "all", label: "All" },
  { value: "read", label: "Read" },
  { value: "replied", label: "Replied" },
  { value: "failed", label: "Failed" },
  // A person holds only the furthest step they reached.
  { value: "sent", label: "Sent, not delivered", more: true },
  { value: "delivered", label: "Delivered, not read", more: true },
  { value: "skipped", label: "Skipped", more: true },
]

export default function CampaignDetailPage() {
  const params = useParams<{ campaignId: string }>()
  const campaignId = params.campaignId
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()

  // The sending number, for Duplicate and Follow up. Null until resolved, and
  // for an account with no registered number — then those actions stay off.
  // Until it resolves the campaign query is disabled, not loading, so
  // `contextPending` holds the spinner; without it the page flashed
  // "Campaign not found." on every visit, and kept it if the lookup failed.
  const {
    active: context,
    error: contextError,
    pending: contextPending,
    retry: retryContext,
  } = useActiveNumber()
  const accountId = context?.accountId ?? null
  const [prefill, setPrefill] = useState<CampaignPrefill | null>(null)
  // null = not yet resolved; defaults to hour for campaigns started <48h ago
  const [chartInterval, setChartInterval] = useState<"hour" | "day" | null>(null)
  const [statusTab, setStatusTab] = useState<StatusTab>("all")
  // Home's "Read" and "Replied" open this page at those people. After mount: the server can't see the address.
  const wantsPeople = useRef(false)
  useEffect(() => {
    const people = STATUS_TABS.find((t) => t.value === new URLSearchParams(window.location.search).get("people"))
    if (!people) return
    wantsPeople.current = true
    setStatusTab(people.value)
  }, [])
  const [offset, setOffset] = useState(0)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isPausing, setIsPausing] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [audienceSegment, setAudienceSegment] = useState<Segment | null>(null)
  // Revenue/ROAS surfaces the same ledger data as /dashboard/revenue, which
  // is platform-admin-only while mid-build — see lib/platform-admin.ts.
  const { isPlatformAdmin } = useIsPlatformAdmin()

  // Three reads that used to be one Promise.all. Split because they fail
  // separately and always did — the analytics call carried a `.catch(() => null)`
  // so a missing analytics block wouldn't take the campaign down with it, and
  // the recipients page is refetched on every tab and page change while the
  // campaign itself is not.
  const {
    data: campaign,
    isLoading: campaignLoading,
    error: campaignError,
    refetch: refetchCampaign,
  } = useCampaign(accountId, campaignId, {
    pollWhile: (row) => isCampaignActive(row?.status),
  })
  // A follow-up's audience is "people from that campaign who…", so the page
  // names that campaign. Null id disables the query for everything else.
  const { data: followedCampaignRow } = useCampaign(accountId, campaign?.followUpCampaignId)

  const shown = Boolean(campaign)
  useEffect(() => {
    if (!shown || !wantsPeople.current) return
    wantsPeople.current = false
    document.getElementById("campaign-people")?.scrollIntoView()
  }, [shown])
  const { data: templates, isLoading: templatesLoading } = useWhatsappTemplates(accountId, campaign?.wabaId)
  const template = templates?.find((t) => t.name === campaign?.templateName && t.language === campaign?.templateLanguage)

  // The recipients tab is a filter on a live send, so it follows the campaign's
  // own polling: while it is running, the counts move.
  const active = isCampaignActive(campaign?.status)
  const pollMs = active ? POLL_INTERVAL_MS : false

  const { data: analytics, refetch: refetchAnalytics } = useCampaignAnalytics(
    accountId,
    campaignId,
    chartInterval,
    { refetchIntervalMs: pollMs },
  )

  const { data: recipientsPage, isError: recipientsFailed, refetch: refetchRecipients } = useCampaignRecipients(
    accountId,
    campaignId,
    {
      // A reply is a time on the person, not a status they hold.
      ...(statusTab === "all" ? {} : statusTab === "replied" ? { replied: true } : { status: statusTab }),
      limit: PAGE_SIZE,
      offset,
    },
    { refetchIntervalMs: pollMs },
  )

  const recipients: CampaignRecipient[] = Array.isArray(recipientsPage?.items) ? recipientsPage.items : []
  const recipientsTotal = recipientsPage?.total ?? 0
  useRealPage({ offset, setOffset, pageSize: PAGE_SIZE, total: recipientsPage?.total }, ["campaign-recipients", accountId, campaignId])

  const isLoading = campaignLoading || contextPending
  // One missed refresh while it sends doesn't take the open campaign away.
  // A 404 is an answer: it isn't there, and trying again won't change that.
  const loadError = campaignError && !campaign && !isGone(campaignError)
    ? getErrorMessage(campaignError, "Failed to load campaign")
    : !campaign && !context && contextError
      ? "Couldn't load your WhatsApp number"
      : null

  // Only fetched once something failed; follows the campaign's polling.
  const { data: failureGroups, refetch: refetchFailures } = useCampaignFailures(accountId, campaignId, {
    enabled: (campaign?.failedCount ?? 0) > 0,
    refetchIntervalMs: pollMs,
  })

  // The list beside it shows the same campaign, and reads it separately.
  const refreshList = useCallback(() => {
    if (!accountId) return
    void queryClient.invalidateQueries({ queryKey: queryKeys.campaigns(accountId) })
    void queryClient.invalidateQueries({ queryKey: queryKeys.campaignSeries(accountId) })
  }, [queryClient, accountId])

  const fetchAll = useCallback(() => {
    refreshList()
    refetchCampaign()
    refetchAnalytics()
    refetchRecipients()
    if ((campaign?.failedCount ?? 0) > 0) refetchFailures()
  }, [refreshList, refetchCampaign, refetchAnalytics, refetchRecipients, refetchFailures, campaign?.failedCount])

  // The segment name behind the audience chip. Declared after the campaign
  // query because it reads `campaign.segmentId` — it used to sit above it, back
  // when `campaign` was a `useState` that hoisted.
  useEffect(() => {
    if (!accountId || !campaign?.segmentId) return
    getSegment(campaign.segmentId, accountId)
      .then((res) => setAudienceSegment(res))
      .catch(swallow("app/dashboard/campaigns/[campaignId]/page.tsx"))
  }, [accountId, campaign?.segmentId])

  // Default the timeline to hourly buckets for campaigns started <48h ago.
  useEffect(() => {
    if (!campaign || chartInterval !== null) return
    const startedRecently =
      !!campaign.startedAt && Date.now() - new Date(campaign.startedAt).getTime() < 48 * 60 * 60 * 1000
    setChartInterval(startedRecently ? "hour" : "day")
  }, [campaign, chartInterval])

  const handleCancel = async () => {
    if (!accountId || !campaign) return
    setIsCancelling(true)
    try {
      await cancelCampaign(campaign.id, accountId)
      toast.success("Campaign cancelled")
      fetchAll()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to cancel campaign")
    } finally {
      setIsCancelling(false)
    }
  }

  const handlePauseResume = async (action: "pause" | "resume") => {
    if (!accountId || !campaign) return
    setIsPausing(true)
    try {
      const updated =
        action === "pause"
          ? await pauseCampaign(campaign.id, accountId)
          : await resumeCampaign(campaign.id, accountId)
      // Resume picks scheduled or running server-side depending on whether the
      // campaign had started, so report what came back rather than guessing.
      toast.success(action === "pause" ? "Campaign paused" : `Campaign ${updated.status}`)
      fetchAll()
    } catch (err) {
      toast.error(getErrorMessage(err) || `Failed to ${action} campaign`)
    } finally {
      setIsPausing(false)
    }
  }

  // Shared formatter: see lib/format-date.ts for why this isn't a local one.

  const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

  if (isLoading && !campaign) return <DetailSkeleton label="Loading campaign…" message />

  // A failed load is not a missing campaign. This page used to print "Campaign
  // not found." for both, which tells someone their broadcast was deleted when
  // the request merely failed, and a campaign that is mid-send keeps sending
  // either way.
  if (loadError || !campaign || isGone(campaignError)) {
    return (
      <DetailMissing
        back="/dashboard/campaigns"
        backLabel="Back to campaigns"
        title="Campaign"
        failed={loadError}
        // Retry what failed: refetching the campaign while the number is
        // unknown would run a disabled query against an empty account id.
        onRetry={() => void (campaignError ? refetchCampaign() : retryContext())}
      >
        Campaign not found.
      </DetailMissing>
    )
  }

  // Pre-computed backend rates when available; fall back to local % of sent.
  const rates = analytics?.rates
  const pickTab = (tab: StatusTab) => {
    setStatusTab(tab)
    setOffset(0)
  }
  const repliedCount = campaign.repliedCount ?? analytics?.campaign?.repliedCount ?? 0
  const deliveryRate = rates
    ? rates.deliveryRate
    : campaign.sentCount > 0
      ? pct(campaign.deliveredCount, campaign.sentCount)
      : null
  const readRate = rates
    ? rates.readRate
    : campaign.sentCount > 0
      ? pct(campaign.readCount, campaign.sentCount)
      : null

  const showPeople = (tab: StatusTab) => {
    setStatusTab(tab)
    setOffset(0)
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    document.getElementById("campaign-people")?.scrollIntoView({ behavior: still ? "auto" : "smooth" })
  }

  const ofSent = (rate: number | null) => (rate != null ? `${rate}% of sent` : "Nothing sent yet")
  const everyone = `${campaign.totalRecipients.toLocaleString()} ${campaign.totalRecipients === 1 ? "person" : "people"}`
  const ofEveryone = (n: number) => {
    const share = pct(n, campaign.totalRecipients)
    return `${n > 0 && share === 0 ? "under 1" : share}% of ${everyone}`
  }
  // Sent and delivered lead nowhere: the people list knows only the furthest
  // step, so it would leave out everyone who went on to read.
  const results: ResultRow[] = [
    {
      key: "sent",
      label: "Sent",
      value: campaign.sentCount,
      share: `of ${everyone}`,
      icon: <Tick state="sent" />,
      info: ["Messages this campaign handed to Meta for delivery."],
    },
    {
      key: "delivered",
      label: "Delivered",
      value: campaign.deliveredCount,
      share: ofSent(deliveryRate),
      icon: <Tick state="delivered" />,
      info: deliveryRate != null ? rateInfoLines(DELIVERY_BENCHMARK, deliveryRate) : undefined,
    },
    {
      key: "read",
      label: "Read",
      value: campaign.readCount,
      share: ofSent(readRate),
      icon: <Tick state="read" />,
      info: readRate != null ? rateInfoLines(READ_BENCHMARK, readRate) : undefined,
      onOpen: () => showPeople("read"),
    },
    {
      key: "replied",
      label: "Replied",
      value: repliedCount,
      share: ofSent(rates?.replyRate ?? (campaign.sentCount > 0 ? pct(repliedCount, campaign.sentCount) : null)),
      icon: RESULT_ICON.replied,
      info: rates ? rateInfoLines(REPLY_BENCHMARK, rates.replyRate) : undefined,
      onOpen: () => showPeople("replied"),
    },
    // Only for a campaign that tracked its links. On one that didn't,
    // a 0% click rate isn't a result: nobody could have been counted.
    ...(campaign.trackLinks
      ? [{
          key: "clicked",
          label: "Clicked",
          value: campaign.clickedCount ?? 0,
          share: ofEveryone(campaign.clickedCount ?? 0),
          icon: RESULT_ICON.clicked,
          info: ["Clicks count people, not taps."],
        }]
      : []),
    ...(campaign.failedCount > 0
      ? [{
          key: "failed",
          label: "Failed",
          value: campaign.failedCount,
          share: ofEveryone(campaign.failedCount),
          icon: <Tick state="failed" />,
          info: rates ? rateInfoLines(FAILURE_BENCHMARK, rates.failureRate) : undefined,
          onOpen: () => showPeople("failed"),
        }]
      : []),
    ...(campaign.skippedCount > 0
      ? [{
          key: "skipped",
          label: "Skipped",
          value: campaign.skippedCount,
          share: ofEveryone(campaign.skippedCount),
          icon: RESULT_ICON.skipped,
          info: ["Skipped contacts opted out between creating the campaign and the send."],
          onOpen: () => showPeople("skipped"),
        }]
      : []),
  ]
  const begun = campaign.sentCount + campaign.failedCount + campaign.skippedCount > 0

  const counts = followUpCounts(campaign)
  const [followedCampaign, followedFilter] = [campaign.followUpCampaignId, campaign.followUpFilter]
  // Plain words for the follow-up audience: "didn't reply to “Diwali Sale”".
  const followedName = followedCampaignRow?.name ?? "an earlier campaign"
  const followUpAudience =
    followedCampaign && followedFilter
      ? {
          not_replied: `people who didn't reply to “${followedName}”`,
          not_read: `people who didn't read “${followedName}”`,
          reached: `everyone “${followedName}” reached`,
          replied: `people who replied to “${followedName}”`,
          not_received: `people who didn't receive “${followedName}”`,
        }[followedFilter]
      : null

  // Money tiles only appear once a sale has actually been reported: revenue can
  // only reach us if the customer's store or CRM posts it, so an empty revenue
  // tile would look like a measurement failure rather than an integration
  // nobody has set up.
  const revenue = analytics?.revenue
  const hasRevenue = !!revenue && revenue.conversions > 0

  const audience =
    followUpAudience ??
    (campaign.segmentId
      ? `segment ${audienceSegment?.name ?? ""}`.trim()
      : campaign.audienceRules
        ? `contacts labelled ${describeStoredRules(campaign.audienceRules)}`
        : campaign.audienceTag
          ? `contacts labelled ${campaign.audienceTag}`
          : "all contacts")
  const state = campaignState(campaign)
  const cancellable = canCancelCampaign(campaign.status)
  const paused = canResumeCampaign(campaign.status)

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/campaigns"
          backLabel="Back to campaigns"
          picture={<CampaignPicture status={campaign.status} className="h-10 w-10" />}
          title={campaign.name}
          line={
            <>
              <span className={cn("font-medium", STATE_TEXT[state.tone])}>{state.label}</span>, to {audience}
            </>
          }
          actions={
            <>
              {/* Before the first send there is nobody to follow up. */}
              {(campaign.sentCount > 0 || campaign.failedCount > 0) && (
                // Non-modal: a modal menu that opens a dialog leaves the page
                // ignoring the next click once that dialog closes (Radix).
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button disabled={!context} className="h-11 shrink-0 px-3 sm:h-10 sm:px-4">
                      <Reply aria-hidden /> <span className="sr-only sm:not-sr-only">Follow up</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                      Send a message to people from this campaign who…
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {FOLLOW_UP_FILTER_ORDER.map((filter) => (
                      <DropdownMenuItem
                        key={filter}
                        disabled={counts[filter] === 0}
                        onSelect={() => setPrefill(followUpPrefill(campaign, filter))}
                        className="justify-between"
                      >
                        <span>{FOLLOW_UP_FILTER_LABELS[filter]}</span>
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          ~{counts[filter]}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this campaign" disabled={isCancelling}>
                    {isCancelling ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem
                    disabled={!context}
                    className="min-h-11 gap-3 sm:min-h-9"
                    onSelect={() => setPrefill(duplicatePrefill(campaign, new Date(), followedCampaignRow?.name))}
                  >
                    <Copy className="h-4 w-4 text-muted-foreground" aria-hidden /> Duplicate
                  </DropdownMenuItem>
                  {cancellable && (
                    <DropdownMenuItem
                      className="min-h-11 gap-3 text-destructive focus:text-destructive sm:min-h-9"
                      onSelect={() => setConfirmCancel(true)}
                    >
                      <XCircle className="h-4 w-4" aria-hidden /> Cancel campaign
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      {/* Still in play: how far it is, and the one button that matters. */}
      {(paused || canPauseCampaign(campaign.status)) && (
        <DetailSection className="py-2">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p className="text-sm">
              {campaign.status === "scheduled" && campaign.scheduledAt && `Goes out ${formatDateTime(campaign.scheduledAt)}. `}
              {campaignSentence(campaign)}
            </p>
            <Button
              variant={paused ? "default" : "outline"}
              className="h-11 shrink-0 sm:h-9"
              disabled={isPausing}
              onClick={() => handlePauseResume(paused ? "resume" : "pause")}
            >
              {isPausing ? <Loader2 className="animate-spin" /> : paused ? <PlayCircle /> : <PauseCircle />}
              {paused ? "Resume" : "Pause"}
            </Button>
          </div>
        </DetailSection>
      )}

      {/* Why the counters below have stopped moving. Self-hiding. */}
      <div className="space-y-2 px-3 py-1 empty:hidden sm:px-6">
        <CampaignDeferredBanner campaign={campaign} accountId={accountId} onResolved={fetchAll} />
        <FailurePauseBanner campaign={campaign} />
      </div>

      <CampaignMessage campaign={campaign} template={template} loading={templatesLoading} />

      {begun && (
        <DetailSection title="How it did" aside={active && <LiveDot className="mt-2" />}>
          <CampaignResults rows={results} />
        </DetailSection>
      )}

      {hasRevenue && isPlatformAdmin && (
        <DetailSection title="Sales">
          <dl className="space-y-3 text-sm">
            <DetailRow label="Revenue">
              {formatMoney(revenue.revenue, revenue.currency)}
              <span className="block text-xs font-normal text-muted-foreground">
                {revenue.conversions} sale{revenue.conversions === 1 ? "" : "s"}, credited to the click if there was one, otherwise the send
              </span>
            </DetailRow>
            <DetailRow label="Message cost">{formatMoney(revenue.cost, revenue.currency)}</DetailRow>
            {/* Null when nothing was charged: there's no return to compute, and
                showing 0 would rank a free campaign below a profitable one. */}
            <DetailRow label="Return on message cost">{revenue.roas != null ? `${revenue.roas}×` : "Nothing was charged"}</DetailRow>
          </dl>
        </DetailSection>
      )}

      {campaign.failedCount > 0 && (
        <CampaignFailureGroups campaign={campaign} accountId={accountId} groups={failureGroups} onResent={fetchAll} />
      )}

      {begun && (
        <DetailSection
          title="Over time"
          aside={
            <Tabs value={chartInterval ?? "day"} onValueChange={(v) => setChartInterval(v as "hour" | "day")}>
              <TabsList>
                <TabsTrigger value="hour">Hour</TabsTrigger>
                <TabsTrigger value="day">Day</TabsTrigger>
              </TabsList>
            </Tabs>
          }
        >
          <CampaignTimelineChart timeline={analytics?.timeline || []} interval={analytics?.interval || chartInterval || "day"} />
        </DetailSection>
      )}

      <DetailSection title="Details">
        <dl className="space-y-3 text-sm">
          <DetailRow label={<Explain term="template">Template</Explain>}>
            {campaign.templateName}{" "}
            <span className="text-muted-foreground">({campaign.templateLanguage})</span>
          </DetailRow>
          <DetailRow label="Audience">
            {followedCampaign && followedFilter ? (
              <>
                {FOLLOW_UP_FILTER_LABELS[followedFilter]}
                <span className="block text-xs font-normal text-muted-foreground">
                  from{" "}
                  <Link
                    href={`/dashboard/campaigns/${followedCampaign}`}
                    className="underline underline-offset-4 hover:text-primary"
                  >
                    {followedName}
                  </Link>
                </span>
              </>
            ) : campaign.segmentId ? (
              <Link href={`/dashboard/segments/${campaign.segmentId}`}>
                <Badge variant="outline" className="cursor-pointer hover:bg-accent">
                  {audienceSegment?.name || "View segment"}
                </Badge>
              </Link>
            ) : campaign.audienceRules ? (
              <Badge variant="outline">{describeStoredRules(campaign.audienceRules)}</Badge>
            ) : campaign.audienceTag ? (
              <Badge variant="outline">{campaign.audienceTag}</Badge>
            ) : (
              "All contacts"
            )}
          </DetailRow>
          {campaign.skipAlreadyReceived && (
            <DetailRow label="Left out">People who already received this template</DetailRow>
          )}
          {campaign.seriesId && (
            <DetailRow label="Repeats">
              <Link href="/dashboard/campaigns/repeating" className="underline underline-offset-4 hover:text-primary">
                Part of a repeating broadcast
              </Link>
            </DetailRow>
          )}
          <DetailRow label="Labels">
            {campaign.recipientTags?.length ? (
              <div className="flex flex-wrap justify-end gap-1">
                {campaign.recipientTags.map((tag) => (
                  <Link key={tag} href={`/dashboard/contacts?tag=${encodeURIComponent(tag)}`}>
                    <Badge variant="outline" className="cursor-pointer whitespace-normal hover:bg-accent [overflow-wrap:anywhere]">
                      {tag}
                    </Badge>
                  </Link>
                ))}
              </div>
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
          </DetailRow>
          <DetailRow label="Link tracking">{campaign.trackLinks ? "On" : "Off"}</DetailRow>
          <DetailRow label="Automatic retry">
            {campaign.autoRetryMarketingLimit ? "Once, 24h after Meta's marketing limit" : "Off"}
          </DetailRow>
          {campaign.scheduledAt && (
            <DetailRow label="Scheduled">{formatDateTime(campaign.scheduledAt)}</DetailRow>
          )}
          {campaign.startedAt && (
            <DetailRow label="Started">{formatDateTime(campaign.startedAt)}</DetailRow>
          )}
          {campaign.completedAt && (
            <DetailRow label="Completed">{formatDateTime(campaign.completedAt)}</DetailRow>
          )}
        </dl>
        {!!campaign.recipientTags?.length && (
          <p className="mt-4 text-xs text-muted-foreground">
            Each contact got these labels once their message was sent. Click one to see who has
            it, or pick it as the audience of your next campaign to follow up.
          </p>
        )}
      </DetailSection>

      <DetailSection title="People" id="campaign-people">
        <FilterChips label="Which people">
          {STATUS_TABS.filter((t) => !t.more).map((t) => (
            <Chip key={t.value} on={statusTab === t.value} onClick={() => pickTab(t.value)}>
              {t.label}
            </Chip>
          ))}
          <MoreFilters>
            <FilterGroup
              title="Show"
              value={statusTab}
              options={STATUS_TABS.map((t) => [t.value, t.label] as const)}
              onChange={(value) => pickTab(value as StatusTab)}
            />
          </MoreFilters>
          {STATUS_TABS.filter((t) => t.more && t.value === statusTab).map((t) => (
            <PickedChip key={t.value} onClear={() => pickTab("all")}>
              {t.label}
            </PickedChip>
          ))}
        </FilterChips>

        <div className="mt-2">
          {!recipientsPage ? (
            recipientsFailed ? (
              <LoadFailed message="Couldn't load the people in this campaign." onRetry={() => void refetchRecipients()} />
            ) : (
              <ListSkeleton label="Loading people" />
            )
          ) : recipients.length === 0 ? (
            <EmptyState
              plain
              icon={Users}
              title={statusTab === "all" ? "Nobody picked yet" : "Nobody here"}
              description={
                statusTab === "all" ? "People are added when the campaign goes out." : "Pick another filter to see the rest."
              }
            />
          ) : (
            <CampaignPeople people={recipients} wabaId={campaign.wabaId} trackLinks={campaign.trackLinks} />
          )}
        </div>

        {recipientsTotal > PAGE_SIZE && (
          <nav aria-label="Pages of people" className="mt-3 flex items-center justify-between gap-3">
            <Button variant="outline" className="h-11 sm:h-9" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
              Previous
            </Button>
            <p className="text-sm tabular-nums text-muted-foreground">
              {offset + 1} to {Math.min(offset + PAGE_SIZE, recipientsTotal)} of {recipientsTotal.toLocaleString()}
            </p>
            <Button
              variant="outline"
              className="h-11 sm:h-9"
              disabled={offset + PAGE_SIZE >= recipientsTotal}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Next
            </Button>
          </nav>
        )}
      </DetailSection>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel &quot;{campaign.name}&quot;?</AlertDialogTitle>
            <AlertDialogDescription>
              Pending recipients will be skipped. Messages already sent are unaffected. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep campaign</AlertDialogCancel>
            <AlertDialogAction onClick={handleCancel}>Cancel campaign</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {context && (
        <NewCampaignDialog
          open={!!prefill}
          onOpenChange={(open) => {
            if (!open) setPrefill(null)
          }}
          context={context}
          prefill={prefill ?? undefined}
          onCreated={(created) => {
            refreshList()
            // A repeating broadcast has no campaign yet; its sends are listed with the repeating ones.
            if (stillHere()) router.push(created ? `/dashboard/campaigns/${created.id}` : "/dashboard/campaigns/repeating")
          }}
        />
      )}
    </DetailPane>
  )
}

function DetailRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  )
}
