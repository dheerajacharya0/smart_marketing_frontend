"use client"

import Link from "next/link"
import { Progress } from "@/components/ui/progress"
import type { AiAutoReplyUsage } from "@/services/api"

/** Share of the allowance at which the card starts warning. */
export const NEAR_LIMIT_SHARE = 0.8

/** "2027-01-01" as "1 Jan", the day as given: no time zone to shift it. */
export function formatResetDay(resetsOn: string): string {
  const [year, month, day] = resetsOn.split("-").map(Number)
  if (!year || !month || !day) return resetsOn
  return new Date(year, month - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "short" })
}

const count = (n: number) => n.toLocaleString("en-IN")

/**
 * This month's AI auto-reply messages on the settings card: the account's
 * total against the plan (all numbers share it), and this number's answers
 * and handoffs. Warns as the allowance runs out, since then customers' messages
 * wait for the team.
 */
export function AiUsageSummary({ usage }: { usage: AiAutoReplyUsage }) {
  const resets = formatResetDay(usage.resetsOn)
  const limit = usage.limit
  const full = limit !== null && usage.used >= limit
  const near = limit !== null && !full && usage.used >= limit * NEAR_LIMIT_SHARE
  const percent = limit ? Math.min(100, (usage.used / limit) * 100) : 0

  return (
    <div className="space-y-2 rounded-md border p-3 text-sm" data-testid="ai-usage-summary">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="font-medium">
          {limit !== null
            ? `${count(usage.used)} of ${count(limit)} AI messages used this month`
            : `${count(usage.used)} AI ${usage.used === 1 ? "message" : "messages"} this month`}
        </p>
        <p className="text-xs text-muted-foreground">Resets {resets}</p>
      </div>
      {limit !== null && (
        <Progress
          value={percent}
          // The vivid theme paints every bar with a brand gradient; cleared here
          // so the warning colour shows.
          className={`h-2 ${
            full
              ? "[&_.progress-indicator]:!bg-none [&_.progress-indicator]:bg-destructive"
              : near
                ? "[&_.progress-indicator]:!bg-none [&_.progress-indicator]:bg-amber-500"
                : ""
          }`}
          aria-label="AI messages used this month"
        />
      )}
      <p className="text-xs text-muted-foreground">
        This number: {count(usage.replies)} {usage.replies === 1 ? "answer" : "answers"}, {count(usage.handoffs)}{" "}
        {usage.handoffs === 1 ? "chat" : "chats"} handed to your team.
        {limit !== null && " The monthly limit is shared by all your numbers."}
      </p>
      {full && (
        <p className="text-xs text-destructive">
          Limit reached. Until {resets}, customers&apos; messages wait for your team.{" "}
          <Link href="/dashboard/settings/plan" className="font-medium underline-offset-4 hover:underline">
            See plans
          </Link>
        </p>
      )}
      {near && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          Almost used up. After {count(limit ?? 0)}, customers&apos; messages wait for your team until {resets}.
        </p>
      )}
    </div>
  )
}
