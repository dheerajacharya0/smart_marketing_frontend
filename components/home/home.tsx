"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { MessageCircle } from "lucide-react"

import { ChatThreadSkeleton } from "@/components/chat/chat-thread-skeleton"
import { RestPane } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { SetupPane } from "@/components/setup-checklist"
import { TwoPane } from "@/components/two-pane"
import { Button } from "@/components/ui/button"
import { useChatDrafts } from "@/hooks/use-chat-drafts"
import { useChatSocket } from "@/hooks/use-chat-socket"
import { queryKeys, useAiAutoReply, useConversations } from "@/hooks/use-queries"
import { useSetupChecklist } from "@/hooks/use-setup-checklist"
import { forActiveNumber } from "@/lib/active-number-scope"
import { aiLine, briefingHeadline, clearedHeadline, homeCampaigns, waitingChats, type WaitingChat } from "@/lib/briefing"
import { isCleared, readCleared, saveCleared, type ClearedChats } from "@/lib/cleared-chats"
import type { Campaign, QualityAlert } from "@/services/api"
import { HomeCampaign } from "./home-campaign"
import { HomeChat } from "./home-chat"
import { BusinessRows, HomeList, HomeTop } from "./home-list"

/** A busy inbox can get many messages a second; the list is re-read at most this often. */
const REFRESH_MS = 3_000
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const CAMPAIGN = "campaign-"

/**
 * Home, laid out as WhatsApp is: everyone waiting for a reply and what the
 * business is doing on the left, and the one that matters most open beside it.
 * On a phone the list is the page, and a tap opens one.
 *
 * What is open is in the address, so the phone's back button closes it.
 */
export function Home({
  accountId,
  phoneNumberId,
  canManage,
  greeting,
  campaigns,
  campaignsLoading,
  campaignsFailed,
  onRetryCampaigns,
  alerts,
  actions,
  banner,
}: {
  /** Null while it is being looked up. */
  accountId: string | null
  phoneNumberId: string | undefined
  /** Setup and the AI's settings are for owners and admins. */
  canManage: boolean
  greeting: string
  campaigns: Campaign[]
  campaignsLoading: boolean
  campaignsFailed: boolean
  onRetryCampaigns: () => void
  alerts: QualityAlert[]
  actions: readonly { href: string; label: string }[]
  banner?: ReactNode
}) {
  const router = useRouter()
  const asked = useSearchParams().get("open")
  const queryClient = useQueryClient()
  const chats = useConversations(accountId)
  const ai = useAiAutoReply(canManage ? accountId : null, phoneNumberId)
  const setup = useSetupChecklist(canManage ? accountId : null)
  const drafts = useChatDrafts()

  const reread = () => void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(accountId ?? "") })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useChatSocket(accountId, (msg) => {
    if ((msg.type !== "message" && msg.type !== "message_updated" && msg.type !== "flow_handoff") || timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      reread()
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

  // Read after mount: the server has no localStorage to render from.
  const [cleared, setCleared] = useState<ClearedChats>({})
  useEffect(() => setCleared(readCleared()), [])
  // Replied to just now; the list catches up a moment later.
  const [sent, setSent] = useState<ClearedChats>({})
  const [replied, setReplied] = useState(0)

  const conversations = useMemo(
    () => (chats.data ? forActiveNumber(chats.data, phoneNumberId) : undefined),
    [chats.data, phoneNumberId],
  )
  const unanswered = useMemo(
    () => waitingChats(conversations ?? [], now).filter((c) => !isCleared(sent, c)),
    [conversations, now, sent],
  )
  const waiting = useMemo(() => unanswered.filter((c) => !isCleared(cleared, c)), [unanswered, cleared])
  const hidden = unanswered.length - waiting.length

  const business = useMemo(() => homeCampaigns(campaigns, now), [campaigns, now])
  const setupLeft = canManage && accountId && !setup.loading && !setup.hidden
  const nextStep = setup.steps.find((s) => !s.done)

  // What the address asks for, when it is still there to open.
  const askedChat = waiting.find((c) => c.id === asked)
  const askedCampaign = asked?.startsWith(CAMPAIGN) ? campaigns.find((c) => c.id === asked.slice(CAMPAIGN.length)) : undefined
  const askedSetup = asked === "setup" && !!setupLeft
  const settling = !conversations && !chats.isError
  // A reload on a phone: the open one is still coming, so don't flash the list.
  const askedComing = !!asked && (asked === "setup" ? canManage && (!accountId || setup.loading) : asked.startsWith(CAMPAIGN) ? campaignsLoading : settling)
  const open = !!askedChat || !!askedCampaign || askedSetup || askedComing

  // Nobody asked for one: the most urgent, and it stays put while a more urgent one comes in.
  const [stayed, setStayed] = useState<string | null>(null)
  const chat = askedCampaign || askedSetup || askedComing ? undefined : (askedChat ?? waiting.find((c) => c.id === stayed) ?? waiting[0])
  useEffect(() => setStayed(chat?.id ?? null), [chat?.id])
  const campaign = askedCampaign ?? (chat || askedSetup ? undefined : (business.running ?? business.latest))

  const done = () => {
    if (asked) router.replace("/dashboard")
  }
  const skip = (which: WaitingChat) => {
    // Only chats still waiting are worth remembering.
    const next: ClearedChats = { [which.id]: which.lastAt }
    for (const c of unanswered) if (isCleared(cleared, c)) next[c.id] = c.lastAt
    setCleared(next)
    saveCleared(next)
    done()
  }

  const failed = chats.isError && !chats.data
  const headline = !conversations
    ? { title: failed ? "We couldn't check your inbox" : "Checking your inbox…" }
    : waiting.length === 0 && (replied > 0 || hidden > 0)
      ? clearedHeadline(replied, hidden)
      : briefingHeadline(waiting, conversations.length)
  const alert = alerts
    .filter((a) => !a.acknowledged && now - new Date(a.createdAt).getTime() < WEEK_MS)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]

  const pane = () => {
    if (chat && accountId) {
      return (
        <HomeChat
          key={chat.id}
          chat={chat}
          accountId={accountId}
          focus={replied > 0}
          onSkip={() => skip(chat)}
          onReplied={() => {
            setSent((was) => ({ ...was, [chat.id]: chat.lastAt }))
            setReplied((n) => n + 1)
            reread()
            done()
          }}
        />
      )
    }
    if (askedSetup) return <SetupPane setup={setup} />
    if (askedComing || (!askedCampaign && (settling || campaignsLoading))) return <ChatThreadSkeleton />
    if (campaign && accountId) return <HomeCampaign key={campaign.id} campaign={campaign} accountId={accountId} />
    if (setupLeft) return <SetupPane setup={setup} />
    return (
      <RestPane
        icon={MessageCircle}
        title="Your customers show up here"
        description="When someone messages your number, their chat opens in this space so you can answer right away."
      >
        {actions[0] && (
          <Button asChild className="mt-5 h-11">
            <Link href={actions[0].href}>{actions[0].label}</Link>
          </Button>
        )}
      </RestPane>
    )
  }

  return (
    <div data-home-open={open} className="h-full">
      <TwoPane
        open={open}
        list={
          <HomeList
            top={
              <HomeTop
                greeting={greeting}
                title={headline.title}
                detail={"detail" in headline ? headline.detail : undefined}
                setup={setupLeft && nextStep ? { left: setup.total - setup.completed, next: nextStep.title, active: askedSetup } : undefined}
                actions={actions}
              />
            }
            banner={banner}
            chats={conversations && waiting}
            failed={failed}
            onRetry={() => void chats.refetch()}
            drafts={drafts}
            hidden={hidden}
            onShowHidden={() => {
              setCleared({})
              saveCleared({})
            }}
            currentChat={chat?.id}
            now={now}
          >
            <BusinessRows
              campaigns={business}
              campaignsLoading={campaignsLoading}
              campaignsFailed={campaignsFailed}
              onRetryCampaigns={onRetryCampaigns}
              currentCampaign={campaign?.id}
              ai={aiLine(ai.data ?? null)}
              alert={alert}
              now={now}
            />
          </HomeList>
        }
      >
        {pane()}
      </TwoPane>
    </div>
  )
}

/** Nothing could be read at all. */
export function HomeFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="wa-look flex h-full flex-col items-center justify-center bg-card p-6">
      <h1 className="sr-only">Home</h1>
      <LoadFailed message="Couldn't load your account. Your campaigns, drips and automations keep running." onRetry={onRetry} />
    </div>
  )
}
