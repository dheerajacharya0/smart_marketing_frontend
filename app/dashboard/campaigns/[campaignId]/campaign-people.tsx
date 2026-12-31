"use client"

import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { ChatAvatar } from "@/components/chat/chat-row"
import { SendFailureCell } from "@/components/send-failure-cell"
import { statusLabelOf, Tick, tickStateOf } from "@/components/status-pill"
import { chatTime } from "@/lib/chat-list"
import { formatDateTime } from "@/lib/format-date"
import { cn } from "@/lib/utils"
import type { CampaignRecipient } from "@/services/api"

const latest = (r: CampaignRecipient) =>
  [r.sentAt, r.deliveredAt, r.readAt, r.clickedAt, r.repliedAt]
    .filter((at): at is string => !!at)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]

/** Everyone in the campaign, as rows. One opens to its times, like WhatsApp's message info. */
export function CampaignPeople({
  people,
  wabaId,
  trackLinks,
}: {
  people: CampaignRecipient[]
  wabaId: string
  trackLinks?: boolean
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const now = Date.now()

  return (
    <ul className="-mx-2">
      {people.map((r) => {
        const name = r.contactName || `+${r.waId}`
        const open = openId === r.id
        const at = latest(r)
        // Skipped is a choice, not a failure, and has no tick of its own.
        const ticked = r.status !== "skipped"
        const times: [string, string | null | undefined][] = [
          ["Sent", r.sentAt],
          ["Delivered", r.deliveredAt],
          ["Read", r.readAt],
          ...(trackLinks ? ([["Clicked", r.clickedAt]] as [string, string | null | undefined][]) : []),
          ["Replied", r.repliedAt],
        ]
        return (
          <li key={r.id} className="flex gap-3 rounded-md px-2 hover:bg-accent">
            <ChatAvatar name={name} className="mt-3 h-10 w-10" />
            <div className="min-w-0 flex-1 border-b border-border-subtle py-3">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : r.id)}
                className="focus-ring block w-full rounded text-left"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-base">{name}</span>
                  {at && <span className="shrink-0 text-xs tabular-nums text-foreground-secondary">{chatTime(new Date(at), now)}</span>}
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-sm text-foreground-secondary">
                  {ticked && <Tick state={tickStateOf(r.status)} />}
                  <span className="min-w-0 flex-1 truncate">
                    {statusLabelOf(r.status)}
                    {r.repliedAt && ", replied"}
                    {r.contactName && <span className="tabular-nums text-muted-foreground"> +{r.waId}</span>}
                  </span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform duration-fast", open && "rotate-180")} aria-hidden />
                </span>
              </button>
              {r.error && (
                // A pending person with an error is a held or retrying send: a reason, not a failure.
                <SendFailureCell
                  className="mt-1.5"
                  error={r.error}
                  errorCode={r.errorCode}
                  errorCategory={r.errorCategory}
                  muted={r.status === "skipped" || r.status === "pending"}
                  wabaId={wabaId}
                />
              )}
              {open && (
                <dl className="mt-2 space-y-1 text-sm">
                  {times.map(([label, time]) => (
                    <div key={label} className="flex justify-between gap-3">
                      <dt className="text-foreground-secondary">{label}</dt>
                      <dd className="tabular-nums">{time ? formatDateTime(time) : "Not yet"}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
