"use client"

import type { ReactNode } from "react"

import { StreamPicture } from "@/components/stream-picture"
import { AnimatedNumber } from "@/components/ui/animated-number"
import { Button } from "@/components/ui/button"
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
 * The top of Results: every campaign message in the chosen dates as one bundle
 * of threads, with what is normal said beside each number.
 */
export function ResultsStage({
  overview,
  loading,
  error,
  onRetry,
  picker,
}: {
  overview: AnalyticsOverview | null
  loading: boolean
  error: string | null
  onRetry: () => void
  picker: ReactNode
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
    <section className="stage overflow-hidden rounded-xl shadow-lg" aria-busy={loading || undefined}>
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-7 lg:px-8">
        <div>
          <h1 className="text-3xl">Results</h1>
          {/* Every number here is a sum over campaigns made in these dates; the
              chart below counts every message. */}
          <p className="stage-muted mt-2 max-w-[60ch] text-base">
            Campaigns made in these dates. Chats, follow-ups and chatbots aren&apos;t counted here.
          </p>
        </div>
        <div className="shrink-0">{picker}</div>
      </div>

      {error ? (
        <div role="alert" className="space-y-4 px-5 pb-6 sm:px-7 lg:px-8">
          <p>{error}</p>
          <Button variant="stage" className="h-11 sm:h-10" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : loading || !r || !rates ? (
        <div className="px-5 pb-7 sm:px-7 lg:px-8" aria-hidden>
          <Skeleton className="h-32 w-full rounded-md opacity-30" />
        </div>
      ) : r.sentCount === 0 ? (
        <p className="px-5 pb-7 sm:px-7 lg:px-8">No campaign message went out in these dates. Try a longer range.</p>
      ) : (
        <div className="pb-5 sm:pb-7">
          <StreamPicture stages={stages} className="h-28 sm:h-44 lg:h-52" />
          <dl className="mt-3 grid grid-cols-4 sm:mt-4">
            {stages.map((s, i) => (
              <div key={s.label} className="flex flex-col px-1 text-center">
                <dt className="stage-muted text-xs sm:text-sm">
                  {s.label}
                  {i > 0 && <span className="block tabular-nums sm:hidden">{s.share}%</span>}
                  {hints[i] && <span className="mx-auto hidden max-w-[22ch] sm:block">{hints[i]}</span>}
                </dt>
                <dd className="order-first font-mono text-lg font-semibold tabular-nums sm:text-2xl">
                  <AnimatedNumber value={s.value} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="stage-muted mt-5 border-t border-stage-paper/15 px-5 pt-4 text-sm tabular-nums sm:px-7 lg:px-8">
            {r.failedCount.toLocaleString()} failed ({rateHint(FAILURE_BENCHMARK, rates.failureRate)}).
            {/* Only once a tracked link was tapped: a standing "0" would read as
                a failure on an account that never tracked one. */}
            {r.clickedCount > 0 &&
              ` ${r.clickedCount.toLocaleString()} tapped a link (${rateHint(CLICK_BENCHMARK, rates.clickRate)}).`}
          </p>
        </div>
      )}
    </section>
  )
}
