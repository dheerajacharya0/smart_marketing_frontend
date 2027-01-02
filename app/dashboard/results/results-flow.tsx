"use client"

import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { BarRows } from "@/components/share-bar"
import { AnimatedNumber } from "@/components/ui/animated-number"
import { Skeleton } from "@/components/ui/skeleton"
import {
  CLICK_BENCHMARK,
  DELIVERY_BENCHMARK,
  FAILURE_BENCHMARK,
  READ_BENCHMARK,
  REPLY_BENCHMARK,
  rateHint,
} from "@/lib/benchmarks"
import { campaignStages } from "@/lib/campaign-stage"
import type { AnalyticsOverview } from "@/services/api"

/**
 * Every campaign message in the chosen dates, sent to replied, with what is
 * normal said under each number.
 */
export function ResultsFlow({
  overview,
  loading,
  error,
  onRetry,
}: {
  overview: AnalyticsOverview | null
  loading: boolean
  error: string | null
  onRetry: () => void
}) {
  const r = overview?.recipients
  const rates = overview?.rates
  const stages = r ? campaignStages(r) : []
  const hints = rates
    ? [
      null,
      rateHint(DELIVERY_BENCHMARK, rates.deliveryRate),
      rateHint(READ_BENCHMARK, rates.readRate),
      rateHint(REPLY_BENCHMARK, rates.replyRate),
    ]
    : []

  return (
    // Every number here is a sum over campaigns made in these dates; the chart
    // below counts every message.
    <DetailSection
      wide
      title="What happened to your campaigns"
      description={<>Campaigns made in these dates. Chats, follow-ups and chatbots aren&apos;t counted here.</>}
    >
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : loading || !r || !rates ? (
        <div className="max-w-3xl space-y-4" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <div className="flex justify-between">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 w-14" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
              {i > 0 && <Skeleton className="h-4 w-48" />}
            </div>
          ))}
        </div>
      ) : r.sentCount === 0 ? (
        <p className="text-sm">No campaign message went out in these dates. Try a longer range.</p>
      ) : (
        <div>
          <BarRows
            rows={stages.map((s, i) => ({
              label: s.label,
              value: <AnimatedNumber value={s.value} className="font-sans" />,
              // Not the rounded percent: a few replies among thousands still show.
              share: (s.value / r.sentCount) * 100,
              note: hints[i],
            }))}
          />
          <p className="text-foreground-secondary mt-5 border-t border-border-subtle pt-4 text-sm tabular-nums">
            {r.failedCount.toLocaleString()} failed ({rateHint(FAILURE_BENCHMARK, rates.failureRate)}).
            {/* Only once a tracked link was tapped: a standing "0" would read as
                a failure on an account that never tracked one. */}
            {r.clickedCount > 0 &&
              ` ${r.clickedCount.toLocaleString()} tapped a link (${rateHint(CLICK_BENCHMARK, rates.clickRate)}).`}
          </p>
        </div>
      )}
    </DetailSection>
  )
}
