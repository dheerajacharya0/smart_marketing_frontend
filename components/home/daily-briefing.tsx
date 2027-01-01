"use client"

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import { Bot, CalendarClock, CheckCheck, Radio } from "lucide-react"

import { WaitingDesk } from "@/components/home/waiting-desk"
import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { SheetPage } from "@/components/sheet-page"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useChatSocket } from "@/hooks/use-chat-socket"
import { queryKeys, useAiAutoReply, useConversations } from "@/hooks/use-queries"
import { forActiveNumber } from "@/lib/active-number-scope"
import {
  briefingHeadline,
  briefingNotes,
  clearedHeadline,
  waitingChats,
  type BriefingNote,
  type WaitingChat,
} from "@/lib/briefing"
import { isCleared, readCleared, saveCleared, type ClearedChats } from "@/lib/cleared-chats"
import { cn } from "@/lib/utils"
import type { AiAutoReplySettings, Campaign, Conversation } from "@/services/api"

/** Left-aligned with the notes it stands in for. */
const FAILED = "items-start text-left [&_p]:items-start [&_p]:text-foreground-secondary"
/** A busy inbox can get many messages a second; the list is re-read at most this often. */
const REFRESH_MS = 3_000

const NOTE_ICON: Record<BriefingNote["id"], ComponentType<{ className?: string }>> = {
  sending: Radio,
  finished: CheckCheck,
  scheduled: CalendarClock,
  ai: Bot,
  "ai-off": Bot,
}

/**
 * The top of the dashboard: who needs a reply, then what else is going on.
 * Every sentence comes from fixed rules in lib/briefing.ts over live data.
 */
export function DailyBriefing({
  accountId,
  phoneNumberId,
  canManage,
  ...view
}: {
  accountId: string | null
  phoneNumberId: string | undefined
  /** AI settings answer owners and admins only. */
  canManage: boolean
  greeting: string
  campaigns: Campaign[]
  campaignsLoading: boolean
  campaignsFailed: boolean
  onRetryCampaigns: () => void
  footer?: ReactNode
  /** Before everything else: what stops messages going out. */
  banner?: ReactNode
  /** The rest of Home. */
  children?: ReactNode
}) {
  const queryClient = useQueryClient()
  const chats = useConversations(accountId)
  const ai = useAiAutoReply(canManage ? accountId : null, phoneNumberId)

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useChatSocket(accountId, (msg) => {
    if ((msg.type !== "message" && msg.type !== "message_updated" && msg.type !== "flow_handoff") || timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(accountId ?? "") })
    }, REFRESH_MS)
  })
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  // The time left counts down while the page stays open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(tick)
  }, [])

  const conversations = useMemo(
    () => (chats.data ? forActiveNumber(chats.data, phoneNumberId) : undefined),
    [chats.data, phoneNumberId],
  )

  return (
    <BriefingView
      {...view}
      conversations={conversations}
      conversationsFailed={chats.isError && !chats.data}
      onRetryConversations={() => void chats.refetch()}
      ai={ai.data ?? null}
      now={now}
      accountId={accountId}
      onReplied={() => void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(accountId ?? "") })}
    />
  )
}

export function BriefingView({
  greeting,
  conversations,
  conversationsFailed,
  onRetryConversations,
  campaigns,
  campaignsLoading,
  campaignsFailed,
  onRetryCampaigns,
  ai,
  now,
  footer,
  banner,
  children,
  accountId = null,
  onReplied,
}: {
  greeting: string
  /** Undefined while loading. */
  conversations: Conversation[] | undefined
  conversationsFailed: boolean
  onRetryConversations: () => void
  campaigns: Campaign[]
  campaignsLoading: boolean
  campaignsFailed: boolean
  onRetryCampaigns: () => void
  ai: AiAutoReplySettings | null
  now: number
  footer?: ReactNode
  /** Before everything else: what stops messages going out. */
  banner?: ReactNode
  /** The rest of Home. */
  children?: ReactNode
  /** Lets people reply right here; without it they are sent to the chat. */
  accountId?: string | null
  onReplied?: () => void
}) {
  // Read after mount: the server has no localStorage to render from.
  const [cleared, setCleared] = useState<ClearedChats>({})
  useEffect(() => setCleared(readCleared()), [])
  // Replied to just now; the list catches up a moment later.
  const [sent, setSent] = useState<ClearedChats>({})
  const [replied, setReplied] = useState(0)

  const open = useMemo(
    () => waitingChats(conversations ?? [], now).filter((c) => !isCleared(sent, c)),
    [conversations, now, sent],
  )
  const waiting = useMemo(() => open.filter((c) => !isCleared(cleared, c)), [open, cleared])
  const hidden = open.length - waiting.length

  const skip = (chat: WaitingChat) => {
    // Only chats still waiting are worth remembering.
    const next: ClearedChats = { [chat.id]: chat.lastAt }
    for (const c of open) if (isCleared(cleared, c)) next[c.id] = c.lastAt
    setCleared(next)
    saveCleared(next)
  }
  const notes = useMemo(() => briefingNotes({ campaigns, ai, now }), [campaigns, ai, now])
  const headline = !conversations
    ? null
    : waiting.length === 0 && (replied > 0 || hidden > 0)
      ? clearedHeadline(replied, hidden)
      : briefingHeadline(waiting, conversations.length)

  return (
    <SheetPage
      title={
        <>
          <span className="block text-sm font-normal text-foreground-secondary">{greeting}.</span>{" "}
          {headline?.title ?? (conversationsFailed ? "We couldn't check your inbox." : "Checking your inbox…")}
        </>
      }
      line={headline?.detail}
    >
      {banner}
      <DetailSection wide>
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            {conversationsFailed && (
              <div role="alert" className="space-y-4">
                <p className="text-sm">Customers may be waiting. Try again, or open the inbox.</p>
                <Button className="h-11 sm:h-10" onClick={onRetryConversations}>
                  Try again
                </Button>
              </div>
            )}

            {!conversations && !conversationsFailed && (
              <div className="space-y-3" aria-hidden>
                <Skeleton className="h-16 w-full max-w-lg rounded-bubble" />
                <Skeleton className="h-16 w-full max-w-md rounded-bubble" />
              </div>
            )}

            <WaitingDesk
              chats={waiting}
              accountId={accountId}
              onSkip={skip}
              onReplied={(chat) => {
                setSent((was) => ({ ...was, [chat.id]: chat.lastAt }))
                setReplied((n) => n + 1)
                onReplied?.()
              }}
            />
            {hidden > 0 && (
              <Button
                variant="link"
                className="mt-2 h-11 px-0"
                onClick={() => {
                  setCleared({})
                  saveCleared({})
                }}
              >
                Show {hidden === 1 ? "the one" : `the ${hidden}`} you skipped
              </Button>
            )}
          </div>

          <div className="min-w-0 border-t border-border-subtle pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <h2 className="text-base font-medium">Also going on</h2>
            {campaignsFailed && (
              <LoadFailed className={FAILED} message="Couldn't load your campaigns." onRetry={onRetryCampaigns} />
            )}
            {campaignsLoading ? (
              <div className="mt-4 space-y-3" aria-hidden>
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-4/5" />
              </div>
            ) : notes.length > 0 ? (
              <ul className="mt-2 divide-y divide-border-subtle">
                {notes.map((note) => (
                  <NoteRow key={note.id} note={note} />
                ))}
              </ul>
            ) : (
              !campaignsFailed && (
                <p className="mt-3 text-sm text-foreground-secondary">
                  No campaign is sending or scheduled, and none finished this week.
                </p>
              )
            )}
            {footer && <div className="mt-4">{footer}</div>}
          </div>
        </div>
      </DetailSection>
      {children}
    </SheetPage>
  )
}

function NoteRow({ note }: { note: BriefingNote }) {
  const Icon = NOTE_ICON[note.id]
  return (
    <li>
      <Link
        href={note.href}
        className="focus-ring group flex min-h-[44px] items-start gap-3 rounded-sm py-3 text-sm text-foreground"
      >
        <Icon
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0",
            note.id === "sending" ? "signal-pulse text-primary" : "text-foreground-secondary",
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1 break-words group-hover:underline group-hover:underline-offset-4">{note.text}</span>
      </Link>
    </li>
  )
}
