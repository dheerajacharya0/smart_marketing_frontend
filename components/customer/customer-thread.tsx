"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ChevronDown, IndianRupee, Mails, Megaphone, MessageSquare, StickyNote, UserPlus, type LucideIcon } from "lucide-react"

import { LoadFailed } from "@/components/load-failed"
import { Fibre } from "@/components/thread-list"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { mapChatEvents } from "@/hooks/use-chat-messages"
import { useChatPaymentLinks } from "@/hooks/use-queries"
import { customerKnots, type Knot } from "@/lib/customer-thread"
import { formatDateTimeShort } from "@/lib/format-date"
import { readablePreview } from "@/lib/message-preview"
import { cn } from "@/lib/utils"
import { getChatMessages, getContactActivity, getConversationNotes, type Contact } from "@/services/api"

const MESSAGES = 50

const LOOK: Record<Knot["kind"], { icon: LucideIcon; tone: string }> = {
  messages: { icon: MessageSquare, tone: "bg-success-soft text-success" },
  campaign: { icon: Megaphone, tone: "bg-primary-soft text-primary-emphasis" },
  drip: { icon: Mails, tone: "bg-primary-soft text-primary-emphasis" },
  payment: { icon: IndianRupee, tone: "bg-success-soft text-success" },
  note: { icon: StickyNote, tone: "bg-warning-soft text-warning" },
  start: { icon: UserPlus, tone: "bg-muted text-foreground-secondary" },
}

/**
 * One customer as a single thread, from today back to the day they were
 * added, with a knot for everything that happened. Tap a knot to open it.
 */
export function CustomerThread({
  accountId,
  contact,
  conversationId,
  phoneNumberId,
  first = 8,
}: {
  accountId: string
  contact: Pick<Contact, "id" | "waId" | "createdAt"> | null
  /** Undefined when they have never had a conversation. */
  conversationId?: string
  phoneNumberId?: string
  /** Knots shown before "Show more". */
  first?: number
}) {
  const messages = useQuery({
    queryKey: ["customer-thread", "messages", accountId, conversationId ?? ""],
    queryFn: async () => mapChatEvents((await getChatMessages(conversationId as string, accountId, undefined, MESSAGES)) ?? []),
    enabled: Boolean(conversationId),
    staleTime: 30_000,
  })
  const activity = useQuery({
    queryKey: ["customer-thread", "activity", accountId, contact?.id ?? ""],
    queryFn: () => getContactActivity(contact?.id as string, accountId, MESSAGES, 0),
    enabled: Boolean(contact),
    staleTime: 30_000,
  })
  const notes = useQuery({
    queryKey: ["customer-thread", "notes", accountId, conversationId ?? ""],
    queryFn: () => getConversationNotes(conversationId as string, accountId),
    enabled: Boolean(conversationId),
    staleTime: 30_000,
  })
  const payments = useChatPaymentLinks(accountId, phoneNumberId, contact?.waId)

  const [all, setAll] = useState(false)
  const knots = useMemo(
    () =>
      customerKnots({
        addedAt: contact?.createdAt,
        messages: messages.data,
        activity: activity.data?.items,
        notes: Array.isArray(notes.data) ? notes.data : [],
        payments: Array.isArray(payments.data) ? payments.data : [],
      }),
    [contact?.createdAt, messages.data, activity.data, notes.data, payments.data],
  )

  const queries = [messages, activity, notes, payments]
  const failed = queries.filter((q) => q.isError && !q.data)
  if (queries.some((q) => q.isLoading)) {
    return (
      <div className="space-y-4" aria-busy aria-label="Loading this customer's history">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-3">
            <Skeleton className="h-9 w-9 rounded-full" />
            <Skeleton className="h-10 flex-1" />
          </div>
        ))}
      </div>
    )
  }

  const shown = all ? knots : knots.slice(0, first)
  return (
    <div>
      {failed.length > 0 && (
        <LoadFailed
          className="py-3"
          message="Part of this customer's history couldn't be loaded."
          onRetry={() => failed.forEach((q) => void q.refetch())}
        />
      )}
      {knots.length === 0 && failed.length === 0 && (
        <p className="text-sm text-foreground-secondary">Nothing has happened with this customer yet.</p>
      )}
      <ol>
        {shown.map((knot, i) => (
          <KnotRow key={knot.id} knot={knot} last={i === shown.length - 1} />
        ))}
      </ol>
      {knots.length > first && (
        <Button variant="link" className="h-11 px-0" onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : `Show ${knots.length - first} more`}
        </Button>
      )}
      {(messages.data?.length ?? 0) >= MESSAGES && (
        <p className="mt-2 text-sm text-foreground-secondary">Shows the latest {MESSAGES} messages. Older ones are in the chat.</p>
      )}
    </div>
  )
}

function KnotRow({ knot, last }: { knot: Knot; last: boolean }) {
  const [open, setOpen] = useState(false)
  const { icon: Icon, tone } = LOOK[knot.kind]
  const body = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words font-medium">{knot.title}</span>
        <time dateTime={new Date(knot.at).toISOString()} className="shrink-0 text-xs tabular-nums text-foreground-secondary">
          {formatDateTimeShort(new Date(knot.at).toISOString())}
        </time>
      </span>
      {knot.detail && !open && (
        <span
          className={cn(
            "mt-0.5 block break-words text-sm",
            knot.kind === "note" ? "whitespace-pre-wrap" : "line-clamp-2",
            knot.failed ? "text-destructive" : "text-foreground-secondary",
          )}
        >
          {knot.detail}
        </span>
      )}
    </>
  )
  const area = "focus-ring block min-h-11 w-full rounded-sm py-1.5 text-left"

  return (
    <li className="relative flex gap-3 pb-4">
      {!last && <Fibre />}
      <span className={cn("relative z-10 mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full shadow-sm ring-4 ring-card", tone)}>
        <Icon aria-hidden className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        {knot.href ? (
          <Link href={knot.href} className={cn(area, "hover:underline hover:underline-offset-4")}>
            {body}
          </Link>
        ) : knot.messages ? (
          <button type="button" className={area} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {body}
            <span className="mt-1 inline-flex items-center gap-1 text-sm text-primary-emphasis">
              {open ? "Hide messages" : "Read them"}
              <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform duration-fast ease-out-soft", open && "rotate-180")} />
            </span>
          </button>
        ) : (
          <div className={area}>{body}</div>
        )}
        {open && knot.messages && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {knot.messages.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "chat-bubble max-w-[88%] whitespace-pre-wrap break-words text-sm",
                  m.sender === "me" ? "chat-bubble-out self-end" : "chat-bubble-in self-start",
                )}
              >
                {readablePreview(m.content)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  )
}
