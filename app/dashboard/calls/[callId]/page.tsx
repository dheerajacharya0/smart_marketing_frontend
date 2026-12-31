"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { MessageSquare } from "lucide-react"
import { CallButton } from "@/components/calls/call-button"
import { ChatAvatar } from "@/components/chat/chat-row"
import { DetailHeader, DetailMissing, DetailPane, DetailSection, DetailSkeleton } from "@/components/detail-pane"
import { Button } from "@/components/ui/button"
import { useAccountId } from "@/hooks/use-account-id"
import { callerLabel, callOutcome } from "@/lib/calls"
import { getErrorStatus } from "@/lib/errors"
import { cn } from "@/lib/utils"
import { getCall, listCalls } from "@/services/api"
import { CallLine } from "../call-line"

const BACK = { back: "/dashboard/calls", backLabel: "Back to calls" }
const WHEN = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

/** Call info: the person, and every call with them, this one marked. */
export default function CallInfoPage() {
  const { callId } = useParams<{ callId: string }>()
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()

  // Under "calls", so the list's live updates refresh these too.
  const call = useQuery({
    queryKey: ["calls", accountId ?? "", "one", callId],
    queryFn: () => getCall(accountId as string, callId),
    enabled: Boolean(accountId),
  })
  const waId = call.data?.customerWaId
  // On the number this call was on, as in the list.
  const phoneNumberId = call.data?.phoneNumberId
  const history = useQuery({
    queryKey: ["calls", accountId ?? "", "with", waId, phoneNumberId],
    queryFn: () => listCalls(accountId as string, { customerWaId: waId, phoneNumberId, limit: 50 }),
    enabled: Boolean(accountId && waId),
  })

  if (!resolved || call.isLoading) return <DetailSkeleton label="Loading call…" />
  if (!call.data) {
    const failed = accountError || (call.error && getErrorStatus(call.error) !== 404)
    return (
      <DetailMissing
        {...BACK}
        title="Call"
        failed={failed ? "Couldn't load this call." : null}
        onRetry={() => void (accountId ? call.refetch() : retryAccount())}
      >
        This call isn&apos;t on this account.
      </DetailMissing>
    )
  }

  const one = call.data
  const name = callerLabel(one)
  // An older call may be past the latest ones with this person.
  const others = (history.data?.items ?? []).filter((c) => c.id !== one.id)
  const calls = [one, ...others].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <DetailPane header={<DetailHeader {...BACK} title="Call info" titleBelow />}>
      <DetailSection>
        <div className="flex flex-col items-center text-center">
          <ChatAvatar name={name} className="h-24 w-24 [&>span]:text-3xl [&>span]:font-medium" />
          <h1 className="mt-3 max-w-full break-words text-xl font-medium">{name}</h1>
          {/* An unnamed caller's title is already the number. */}
          {one.customerName?.trim() && <p className="mt-0.5 tabular-nums text-foreground-secondary">+{one.customerWaId}</p>}
          <div className="mt-4 flex gap-2">
            {one.conversationId && (
              <Button className="h-11" asChild>
                <Link href={`/dashboard/chat/${one.conversationId}`}>
                  <MessageSquare /> Open chat
                </Link>
              </Button>
            )}
            <CallButton
              variant="label"
              label={callOutcome(one).tone === "missed" ? "Call back" : "Call"}
              className="h-11 px-4"
              accountId={accountId}
              phoneNumberId={one.phoneNumberId}
              customerWaId={one.customerWaId}
              customerName={one.customerName}
              conversationId={one.conversationId}
            />
          </div>
        </div>
      </DetailSection>
      <DetailSection title={calls.length === 1 ? "This call" : "Calls with them"}>
        <ul className="divide-y divide-border-subtle text-sm">
          {calls.map((c) => (
            <li
              key={c.id}
              aria-current={c.id === one.id && calls.length > 1 ? "true" : undefined}
              className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 py-3", c.id === one.id && calls.length > 1 && "font-medium")}
            >
              <CallLine call={c} />
              <span className="tabular-nums text-foreground-secondary">{WHEN.format(new Date(c.createdAt))}</span>
            </li>
          ))}
        </ul>
        {history.isError && <p className="mt-3 text-sm text-muted-foreground">Couldn&apos;t load your other calls with them.</p>}
      </DetailSection>
    </DetailPane>
  )
}
