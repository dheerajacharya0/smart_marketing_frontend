"use client"

import { useId, useMemo } from "react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { BarGradient, BarNote, ChartSummary, SERIES, axisProps, barCursor, gridProps, scaleLabel } from "@/components/charts/chart-fx"
import type { CampaignTimelinePoint } from "@/services/api"
import { bucketLabelFormatter, bucketTickFormatter, fillBuckets, joinBuckets } from "@/lib/analytics-utils"

// Palette colours, so the chart restyles with the rest of the interface. Sent is
// what the others are measured against, so it stays grey. Series are also named by the summary chips and tooltip, not
// colour alone.
const chartConfig = {
  sent: { label: "Sent", color: SERIES.base },
  delivered: { label: "Delivered" },
  read: { label: "Read", color: SERIES.main },
  replied: { label: "Replied", color: SERIES.other },
} satisfies Record<string, { label: string; color?: string }> & ChartConfig

const TOTALS = ["sent", "delivered", "read", "replied"] as const
/**
 * Plotted: sent, read, replied — the funnel's three steps that differ. Delivered
 * tracks sent almost exactly on a healthy list, so a fourth bar beside it only
 * crowded every bucket; it stays in the totals and the tooltip.
 */
const PLOTTED = ["sent", "read", "replied"] as const
/** Three bars each: more groups than this are too thin to see on a phone. */
const MOST_GROUPS = 24

export function CampaignTimelineChart({
  timeline,
  interval,
}: {
  timeline: CampaignTimelinePoint[]
  interval: "hour" | "day"
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const points = useMemo(
    () => fillBuckets(timeline || [], interval, { sent: 0, delivered: 0, read: 0, replied: 0 }),
    [timeline, interval]
  )
  const bars = useMemo(() => joinBuckets(points, interval, MOST_GROUPS, "bucket", TOTALS), [points, interval])
  const totals = useMemo(() => {
    const sum = { sent: 0, delivered: 0, read: 0, replied: 0 }
    for (const p of points) for (const key of TOTALS) sum[key] += Number(p[key] ?? 0)
    return sum
  }, [points])

  if (!timeline || timeline.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-muted-foreground">
        No delivery activity yet.
      </div>
    )
  }

  return (
    <div>
      <ChartSummary
        items={TOTALS.map((key) => ({
          key,
          label: chartConfig[key].label,
          value: totals[key].toLocaleString(),
          color: key === "delivered" ? undefined : chartConfig[key].color,
        }))}
      />
      <ChartContainer config={chartConfig} className="h-60 w-full aspect-auto">
        <BarChart data={bars.points} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barGap={0} barCategoryGap="12%">
          <defs>
            {PLOTTED.map((key) => (
              <BarGradient key={key} id={`bar-${key}-${uid}`} color={`var(--color-${key})`} />
            ))}
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="bucket" tickFormatter={bucketTickFormatter(interval, points.length > 24)} minTickGap={24} {...axisProps} />
          {/* Counts: short, or six digits would be cut off. */}
          <YAxis width={36} allowDecimals={false} tickFormatter={scaleLabel(Infinity)} {...axisProps} />
          <ChartTooltip
            cursor={barCursor}
            content={
              <ChartTooltipContent
                labelFormatter={(_, payload) =>
                  payload?.[0]
                    ? bucketLabelFormatter(interval)(payload[0].payload.bucket, payload[0].payload.until)
                    : ""
                }
              />
            }
          />
          {PLOTTED.map((key) => (
            <Bar key={key} dataKey={key} fill={`url(#bar-${key}-${uid})`} radius={[3, 3, 0, 0]} maxBarSize={14} />
          ))}
        </BarChart>
      </ChartContainer>
      <BarNote each={bars.each} what="group of bars" />
    </div>
  )
}
