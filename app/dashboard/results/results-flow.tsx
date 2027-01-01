"use client"

import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { StreamPicture } from "@/components/stream-picture"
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
import { streamStages } from "@/lib/campaign-stage"
import type { AnalyticsOverview } from "@/services/api"

/**
 * Every campaign message in the chosen dates as one bundle of threads,
 * with what is normal said beside each number.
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
  const stages = r ? streamStages(r) : []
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
        <Skeleton className="h-44 w-full rounded-md" aria-hidden />
      ) : r.sentCount === 0 ? (
        <p className="text-sm">No campaign message went out in these dates. Try a longer range.</p>
      ) : (
        <div className="stream">
          <StreamPicture stages={stages} className="h-28 sm:h-40" />
          <dl className="mt-3 grid grid-cols-4 sm:mt-4">
            {stages.map((s, i) => (
              <div key={s.label} className="flex flex-col px-1 text-center">
                <dt className="text-foreground-secondary text-xs sm:text-sm">
                  {s.label}
                  {i > 0 && <span className="block tabular-nums sm:hidden">{s.share}%</span>}
                  {hints[i] && <span className="mx-auto hidden max-w-[22ch] sm:block">{hints[i]}</span>}
                </dt>
                <dd className="order-first text-lg font-semibold tabular-nums sm:text-2xl">
                  <AnimatedNumber value={s.value} className="font-sans" />
                </dd>
              </div>
            ))}
          </dl>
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
