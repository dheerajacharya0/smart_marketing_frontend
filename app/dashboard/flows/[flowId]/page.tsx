"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
  Bot,
  ChevronRight,
  Clock,
  Flag,
  GitBranch,
  HelpCircle,
  Loader2,
  MessageSquare,
  MoreVertical,
  MousePointerClick,
  Pencil,
  UserCheck,
  type LucideIcon,
} from "lucide-react"
import { ChatScene, SceneIn, SceneNote, SceneOut, SceneWords } from "@/components/chat-scene"
import { DetailFacts, DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { ListIcon } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { openGate } from "@/components/number-gates"
import { OnOffSection } from "@/components/on-off-section"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useActiveNumber } from "@/hooks/use-active-number"
import { queryKeys, useFlow } from "@/hooks/use-queries"
import { buttonsOf, flowOpening, flowOutline, startsWhen, type OutlineStep } from "@/lib/flow-outline"
import { listFlowSessions, type Flow, type FlowNode, type FlowSession } from "@/services/api"
import { useFlowActions } from "../use-flow-actions"

const STATUSES: { status: FlowSession["status"]; label: string }[] = [
  { status: "active", label: "In it now" },
  { status: "completed", label: "Finished" },
  { status: "handed_off", label: "Passed to your team" },
]

const STEP_ICON: Record<FlowNode["type"], LucideIcon> = {
  message: MessageSquare,
  buttons: MousePointerClick,
  question: HelpCircle,
  condition: GitBranch,
  delay: Clock,
  handoff: UserCheck,
  end: Flag,
}

/** How much of the chat is played above the list of every step. */
const PLAYED = 3

/** One chatbot: how its chat begins, whether it is on, how people fared, and every step it has. */
export default function FlowPage() {
  const { flowId } = useParams<{ flowId: string }>()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  const actions = useFlowActions(accountId)
  const read = useFlow(accountId, flowId)
  const flow = read.data
  const gate = openGate({
    number,
    read: { data: flow, error: read.error, retry: read.refetch },
    thing: "chatbot",
    meanwhile: "It keeps answering as before.",
    back: "/dashboard/flows",
    backLabel: "Back to chatbots",
    title: "Chatbot",
  })
  if (gate || !flow || !accountId) return gate

  const steps = flowOutline(flow.definition)
  const busy = actions.busyId === flow.id

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/flows"
          backLabel="Back to chatbots"
          picture={<ListIcon icon={Bot} className="h-10 w-10" />}
          title={flow.name}
          line={startsWhen(flow)}
          actions={
            <>
              <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" asChild>
                <Link href={`/dashboard/flows/${flow.id}/edit`}>
                  <Pencil aria-hidden /> <span className="sr-only sm:not-sr-only">Edit</span>
                </Link>
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this chatbot" disabled={busy}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {actions.menu(flow)}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      <Opening flow={flow} steps={steps} />

      <OnOffSection
        on={flow.isActive}
        means={flow.isActive ? "It answers when someone starts it." : "It doesn't answer anyone while this is off."}
        disabled={busy}
        onChange={(on) => actions.turn(flow, on)}
      />

      <People flowId={flow.id} accountId={accountId} />

      <DetailSection title="Every step">
        {steps.length === 0 ? (
          <p className="text-sm text-foreground-secondary">This chatbot has no steps yet. Edit it to add some.</p>
        ) : (
          <ol aria-label="Every step" className="divide-y divide-border-subtle">
            {steps.map((step) => (
              <Step key={step.id} step={step} />
            ))}
          </ol>
        )}
      </DetailSection>

      <DetailSection title="Details">
        {flow.description && <p className="mb-3 break-words text-sm">{flow.description}</p>}
        <DetailFacts facts={[["Priority", `${flow.priority}, lower goes first`]]} />
      </DetailSection>
      {actions.dialogs}
    </DetailPane>
  )
}

/** The start of the chat as the customer sees it: what they write, what comes back, the first way it can go on. */
function Opening({ flow, steps }: { flow: Flow; steps: OutlineStep[] }) {
  return (
    <ChatScene label="How the chat begins" off={!flow.isActive}>
      <SceneIn>
        {flow.triggerMatchType === "any" ? (
          "Any message at all"
        ) : (
          <SceneWords words={flow.triggerKeywords ?? []} anywhere={flow.triggerMatchType === "contains"} />
        )}
      </SceneIn>
      {flowOpening(steps, PLAYED).map(({ step, tapped }, i, played) => {
        const buttons = buttonsOf(step)
        // Said nothing: it only waits, or decides which way to go.
        const silent = step.type === "delay" || step.type === "condition" || (step.type === "end" && !step.text)
        return (
          <div key={step.id} className="contents">
            {tapped && <SceneIn>{tapped}</SceneIn>}
            {played[i - 1]?.step.type === "question" && (
              <SceneIn>
                <span className="text-foreground-secondary">Their answer</span>
              </SceneIn>
            )}
            {silent ? (
              <SceneNote icon={STEP_ICON[step.type]}>{[step.title, step.type === "delay" && step.text].filter(Boolean).join(" ")}</SceneNote>
            ) : (
              step.text && <SceneOut buttons={buttons}>{step.text}</SceneOut>
            )}
            {step.type === "handoff" && <SceneNote icon={UserCheck}>Your team takes over</SceneNote>}
          </div>
        )
      })}
    </ChatScene>
  )
}

function Step({ step }: { step: OutlineStep }) {
  const Icon = STEP_ICON[step.type] ?? MessageSquare
  // Straight on to the next line needs no words.
  const exits = step.exits.filter((e) => e.label || e.to !== step.number + 1)
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-border/60 text-foreground-secondary">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base">
          {step.number}. {step.title}
        </p>
        {step.text && <p className="mt-0.5 line-clamp-3 break-words text-sm text-foreground-secondary">{step.text}</p>}
        {exits.length > 0 && (
          <ul className="mt-1.5 space-y-1 text-sm">
            {exits.map((e, i) => {
              const goes = e.to ? `goes to step ${e.to}` : "the chat ends"
              return (
                <li key={i} className="flex flex-wrap gap-x-2">
                  {e.label && <span className="min-w-0 break-words">{e.label}:</span>}
                  <span className="text-foreground-secondary">{e.label ? goes : goes[0].toUpperCase() + goes.slice(1)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </li>
  )
}

function People({ flowId, accountId }: { flowId: string; accountId: string }) {
  const counts = useQuery({
    queryKey: [...queryKeys.flowSessions(accountId, flowId), "counts"],
    queryFn: async () => {
      const totals = await Promise.all(STATUSES.map(({ status }) => listFlowSessions(flowId, accountId, { status, limit: 1 })))
      return Object.fromEntries(STATUSES.map(({ status }, i) => [status, totals[i].total ?? 0])) as Record<FlowSession["status"], number>
    },
  })
  return (
    <DetailSection title="People">
      {counts.isError && !counts.data ? (
        <LoadFailed className="py-2" message="Couldn't count the people in this chatbot." onRetry={() => void counts.refetch()} />
      ) : (
        <DetailFacts
          facts={STATUSES.map(({ status, label }) => [
            label,
            <span key={status} className="tabular-nums">
              {counts.data ? counts.data[status].toLocaleString() : <Skeleton className="h-5 w-8" />}
            </span>,
          ])}
        />
      )}
      <Link
        href={`/dashboard/flows/${flowId}/sessions`}
        className="focus-ring -mx-2 mt-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 text-base text-primary-emphasis hover:bg-accent"
      >
        See everyone and their answers <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
      </Link>
    </DetailSection>
  )
}
