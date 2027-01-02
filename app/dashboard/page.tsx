"use client"

import { reportSilent } from "@/lib/observability"
import { Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { Home, HomeFailed } from "@/components/home/home"
import { HomeSkeleton } from "@/components/home/home-skeleton"
import { MetaHealthBanner } from "@/components/meta-health-banner"
import { FirstRunWelcome } from "@/components/onboarding/first-run-welcome"
import {
  getUserDataFromCookie,
  getActiveWhatsappContext,
  getFacebookAccounts,
  type Campaign,
  type QualityAlert,
} from "@/services/api"
import { useQueryClient } from "@tanstack/react-query"
import { useAlerts, useCampaigns } from "@/hooks/use-queries"
import { useAccountRole } from "@/hooks/use-account-role"
import { canOpen } from "@/lib/access"
import { forActiveNumber } from "@/lib/active-number-scope"

const QUICK_ACTIONS = [
  { href: "/dashboard/campaigns?new=1", label: "Send a broadcast" },
  { href: "/dashboard/contacts?import=1", label: "Import contacts" },
] as const
const NO_ALERTS: QualityAlert[] = []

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

  // A failure here must not take the page down, but Home is told, so it
  // doesn't say "no campaign" about an account it couldn't read.
  const campaignsQuery = useCampaigns(accountId)
  const campaigns: Campaign[] = useMemo(
    () => forActiveNumber(Array.isArray(campaignsQuery.data) ? campaignsQuery.data : [], phoneNumberId),
    [campaignsQuery.data, phoneNumberId],
  )

  const { role, can } = useAccountRole()
  const { data: alerts } = useAlerts(accountId, can("manager"))

  if (accountResolved && !accountId && accountLookupFailed) {
    return (
      <HomeFailed
        // Back to "resolving" first: resolveAccount clears the failure flag
        // straight away, and with resolved still true and no accountId the
        // first-run welcome would flash for the length of the retry.
        onRetry={() => {
          setAccountResolved(false)
          void resolveAccount()
        }}
      />
    )
  }

  if (accountResolved && !accountId) {
    // Nothing to show yet, and six of the checklist's seven steps would be
    // locked: a brand-new account gets one focused screen whose job is the
    // connect. Setup's next step takes over once a number is linked.
    return (
      <div className="wa-look h-full overflow-y-auto bg-muted">
        <FirstRunWelcome name={userName} onConnected={handleConnected} />
      </div>
    )
  }

  return (
    // What is open is read from the address.
    <Suspense fallback={<HomeSkeleton />}>
      <Home
        accountId={accountId}
        phoneNumberId={phoneNumberId}
        canManage={can("manager")}
        greeting={userName ? `${hello}, ${userName}` : hello}
        campaigns={campaigns}
        campaignsLoading={!accountResolved || campaignsQuery.isLoading}
        campaignsFailed={campaignsQuery.isError && !campaignsQuery.data}
        onRetryCampaigns={() => void campaignsQuery.refetch()}
        alerts={alerts ?? NO_ALERTS}
        actions={QUICK_ACTIONS.filter((action) => !role || canOpen(role, action.href))}
        // Meta blocking a number (no payment method, account locked) stops
        // every campaign; say so before anything else. Everyone sees it: an
        // agent's sends fail too, and they can tell the owner.
        banner={accountResolved && <MetaHealthBanner accountId={accountId} className="p-3" />}
      />
    </Suspense>
  )
}
