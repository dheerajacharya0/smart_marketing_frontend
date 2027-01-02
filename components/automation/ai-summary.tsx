"use client"

import type { ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { DetailSection } from "@/components/detail-pane"
import { Figures, SheetPage } from "@/components/sheet-page"
import { useAiAutoReply } from "@/hooks/use-queries"
import { formatResetDay } from "./ai-usage-summary"

/**
 * The AI page, opening with whether it is answering, and what came of it this
 * month: how many it answered and how many it passed to the team.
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
          <Figures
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
