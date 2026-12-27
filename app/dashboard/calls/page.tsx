"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Loader2,
  MessageSquare,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
} from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { Bundle } from "@/components/bundle"
import { OpenList } from "@/components/open-list"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CallButton } from "@/components/calls/call-button"
import { useAccountId } from "@/hooks/use-account-id"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useChatSocket } from "@/hooks/use-chat-socket"
import { missedCallsKey, useMarkCallsSeen } from "@/hooks/use-missed-calls"
import { callOutcome, callerLabel } from "@/lib/calls"
import { getErrorStatus } from "@/lib/errors"
import { cn } from "@/lib/utils"
import { listCalls, type CallListFilters, type WhatsappCall } from "@/services/api"

type Filter = "all" | "missed" | "inbound" | "outbound"

const PAGE_SIZE = 50

const FILTERS: Record<Filter, CallListFilters> = {
  all: {},
  missed: { direction: "inbound", status: "missed" },
  inbound: { direction: "inbound" },
  outbound: { direction: "outbound" },
}

const DAY = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" })
const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })

/** "Today", "Yesterday", or the date in full. */
function dayName(date: Date): string {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  if (date.toDateString() === new Date().toDateString()) return "Today"
  return date.toDateString() === yesterday.toDateString() ? "Yesterday" : DAY.format(date)
}

/** Calls in the order they came, split where the day changes. */
function byDay(calls: readonly WhatsappCall[]): { day: string; calls: WhatsappCall[] }[] {
  const days: { day: string; calls: WhatsappCall[] }[] = []
  for (const call of calls) {
    const day = dayName(new Date(call.createdAt))
    const last = days[days.length - 1]
    if (last?.day === day) last.calls.push(call)
    else days.push({ day, calls: [call] })
  }
  return days
}

function CallIcon({ call }: { call: WhatsappCall }) {
  const { tone } = callOutcome(call)
  const outbound = call.direction === "outbound"
  const Icon = outbound ? PhoneOutgoing : tone === "missed" ? PhoneMissed : PhoneIncoming
  return (
    <span
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
        tone === "missed" ? "bg-destructive-soft text-destructive" : "bg-success-soft text-success",
      )}
    >
      <Icon aria-hidden className="h-5 w-5" />
    </span>
  )
}

/** The call as a line as long as the talk was. One nobody answered never gets going. */
function TalkLine({ call, longest }: { call: WhatsappCall; longest: number }) {
  const seconds = call.durationSeconds ?? 0
  const { tone, label } = callOutcome(call)
  const direction = call.direction === "outbound" ? "Outgoing" : "Incoming"
  return (
    <div className="min-w-0">
      <p className={cn("text-sm", tone === "missed" ? "font-medium text-destructive" : "text-foreground-secondary")}>
        {tone === "missed" && call.direction === "inbound" ? label : `${direction}, ${label.toLowerCase()}`}
      </p>
      {seconds > 0 ? (
        <div style={{ width: `${Math.max(6, (seconds / longest) * 100)}%` }}>
          <Bundle value={1} max={3} className="h-4" />
        </div>
      ) : (
        <div aria-hidden className={cn("mt-2 w-10 border-t-2 border-dashed", tone === "missed" ? "border-destructive" : "border-border-strong")} />
      )}
    </div>
  )
}

function CallRow({ call, accountId, longest }: { call: WhatsappCall; accountId: string; longest: number }) {
  const outcome = callOutcome(call)
  const who = callerLabel(call)
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-4 md:grid-cols-[auto_15rem_minmax(0,1fr)_auto]">
      <CallIcon call={call} />
      <div className="min-w-0">
        <p className="truncate text-base font-medium">{who}</p>
        <p className="truncate text-sm text-foreground-secondary">
          {TIME.format(new Date(call.createdAt))}
          {/* An unnamed caller's title is already the number. */}
          {call.customerName?.trim() ? `, +${call.customerWaId}` : ""}
        </p>
      </div>
      <div className="col-span-2 col-start-2 row-start-2 md:col-span-1 md:col-start-3 md:row-start-1">
        <TalkLine call={call} longest={longest} />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {call.conversationId ? (
          <Button variant="ghost" size="icon" className="h-11 w-11 rounded-full" asChild>
            <Link href={`/dashboard/chat/${call.conversationId}`} aria-label={`Open the chat with ${who}`}>
              <MessageSquare />
            </Link>
          </Button>
        ) : null}
        <CallButton
          variant="label"
          label={outcome.tone === "missed" ? "Call back" : "Call"}
          accountId={accountId}
          phoneNumberId={call.phoneNumberId}
          customerWaId={call.customerWaId}
          customerName={call.customerName}
          conversationId={call.conversationId}
        />
      </div>
    </li>
  )
}

/**
 * Every WhatsApp call on the account, newest first: who called, who was
 * called, what came of it, and a way to call back. Opening it clears the
 * missed-call badge.
 */
export default function CallsPage() {
  const { accountId, resolved: accountResolved, error: accountError, retry: retryAccount } = useAccountId()
  // The log follows the number being worked on. Ringing and the missed-call
  // badge stay account-wide: a call on any number still needs answering.
  const { active } = useActiveNumber()
  const phoneNumberId = active?.phoneNumberId
  const queryClient = useQueryClient()
  const markSeen = useMarkCallsSeen()
  const [filter, setFilter] = useState<Filter>("all")
  const [limit, setLimit] = useState(PAGE_SIZE)

  useEffect(() => {
    if (accountId) markSeen(accountId)
  }, [accountId, markSeen])

  const queryKey = ["calls", accountId ?? "", filter, limit, phoneNumberId ?? ""] as const
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey,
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
  const total = data?.total ?? 0
  const longest = Math.max(1, ...items.map((c) => c.durationSeconds ?? 0))
  const forbidden = getErrorStatus(error) === 403

  return (
    <div className="space-y-8">
      <PageHeader
        title="Calls"
        description="A call rings every teammate who can see all conversations. The first to answer takes it."
      />

      <Tabs
        value={filter}
        onValueChange={(value) => {
          setFilter(value as Filter)
          setLimit(PAGE_SIZE)
        }}
      >
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="missed">Missed</TabsTrigger>
          <TabsTrigger value="inbound">Incoming</TabsTrigger>
          <TabsTrigger value="outbound">Outgoing</TabsTrigger>
        </TabsList>
      </Tabs>

      <section aria-label="Calls">
          {forbidden ? (
            <EmptyState
              plain
              icon={Phone}
              title="Calls aren't available to you"
              description="Only teammates who can see every conversation take and make calls. Ask an admin if you need access."
            />
          ) : !accountId && accountError ? (
            <LoadFailed
              className="py-10"
              message="Couldn't load your account. Incoming calls still ring."
              onRetry={() => void retryAccount()}
            />
          ) : isLoading || !accountResolved ? (
            // `!accountResolved` too: until the account is known the query is
            // disabled, not loading, and the page flashed "No calls yet".
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : error && !data ? (
            // Only 403 was told apart before; any other failure read as
            // "No calls yet".
            <LoadFailed className="py-10" message="Couldn't load your calls." onRetry={() => void refetch()} />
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
            />
          ) : (
            <div className="space-y-8">
              {byDay(items).map(({ day, calls }) => (
                <div key={day}>
                  <h2 className="text-lg">{day}</h2>
                  <OpenList label={`Calls, ${day}`}>
                    {calls.map((call) => (
                      <CallRow key={call.id} call={call} accountId={accountId as string} longest={longest} />
                    ))}
                  </OpenList>
                </div>
              ))}
            </div>
          )}
      </section>

      {items.length < total ? (
        <div className="flex justify-center">
          <Button variant="outline" disabled={isFetching || limit >= 200} onClick={() => setLimit((n) => Math.min(n + PAGE_SIZE, 200))}>
            {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {limit >= 200 ? "Showing the latest 200" : "Show more"}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
