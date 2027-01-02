"use client"

import { useId, useMemo } from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { joinBuckets } from "@/lib/analytics-utils"
import { BarGradient, BarNote, ChartSummary, SERIES, axisProps, barCursor, gridProps } from "@/components/charts/chart-fx"
import { formatMoney } from "@/lib/money"
import type { LedgerTimeseries } from "@/services/api"

const chartConfig = {
  attributed: { label: "Revenue from WhatsApp", color: SERIES.main },
  spend: { label: "Spent on WhatsApp", color: SERIES.other },
} satisfies ChartConfig

const dayTick = (day: string) => {
  const d = new Date(`${day}T00:00:00`)
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" })
}

/** Two bars a day: more than this and they are too thin to see on a phone. */
const MOST_BARS = 31

/**
 * Daily spend next to the revenue it earned, as paired bars. Side by side, not
 * stacked: the two are different quantities, and a stack would add them.
 * Revenue lands on the day of the sale while spend lands on the day of the
 * send, so a campaign day and its sales days are expected to differ.
 */
export function LedgerChart({
  data,
  currency,
}: {
  data: LedgerTimeseries
  currency: string
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const points = useMemo(
    () =>
      data.points.map((p) => ({
        day: p.day,
        spend: p.spend.units,
        attributed: p.attributedRevenue.units,
      })),
    [data]
  )
  const totals = useMemo(
    () =>
      points.reduce(
        (sum, p) => ({ spend: sum.spend + p.spend, attributed: sum.attributed + p.attributed }),
        { spend: 0, attributed: 0 }
      ),
    [points]
  )
  const bars = useMemo(() => joinBuckets(points, "day", MOST_BARS, "day", ["attributed", "spend"]), [points])
  const money = (v: number) => formatMoney(v, currency)

  return (
    <div>
      <ChartSummary
        items={[
          {
            key: "attributed",
            label: chartConfig.attributed.label,
            value: money(totals.attributed),
            color: chartConfig.attributed.color,
          },
          {
            key: "spend",
            label: chartConfig.spend.label,
            value: money(totals.spend),
            color: chartConfig.spend.color,
          },
        ]}
      />
      <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
        <BarChart data={bars.points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={0} barCategoryGap="10%">
          <defs>
            <BarGradient id={`bar-rev-${uid}`} color="var(--color-attributed)" />
            <BarGradient id={`bar-spend-${uid}`} color="var(--color-spend)" />
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="day" tickFormatter={dayTick} minTickGap={24} {...axisProps} />
          <YAxis
            width={44}
            tickFormatter={(v: number) =>
              new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(v)
            }
            {...axisProps}
          />
          <ChartTooltip
            cursor={barCursor}
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) => {
                  const bar = payload?.[0]?.payload as { day: string; until: string } | undefined
                  if (!bar) return ""
                  const say = (day: string) =>
                    new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
                  return bar.until === bar.day ? say(bar.day) : `${say(bar.day)} to ${say(bar.until)}`
                }}
                formatter={(value, name) => (
                  <div className="flex w-full justify-between gap-4">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 rounded-[2px]"
                        style={{ background: chartConfig[name as keyof typeof chartConfig]?.color }}
                      />
                      {chartConfig[name as keyof typeof chartConfig]?.label ?? name}
                    </span>
                    <span className="font-mono tabular-nums">{money(Number(value))}</span>
                  </div>
                )}
              />
            }
          />
          <Bar dataKey="attributed" fill={`url(#bar-rev-${uid})`} radius={[3, 3, 0, 0]} maxBarSize={18} />
          <Bar dataKey="spend" fill={`url(#bar-spend-${uid})`} radius={[3, 3, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ChartContainer>
      <BarNote each={bars.each} what="pair of bars" />
    </div>
  )
}
