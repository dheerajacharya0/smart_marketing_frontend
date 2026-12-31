"use client"

import { useCallback, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Phone, PhoneMissed } from "lucide-react"
import { CallButton } from "@/components/calls/call-button"
import { ChatAvatar } from "@/components/chat/chat-row"
import { EmptyState } from "@/components/empty-state"
import { Chip, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { ListPane, ListRow, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { useAccountId } from "@/hooks/use-account-id"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useChatSocket } from "@/hooks/use-chat-socket"
import { missedCallsKey, useMarkCallsSeen } from "@/hooks/use-missed-calls"
import { callerLabel } from "@/lib/calls"
import { chatTime } from "@/lib/chat-list"
import { getErrorStatus } from "@/lib/errors"
import { listCalls, type CallListFilters } from "@/services/api"
import { CallLine } from "./call-line"

type Filter = "all" | "missed" | "inbound" | "outbound"

const PAGE_SIZE = 50
/** The most the backend gives at once. */
const MOST = 200

const FILTERS: Record<Filter, CallListFilters> = {
  all: {},
  missed: { direction: "inbound", status: "missed" },
  inbound: { direction: "inbound" },
  outbound: { direction: "outbound" },
}
const DIRECTIONS = [
  ["all", "Both"],
  ["inbound", "Incoming"],
  ["outbound", "Outgoing"],
] as const

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

/**
 * Every WhatsApp call, newest first: who, what came of it, and a way to call
 * back. Opening it clears the missed-call badge.
 */
export function CallSidebar() {
  const pathname = usePathname()
  const { accountId, resolved: accountResolved, error: accountError, retry: retryAccount } = useAccountId()
  // The log follows the number being worked on. Ringing and the missed-call
  // badge stay account-wide: a call on any number still needs answering.
  const { active } = useActiveNumber()
  const phoneNumberId = active?.phoneNumberId
  const queryClient = useQueryClient()
  const markSeen = useMarkCallsSeen()
  const [filter, setFilter] = useState<Filter>("all")
  const [limit, setLimit] = useState(PAGE_SIZE)
  const pick = (value: Filter) => {
    setFilter(value)
    setLimit(PAGE_SIZE)
  }

  useEffect(() => {
    if (accountId) markSeen(accountId)
  }, [accountId, markSeen])

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["calls", accountId ?? "", filter, limit, phoneNumberId ?? ""] as const,
    queryFn: () => listCalls(accountId as string, { ...FILTERS[filter], limit, phoneNumberId }),
    enabled: Boolean(accountId),
    placeholderData: keepPreviousData,
    retry: false,
  })

  // A call starting, being answered or ending anywhere on the account.
  useChatSocket(
    accountId,
    useCallback(
      (msg) => {
        if (msg.type !== "call") return
        void queryClient.invalidateQueries({ queryKey: ["calls", accountId ?? ""] })
        // This page is open, so what's missed now has been seen.
        if (accountId) markSeen(accountId)
        void queryClient.invalidateQueries({ queryKey: missedCallsKey(accountId ?? "") })
      },
      [queryClient, accountId, markSeen],
    ),
  )

  const items = data?.items ?? []
  const now = Date.now()
  const forbidden = getErrorStatus(error) === 403

  return (
    <>
      <h1 className="sr-only">Calls</h1>
      <ListPane
        top={
          !forbidden && (
            <div className="px-3 pb-2 pt-3">
              <FilterChips label="Which calls">
                <Chip on={filter === "all"} onClick={() => pick("all")}>
                  All
                </Chip>
                <Chip on={filter === "missed"} onClick={() => pick("missed")}>
                  Missed
                </Chip>
                <MoreFilters>
                  <FilterGroup
                    title="Direction"
                    value={filter === "missed" ? "" : filter}
                    options={DIRECTIONS}
                    onChange={(value) => pick(value as Filter)}
                  />
                </MoreFilters>
                {filter === "inbound" && <PickedChip onClear={() => pick("all")}>Incoming</PickedChip>}
                {filter === "outbound" && <PickedChip onClear={() => pick("all")}>Outgoing</PickedChip>}
              </FilterChips>
            </div>
          )
        }
      >
        {forbidden ? (
          <EmptyState
            plain
            icon={Phone}
            title="Calls aren't available to you"
            description="Only teammates who can see every conversation take and make calls. Ask an admin if you need access."
            className="px-4 py-10"
          />
        ) : !accountId && accountError ? (
          <LoadFailed
            className="px-4 py-10"
            message="Couldn't load your account. Incoming calls still ring."
            onRetry={() => void retryAccount()}
          />
        ) : isLoading || !accountResolved ? (
          <ListSkeleton label="Loading calls" />
        ) : error && !data ? (
          <LoadFailed className="px-4 py-10" message="Couldn't load your calls." onRetry={() => void refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            plain
            icon={filter === "missed" ? PhoneMissed : Phone}
            title={filter === "missed" ? "No missed calls" : "No calls yet"}
            description={
              filter === "missed"
                ? "Every call that came in was picked up."
                : "When a customer calls your WhatsApp number it rings here, and you can call anyone who has allowed it from their chat."
            }
            className="px-4 py-10"
          />
        ) : (
          <>
            <ul aria-label="Calls">
              {items.map((call) => {
                const at = new Date(call.createdAt)
                const day = chatTime(at, now)
                const today = at.toDateString() === new Date(now).toDateString()
                return (
                  <ListRow
                    key={call.id}
                    href={`/dashboard/calls/${call.id}`}
                    active={pathname === `/dashboard/calls/${call.id}`}
                    picture={<ChatAvatar name={callerLabel(call)} />}
                    title={callerLabel(call)}
                    line={<CallLine call={call} />}
                    // Today's say their time already.
                    note={today ? day : `${day}, ${TIME.format(at)}`}
                    action={
                      <CallButton
                        className="h-11 w-11 rounded-full text-primary-emphasis"
                        accountId={accountId}
                        phoneNumberId={call.phoneNumberId}
                        customerWaId={call.customerWaId}
                        customerName={call.customerName}
                        conversationId={call.conversationId}
                      />
                    }
                  />
                )
              })}
            </ul>
            {items.length < (data?.total ?? 0) && (
              <div className="flex justify-center p-4">
                {limit >= MOST ? (
                  <p className="text-xs text-foreground-secondary">Showing the latest {MOST}</p>
                ) : (
                  <Button variant="outline" size="sm" disabled={isFetching} onClick={() => setLimit((n) => Math.min(n + PAGE_SIZE, MOST))}>
                    {isFetching && <Loader2 className="animate-spin" />}
                    Show more
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </ListPane>
    </>
  )
}
