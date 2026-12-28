"use client"

import { useQuery } from "@tanstack/react-query"
import { Check, Tag, UserPlus } from "lucide-react"

import { strand } from "@/lib/campaign-stage"
import { waitingAtSteps, whenLabel } from "@/lib/drip-line"
import { cumulativeHours } from "@/lib/drip-utils"
import { listDripEnrollments, type DripSequence } from "@/services/api"
import { cn } from "@/lib/utils"

/** One request's worth. Past this the split per message would be a guess, so it isn't shown. */
const MOST = 100

const STOP = "relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4 ring-background"

/**
 * A series as one line over days: who joins, each message on its day, how many
 * people wait for it right now, and how many went all the way.
 */
export function DripLine({
  drip,
  accountId,
  counts,
}: {
  drip: DripSequence
  accountId: string
  counts?: { active: number; completed: number }
}) {
  const steps = drip.steps ?? []
  const { data } = useQuery({
    queryKey: ["drip-positions", accountId, drip.id],
    queryFn: () => listDripEnrollments(drip.id, accountId, { status: "active", limit: MOST }),
    enabled: (counts?.active ?? 0) > 0 && (counts?.active ?? 0) <= MOST,
    retry: false,
  })
  const people = Array.isArray(data?.items) ? data.items : null
  const waiting = people && data && data.total <= people.length ? waitingAtSteps(people, steps.length) : null
  const off = !drip.isActive

  return (
    <div className="relative -mx-4 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:px-0">
      <ol className={cn("flex min-w-max sm:min-w-full", off && "opacity-60")}>
        <Stop
          first
          mark={drip.triggerType === "tag" ? <Tag aria-hidden className="h-4 w-4" /> : <UserPlus aria-hidden className="h-4 w-4" />}
          tone="bg-primary-soft text-primary-emphasis"
          when="Joins"
          what={drip.triggerType === "tag" ? `Gets the label “${drip.triggerTag}”` : "You add them"}
        />
        {steps.map((step, i) => (
          <Stop
            key={i}
            mark={<span className="font-semibold tabular-nums">{i + 1}</span>}
            tone="bg-foreground text-background"
            when={whenLabel(cumulativeHours(steps, i))}
            what={step.templateName}
            waiting={waiting?.[i]}
          />
        ))}
        <Stop
          last
          mark={<Check aria-hidden className="h-5 w-5" />}
          tone="bg-success text-success-foreground"
          when="Finished"
          what={counts ? `${counts.completed.toLocaleString()} ${counts.completed === 1 ? "person" : "people"}` : ""}
        />
      </ol>
    </div>
  )
}

function Stop({
  mark,
  tone,
  when,
  what,
  waiting,
  first,
  last,
}: {
  mark: React.ReactNode
  tone: string
  when: string
  what: string
  waiting?: number
  first?: boolean
  last?: boolean
}) {
  return (
    <li className={cn("relative w-44 pt-9", last ? "w-32 shrink-0" : "sm:w-auto sm:flex-1 sm:basis-44")}>
      {!last && <Thread />}
      {/* People on their way to this message, just before it on the line. */}
      {!first && !!waiting && (
        <span className="absolute right-full top-0 z-10 flex flex-col items-end whitespace-nowrap pr-1">
          <span className="flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
            <span aria-hidden className="signal-pulse h-1.5 w-1.5 rounded-full bg-success" />
            {waiting.toLocaleString()} waiting
          </span>
          <Dots count={waiting} />
        </span>
      )}
      <span className={cn(STOP, tone)}>{mark}</span>
      <p className="mt-3 text-sm font-semibold">{when}</p>
      <p className="break-words pr-4 text-sm text-foreground-secondary">{what}</p>
    </li>
  )
}

/** One dot per person, up to six, sitting on the thread. */
function Dots({ count }: { count: number }) {
  return (
    <span aria-hidden className="mt-[1.375rem] flex gap-1">
      {Array.from({ length: Math.min(count, 6) }, (_, i) => (
        <span key={i} className="h-3 w-3 rounded-full bg-success ring-2 ring-background" />
      ))}
    </span>
  )
}

function Thread() {
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden fill="none" className="stream absolute left-5 top-9 h-10 w-full">
      {Array.from({ length: 7 }, (_, i) => {
        const swing = (i - 3) * 5
        return (
          <path
            key={i}
            d={`M0,${20 + (i - 3) * 1.4} C30,${20 + swing} 70,${20 - swing} 100,${20 + (i - 3) * 1.4}`}
            vectorEffect="non-scaling-stroke"
            style={{ stroke: `var(--stream-${(i % 3) + 1})` }}
            {...strand(i, 7)}
          />
        )
      })}
    </svg>
  )
}
