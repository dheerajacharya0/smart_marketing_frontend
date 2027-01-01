"use client"

import { useState } from "react"
import { useParams } from "next/navigation"
import { Inbox } from "lucide-react"
import { DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { Chip, FilterChips } from "@/components/filter-chips"
import { ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { openGate } from "@/components/number-gates"
import { Pager } from "@/components/pager"
import { Answers, NumberRow } from "@/components/person-row"
import { useActiveNumber } from "@/hooks/use-active-number"
import { queryKeys, useFlow, useFlowSessions } from "@/hooks/use-queries"
import { useRealPage } from "@/hooks/use-real-page"
import { flowOutline } from "@/lib/flow-outline"
import type { FlowSession } from "@/services/api"

const PAGE_SIZE = 20

const FILTERS: { value?: FlowSession["status"]; label: string }[] = [
  { label: "All" },
  { value: "active", label: "In it now" },
  { value: "completed", label: "Finished" },
  { value: "handed_off", label: "With your team" },
]

/**
 * When a waiting chat picks up again. A timer that is due but not yet picked up
 * is normal, since they are looked at every so often, so that reads as "any
 * moment" rather than as something stuck.
 */
function resumeLabel(resumeAt: string): string | null {
  const minutes = Math.round((new Date(resumeAt).getTime() - Date.now()) / 60_000)
  if (Number.isNaN(minutes)) return null
  if (minutes <= 0) return "goes on any moment"
  if (minutes < 60) return `goes on in ${minutes} min`
  const hours = Math.round(minutes / 60)
  return `goes on in ${hours} ${hours === 1 ? "hour" : "hours"}`
}

/** Everyone who has talked to a chatbot, and what they answered. */
export default function FlowSessionsPage() {
  const { flowId } = useParams<{ flowId: string }>()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  const flow = useFlow(accountId, flowId)
  const [status, setStatus] = useState<FlowSession["status"]>()
  const [offset, setOffset] = useState(0)
  const sessions = useFlowSessions(accountId, flowId, { status, limit: PAGE_SIZE, offset })
  const total = sessions.data?.total
  useRealPage({ offset, setOffset, pageSize: PAGE_SIZE, total }, queryKeys.flowSessions(accountId ?? "", flowId))

  const back = `/dashboard/flows/${flowId}`
  const gate = openGate({
    number,
    // Only its name comes from there: the people are shown even when it can't be read.
    read: { data: flow.data ?? sessions.data, error: flow.error, retry: flow.refetch },
    thing: "chatbot",
    back,
    backLabel: "Back to the chatbot",
    title: "People",
    alone: true,
  })
  if (gate) return gate

  const steps = flowOutline(flow.data?.definition)
  const lineOf = (s: FlowSession) => {
    if (s.status === "completed") return "Finished"
    if (s.status === "handed_off") return "Passed to your team"
    const at = steps.find((step) => step.id === s.currentNodeId)
    const resumes = s.resumeAt && resumeLabel(s.resumeAt)
    return [at ? `At step ${at.number}, ${at.title.toLowerCase()}` : "In it now", resumes].filter(Boolean).join(", ")
  }
  const rows = sessions.data?.items ?? []

  return (
    <DetailPane
      header={
        <DetailHeader
          alone
          back={back}
          backLabel="Back to the chatbot"
          title={flow.data ? `People in ${flow.data.name}` : "People"}
          line="Who talked to it, and what they answered"
        />
      }
    >
      <DetailSection>
        <FilterChips label="Which people">
          {FILTERS.map((f) => (
            <Chip
              key={f.label}
              on={status === f.value}
              onClick={() => {
                setStatus(f.value)
                setOffset(0)
              }}
            >
              {f.label}
            </Chip>
          ))}
        </FilterChips>
        <div className="mt-2">
          {!sessions.data ? (
            sessions.isError ? (
              <LoadFailed message="Couldn't load the people in this chatbot." onRetry={() => void sessions.refetch()} />
            ) : (
              <ListSkeleton label="Loading people" />
            )
          ) : rows.length === 0 ? (
            <EmptyState
              plain
              icon={Inbox}
              title={status ? "Nobody here" : "Nobody yet"}
              description={status ? "Pick another filter to see the rest." : "People show up here as soon as they start this chatbot."}
            />
          ) : (
            <ul aria-label="People in this chatbot">
              {rows.map((s) => (
                <NumberRow key={s.id} waId={s.contactWaId} chatId={s.conversationId} at={s.updatedAt} line={lineOf(s)}>
                  <Answers of={s.variables} />
                </NumberRow>
              ))}
            </ul>
          )}
        </div>
        <Pager label="Pages of people" offset={offset} pageSize={PAGE_SIZE} total={total ?? 0} onChange={setOffset} />
      </DetailSection>
    </DetailPane>
  )
}
