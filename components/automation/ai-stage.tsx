"use client"

import { AlertTriangle } from "lucide-react"
import { useAiAutoReply } from "@/hooks/use-queries"
import { strand } from "@/lib/campaign-stage"
import { formatResetDay } from "./ai-usage-summary"

/**
 * The top of the AI page: whether it is answering, and what came of it this
 * month, as one stream that parts into answered and handed to the team.
 */
export function AiStage({ accountId, phoneNumberId }: { accountId: string | null; phoneNumberId?: string }) {
  const { data, isError } = useAiAutoReply(accountId, phoneNumberId)
  const usage = data?.usage
  const total = usage ? usage.replies + usage.handoffs : 0

  const headline = !data
    ? "AI assistant"
    : data.enabled
      ? "AI is answering your customers"
      : "AI is not answering yet"
  const line = isError
    ? "Couldn't load what the AI is doing. It keeps working as you set it."
    : !data
      ? "Answers customers and sorts chats, using only what you tell it."
      : data.enabled
        ? "It uses only what you tell it, and passes the rest to your team."
        : "Tell it about your business below, try it as a customer, then switch it on."

  return (
    <section className="stage overflow-hidden rounded-xl p-5 shadow-lg sm:p-7 lg:px-8">
      <h1 className="text-3xl">{headline}</h1>
      <p className="stage-muted mt-2 max-w-[60ch] text-base">{line}</p>

      {usage && total > 0 && (
        <div className="mt-6">
          <Split answered={usage.replies} handed={usage.handoffs} />
          <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3">
            <Figure value={usage.replies} label={usage.replies === 1 ? "answer this month" : "answers this month"} />
            <Figure value={usage.handoffs} label={usage.handoffs === 1 ? "chat passed to your team" : "chats passed to your team"} />
          </dl>
        </div>
      )}
      {usage && usage.limit !== null && usage.used >= usage.limit && (
        <p className="mt-5 flex items-start gap-2 text-sm">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          This month&apos;s limit is used up. Messages wait for your team until {formatResetDay(usage.resetsOn)}.
        </p>
      )}
    </section>
  )
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col">
      <dt className="stage-muted text-sm">{label}</dt>
      <dd className="order-first font-mono text-2xl font-semibold tabular-nums">{value.toLocaleString("en-IN")}</dd>
    </div>
  )
}

const THREADS = 28

/** Threads that run on were answered; those that rise away went to a person. */
function Split({ answered, handed }: { answered: number; handed: number }) {
  const total = answered + handed
  const up = handed === 0 ? 0 : Math.max(1, Math.round((handed / total) * THREADS))
  return (
    <svg
      viewBox="0 0 400 80"
      preserveAspectRatio="none"
      aria-hidden
      fill="none"
      className="stream-in stream-fibre -mx-5 block h-24 w-[calc(100%+2.5rem)] sm:-mx-7 sm:w-[calc(100%+3.5rem)] lg:-mx-8 lg:w-[calc(100%+4rem)]"
    >
      {Array.from({ length: THREADS }, (_, i) => {
        const y = 24 + i * 1.8
        const toPerson = i < up
        const end = toPerson ? 4 + i * 1.8 : y + 4
        return (
          <path
            key={i}
            {...strand(i, THREADS)}
            d={`M0,${y} L140,${y} C200,${y} 220,${end} 280,${end} L400,${end}`}
            style={{ stroke: toPerson ? "var(--stream-3)" : "var(--stream-1)" }}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </svg>
  )
}
