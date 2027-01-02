"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { AlertTriangle, Bot, ChevronRight, ListChecks, MessageSquare, Pin, Plus, RotateCcw } from "lucide-react"

import { CampaignPicture } from "@/app/dashboard/campaigns/campaign-row"
import { campaignState, STATE_TEXT } from "@/app/dashboard/campaigns/campaign-badges"
import { ChatAvatar } from "@/components/chat/chat-row"
import { ListIcon, ListPane, ListRow, ListShortcut, ListSkeleton, UnreadBadge } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Tick } from "@/components/status-pill"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { Drafts } from "@/lib/chat-drafts"
import { URGENT_MS, formatTimeLeft, type WaitingChat } from "@/lib/briefing"
import { chatTime } from "@/lib/chat-list"
import { campaignSentence } from "@/lib/campaign-stage"
import { campaignTime } from "@/lib/campaign-time"
import { cn } from "@/lib/utils"
import type { Campaign, QualityAlert } from "@/services/api"

/** Past this many the inbox is the place to work through them. */
const MAX_ROWS = 8

export const isUrgent = (chat: WaitingChat) => chat.timeLeft !== null && chat.timeLeft < URGENT_MS

/** The top of the list: hello, what matters now, and the next step of setup. */
export function HomeTop({
  greeting,
  title,
  detail,
  setup,
  actions,
}: {
  greeting: string
  title: string
  detail?: string
  /** What is left to set up, while something is. */
  setup?: { left: number; next: string; active: boolean }
  actions: readonly { href: string; label: string }[]
}) {
  return (
    <header className="border-b border-border-subtle px-4 pb-3 pt-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-foreground-secondary">{greeting}</p>
          <h1 className="break-words text-xl font-semibold leading-snug">{title}</h1>
          {detail && <p className="mt-0.5 text-sm text-foreground-secondary">{detail}</p>}
        </div>
        {/* On a phone the + in the tab bar does this. */}
        {actions.length > 0 && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button size="icon" aria-label="Start something new" className="h-10 w-10 shrink-0 rounded-full !bg-primary !bg-none max-md:hidden">
                <Plus className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {actions.map((a) => (
                <DropdownMenuItem key={a.href} asChild>
                  <Link href={a.href}>{a.label}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {setup && (
        <Link
          href="/dashboard?open=setup"
          aria-current={setup.active ? "page" : undefined}
          className="focus-ring mt-3 flex min-h-11 items-center gap-3 rounded-lg bg-primary-soft px-3 py-2 text-sm"
        >
          <ListChecks className="h-5 w-5 shrink-0 text-primary-emphasis" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{setup.left === 1 ? "1 step left" : `${setup.left} steps left`}:</span> {setup.next}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-foreground-secondary" aria-hidden />
        </Link>
      )}
    </header>
  )
}

export function HomeList({
  top,
  banner,
  chats,
  failed,
  onRetry,
  drafts,
  hidden,
  onShowHidden,
  currentChat,
  now,
  children,
}: {
  top: ReactNode
  /** What stops messages going out comes before everything else. */
  banner?: ReactNode
  /** Undefined while loading. */
  chats: WaitingChat[] | undefined
  failed: boolean
  onRetry: () => void
  drafts: Drafts
  /** How many were skipped. */
  hidden: number
  onShowHidden: () => void
  currentChat?: string
  now: number
  /** The business's own rows. */
  children: ReactNode
}) {
  const shown = chats?.slice(0, MAX_ROWS) ?? []
  // The open one is always among the rows.
  const open = chats?.find((c) => c.id === currentChat)
  const rows = open && !shown.includes(open) ? [...shown, open] : shown
  const more = (chats?.length ?? 0) - rows.length

  return (
    <ListPane top={top}>
      {banner}
      {failed ? (
        <LoadFailed className="py-8" message="Couldn't load your chats. Customers may be waiting." onRetry={onRetry} />
      ) : !chats ? (
        <ListSkeleton label="Loading chats" />
      ) : (
        rows.length > 0 && (
          <ul aria-label="Waiting for a reply">
            {rows.map((chat) => (
              <WaitingRow key={chat.id} chat={chat} active={chat.id === currentChat} draft={chat.id === currentChat ? undefined : drafts[chat.id]} now={now} />
            ))}
          </ul>
        )
      )}
      {hidden > 0 && (
        <ListShortcut icon={RotateCcw} onClick={onShowHidden}>
          {hidden === 1 ? "Show the one you skipped" : `Show the ${hidden} you skipped`}
        </ListShortcut>
      )}
      <ListShortcut icon={MessageSquare} href="/dashboard/chat">
        {more > 0 ? `${more} more in the inbox` : "All chats"}
      </ListShortcut>
      {children}
    </ListPane>
  )
}

function WaitingRow({ chat, active, draft, now }: { chat: WaitingChat; active: boolean; draft?: string; now: number }) {
  const urgent = isUrgent(chat)
  return (
    <ListRow
      href={`/dashboard?open=${encodeURIComponent(chat.id)}`}
      active={active}
      picture={<ChatAvatar name={chat.name} />}
      title={chat.name}
      strong={chat.unread > 0}
      time={
        urgent ? (
          <span className="font-medium text-warning">
            {formatTimeLeft(chat.timeLeft as number)} left<span className="sr-only"> to reply</span>
          </span>
        ) : (
          chatTime(new Date(chat.lastAt), now)
        )
      }
      line={
        <span className={cn("truncate", chat.unread > 0 && "text-foreground")}>
          {draft ? (
            <>
              <span className="text-primary-emphasis">Draft:</span> {draft}
            </>
          ) : (
            (chat.message ?? "Waiting for your team")
          )}
        </span>
      }
      aside={chat.unread > 0 && <UnreadBadge count={chat.unread} />}
      note={
        chat.templateOnly ? (
          <span className="block truncate font-medium text-warning">Past 24 hours: needs a template</span>
        ) : (
          chat.handedOver && (
            <span className="block truncate font-medium text-warning">AI passed this to you{chat.wants && `: ${chat.wants}`}</span>
          )
        )
      }
    />
  )
}

/** What the business itself is doing, as chats of its own. */
export function BusinessRows({
  campaigns,
  campaignsLoading,
  campaignsFailed,
  onRetryCampaigns,
  currentCampaign,
  ai,
  alert,
  now,
}: {
  campaigns: { running?: Campaign; latest?: Campaign; next?: Campaign }
  campaignsLoading: boolean
  campaignsFailed: boolean
  onRetryCampaigns: () => void
  currentCampaign?: string
  /** The assistant's line; null hides it. */
  ai: string | null
  alert?: QualityAlert
  now: number
}) {
  const shown = [campaigns.running, campaigns.latest, campaigns.next].filter((c) => c !== undefined)
  return (
    <section aria-labelledby="home-business">
      <div className="flex items-center justify-between gap-2 px-4 pt-2">
        <h2 id="home-business" className="text-sm font-medium text-primary-emphasis">
          Your business
        </h2>
        <Button asChild variant="link" className="h-11 px-0">
          <Link href="/dashboard/results">See results</Link>
        </Button>
      </div>
      {campaignsFailed && <LoadFailed className="py-4" message="Couldn't load your campaigns." onRetry={onRetryCampaigns} />}
      <ul>
        {ai && (
          <ListRow
            href="/dashboard/ai"
            picture={<ListIcon icon={Bot} className="bg-primary-emphasis text-card" />}
            title="AI assistant"
            line={<span className="truncate">{ai}</span>}
            aside={<Pin className="h-4 w-4 shrink-0 rotate-45 text-muted-foreground" role="img" aria-label="Pinned" />}
          />
        )}
        {shown.map((c) => (
          <CampaignChat key={c.id} campaign={c} active={c.id === currentCampaign} now={now} />
        ))}
        {alert && (
          <ListRow
            href="/dashboard/notifications"
            picture={<ListIcon icon={AlertTriangle} className="bg-warning-soft text-warning" />}
            title={alert.displayPhoneNumber ?? "Your number"}
            time={chatTime(new Date(alert.createdAt), now)}
            line={<span className="truncate">Quality changed to {alert.newRating.toLowerCase()}</span>}
          />
        )}
      </ul>
      {campaignsLoading && <ListSkeleton label="Loading campaigns" rows={2} />}
      {!campaignsLoading && !campaignsFailed && shown.length === 0 && (
        <p className="px-4 pb-4 pt-1 text-sm text-foreground-secondary">No campaign has gone out yet.</p>
      )}
    </section>
  )
}

function CampaignChat({ campaign, active, now }: { campaign: Campaign; active: boolean; now: number }) {
  const state = campaignState(campaign)
  const scheduled = campaign.status === "scheduled" && campaign.scheduledAt
  return (
    <ListRow
      href={`/dashboard?open=campaign-${encodeURIComponent(campaign.id)}`}
      active={active}
      picture={<CampaignPicture status={campaign.status} className={cn(campaign.sentCount > 0 && "bg-primary text-primary-foreground")} />}
      title={campaign.name}
      time={campaignTime(campaign.startedAt || campaign.scheduledAt || campaign.createdAt, now)}
      line={
        <>
          {campaign.sentCount > 0 && <Tick state={campaign.deliveredCount > 0 ? "delivered" : "sent"} />}
          <span className="truncate">
            {scheduled
              ? `Goes out ${new Date(scheduled).toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" })}`
              : campaignSentence(campaign)}
          </span>
        </>
      }
      // Finished is expected, and the line says when a scheduled one goes.
      note={
        campaign.status !== "completed" && !scheduled && <span className={cn("font-medium", STATE_TEXT[state.tone])}>{state.label}</span>
      }
    />
  )
}
