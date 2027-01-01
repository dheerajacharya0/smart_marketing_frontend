"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Mails, PencilLine, SearchX } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { EmptyState } from "@/components/empty-state"
import { InsightBanner } from "@/components/insight-banner"
import { ListIcon, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut } from "@/components/list-pane"
import { listGate } from "@/components/number-gates"
import { Button } from "@/components/ui/button"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFormDraftIds } from "@/hooks/use-form-draft"
import { useDripCounts, useDrips, useEntitlementUsage } from "@/hooks/use-queries"
import { forActiveNumber } from "@/lib/active-number-scope"
import { joinsWhen } from "@/lib/drip-line"
import { cumulativeHours, formatDelay } from "@/lib/drip-utils"
import { dripDraftId } from "@/lib/form-drafts"
import { dripsInsight } from "@/lib/insights"
import type { DripSequence } from "@/services/api"
import { useDripActions } from "./use-drip-actions"

/** "3 messages over 7 days" */
function lengthOf({ steps = [] }: DripSequence): string {
  const messages = `${steps.length} ${steps.length === 1 ? "message" : "messages"}`
  const hours = cumulativeHours(steps, steps.length - 1)
  return hours > 0 ? `${messages} over ${formatDelay(hours)}` : messages
}

/** Every follow-up series. Lives in the layout, so scroll and search stay while they open beside it. */
export function DripSidebar() {
  const pathname = usePathname()
  const number = useActiveNumber()
  const { accountId, phoneNumberId } = number.active ?? {}
  const { data, error, refetch } = useDrips(accountId)
  const { data: usage } = useEntitlementUsage(accountId)
  const actions = useDripActions(accountId)
  const drafts = useFormDraftIds()
  const [query, setQuery] = useState("")

  const drips = Array.isArray(data) ? forActiveNumber(data, phoneNumberId) : undefined
  const counts = useDripCounts(accountId, drips ?? [])
  const insight = dripsInsight({ drips: (drips ?? []).map((d) => ({ ...d, enrollments: counts[d.id] ?? d.enrollments })) })

  const wanted = query.trim().toLowerCase()
  const shown = (drips ?? []).filter((d) => `${d.name} ${d.description ?? ""} ${d.triggerTag ?? ""}`.toLowerCase().includes(wanted))
  const gate = listGate({
    number,
    read: { data: drips, error, retry: refetch },
    icon: Mails,
    things: "follow-ups",
    meanwhile: "Everyone in one keeps getting their messages.",
  })
  // Counted over the whole account: an owner who splits them across numbers
  // would otherwise first learn the total when one more is refused.
  const limit = usage?.limits.activeDrips ?? null
  const used = usage?.usage.activeDrips ?? null

  return (
    <>
      <h1 className="sr-only">Drip follow-ups</h1>
      <ListPane
        top={
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <ListSearch label="Search follow-ups" placeholder="Search follow-ups" value={query} onChange={setQuery} />
            <ListNew
              label="New follow-up"
              href="/dashboard/drips/new"
              disabledReason={number.active ? undefined : "Connect a WhatsApp number first"}
            />
          </div>
        }
      >
        {!wanted && phoneNumberId && drafts.has(dripDraftId(phoneNumberId)) && (
          <ListShortcut icon={PencilLine} href="/dashboard/drips/new">
            Unfinished follow-up
          </ListShortcut>
        )}
        {gate ??
          (shown.length > 0 ? (
            <>
              {!wanted && <InsightBanner insight={insight} className="mx-3 my-2" />}
              <ul aria-label="Your follow-ups">
                {shown.map((drip) => {
                  const people = counts[drip.id]
                  const held = drip.isActive && drip.heldReason === "meta_payment"
                  return (
                    <ListRow
                      key={drip.id}
                      href={`/dashboard/drips/${drip.id}`}
                      active={pathname.startsWith(`/dashboard/drips/${drip.id}`)}
                      picture={<ListIcon icon={Mails} className={drip.isActive ? undefined : "opacity-50"} />}
                      title={drip.name}
                      time={drip.isActive ? undefined : "Off"}
                      line={<span className="truncate">{joinsWhen(drip)}</span>}
                      note={
                        <>
                          {phoneNumberId && drafts.has(dripDraftId(phoneNumberId, drip.id)) && (
                            <span className="text-primary-emphasis">Draft, </span>
                          )}
                          {held ? <span className="text-destructive">Held by Meta billing</span> : lengthOf(drip)}
                          {people && people.active > 0 && `, ${people.active.toLocaleString()} in it`}
                        </>
                      }
                      menu={
                        <ListRowMenu label={`Actions for ${drip.name}`} busy={actions.busyId === drip.id}>
                          {actions.menu(drip)}
                        </ListRowMenu>
                      }
                    />
                  )
                })}
              </ul>
              {limit !== null && used !== null && !wanted && (
                <p className="p-4 text-center text-xs text-foreground-secondary">
                  {used} of {limit} on your plan switched on, across all your numbers.
                </p>
              )}
            </>
          ) : wanted ? (
            <EmptyState
              plain
              icon={SearchX}
              title="No follow-ups match"
              description="Try part of its name, or the label that starts it."
              className="px-4 py-10"
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  Show all follow-ups
                </Button>
              }
            />
          ) : (
            <EmptyState
              plain
              icon={Mails}
              title="No follow-ups yet"
              description="A welcome now, a tip after a day, an offer after a week. Write it once and everyone who joins gets it on time."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/drips/new">New follow-up</Link>
                </Button>
              }
            />
          ))}
        <AutomationPickerNote current="drip" className="border-t border-border-subtle px-4 py-4 lg:hidden" />
      </ListPane>
      {actions.dialogs}
    </>
  )
}
