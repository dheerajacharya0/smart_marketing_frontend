"use client"

import { reportSilent, swallow } from "@/lib/observability"
import { useCallback, useEffect, useMemo, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import Link from "next/link"
import {
  AlertCircle,
  ArrowRight,
  Megaphone,
  RefreshCw,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { StatusPill } from "@/components/status-pill"
import { LoadFailed } from "@/components/load-failed"
import { AnimatedNumber } from "@/components/ui/animated-number"
import { EmptyState } from "@/components/empty-state"
import { MetaSpendCard } from "@/components/billing/meta-spend-card"
import { TemplateSpendCard } from "@/components/billing/template-spend-card"
import { InsightBanner } from "@/components/insight-banner"
import { dashboardInsight } from "@/lib/insights"
import {
  getUserDataFromCookie,
  getActiveWhatsappContext,
  getFacebookAccounts,
  getAnalyticsOverview,
  getMessagingAnalytics,
  listContacts,
  type AnalyticsOverview,
  type MessagingAnalytics,
} from "@/services/api"
import { DateRangePicker, DEFAULT_RANGE, type AnalyticsRange } from "../date-range-picker"
import { ResultsStage } from "./results-stage"
import { MessagingVolumeChart } from "../messaging-volume-chart"
import { intervalForRange } from "../analytics-utils"
import { formatMoney, FALLBACK_CURRENCY } from "@/lib/money"
import { useIsPlatformAdmin } from "@/hooks/use-queries"
import { useAccountRole } from "@/hooks/use-account-role"

function CardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <AlertCircle className="mb-2 h-6 w-6 text-destructive" />
      <p className="mb-3 text-sm text-muted-foreground">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
      </Button>
    </div>
  )
}

const CAMPAIGN_STATUSES = [
  { key: "scheduled", label: "Scheduled" },
  { key: "running", label: "Running" },
  { key: "paused", label: "Paused" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
] as const

export default function ResultsPage() {
  const [accountId, setAccountId] = useState<string | null>(null)
  // The number the dashboard is working on; stats and the timeline narrow to
  // it. Unset with no registered number, which reads the whole account.
  const [phoneNumberId, setPhoneNumberId] = useState<string | undefined>(undefined)
  const [accountResolved, setAccountResolved] = useState(false)
  const [accountLookupFailed, setAccountLookupFailed] = useState(false)
  const [range, setRange] = useState<AnalyticsRange>(DEFAULT_RANGE)

  const [overview, setOverview] = useState<AnalyticsOverview | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [overviewError, setOverviewError] = useState<string | null>(null)

  const [messaging, setMessaging] = useState<MessagingAnalytics | null>(null)
  const [messagingLoading, setMessagingLoading] = useState(true)
  const [messagingError, setMessagingError] = useState<string | null>(null)


  // The Revenue card below mirrors /dashboard/revenue, which is
  // platform-admin-only while mid-build — see lib/platform-admin.ts.
  const { isPlatformAdmin } = useIsPlatformAdmin()

  const resolveAccount = useCallback(async () => {
    const user = getUserDataFromCookie()
    if (!user?.id) {
      setAccountResolved(true)
      return
    }
    setAccountLookupFailed(false)
    try {
      const ctx = await getActiveWhatsappContext()
      if (ctx) {
        setAccountId(ctx.accountId)
        setPhoneNumberId(ctx.phoneNumberId)
        return
      }
      const accounts = await getFacebookAccounts()
      const fbAccount = (accounts || []).find((a) => a.type === "facebook")
      if (fbAccount) setAccountId(fbAccount.id)
    } catch (err) {
      // Kept, not just logged: with no accountId this page used to fall
      // through to the first-run welcome and ask an existing customer to
      // connect WhatsApp from scratch.
      reportSilent(err, { source: "app/dashboard/results/page.tsx", step: "resolve-account" })
      setAccountLookupFailed(true)
    } finally {
      setAccountResolved(true)
    }
  }, [])

  useEffect(() => {
    resolveAccount()
  }, [resolveAccount])

  const fromIso = range.from.toISOString()
  const toIso = range.to.toISOString()

  const fetchOverview = useCallback(async () => {
    if (!accountId) return
    setOverviewLoading(true)
    setOverviewError(null)
    try {
      const res = await getAnalyticsOverview(accountId, fromIso, toIso, phoneNumberId)
      setOverview(res)
    } catch (err) {
      setOverviewError(getErrorMessage(err) || "Failed to load overview")
    } finally {
      setOverviewLoading(false)
    }
  }, [accountId, fromIso, toIso, phoneNumberId])

  const fetchMessaging = useCallback(async () => {
    if (!accountId) return
    setMessagingLoading(true)
    setMessagingError(null)
    try {
      const interval = intervalForRange(range.from, range.to)
      const res = await getMessagingAnalytics(accountId, fromIso, toIso, interval, phoneNumberId)
      setMessaging(res)
    } catch (err) {
      setMessagingError(getErrorMessage(err) || "Failed to load messaging volume")
    } finally {
      setMessagingLoading(false)
    }
  }, [accountId, fromIso, toIso, range.from, range.to, phoneNumberId])

  useEffect(() => {
    fetchOverview()
  }, [fetchOverview])

  useEffect(() => {
    fetchMessaging()
  }, [fetchMessaging])

  // How many contacts exist at all, for the "you have contacts and haven't sent
  // anything" nudge. A `limit: 1` read for its `total`, once per account — the
  // dashboard never lists contacts otherwise.
  const [contactCount, setContactCount] = useState<number | null>(null)
  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    listContacts(accountId, { limit: 1 })
      .then((res) => {
        if (!cancelled) setContactCount(res.total ?? 0)
      })
      .catch(swallow("app/dashboard/results/page.tsx"))
    return () => {
      cancelled = true
    }
  }, [accountId])

  const { can } = useAccountRole()
  // The revenue summary carries no currency of its own — an account bills in
  // exactly one, and a conversion in any other is refused at write time rather
  // than converted. The plan page hardcodes the same thing for the same
  // reason: there's no per-account currency endpoint, and every deployment
  // bills in INR today (`BILLING_CURRENCY`).
  const currency = FALLBACK_CURRENCY

  const r = overview?.recipients

  // Only once a sale has been reported. Revenue can't be derived here — we
  // don't sell the customer's products and Meta reports nothing about them — so
  // an empty revenue card would read as a broken measurement rather than as an
  // integration nobody has connected.
  const revenue = overview?.revenue
  const hasRevenue = (revenue?.conversions ?? 0) > 0
  const attributedShare =
    revenue && revenue.revenue > 0 ? Math.round((revenue.attributedRevenue / revenue.revenue) * 100) : 0

  // One contextual, plain-language observation. Derived from numbers already on
  // screen — never a generic tip, and nothing at all if there's nothing to say.
  // Thresholds and wording live in lib/insights.ts, not here: the same rules
  // run on the contacts, campaigns and drips screens, and a copy of them inline
  // is how the dashboard ended up with its own private failure-rate bar that
  // disagreed with lib/benchmarks.
  const insight = useMemo(
    () =>
      dashboardInsight({
        ...(r ? { recipients: r } : {}),
        ...(overview ? { campaigns: overview.campaigns } : {}),
        ...(contactCount != null ? { contactCount } : {}),
      }),
    [r, overview, contactCount],
  )

  if (accountResolved && !accountId && accountLookupFailed) {
    return (
      <LoadFailed
        className="py-16"
        message="Couldn't load your account. Your campaigns, drips and automations keep running."
        // Back to "resolving" first: resolveAccount clears the failure flag
        // straight away, and with resolved still true and no accountId the
        // first-run welcome would flash for the length of the retry.
        onRetry={() => {
          setAccountResolved(false)
          void resolveAccount()
        }}
      />
    )
  }

  if (accountResolved && !accountId) {
    return (
      <EmptyState
        icon={Megaphone}
        title="No results yet"
        description="Connect a WhatsApp number and send your first campaign. What happens to it shows here."
        action={
          <Button asChild>
            <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
          </Button>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      {/* Scope stated on purpose: every number in this block is a sum of campaign
          counters ranged on when the campaign was created, while the volume
          chart below counts every message. */}
      <ResultsStage
        overview={overview}
        loading={overviewLoading}
        error={overviewError}
        onRetry={fetchOverview}
        picker={<DateRangePicker range={range} onChange={setRange} onStage />}
      />

      {/* ---------------- Insight ---------------- */}
      <InsightBanner insight={insight} />

      {/* Meta's own charges for the same range. Managers only, like the
          revenue page it sits beside. */}
      {accountId && can("manager") && <MetaSpendCard accountId={accountId} from={range.from} to={range.to} />}
      {accountId && can("manager") && <TemplateSpendCard accountId={accountId} from={range.from} to={range.to} />}

      <div className="grid gap-5 xl:grid-cols-3">
        <Card variant="analytics" className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Messaging volume</CardTitle>
            {/* Wider than the tiles above on purpose, and said so: this counts
                every message on the account's numbers, campaign or not. */}
            <CardDescription>
              Every message on your numbers: campaigns, inbox replies, drips and flows alike
            </CardDescription>
          </CardHeader>
          <CardContent>
            {messagingError ? (
              <CardError message={messagingError} onRetry={fetchMessaging} />
            ) : messagingLoading || !messaging ? (
              <Skeleton className="h-64 w-full rounded-lg" />
            ) : (
              <MessagingVolumeChart data={messaging} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>Campaigns</CardTitle>
                <CardDescription>In the selected range</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm" className="-mr-2 shrink-0">
                <Link href="/dashboard/campaigns">
                  All <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {overviewError ? (
              <CardError message={overviewError} onRetry={fetchOverview} />
            ) : overviewLoading || !overview ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-20" />
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-6 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary-soft text-primary">
                    <Megaphone className="h-5 w-5" />
                  </span>
                  <div>
                    <AnimatedNumber
                      value={overview.campaigns.total}
                      className="font-display text-2xl font-semibold text-foreground"
                    />
                    <p className="text-xs text-muted-foreground">total campaigns</p>
                  </div>
                </div>

                <div className="space-y-0.5">
                  {/* Status reads in the tick language, same as everywhere else. */}
                  {CAMPAIGN_STATUSES.map((s) => (
                    <Link
                      key={s.key}
                      href={`/dashboard/campaigns?status=${s.key}`}
                      className="focus-ring flex min-h-[44px] items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors duration-fast ease-out-soft hover:bg-accent/60 sm:min-h-0"
                    >
                      <StatusPill status={s.key} label={s.label} live={s.key === "running"} />
                      <span className="font-mono font-medium tabular-nums text-foreground-secondary">
                        {overview.campaigns.byStatus[s.key] ?? 0}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ---------------- Revenue ---------------- */}
      {hasRevenue && revenue && isPlatformAdmin && (
        <Card variant="soft">
          <CardHeader>
            <CardTitle>Revenue</CardTitle>
            <CardDescription>
              Sales your store or CRM reported in this period, by when the sale happened.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 lg:grid-cols-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-label text-muted-foreground">
                Total reported
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {formatMoney(revenue.revenue, currency)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {revenue.conversions} sale{revenue.conversions === 1 ? "" : "s"}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-label text-muted-foreground">
                Touched by messaging
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {formatMoney(revenue.attributedRevenue, currency)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {revenue.attributedConversions} of {revenue.conversions} attributed
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-label text-muted-foreground">
                Share attributed
              </p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{attributedShare}%</p>
              {/* The gap isn't a failure to measure: a sale outside the
                  attribution window, or from someone we never messaged, is a
                  sale that happened anyway. */}
              <p className="mt-0.5 text-xs text-muted-foreground">
                the rest happened outside the attribution window
              </p>
            </div>
          </CardContent>
        </Card>
      )}

    </div>
  )
}
