"use client"

import { useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Clock, Flag, GitBranch, HelpCircle, MessageSquare, MousePointerClick, Pencil, UserRound, Users, type LucideIcon } from "lucide-react"

import { LoadFailed } from "@/components/load-failed"
import { PageHeader } from "@/components/page-header"
import { ThreadKnot } from "@/components/thread-list"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { useActiveNumber } from "@/hooks/use-active-number"
import { queryKeys } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { flowOutline } from "@/lib/flow-outline"
import { toastActionError } from "@/lib/plan-limit-toast"
import { getFlow, listFlowSessions, updateFlow, type Flow, type FlowNode, type FlowSession } from "@/services/api"

const STATUSES: { status: FlowSession["status"]; label: string }[] = [
  { status: "active", label: "In it now" },
  { status: "completed", label: "Finished" },
  { status: "handed_off", label: "Passed to your team" },
]

const LOOK: Record<FlowNode["type"], { icon: LucideIcon; tone?: string }> = {
  message: { icon: MessageSquare, tone: "bg-success-soft text-success" },
  buttons: { icon: MousePointerClick },
  question: { icon: HelpCircle },
  condition: { icon: GitBranch, tone: "bg-muted text-foreground-secondary" },
  delay: { icon: Clock, tone: "bg-muted text-foreground-secondary" },
  handoff: { icon: UserRound, tone: "bg-warning-soft text-warning" },
  end: { icon: Flag, tone: "bg-success-soft text-success" },
}

function startsWhen(flow: Flow): string {
  if (flow.triggerMatchType === "any") return "Starts on any message."
  const words = (flow.triggerKeywords ?? []).map((k) => `"${k}"`).join(" or ")
  return flow.triggerMatchType === "exact" ? `Starts when someone sends exactly ${words}.` : `Starts when a message contains ${words}.`
}

/** One chatbot: what starts it, the conversation it holds, and how people fared. */
export default function FlowPage() {
  const { flowId } = useParams<{ flowId: string }>()
  const { active, error: numberError, pending, retry } = useActiveNumber()
  const accountId = active?.accountId
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)

  const flow = useQuery({
    queryKey: ["flow", accountId ?? "", flowId],
    queryFn: () => getFlow(flowId, accountId as string),
    enabled: Boolean(accountId),
  })
  const counts = useQuery({
    queryKey: ["flow-counts", accountId ?? "", flowId],
    queryFn: async () => {
      const totals = await Promise.all(STATUSES.map(({ status }) => listFlowSessions(flowId, accountId as string, { status, limit: 1 })))
      return Object.fromEntries(STATUSES.map(({ status }, i) => [status, totals[i].total ?? 0])) as Record<FlowSession["status"], number>
    },
    enabled: Boolean(accountId),
  })

  const toggle = async (isActive: boolean) => {
    if (!accountId) return
    setSaving(true)
    try {
      await updateFlow(flowId, { accountId, isActive })
      await flow.refetch()
      void queryClient.invalidateQueries({ queryKey: queryKeys.flows(accountId) })
    } catch (err) {
      toastActionError(err, "Couldn't change this chatbot")
    } finally {
      setSaving(false)
    }
  }

  const back = (
    <Button asChild variant="ghost" className="-ml-3 h-11">
      <Link href="/dashboard/flows">
        <ArrowLeft /> Back to chatbots
      </Link>
    </Button>
  )

  if (!active && numberError) {
    return <LoadFailed className="py-16" message="Couldn't load your WhatsApp number." onRetry={() => void retry()} />
  }
  if (flow.isError && !flow.data) {
    return (
      <div className="space-y-4">
        {back}
        <LoadFailed
          className="py-16"
          message={`${getErrorMessage(flow.error, "Couldn't load this chatbot")}. It keeps answering as before.`}
          onRetry={() => void flow.refetch()}
        />
      </div>
    )
  }
  if (!pending && !active) {
    return (
      <div className="space-y-4">
        {back}
        <p className="text-foreground-secondary">Connect a WhatsApp number first.</p>
      </div>
    )
  }
  if (!flow.data) {
    return (
      <div className="space-y-6" aria-busy aria-label="Loading">
        {back}
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    )
  }

  const f = flow.data
  const steps = flowOutline(f.definition)

  return (
    <div className="space-y-6">
      <div>
        {back}
        <PageHeader
          className="mb-0 mt-2"
          title={f.name}
          description={[f.description, startsWhen(f)].filter(Boolean).join(". ")}
          actions={
            <Button asChild className="h-11 sm:h-10">
              <Link href={`/dashboard/flows/${flowId}/edit`}>
                <Pencil /> Edit chatbot
              </Link>
            </Button>
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>The conversation</CardTitle>
          </CardHeader>
          <CardContent>
            {steps.length === 0 ? (
              <p className="text-sm text-foreground-secondary">This chatbot has no steps yet. Edit it to add some.</p>
            ) : (
              <ol>
                {steps.map((step, i) => {
                  const { icon: Icon, tone } = LOOK[step.type] ?? LOOK.message
                  // Straight on to the next line needs no words.
                  const exits = step.exits.filter((e) => e.label || e.to !== step.number + 1)
                  return (
                    <ThreadKnot key={step.id} mark={<Icon aria-hidden className="h-4 w-4" />} tone={tone} last={i === steps.length - 1}>
                      <p className="font-medium">
                        {step.number}. {step.title}
                      </p>
                      {step.text && <p className="mt-0.5 line-clamp-3 break-words text-sm text-foreground-secondary">{step.text}</p>}
                      {exits.length > 0 && (
                        <ul className="mt-2 space-y-1 text-sm">
                          {exits.map((e, n) => (
                            <li key={n} className="flex flex-wrap gap-x-2">
                              {e.label && <span className="min-w-0 break-words">{e.label}:</span>}
                              <span className="text-foreground-secondary">{e.to ? `${e.label ? "goes" : "Goes"} to step ${e.to}` : e.label ? "the chat ends" : "The chat ends"}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </ThreadKnot>
                  )
                })}
              </ol>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardContent className="flex items-center justify-between gap-4 p-5 sm:p-6 sm:pt-6">
              <div>
                <p id="flow-on" className="font-medium">
                  {f.isActive ? "On" : "Off"}
                </p>
                <p className="text-sm text-foreground-secondary">
                  {f.isActive ? "It answers when someone starts it." : "It doesn't answer anyone while this is off."}
                </p>
              </div>
              <Switch aria-labelledby="flow-on" checked={f.isActive} disabled={saving} onCheckedChange={(v) => void toggle(v)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>People</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {counts.isError && !counts.data ? (
                <LoadFailed className="py-2" message="Couldn't count the people in this chatbot." onRetry={() => void counts.refetch()} />
              ) : (
                <dl className="divide-y divide-border-subtle">
                  {STATUSES.map(({ status, label }) => (
                    <div key={status} className="flex items-center justify-between gap-3 py-2.5">
                      <dt className="text-sm text-foreground-secondary">{label}</dt>
                      <dd className="font-mono font-semibold tabular-nums">
                        {counts.data ? counts.data[status].toLocaleString() : <Skeleton className="h-5 w-8" />}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              <Button asChild variant="outline" className="h-11 w-full">
                <Link href={`/dashboard/flows/${flowId}/sessions`}>
                  <Users /> See everyone and their answers
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
