"use client"

import { reportSilent } from "@/lib/observability"
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { ArrowRight, MessageSquare, Send, Upload } from "lucide-react"
import { SheetPage } from "@/components/sheet-page"
import { Button } from "@/components/ui/button"
import { DailyBriefing } from "@/components/home/daily-briefing"
import { ActivityFeed } from "@/components/activity-feed"
import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { SetupChecklist } from "@/components/setup-checklist"
import { MetaHealthBanner } from "@/components/meta-health-banner"
import { FirstRunWelcome } from "@/components/onboarding/first-run-welcome"
import {
  getUserDataFromCookie,
  getActiveWhatsappContext,
  getFacebookAccounts,
  type Campaign,
} from "@/services/api"
import { useQueryClient } from "@tanstack/react-query"
import { useAlerts, useCampaigns } from "@/hooks/use-queries"
import { useAccountRole } from "@/hooks/use-account-role"
import { canOpen } from "@/lib/access"
import { forActiveNumber } from "@/lib/active-number-scope"

const QUICK_ACTIONS = [
  { href: "/dashboard/campaigns?new=1", label: "Send a broadcast", icon: Send },
  { href: "/dashboard/contacts?import=1", label: "Import contacts", icon: Upload },
  { href: "/dashboard/chat", label: "Open inbox", icon: MessageSquare },
] as const

function greeting() {
  const hour = new Date().getHours()
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}
const never = () => () => {}

export default function DashboardPage() {
  const [accountId, setAccountId] = useState<string | null>(null)
  // The number the dashboard is working on; stats and the timeline narrow to
  // it. Unset with no registered number, which reads the whole account.
  const [phoneNumberId, setPhoneNumberId] = useState<string | undefined>(undefined)
  const [accountResolved, setAccountResolved] = useState(false)
  const [accountLookupFailed, setAccountLookupFailed] = useState(false)
  const [userName, setUserName] = useState<string>("")
  // The page is built ahead, at some other hour: the browser's own comes after.
  const hello = useSyncExternalStore(never, greeting, () => "Welcome")

  // Re-run after a first connect from the welcome screen, so the dashboard
  // swaps to the connected view without a reload.
  const resolveAccount = useCallback(async () => {
    const user = getUserDataFromCookie()
    if (!user?.id) {
      setAccountResolved(true)
      return
    }
    // Whole: the name is often the business, not a person.
    setUserName((user.name || "").trim())
    setAccountLookupFailed(false)
    try {
      const ctx = await getActiveWhatsappContext()
      if (ctx) {
        setAccountId(ctx.accountId)
        setPhoneNumberId(ctx.phoneNumberId)
        return
      }
      const accounts = await getFacebookAccounts()
      const fbAccount = (accounts || []).find((a) => a.type === "facebook")
      if (fbAccount) setAccountId(fbAccount.id)
    } catch (err) {
      // Kept, not just logged: with no accountId this page used to fall
      // through to the first-run welcome and ask an existing customer to
      // connect WhatsApp from scratch.
      reportSilent(err, { source: "app/dashboard/page.tsx", step: "resolve-account" })
      setAccountLookupFailed(true)
    } finally {
      setAccountResolved(true)
    }
  }, [])

  useEffect(() => {
    resolveAccount()
  }, [resolveAccount])

  const queryClient = useQueryClient()
  const handleConnected = useCallback(() => {
    // Everything cached while there was no account (numbers, accounts, the
    // sidebar's switcher) is stale now, not only this page's state.
    void queryClient.invalidateQueries()
    void resolveAccount()
  }, [queryClient, resolveAccount])

  // Campaign list feeds the activity timeline. A failure here must not take the
  // page down — the timeline still shows alerts — but the feed is told, so it
  // doesn't say "Nothing has happened yet" about an account it couldn't read.
  const campaignsQuery = useCampaigns(accountId)
  const campaigns: Campaign[] = useMemo(
    () => forActiveNumber(Array.isArray(campaignsQuery.data) ? campaignsQuery.data : [], phoneNumberId),
    [campaignsQuery.data, phoneNumberId],
  )

  const { role, can } = useAccountRole()
  const { data: alerts } = useAlerts(accountId, can("manager"))

  if (accountResolved && !accountId && accountLookupFailed) {
    return (
      <SheetPage title="Home">
        <DetailSection wide>
          <LoadFailed
            className="py-16"
            message="Couldn't load your account. Your campaigns, drips and automations keep running."
            // Back to "resolving" first: resolveAccount clears the failure flag
            // straight away, and with resolved still true and no accountId the
            // first-run welcome would flash for the length of the retry.
            onRetry={() => {
              setAccountResolved(false)
              void resolveAccount()
            }}
          />
        </DetailSection>
      </SheetPage>
    )
  }

  if (accountResolved && !accountId) {
    // Nothing to chart yet, and six of the checklist's seven steps would be
    // locked — a brand-new account gets one focused screen whose job is the
    // connect. The checklist takes over once a number is linked.
    return <FirstRunWelcome name={userName} onConnected={handleConnected} />
  }

  return (
    // People first, numbers after: who is waiting, then what is running.
    <DailyBriefing
      accountId={accountId}
      phoneNumberId={phoneNumberId}
      canManage={can("manager")}
      greeting={userName ? `${hello}, ${userName}` : hello}
      campaigns={campaigns}
      campaignsLoading={!accountResolved || campaignsQuery.isLoading}
      campaignsFailed={campaignsQuery.isError && !campaignsQuery.data}
      onRetryCampaigns={() => void campaignsQuery.refetch()}
      // Meta blocking a number (no payment method, account locked) stops
      // every campaign; say so before anything else. Everyone sees it: an
      // agent's sends fail too, and they can tell the owner.
      banner={
        accountResolved && <MetaHealthBanner accountId={accountId} className="mx-auto w-full max-w-[75rem] px-4 sm:px-6" />
      }
      footer={
        <div className="flex flex-wrap gap-2">
          {QUICK_ACTIONS.filter((action) => !role || canOpen(role, action.href)).map((action) => (
            <Button key={action.href} asChild variant="outline" className="h-11 sm:h-10">
              <Link href={action.href}>
                <action.icon className="text-primary" /> {action.label}
              </Link>
            </Button>
          ))}
        </div>
      }
    >

      {/* Self-hiding: renders nothing once every step passes or it's dismissed.
          Not before the account resolves: with no id yet it would read as a
          brand-new account and flash "0 of 7 done" at an established one. */}
      {/* Setup is the owner's or an admin's job; an agent can't act on most
          of its steps (Meta payment, number registration, plan). */}
      {accountResolved && can("manager") && <SetupChecklist accountId={accountId} />}

      <DetailSection
        wide
        title="Recent activity"
        aside={
          <Button asChild variant="link" className="-my-2.5 h-11 px-0">
            <Link href="/dashboard/results">
              See results <ArrowRight />
            </Link>
          </Button>
        }
      >
        <ActivityFeed
          campaigns={campaigns}
          alerts={alerts ?? []}
          // Until the account resolves the query is disabled, not loading;
          // without the first half this flashes "Nothing has happened yet".
          loading={!accountResolved || campaignsQuery.isLoading}
          campaignsFailed={campaignsQuery.isError && !campaignsQuery.data}
          onRetryCampaigns={() => void campaignsQuery.refetch()}
        />
      </DetailSection>
    </DailyBriefing>
  )
}
