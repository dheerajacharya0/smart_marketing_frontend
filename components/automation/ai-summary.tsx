"use client"

import type { ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { DetailSection } from "@/components/detail-pane"
import { Figures, SheetPage } from "@/components/sheet-page"
import { useAiAutoReply } from "@/hooks/use-queries"
import { strand } from "@/lib/campaign-stage"
import { formatResetDay } from "./ai-usage-summary"

/**
 * The AI page, opening with whether it is answering, and what came of it this
 * month, as one stream that parts into answered and handed to the team.
 */
export function AiSheet({
  accountId,
  phoneNumberId,
  children,
}: {
  accountId: string | null
  phoneNumberId?: string
  children: ReactNode
}) {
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
    <SheetPage narrow title={headline} line={line}>
      {usage && total > 0 && (
        <DetailSection>
          <Split answered={usage.replies} handed={usage.handoffs} />
          <Figures
            className="mt-4"
            figures={[
              { value: usage.replies.toLocaleString("en-IN"), label: usage.replies === 1 ? "answer this month" : "answers this month" },
              {
                value: usage.handoffs.toLocaleString("en-IN"),
                label: usage.handoffs === 1 ? "chat passed to your team" : "chats passed to your team",
              },
            ]}
          />
        </DetailSection>
      )}
      {usage && usage.limit !== null && usage.used >= usage.limit && (
        <DetailSection>
          <p className="flex items-start gap-2 text-sm text-warning">
            <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            This month&apos;s limit is used up. Messages wait for your team until {formatResetDay(usage.resetsOn)}.
          </p>
        </DetailSection>
      )}
      {children}
    </SheetPage>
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
      className="stream stream-in block h-20 w-full"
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
