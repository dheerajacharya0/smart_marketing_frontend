"use client"

import { useId, type ReactNode } from "react"
import Link from "next/link"

import { Skeleton } from "@/components/ui/skeleton"
import { campaignSentence, streamPath, streamStages } from "@/lib/campaign-stage"
import { formatDateTimeShort, formatTime } from "@/lib/format-date"
import { cn } from "@/lib/utils"
import type { Campaign } from "@/services/api"
import { CampaignStatusBadge } from "./campaign-badges"

const LIST = "divide-y divide-border-subtle border-y border-border-subtle"

/**
 * Every campaign as an open row: when, what happened in words, the shape of its
 * result, and its read rate. The whole row opens the campaign; `menu` sits above
 * that link.
 */
export function CampaignList({
  campaigns,
  audience,
  menu,
}: {
  campaigns: Campaign[]
  audience: (campaign: Campaign) => string
  menu: (campaign: Campaign) => ReactNode
}) {
  return (
    <ul className={LIST}>
      {campaigns.map((c) => (
        <CampaignRow key={c.id} campaign={c} audience={audience(c)} menu={menu(c)} />
      ))}
    </ul>
  )
}

function CampaignRow({ campaign, audience, menu }: { campaign: Campaign; audience: string; menu: ReactNode }) {
  const at = campaign.startedAt || campaign.scheduledAt || campaign.createdAt
  const day = new Date(at)
  const rate = campaign.sentCount > 0 ? Math.min(100, Math.round((campaign.readCount / campaign.sentCount) * 100)) : null

  return (
    <li className="group relative grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 py-5 transition-colors duration-fast ease-out-soft hover:bg-surface-2 sm:px-3 md:grid-cols-[3.5rem_minmax(0,1fr)_12rem_5.5rem_2.5rem] md:gap-x-6">
      <time dateTime={at} title={formatDateTimeShort(at)} className="self-start text-center md:self-center">
        <span className="block font-display text-2xl font-semibold leading-none tabular-nums">{day.getDate()}</span>
        <span className="mt-1 block text-xs text-foreground-secondary">
          {day.toLocaleDateString(undefined, { month: "short" })}
        </span>
      </time>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="min-w-0 break-words text-lg leading-snug">
            <Link
              href={`/dashboard/campaigns/${campaign.id}`}
              className="after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {campaign.name}
            </Link>
          </h3>
          {campaign.status !== "completed" && (
            <CampaignStatusBadge
              status={campaign.status}
              deferredReason={campaign.deferredReason}
              pauseReason={campaign.pauseReason}
            />
          )}
        </div>
        <p className="mt-1 text-sm text-foreground-secondary">
          {campaign.status === "scheduled" && `Goes out at ${formatTime(at)}. `}
          {campaignSentence(campaign)}
          {campaign.failedCount > 0 && (
            <span className="whitespace-nowrap text-destructive"> {campaign.failedCount.toLocaleString()} failed.</span>
          )}
        </p>
        <p className="mt-0.5 break-words text-xs text-foreground-secondary">
          {audience} · {campaign.templateName}
        </p>
      </div>

      {/* Below the words on a phone, beside them from tablet up. */}
      <div
        className={cn(
          "order-last col-span-2 col-start-2 md:order-none md:col-span-1 md:col-start-auto",
          rate == null && "hidden md:block",
        )}
      >
        {rate != null && <Ribbon campaign={campaign} />}
      </div>

      <div className="hidden text-right md:block">
        {rate != null && (
          <>
            <span className="block font-display text-2xl font-semibold leading-none tabular-nums">{rate}%</span>
            <span className="mt-1 block text-xs text-foreground-secondary">read</span>
          </>
        )}
      </div>

      <div className="relative z-10 flex items-center gap-2 self-start md:self-center md:justify-self-end">
        {rate != null && (
          <span className="font-display text-lg font-semibold tabular-nums md:hidden">
            {rate}% <span className="font-sans text-xs font-normal text-foreground-secondary">read</span>
          </span>
        )}
        {menu}
      </div>
    </li>
  )
}

function Ribbon({ campaign }: { campaign: Campaign }) {
  const gradient = useId()
  const stages = streamStages(campaign)
  return (
    <svg
      viewBox="0 0 200 40"
      preserveAspectRatio="none"
      role="img"
      aria-label={stages.map((s) => `${s.value.toLocaleString()} ${s.label.toLowerCase()}`).join(", ")}
      className="stream block h-8 w-full md:h-10"
    >
      <defs>
        <linearGradient id={gradient}>
          <stop offset="0%" style={{ stopColor: "var(--stream-1)" }} />
          <stop offset="50%" style={{ stopColor: "var(--stream-2)" }} />
          <stop offset="100%" style={{ stopColor: "var(--stream-3)" }} />
        </linearGradient>
      </defs>
      <path d={streamPath(stages.map((s) => s.share), 200, 40)} fill={`url(#${gradient})`} />
    </svg>
  )
}

export function CampaignListSkeleton() {
  return (
    <div className={LIST} aria-busy aria-label="Loading campaigns">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-6 py-6 sm:px-3">
          <Skeleton className="h-10 w-12" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <Skeleton className="hidden h-10 w-48 md:block" />
        </div>
      ))}
    </div>
  )
}
