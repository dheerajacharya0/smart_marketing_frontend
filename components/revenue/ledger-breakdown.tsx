"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { Bundle } from "@/components/bundle"
import { OpenList, OpenListSkeleton } from "@/components/open-list"
import { formatDate } from "@/lib/format-date"
import { formatReturn, senderHref, senderKind, sourceLabel } from "@/lib/ledger"
import { formatMoney } from "@/lib/money"
import type { LedgerCustomerRow, LedgerSenderRow, LedgerSourceRow } from "@/services/api"

const count = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`

interface Line {
  key: string
  name: ReactNode
  /** What is known beside the name: its kind, its number. */
  note?: ReactNode
  spent: string
  earned: string
  earnedUnits: number
  returned: string
}

/** What went out and what came back, one line each. The line of threads is as thick as the money that came back. */
function Lines({ lines, isLoading, empty, currency }: { lines: Line[] | undefined; isLoading: boolean; empty: string; currency: string }) {
  if (isLoading) return <OpenListSkeleton rows={3} className="h-4" />
  if (!lines?.length) return <p className="py-12 text-center text-sm text-foreground-secondary">{empty}</p>
  const most = Math.max(...lines.map((l) => l.earnedUnits))
  return (
    <OpenList>
      {lines.map((l) => (
        <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-5 md:grid-cols-[minmax(0,1.3fr)_minmax(6rem,1fr)_minmax(0,11rem)_7rem]">
          <div className="min-w-0">
            <p className="break-words text-lg font-medium leading-snug">{l.name}</p>
            <p className="text-sm text-foreground-secondary">
              {l.note}
              {l.note && ". "}
              {l.spent}
            </p>
          </div>
          <Bundle value={l.earnedUnits} max={most} className="hidden md:block" />
          <p className="text-right md:col-start-3">
            <span className="block font-display text-xl font-semibold tabular-nums">{formatMoney(l.earnedUnits, currency)}</span>
            <span className="text-sm text-foreground-secondary">{l.earned}</span>
          </p>
          <p className="col-start-2 text-right text-sm md:col-start-4">
            <span className="font-semibold tabular-nums md:block md:text-xl">{l.returned}</span>{" "}
            <span className="text-foreground-secondary">return</span>
          </p>
        </li>
      ))}
    </OpenList>
  )
}

/** Every source, including the ones that can never earn credit: their spend is real. */
export function SourceLines({ rows, isLoading, currency }: { rows: LedgerSourceRow[] | undefined; isLoading: boolean; currency: string }) {
  return (
    <Lines
      isLoading={isLoading}
      currency={currency}
      empty="No spend or sales in this range."
      lines={rows?.map((r) => ({
        key: r.source,
        name: sourceLabel(r.source),
        spent: `${formatMoney(r.spend.units, currency)} spent on ${count(r.messages, "message")}`,
        earned: count(r.orders, "order"),
        earnedUnits: r.revenue.units,
        returned: formatReturn(r.returnOnSpend),
      }))}
    />
  )
}

export function SenderLines({ rows, isLoading, currency }: { rows: LedgerSenderRow[] | undefined; isLoading: boolean; currency: string }) {
  return (
    <Lines
      isLoading={isLoading}
      currency={currency}
      empty="No campaign, drip, chatbot, rule or inbox reply sent or earned anything in this range."
      lines={rows?.map((r) => ({
        key: `${r.sourceType}:${r.sourceRefId}`,
        name:
          r.sourceType === "manual" || r.name ? (
            <Link
              href={senderHref(r.sourceType, r.sourceType === "manual" ? null : r.sourceRefId)}
              className="focus-ring rounded-sm underline-offset-4 hover:underline"
            >
              {r.sourceType === "manual" ? "Inbox replies" : r.name}
            </Link>
          ) : (
            // Deleted since. Its money still happened, so the line stays.
            <span className="text-foreground-secondary">Deleted</span>
          ),
        note: senderKind(r.sourceType),
        spent: `${formatMoney(r.spend.units, currency)} spent on ${count(r.messages, "message")}`,
        earned: count(r.orders, "order"),
        earnedUnits: r.revenue.units,
        returned: formatReturn(r.returnOnSpend),
      }))}
    />
  )
}

export function CustomerLines({ rows, isLoading, currency }: { rows: LedgerCustomerRow[] | undefined; isLoading: boolean; currency: string }) {
  return (
    <Lines
      isLoading={isLoading}
      currency={currency}
      empty="No customers bought in this range."
      lines={rows?.map((r) => ({
        key: r.waId,
        name: r.name || `+${r.waId}`,
        note: `${r.name ? `+${r.waId}. ` : ""}Last order ${formatDate(r.lastOrderAt)}`,
        spent: `${formatMoney(r.spend.units, currency)} spent on them`,
        earned: `${count(r.orders, "order")}${r.attributedOrders < r.orders ? `, ${r.attributedOrders} credited` : ""}`,
        earnedUnits: r.revenue.units,
        returned: formatReturn(r.returnOnSpend),
      }))}
    />
  )
}
