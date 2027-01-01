"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { IndianRupee, Plus } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { DetailSection } from "@/components/detail-pane"
import { StreamPicture } from "@/components/stream-picture"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { RecordSaleDialog } from "@/components/revenue/record-sale-dialog"
import { LedgerChart } from "@/components/revenue/ledger-chart"
import { CustomerLines, SenderLines, SourceLines } from "@/components/revenue/ledger-breakdown"
import { ReportedSales } from "@/components/revenue/reported-sales"
import { Figures, SheetPage } from "@/components/sheet-page"
import { Explain } from "@/components/explain"
import { describeRevenueSplit } from "@/lib/metric-reads"
import { describeChange, explainNoAttribution, formatReturn } from "@/lib/ledger"
import { getErrorMessage } from "@/lib/errors"
import { formatMoney } from "@/lib/money"
import { DateRangePicker, DEFAULT_RANGE, type AnalyticsRange } from "../date-range-picker"
import { useAccountId } from "@/hooks/use-account-id"
import {
  queryKeys,
  useLedgerCustomers,
  useLedgerSenders,
  useLedgerSettings,
  useLedgerSources,
  useLedgerSummary,
  useLedgerTimeseries,
} from "@/hooks/use-queries"
import { updateLedgerSettings } from "@/services/api"

type Tab = "sources" | "senders" | "customers" | "sales"

/** The viewer's zone, so a day on the chart is the day they lived through. */
function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  } catch {
    return "UTC"
  }
}

/**
 * The revenue ledger: what WhatsApp cost this account and what it brought back.
 *
 * Spend is the message-cost ledger's totals and revenue is the reported sales,
 * both summed server-side, so every figure here reconciles to the billing page
 * or to the sales list — nothing is recomputed in the browser. Sales only arrive from the
 * customer's store, API key or "Record a sale"; we can't see orders ourselves,
 * and the empty states say that rather than looking broken.
 */
export default function RevenuePage() {
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()
  const queryClient = useQueryClient()
  const [range, setRange] = useState<AnalyticsRange>(DEFAULT_RANGE)
  const [tab, setTab] = useState<Tab>("sources")
  const [showRecordSale, setShowRecordSale] = useState(false)
  const tz = useMemo(viewerTimeZone, [])

  const from = range.from.toISOString()
  const to = range.to.toISOString()
  const summary = useLedgerSummary(accountId, from, to)
  const series = useLedgerTimeseries(accountId, from, to, tz)
  const sources = useLedgerSources(accountId, from, to)
  // The heavier breakdowns load when their tab is first opened.
  const senders = useLedgerSenders(accountId, from, to, tab === "senders")
  const customers = useLedgerCustomers(accountId, from, to, tab === "customers")
  const settings = useLedgerSettings(accountId)

  const windowMutation = useMutation({
    mutationFn: (days: number | null) =>
      updateLedgerSettings(accountId as string, { attributionWindowDays: days }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKeys.ledgerSettings(accountId as string), next)
      void queryClient.invalidateQueries({ queryKey: queryKeys.ledger(accountId as string) })
      toast.success(`Sales from now on are credited within ${next.attributionWindowDays} days`)
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Couldn't change the window"),
  })

  const inboxMutation = useMutation({
    mutationFn: (on: boolean) =>
      updateLedgerSettings(accountId as string, { creditInboxSales: on }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKeys.ledgerSettings(accountId as string), next)
      toast.success(
        next.creditInboxSales
          ? "Inbox replies can take credit for sales from now on"
          : "Inbox replies no longer take credit for new sales"
      )
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Couldn't change the setting"),
  })
  const creditInbox = settings.data?.creditInboxSales ?? true

  const data = summary.data
  const currency = data?.currency ?? "INR"
  const cur = data?.current
  const prev = data?.previous
  const windowDays = settings.data?.attributionWindowDays ?? data?.attributionWindowDays ?? 7

  const noCredit = cur
    ? explainNoAttribution({
      orders: cur.orders,
      attributedOrders: cur.attributedOrders,
      messages: cur.messages,
      windowDays,
    })
    : null
  const splitRead =
    cur && cur.attributedOrders > 0
      ? describeRevenueSplit(
        {
          conversions: cur.orders,
          attributedConversions: cur.attributedOrders,
          revenue: cur.revenue.units,
          attributedRevenue: cur.attributedRevenue.units,
        },
        windowDays
      )
      : null

  const refreshAfterSale = () => {
    if (!accountId) return
    void queryClient.invalidateQueries({ queryKey: queryKeys.ledger(accountId) })
    void queryClient.invalidateQueries({ queryKey: ["conversions", accountId] })
  }

  return (
    <>
      <SheetPage
        title="Revenue"
        line="What WhatsApp cost you, and what it brought back."
        actions={
          <>
            <DateRangePicker range={range} onChange={setRange} />
            <Button className="h-11 sm:h-9" onClick={() => setShowRecordSale(true)} disabled={!accountId}>
              <Plus /> Record a sale
            </Button>
          </>
        }
      >
        {cur && prev && (
          <DetailSection wide>
            <Figures
              figures={[
                {
                  value: formatMoney(cur.attributedRevenue.units, currency),
                  label: `came back from ${cur.attributedOrders.toLocaleString()} order${cur.attributedOrders === 1 ? "" : "s"}, ${describeChange(cur.attributedRevenue.units, prev.attributedRevenue.units)}`,
                },
                {
                  value: formatMoney(cur.spend.units, currency),
                  label: `spent on ${cur.messages.toLocaleString()} message${cur.messages === 1 ? "" : "s"}, ${describeChange(cur.spend.units, prev.spend.units)}`,
                },
                {
                  value: formatReturn(cur.returnOnSpend),
                  label:
                    cur.returnOnSpend != null
                      ? `${formatMoney(cur.returnOnSpend, currency)} back per ${formatMoney(1, currency)} spent`
                      : "nothing spent in this range",
                },
              ]}
            />
            {cur.revenue.units > 0 && (
              <>
                <StreamPicture
                  stages={[
                    { label: "All sales", value: cur.revenue.units, share: 100 },
                    { label: "From WhatsApp", value: cur.attributedRevenue.units, share: (cur.attributedRevenue.units / cur.revenue.units) * 100 },
                  ]}
                  className="stream mt-5 h-20 sm:h-24"
                />
                <dl className="mt-2 grid grid-cols-2 gap-4">
                  {[
                    ["All sales", cur.revenue.units],
                    ["From WhatsApp", cur.attributedRevenue.units],
                  ].map(([label, units]) => (
                    <div key={label}>
                      <dt className="text-foreground-secondary text-sm">{label}</dt>
                      <dd className="font-semibold tabular-nums">{formatMoney(Number(units), currency)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            <p className="mt-4 max-w-[80ch] text-sm text-foreground-secondary">
              {[
                splitRead ?? noCredit,
                cur.orders > cur.attributedOrders &&
                `${formatMoney(cur.unattributedRevenue.units, currency)} came from ${(cur.orders - cur.attributedOrders).toLocaleString()} sale${cur.orders - cur.attributedOrders === 1 ? "" : "s"} no message can take credit for.`,
              ]
                .filter(Boolean)
                .join(" ")}
            </p>
          </DetailSection>
        )}

        {resolved && !accountId && accountError ? (
          <DetailSection wide>
            <LoadFailed message="Couldn't load your account. Sales are still being recorded." onRetry={() => void retryAccount()} />
          </DetailSection>
        ) : resolved && !accountId ? (
          <DetailSection wide>
            <EmptyState
              plain
              icon={IndianRupee}
              title="No connected account yet"
              description="Link a WhatsApp Business account and what it earns shows up here."
            />
          </DetailSection>
        ) : (
          <>
            {summary.error && !cur ? (
              <DetailSection wide>
                <LoadFailed message={getErrorMessage(summary.error, "Couldn't load these totals.")} onRetry={() => void summary.refetch()} />
              </DetailSection>
            ) : null}
            <DetailSection
              wide
              title="Day by day"
              description="Spend lands on the day a message is charged. Revenue lands on the day of the sale."
            >
              {series.data ? (
                <LedgerChart data={series.data} currency={currency} />
              ) : series.error ? (
                <LoadFailed message={getErrorMessage(series.error, "Couldn't load the daily figures.")} onRetry={() => void series.refetch()} />
              ) : (
                <Skeleton className="h-72 w-full rounded-xl" />
              )}
            </DetailSection>

            <DetailSection wide>
              <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
                <TabsList>
                  <TabsTrigger value="sources">By source</TabsTrigger>
                  <TabsTrigger value="senders">By sender</TabsTrigger>
                  <TabsTrigger value="customers">Customers</TabsTrigger>
                  <TabsTrigger value="sales">All sales</TabsTrigger>
                </TabsList>
                <TabsContent value="sources" className="mt-4">
                  {sources.error && !sources.data ? (
                    <LoadFailed message={getErrorMessage(sources.error, "Couldn't load this breakdown.")} onRetry={() => void sources.refetch()} />
                  ) : (
                    <SourceLines rows={sources.data?.rows} isLoading={!sources.data} currency={currency} />
                  )}
                </TabsContent>
                <TabsContent value="senders" className="mt-4">
                  {senders.error && !senders.data ? (
                    <LoadFailed message={getErrorMessage(senders.error, "Couldn't load this breakdown.")} onRetry={() => void senders.refetch()} />
                  ) : (
                    <SenderLines rows={senders.data?.rows} isLoading={!senders.data} currency={currency} />
                  )}
                </TabsContent>
                <TabsContent value="customers" className="mt-4">
                  {customers.error && !customers.data ? (
                    <LoadFailed message={getErrorMessage(customers.error, "Couldn't load this breakdown.")} onRetry={() => void customers.refetch()} />
                  ) : (
                    <CustomerLines rows={customers.data?.rows} isLoading={!customers.data} currency={currency} />
                  )}
                </TabsContent>
                <TabsContent value="sales" className="mt-4">
                  {accountId && <ReportedSales accountId={accountId} />}
                </TabsContent>
              </Tabs>
            </DetailSection>

            <DetailSection
              wide
              title="How sales get here"
              description={<>We can&apos;t see your orders. This page fills up only when your systems tell us about them.</>}
            >
              <div className="max-w-[75ch] space-y-4 text-sm">
                <p>
                  On Shopify?{" "}
                  <Link href="/dashboard/integrations" className="underline underline-offset-4">
                    Connect your store
                  </Link>{" "}
                  and every order arrives here on its own, refunds and cancellations included.
                </p>
                <p>
                  Otherwise, post each completed order to <code className="rounded bg-muted px-1">/conversions</code>{" "}
                  with the customer&apos;s WhatsApp number and the order total. It accepts an{" "}
                  <Explain term="api-key">API key</Explain>, so your store can call it directly, see{" "}
                  <Link href="/dashboard/api-usage" className="underline underline-offset-4">
                    API
                  </Link>{" "}
                  to create one.
                </p>
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  <li>
                    Send your own order id as <code className="rounded bg-muted px-1">externalId</code>.
                    Repeating it returns the sale already recorded instead of adding a second one, so a
                    retried webhook can&apos;t double your revenue.
                  </li>
                  <li>
                    The order total goes in whole currency units (499.50, not paise), in the currency your
                    account bills in. Another currency is refused rather than converted.
                  </li>
                  <li>
                    <Explain term="attribution">Attribution</Explain> is last touch: the last campaign,
                    drip, flow, automation{creditInbox ? " or inbox reply" : ""} to message that number
                    before the sale: the click if there was one, otherwise the send. Pass a{" "}
                    <code className="rounded bg-muted px-1">campaignId</code> yourself when you already
                    know it, like a coupon code unique to one campaign.
                  </li>
                </ul>

                <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                  <label htmlFor="attribution-window" className="font-medium">
                    Credit a sale to a message sent up to
                  </label>
                  <Select
                    value={String(windowDays)}
                    onValueChange={(v) => windowMutation.mutate(Number(v))}
                    disabled={!settings.data || windowMutation.isPending}
                  >
                    <SelectTrigger id="attribution-window" className="h-9 w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(settings.data?.windowChoices ?? [1, 7, 14, 30]).map((d) => (
                        <SelectItem key={d} value={String(d)}>
                          {d} day{d === 1 ? "" : "s"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <span className="text-muted-foreground">
                    before it. Applies to sales recorded from now on; past sales keep the window they were
                    credited under.
                  </span>
                </div>

                <div className="flex items-start gap-3">
                  <Switch
                    id="credit-inbox"
                    checked={creditInbox}
                    onCheckedChange={(on) => inboxMutation.mutate(on)}
                    disabled={!settings.data || inboxMutation.isPending}
                  />
                  <div className="space-y-0.5">
                    <label htmlFor="credit-inbox" className="font-medium">
                      Credit sales to inbox replies
                    </label>
                    <p className="text-muted-foreground">
                      When your team&apos;s reply is the last message before a sale, the inbox takes the
                      credit. Turn off to credit only campaigns, drips, flows and automations. Applies to
                      sales recorded from now on.
                    </p>
                  </div>
                </div>
              </div>
            </DetailSection>
          </>
        )}
      </SheetPage>

      {accountId && (
        <RecordSaleDialog
          open={showRecordSale}
          onOpenChange={setShowRecordSale}
          accountId={accountId}
          currency={currency}
          onRecorded={refreshAfterSale}
        />
      )}
    </>
  )
}
