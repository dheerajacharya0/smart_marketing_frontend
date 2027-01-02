"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useQueryClient } from "@tanstack/react-query"
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  Gift,
  Loader2,
  Minus,
  Phone,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import { SettingsPage } from "@/components/settings/settings-page"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { SubscriptionInvoicesTable } from "@/components/billing/subscription-invoices-table"
import { TaxProfileCard } from "@/components/billing/tax-profile-card"
import { Skeleton } from "@/components/ui/skeleton"
import { useAccountId } from "@/hooks/use-account-id"
import { useAccountRole } from "@/hooks/use-account-role"
import {
  refreshOwnerPlan,
  useEntitlementUsage,
  useLaunchDealStatus,
  useNumberAddon,
  usePlanCatalog,
  useSubscription,
} from "@/hooks/use-queries"
import { formatMoney } from "@/lib/money"
import { getErrorMessage } from "@/lib/errors"
import { loadRazorpayCheckout } from "@/lib/razorpay"
import { startSubscriptionActivationWatch } from "@/lib/subscription-activation-watch"
import {
  cancelNumberAddon,
  cancelSubscription,
  changeSubscription,
  createSubscription,
  getCurrentUser,
  getNumberAddon,
  getSubscription,
  isServiceUnavailable,
  purchaseNumberAddon,
  requestSubscriptionRefund,
  type BillingPeriod,
  type PlanCatalogEntry,
  type PlanTier,
} from "@/services/api"

const PERIODS: { value: BillingPeriod; label: string; note?: string }[] = [
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "yearly", label: "Yearly", note: "cheapest per month" },
]

const TIER_LABEL: Record<PlanTier, string> = {
  starter: "Starter",
  growth: "Growth",
  pro: "Pro",
}

const TIER_BLURB: Record<PlanTier, string> = {
  starter: "Try the product for real, on one number.",
  growth: "Everything in Starter, plus running campaigns and automations across a small team.",
  pro: "Everything in Growth, plus multiple numbers, higher volume, priority support.",
}

const SUPPORT_LABEL: Record<string, string> = {
  self_serve: "Email support",
  priority_email: "Priority email",
  priority_dedicated: "Priority chat + onboarding call",
}

/** True on every tier — shown at the top of every card, not sourced from `limits` since it isn't per-tier data. */
const UNIVERSAL_BENEFITS = ["Unlimited team seats", "0% markup on Meta messages"]

const CYCLES: Record<BillingPeriod, number> = { monthly: 1, quarterly: 3, yearly: 12 }

/** The doc's per-month rate for a period (what the card headlines), derived from the actual per-cycle charge. Ex-GST. */
function monthlyRate(entry: PlanCatalogEntry, period: BillingPeriod): number {
  return entry.pricing[period].amountUnits / CYCLES[period]
}

/** Same rate, GST included — what the card is actually charged per month-equivalent. */
function monthlyGrossRate(entry: PlanCatalogEntry, period: BillingPeriod): number {
  return entry.pricing[period].grossUnits / CYCLES[period]
}

/** Pro's extra-number add-on, per-month-equivalent rate — `null` on tiers without one. */
function monthlyExtraNumberRate(entry: PlanCatalogEntry, period: BillingPeriod): number | null {
  if (!entry.extraNumberPricing) return null
  return entry.extraNumberPricing[period].amountUnits / CYCLES[period]
}

/** Whole days left on a live trial, floored — `null` once it's past or unset, so the banner just doesn't render. */
function trialDaysLeft(trialEndsAt: string | null | undefined): number | null {
  if (!trialEndsAt) return null
  const ms = new Date(trialEndsAt).getTime() - Date.now()
  if (ms <= 0) return null
  return Math.max(1, Math.ceil(ms / (24 * 60 * 60 * 1000)))
}

interface FeatureLine {
  text: string
  included: boolean
}

function featureLines(entry: PlanCatalogEntry): FeatureLine[] {
  const l = entry.limits
  return [
    ...UNIVERSAL_BENEFITS.map((text) => ({ text, included: true })),
    { text: `${l.numbers ?? "Unlimited"} WhatsApp ${l.numbers === 1 ? "number" : "numbers"}`, included: true },
    { text: `${l.broadcastsPerMonth ?? "Unlimited"} broadcasts / month`, included: true },
    { text: `${l.activeDrips ?? "Unlimited"} active drip sequences`, included: true },
    { text: `${l.chatbotJourneys ?? "Unlimited"} chatbot journeys`, included: true },
    { text: `${l.publishedFlows ?? "Unlimited"} published Flows`, included: true },
    { text: `${l.aiDraftsPerMonth ?? "Unlimited"} AI template drafts / month`, included: true },
    // Absent from a backend that predates reply suggestions: no line rather
    // than a wrong "Unlimited".
    ...(l.aiRepliesPerMonth === undefined
      ? []
      : [
        {
          text: `${l.aiRepliesPerMonth?.toLocaleString("en-IN") ?? "Unlimited"} AI reply suggestions / month`,
          included: true,
        },
      ]),
    ...(l.aiAutoRepliesPerMonth === undefined
      ? []
      : [
        l.aiAutoRepliesPerMonth === 0
          ? { text: "No AI auto-reply", included: false }
          : {
            text: `${l.aiAutoRepliesPerMonth?.toLocaleString("en-IN") ?? "Unlimited"} AI auto-replies / month`,
            included: true,
          },
      ]),
    ...(l.aiTagsPerMonth === undefined
      ? []
      : [
        l.aiTagsPerMonth === 0
          ? { text: "No AI labelling", included: false }
          : {
            text: `AI labelling: ${l.aiTagsPerMonth?.toLocaleString("en-IN") ?? "unlimited"} checks / month`,
            included: true,
          },
      ]),
    ...(l.aiSegmentDraftsPerMonth === undefined
      ? []
      : [
        {
          text: `${l.aiSegmentDraftsPerMonth?.toLocaleString("en-IN") ?? "Unlimited"} AI segment drafts / month`,
          included: true,
        },
      ]),
    ...(l.aiFlowDraftsPerMonth === undefined
      ? []
      : [
        {
          text: `${l.aiFlowDraftsPerMonth?.toLocaleString("en-IN") ?? "Unlimited"} AI chatbot drafts / month`,
          included: true,
        },
      ]),
    { text: l.api ? "API & webhooks" : "No API access", included: l.api },
    { text: l.aiCalling ? "WhatsApp Calling" : "No calling", included: l.aiCalling },
    { text: SUPPORT_LABEL[l.support] ?? l.support, included: true },
  ]
}

type Phase = "idle" | "starting" | "checkout" | "confirming" | "unavailable"

export default function PlanPage() {
  const { accountId, resolved } = useAccountId()
  // The server shows money only to the owner and admins. An agent still sees which plan they work on.
  const isAgent = useAccountRole().role === "agent"
  const billingId = isAgent ? null : accountId
  const queryClient = useQueryClient()
  const [period, setPeriod] = useState<BillingPeriod>("monthly")
  const [phase, setPhase] = useState<Phase>("idle")
  const [pendingTier, setPendingTier] = useState<PlanTier | null>(null)
  const [inlineError, setInlineError] = useState<string | null>(null)
  // Deep link from a locked feature (e.g. the Call button, ?reason=calling).
  // Read off window.location instead of useSearchParams — this page has no
  // Suspense boundary, and useSearchParams without one breaks the production
  // build.
  const [reason, setReason] = useState<string | null>(null)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const r = params.get("reason")
    if (r) {
      setReason(r)
      window.history.replaceState(null, "", "/dashboard/settings/plan")
    }
  }, [])

  const { data: catalog, error: catalogError, refetch: refetchCatalog } = usePlanCatalog()
  const { data: usage } = useEntitlementUsage(accountId)
  const { data: subscription, isError: subscriptionFailed, refetch: refetchSubscription } = useSubscription(billingId)
  const { data: numberAddon, isError: addonFailed, refetch: refetchAddon } = useNumberAddon(billingId)
  const { data: launchDeal } = useLaunchDealStatus()
  const trialDays = trialDaysLeft(usage?.trialEndsAt)
  // Cheapest tier that actually has the feature the user got bounced here for.
  const callingEntry = catalog?.find((e) => e.limits.aiCalling) ?? null
  const callingTier = callingEntry?.tier ?? null

  const [addonQuantityInput, setAddonQuantityInput] = useState<number | null>(null)
  const [addonPhase, setAddonPhase] = useState<Phase>("idle")
  const [addonError, setAddonError] = useState<string | null>(null)
  // The server answers with the latest purchase whatever became of it: one
  // closed at checkout or already ended gives no numbers, and must not stop a new one.
  const liveAddon = numberAddon && ["authenticated", "active", "halted"].includes(numberAddon.status) ? numberAddon : null
  const ownedExtra = liveAddon?.quantity ?? 0
  const addonQuantity = addonQuantityInput ?? ownedExtra

  const refresh = () => {
    void refreshOwnerPlan(queryClient)
  }

  // The button pressed can be a screen away from where the problem is said.
  const problemRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (inlineError || phase === "unavailable") problemRef.current?.scrollIntoView({ block: "center" })
  }, [inlineError, phase])

  const busy = phase === "starting" || phase === "checkout" || phase === "confirming"
  // Until we know whether they already pay, no button may start a second subscription.
  const subscriptionUnknown = Boolean(accountId) && subscription === undefined
  const subscriptionLive = subscription?.status === "active" || subscription?.status === "halted"

  const subscribe = async (tier: PlanTier) => {
    if (!accountId || busy || subscriptionUnknown) return
    setInlineError(null)
    setPendingTier(tier)
    setPhase("starting")

    try {
      if (subscriptionLive) {
        // Decided 2026-10-10: no proration. Entitlements flip the moment this
        // call returns; Razorpay bills the new plan starting next cycle.
        await changeSubscription(accountId, tier, period)
        refresh()
        setPhase("idle")
        setPendingTier(null)
        return
      }

      const order = await createSubscription(accountId, tier, period)
      const Razorpay = await loadRazorpayCheckout()
      const user = getCurrentUser()
      const checkout = new Razorpay({
        key: order.keyId,
        subscription_id: order.subscriptionId,
        name: `Converszio ${TIER_LABEL[tier]}`,
        description: `${period[0].toUpperCase()}${period.slice(1)} subscription`,
        prefill: { name: user?.name ?? undefined, email: user?.email ?? undefined },
        handler: () => {
          // Gateway accepted the mandate. Entitlements have NOT changed yet —
          // only the subscription.activated webhook does that.
          setPhase("confirming")
          startSubscriptionActivationWatch(accountId, {
            fetchSubscription: () => getSubscription(accountId),
            onActivated: () => {
              refresh()
              setPhase("idle")
              setPendingTier(null)
            },
            onSlow: refresh,
            onGiveUp: refresh,
          })
        },
        modal: {
          ondismiss: () => {
            setPhase("idle")
            setPendingTier(null)
            setInlineError(
              "Checkout closed. If you completed the payment, your plan updates shortly."
            )
            refresh()
          },
        },
      })
      setPhase("checkout")
      checkout.open()
    } catch (err) {
      if (isServiceUnavailable(err)) {
        setPhase("unavailable")
        return
      }
      setPhase("idle")
      setPendingTier(null)
      setInlineError(getErrorMessage(err, "Couldn't start the subscription"))
    }
  }

  const cancel = async () => {
    if (!accountId) return
    setInlineError(null)
    try {
      await cancelSubscription(accountId)
      refresh()
    } catch (err) {
      setInlineError(getErrorMessage(err, "Couldn't cancel the subscription"))
    }
  }

  const requestRefund = async () => {
    if (!accountId) return
    setInlineError(null)
    try {
      await requestSubscriptionRefund(accountId)
      refresh()
    } catch (err) {
      setInlineError(getErrorMessage(err, "Couldn't process the refund"))
    }
  }

  const refreshAddon = () => {
    // The number limit includes the extra numbers, so usage refreshes too.
    void refreshOwnerPlan(queryClient)
  }

  /** Buys the add-on (first time) or resizes it (a quantity change on an existing one). */
  const updateNumberAddon = async (quantity: number) => {
    if (!accountId || addonPhase !== "idle") return
    setAddonError(null)
    setAddonPhase("starting")

    try {
      const res = await purchaseNumberAddon(accountId, quantity)
      if (!res.checkoutRequired) {
        refreshAddon()
        setAddonPhase("idle")
        setAddonQuantityInput(null)
        return
      }

      if (!res.keyId || !res.subscriptionId) {
        throw new Error("Payment gateway did not return a checkout session")
      }
      const Razorpay = await loadRazorpayCheckout()
      const user = getCurrentUser()
      const checkout = new Razorpay({
        key: res.keyId,
        subscription_id: res.subscriptionId,
        name: "Converszio extra WhatsApp numbers",
        description: `${quantity} extra number${quantity === 1 ? "" : "s"}`,
        prefill: { name: user?.name ?? undefined, email: user?.email ?? undefined },
        handler: () => {
          setAddonPhase("confirming")
          startSubscriptionActivationWatch(`${accountId}:number-addon`, {
            fetchSubscription: () => getNumberAddon(accountId),
            onActivated: () => {
              refreshAddon()
              setAddonPhase("idle")
              setAddonQuantityInput(null)
            },
            onSlow: refreshAddon,
            onGiveUp: refreshAddon,
          })
        },
        modal: {
          ondismiss: () => {
            setAddonPhase("idle")
            setAddonError(
              "Checkout closed. If you completed the payment, it activates shortly."
            )
            refreshAddon()
          },
        },
      })
      setAddonPhase("checkout")
      checkout.open()
    } catch (err) {
      setAddonPhase("idle")
      setAddonError(getErrorMessage(err, "Couldn't update extra numbers"))
    }
  }

  const cancelNumberAddonNow = async () => {
    if (!accountId || addonPhase !== "idle") return
    setAddonError(null)
    setAddonPhase("starting")
    try {
      await cancelNumberAddon(accountId)
      refreshAddon()
      setAddonQuantityInput(null)
    } catch (err) {
      setAddonError(getErrorMessage(err, "Couldn't cancel the extra-number add-on"))
    } finally {
      setAddonPhase("idle")
    }
  }

  return (
    <SettingsPage
      needsAccount
      title="Plan & billing"
      intro="Starter, Growth or Pro. Meta's own messaging charges are always separate and billed direct to your card."
    >
      <DetailSection>
        <div className="space-y-4">
          {reason === "calling" && (
            <div className="flex flex-col gap-4 rounded-lg bg-primary-soft p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <Phone className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-display text-base font-semibold leading-tight">
                    Unlock WhatsApp Calling
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {usage?.plan ? `Your ${TIER_LABEL[usage.plan]} plan doesn't` : "Your plan doesn't"}{" "}
                    include it.
                    {callingEntry &&
                      ` ${TIER_LABEL[callingEntry.tier]} adds it for ${formatMoney(monthlyRate(callingEntry, period), "INR")}/mo.`}
                  </p>
                </div>
              </div>
              {accountId && !isAgent && callingEntry && (
                <Button
                  size="lg"
                  className="shrink-0 gap-2"
                  disabled={busy || subscriptionUnknown}
                  onClick={() => subscribe(callingEntry.tier)}
                >
                  {busy && pendingTier === callingEntry.tier ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : null}
                  Switch to {TIER_LABEL[callingEntry.tier]}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}

          {resolved && !accountId && (
            <Alert>
              <Sparkles className="h-4 w-4" />
              <AlertTitle>Browsing without a connected number</AlertTitle>
              <AlertDescription>
                Here&apos;s what each plan costs and includes.{" "}
                <Link href="/dashboard/whatsapp/new" className="font-medium underline">
                  Connect WhatsApp
                </Link>{" "}
                when you&apos;re ready to subscribe.
              </AlertDescription>
            </Alert>
          )}

          {trialDays !== null && (
            <Alert>
              <Sparkles className="h-4 w-4" />
              <AlertTitle>
                Free trial: Growth features unlocked ({trialDays} day{trialDays === 1 ? "" : "s"} left)
              </AlertTitle>
              <AlertDescription>
                No card on file. Numbers, broadcasts, drips, chatbot journeys, Flows, API access and
                calling all run at Growth's limits until the trial ends, then drop to Starter unless you
                subscribe.
              </AlertDescription>
            </Alert>
          )}

          {!isAgent && subscriptionFailed && subscriptionUnknown && (
            <LoadFailed
              message="Couldn't load your subscription, so plans can't be changed right now. It is unaffected."
              onRetry={() => void refetchSubscription()}
            />
          )}

          {isAgent && (
            <Alert>
              <AlertTitle>{usage ? `Current plan: ${TIER_LABEL[usage.plan]}` : "Your team's plan"}</AlertTitle>
              <AlertDescription>Only the owner or an admin can change it or see its invoices.</AlertDescription>
            </Alert>
          )}

          {!isAgent && usage && subscription !== undefined && reason !== "calling" && (
            <Alert>
              <AlertTitle className="flex items-center gap-2">
                Current plan: {TIER_LABEL[usage.plan]}
                {subscription?.cancelAtCycleEnd && ", cancelling"}
                {subscription?.foundingMember && <Badge variant="outline">Founding member</Badge>}
              </AlertTitle>
              <AlertDescription>
                {subscription?.bonusAccessUntil
                  ? `Launch deal: Growth access runs through ${new Date(subscription.bonusAccessUntil).toLocaleDateString()} (15 months for the price of 12), then drops to Starter unless you subscribe again.`
                  : subscription?.cancelAtCycleEnd && subscription.currentEnd
                    ? `Access continues until ${new Date(subscription.currentEnd).toLocaleDateString()}, then drops to Starter.`
                    : subscription?.status === "active"
                      ? `Billed ${formatMoney(subscription.total, subscription.currency)} ${subscription.billingPeriod}${subscription.taxPercent > 0 ? " (incl. GST)" : ""}. ${subscription.currentEnd ? `Next charge around ${new Date(subscription.currentEnd).toLocaleDateString()}.` : ""}`
                      : subscription?.status === "halted"
                        ? "Last payment failed and Razorpay is retrying. Update your payment method to avoid losing access."
                        : usage.plan === "starter"
                          ? "No subscription running."
                          : "Active for every number the owner has. There is no payment to manage here."}
                {subscription?.foundingMemberPriceLockUntil && (
                  <>
                    {" "}
                    Renewal price locked until{" "}
                    {new Date(subscription.foundingMemberPriceLockUntil).toLocaleDateString()}, talk to
                    support to use it. Founding members also get a direct line to the product team.
                  </>
                )}
              </AlertDescription>
            </Alert>
          )}

          {subscription?.refundEligibleUntil && (
            <Alert>
              <ShieldCheck className="h-4 w-4" />
              <AlertTitle>30-day money-back guarantee</AlertTitle>
              <AlertDescription>
                Eligible for a full refund until{" "}
                {new Date(subscription.refundEligibleUntil).toLocaleDateString()}. Use "Request
                refund" below if it's not right for you, once per account.
              </AlertDescription>
            </Alert>
          )}

          <Tabs value={period} onValueChange={(v) => setPeriod(v as BillingPeriod)}>
            <TabsList>
              {PERIODS.map((p) => (
                <TabsTrigger key={p.value} value={p.value}>
                  {p.label}
                  {p.note && <span className="ml-1.5 hidden text-xs text-muted-foreground sm:inline">({p.note})</span>}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          {!isAgent && period === "yearly" && launchDeal?.open && (
            <Alert>
              <Gift className="h-4 w-4" />
              <AlertTitle>Launch deal: pay for 12 months, get 15</AlertTitle>
              <AlertDescription>
                Subscribe yearly before{" "}
                {new Date(launchDeal.cutoffDate).toLocaleDateString()} and get 3 months free.
                {launchDeal.spotsRemaining != null &&
                  ` ${launchDeal.spotsRemaining} of 250 founding-member spots left.`}
              </AlertDescription>
            </Alert>
          )}

        </div>
      </DetailSection>

      <DetailSection title="Plans">
        <div ref={problemRef} className="scroll-mt-16 space-y-3 [&:not(:empty)]:mb-4">
          {inlineError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{inlineError}</AlertDescription>
            </Alert>
          )}

          {phase === "unavailable" && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Payments aren&apos;t available right now</AlertTitle>
              <AlertDescription>
                The payment gateway isn&apos;t set up on this server yet. Your current plan is
                unaffected. Contact support to enable billing.
              </AlertDescription>
            </Alert>
          )}
        </div>
        {catalogError && !catalog ? (
          <LoadFailed
            message={`${getErrorMessage(catalogError, "Couldn't load the plans.")} Your current plan is unaffected.`}
            onRetry={() => void refetchCatalog()}
          />
        ) : !catalog ? (
          <div className="grid gap-3 2xl:grid-cols-3" role="status" aria-busy="true">
            <span className="sr-only">Loading plans</span>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-3 rounded-lg border p-6">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-20 w-full" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid gap-3 2xl:grid-cols-3">
            {catalog.map((entry) => {
              const isFreeDefault = !subscriptionLive && usage?.plan === entry.tier
              const isCurrentPaid =
                subscriptionLive &&
                subscription?.tier === entry.tier &&
                subscription?.billingPeriod === period
              const current = isFreeDefault || isCurrentPaid
              const actionLabel = subscriptionLive ? "Switch to this plan" : "Subscribe"
              const loadingThis = busy && pendingTier === entry.tier
              const recommendedForCalling = reason === "calling" && entry.tier === callingTier

              return (
                <div
                  key={entry.tier}
                  className={`flex h-full flex-col rounded-lg border p-4 ${current ? "border-primary" : recommendedForCalling ? "border-primary ring-2 ring-primary" : entry.tier === "growth" ? "border-primary/40" : ""}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <h3 className="text-lg font-medium">{TIER_LABEL[entry.tier]}</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {recommendedForCalling && <Badge>Unlocks calling</Badge>}
                      {entry.tier === "growth" && <Badge variant="secondary">Recommended</Badge>}
                      {current && <Badge>Current plan</Badge>}
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{TIER_BLURB[entry.tier]}</p>
                  <div className="pt-2">
                    <span className="text-2xl font-semibold">
                      {formatMoney(monthlyRate(entry, period), "INR")}
                    </span>
                    <span className="text-sm text-muted-foreground">/mo, ex-GST</span>
                    {entry.pricing[period].taxPercent > 0 && (
                      <p className="text-xs text-muted-foreground">
                        +{entry.pricing[period].taxPercent}% GST ={" "}
                        {formatMoney(monthlyGrossRate(entry, period), "INR")}/mo charged
                      </p>
                    )}
                    {period !== "monthly" && (
                      <p className="text-xs text-muted-foreground">
                        billed {formatMoney(entry.pricing[period].grossUnits, "INR")} {period}
                        {entry.pricing[period].taxPercent > 0 && " incl. GST"}
                      </p>
                    )}
                  </div>
                  <div className="flex-1 py-4">
                    <ul className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2 2xl:grid-cols-1">
                      {featureLines(entry).map((line) => (
                        <li
                          key={line.text}
                          className={`flex items-start gap-2 ${line.included ? "" : "text-muted-foreground"}`}
                        >
                          {line.included ? (
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <Minus className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/50" />
                          )}
                          <span>{line.text}</span>
                        </li>
                      ))}
                    </ul>
                    {monthlyExtraNumberRate(entry, period) !== null && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        +{formatMoney(monthlyExtraNumberRate(entry, period)!, "INR")}/mo per extra
                        WhatsApp number beyond the {entry.limits.numbers}
                      </p>
                    )}
                  </div>
                  {isAgent ? null : accountId ? (
                    <Button
                      className="w-full"
                      variant={current ? "outline" : "default"}
                      disabled={current || busy || subscriptionUnknown}
                      onClick={() => subscribe(entry.tier)}
                    >
                      {loadingThis && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {current ? "Current plan" : actionLabel}
                    </Button>
                  ) : (
                    <Button className="w-full" variant="outline" asChild>
                      <Link href="/dashboard/whatsapp/new">Connect WhatsApp to subscribe</Link>
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </DetailSection>

      <DetailSection title="Add-ons" description="Extra features on top of any plan, priced separately.">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <BarChart3 className="h-4.5 w-4.5" />
            </span>
            <div>
              <p className="text-sm font-medium">Revenue Ledger</p>
              <p className="text-sm text-muted-foreground">
                See the sales your store or CRM reports, and how much of it your WhatsApp
                messaging actually touched.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">Coming soon</Badge>
            <Button variant="outline" size="sm" disabled>
              Notify me
            </Button>
          </div>
        </div>
      </DetailSection>

      {!isAgent && subscriptionLive && subscription?.tier === "pro" && (
        <DetailSection
          title="Extra WhatsApp numbers"
          description={
            <>
              Pro includes 5 numbers. Add more at{" "}
              {formatMoney(liveAddon?.amountPerUnit ?? 999, liveAddon?.currency ?? "INR")}
              /mo each, billed on the same {subscription.billingPeriod} cycle as Pro.
            </>
          }
        >
          {/* A save sets the whole number, so without knowing today's, "add 1" could take some away. */}
          {addonFailed && numberAddon === undefined ? (
            <LoadFailed message="Couldn't load how many extra numbers you have. They are unaffected." onRetry={() => void refetchAddon()} />
          ) : (
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="number"
              disabled={numberAddon === undefined}
              min={0}
              max={50}
              value={addonQuantity}
              onChange={(e) =>
                setAddonQuantityInput(Math.max(0, Math.min(50, Number(e.target.value) || 0)))
              }
              className="w-20 rounded-md border bg-background px-2 py-1 text-sm"
              aria-label="Extra WhatsApp numbers"
            />
            <Button
              size="sm"
              disabled={
                numberAddon === undefined ||
                addonPhase !== "idle" ||
                addonQuantity === ownedExtra
              }
              onClick={() =>
                addonQuantity === 0 ? cancelNumberAddonNow() : updateNumberAddon(addonQuantity)
              }
            >
              {addonPhase !== "idle" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {liveAddon ? "Update" : "Add"}
            </Button>
            {numberAddon &&
              !numberAddon.cancelAtCycleEnd &&
              // Matches cancelNumberAddon's own accepted set backend-side
              // (razorpay.service.ts) — showing this for "created" dead-ended
              // on a 404, since an abandoned Checkout was never actually
              // charged and the backend correctly refuses to "cancel" it.
              ["active", "halted"].includes(numberAddon.status) && (
                <Button size="sm" variant="outline" disabled={addonPhase !== "idle"} onClick={cancelNumberAddonNow}>
                  Cancel add-on
                </Button>
              )}
          </div>
          )}
          {numberAddon?.status === "created" && (
            <p className="mt-2 text-xs text-muted-foreground">
              You opened checkout for {numberAddon.quantity} extra {numberAddon.quantity === 1 ? "number" : "numbers"}. If you
              paid, they turn on shortly, so please don&apos;t pay again. If you closed it, add them again here.
            </p>
          )}
          {liveAddon?.cancelAtCycleEnd && liveAddon.currentEnd && (
            <p className="mt-2 text-xs text-muted-foreground">
              Extra numbers stay active until{" "}
              {new Date(liveAddon.currentEnd).toLocaleDateString()}, then drop off.
            </p>
          )}
          {addonError && (
            <Alert variant="destructive" className="mt-3">
              <AlertDescription>{addonError}</AlertDescription>
            </Alert>
          )}
        </DetailSection>
      )}

      {!isAgent && subscription?.status === "active" && !subscription.cancelAtCycleEnd && (
        <DetailSection
          title="Cancel subscription"
          description={
            <>
              You keep {TIER_LABEL[subscription.tier]} until the period you&apos;ve already
              paid for ends, then it drops to Starter. No refund for the current cycle.
            </>
          }
        >
          <div className="flex flex-wrap gap-2">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline">Cancel subscription</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Cancel {TIER_LABEL[subscription.tier]}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Access continues until{" "}
                    {subscription.currentEnd
                      ? new Date(subscription.currentEnd).toLocaleDateString()
                      : "the end of the current period"}
                    , then the account drops to Starter. This can&apos;t be undone from here.
                    You&apos;d need to subscribe again.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={cancel}>Cancel subscription</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            {subscription.refundEligibleUntil && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline">Request refund</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Refund {TIER_LABEL[subscription.tier]}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      You&apos;ll be refunded {formatMoney(subscription.total, subscription.currency)}{" "}
                      in full and access ends immediately. This can only be used once per
                      account.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep it</AlertDialogCancel>
                    <AlertDialogAction onClick={requestRefund}>Request refund</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </DetailSection>
      )}

      {!isAgent && (accountId || !resolved) && (
        <>
          <SubscriptionInvoicesTable accountId={accountId} />
          <TaxProfileCard accountId={accountId} />
        </>
      )}
    </SettingsPage>
  )
}
