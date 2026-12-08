"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "react-hot-toast"
import { getErrorMessage } from "@/lib/errors"
import { checkMetaPaymentNow } from "@/lib/meta-payment-check"
import { META_BILLING_URL, metaFixUrl } from "@/lib/meta-errors"
import { celebrate } from "@/lib/celebrate"
import {
  getAnalyticsOverview,
  getUserDataFromCookie,
  type AnalyticsOverview,
} from "@/services/api"
import {
  useContacts,
  useFacebookAccounts,
  useMetaPaymentStatus,
  useWallet,
  useWhatsappPhoneNumbers,
  useWhatsappTemplates,
  queryKeys,
} from "@/hooks/use-queries"

export interface SetupStep {
  id: string
  title: string
  /** Plain-language "why this matters", written for someone new to WhatsApp API. */
  description: string
  done: boolean
  /** Where the CTA goes. Absent when the action isn't a navigation (step 1). */
  href?: string
  /** The CTA leaves the app (Meta's own settings) — opens in a new tab. */
  external?: boolean
  /**
   * A second, in-app action beside the CTA — for a step whose completion we can
   * only learn from the user (they did it on Meta's site, before we have any
   * evidence of our own).
   */
  secondary?: { label: string; onClick: () => void; pending: boolean }
  cta: string
  /**
   * The step can't be started yet because an earlier one isn't done (e.g. you
   * can't submit a template before a WABA exists). The UI dims these rather than
   * offering a link that dead-ends.
   */
  blocked: boolean
}

/**
 * Earliest plausible date for this product — used as the `from` bound so the
 * "have you ever sent a message" check is lifetime-wide, not last-7-days. The
 * analytics endpoint requires an explicit range; without one it defaults to a
 * recent window and a long-idle account would be told to send its first message
 * again.
 */
const ALL_TIME_FROM = "2020-01-01T00:00:00.000Z"

/**
 * Per user, not per browser. A single global key meant one X click hid the
 * checklist from every account later signed in on that browser — including
 * brand-new ones, which then landed on a dashboard with no steps at all.
 * The old unscoped key is deliberately ignored.
 */
function dismissKey() {
  const userId = (getUserDataFromCookie() as { id?: string } | null)?.id
  return userId ? `setupChecklistDismissed:${userId}` : null
}

/**
 * Drives the first-run setup checklist: the path from an empty account to a
 * first sent message. Every step reads a real backend signal — nothing here is
 * stored client-side, so the checklist is correct on a new device and can't
 * drift from the account's actual state.
 *
 * Dismissal is the one exception: it's a local UI preference, not account state.
 */
export function useSetupChecklist(accountId: string | null | undefined) {
  const phoneNumbers = useWhatsappPhoneNumbers(accountId)
  const contacts = useContacts(accountId, { limit: 1 })
  const wallet = useWallet(accountId)
  const payment = useMetaPaymentStatus(accountId)
  const queryClient = useQueryClient()
  // Destructured, not the whole result: `mutate` is referentially stable, while
  // the result object is new every render and would rebuild `steps` each time.
  const { mutate: confirmPayment, isPending: confirmPending } = useMutation({
    // Asks Meta (health_status); records the customer's word only when Meta
    // can't be asked. See checkMetaPaymentNow.
    mutationFn: () => checkMetaPaymentNow(accountId as string),
    onSuccess: (status) => {
      queryClient.setQueryData(queryKeys.metaPaymentStatus(accountId ?? ""), status)
      void queryClient.invalidateQueries({ queryKey: queryKeys.wabaHealth(accountId ?? "") })
      if (status.hasPaymentMethod === false) {
        toast.error(
          "Meta still reports no working payment method. After you add a card, Meta can take a few minutes to update."
        )
      }
    },
    // Without this the button just re-enables and the click looks ignored.
    onError: (error) => {
      toast.error(`Couldn't check with Meta: ${getErrorMessage(error)}. Try again in a moment.`)
    },
  })

  // Templates live under a WABA, which only exists once a number is linked.
  const wabaId = phoneNumbers.data?.[0]?.wabaId ?? null
  const templates = useWhatsappTemplates(accountId, wabaId)
  // Billing is per WhatsApp Business account: link one only when every number
  // is on it, else Meta's list, rather than guess and open the wrong one.
  const onlyWabaId = new Set((phoneNumbers.data ?? []).map((n) => n.wabaId)).size === 1 ? wabaId : null

  const overview = useQuery({
    queryKey: ["analytics-overview-lifetime", accountId ?? ""] as const,
    queryFn: () =>
      getAnalyticsOverview(accountId as string, ALL_TIME_FROM, new Date().toISOString()),
    enabled: Boolean(accountId),
    staleTime: 60 * 1000,
  })

  const accounts = useFacebookAccounts(Boolean(accountId))
  // The card at Meta is the owner's to add — a teammate can't reach the
  // owner's WhatsApp Business billing, so the step is only noise to them.
  const isOwner =
    (accounts.data?.find((a) => a.id === accountId)?.role ?? "owner") === "owner"

  const [dismissed, setDismissed] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const key = dismissKey()
    try {
      setDismissed(key !== null && window.localStorage.getItem(key) === "1")
    } catch {
      // Storage unavailable: show the checklist rather than nothing.
    }
    setMounted(true)
  }, [])

  const dismiss = useCallback(() => {
    const key = dismissKey()
    try {
      if (key) window.localStorage.setItem(key, "1")
    } catch {
      // Still hidden for this visit.
    }
    setDismissed(true)
  }, [])

  const connected = Boolean(accountId)
  const hasRegisteredNumber = (phoneNumbers.data ?? []).some((n) => n.status === "registered")
  const hasContacts = (contacts.data?.total ?? 0) > 0
  const hasApprovedTemplate = (templates.data ?? []).some(
    (t) => String(t.status ?? "").toUpperCase() === "APPROVED"
  )
  // Flat pricing retired per-message wallet billing (see billing.controller.ts
  // — "Markup is retired"); only a 'partner' account still pays Meta out of
  // the wallet. Everyone else is on their own card at Meta plus a flat
  // subscription.
  const isWalletBilled = wallet.data?.metaBilling === "partner"
  // Done only on a definite yes. An account whose wallet already pays Meta
  // (a partner credit line) has nothing to add at Meta, so it is done too.
  const hasMetaPayment = payment.data?.hasPaymentMethod === true || isWalletBilled
  // Meta rejected a message for a payment problem, newer than any success.
  const paymentFailed = payment.data?.hasPaymentMethod === false
  const hasSent = ((overview.data as AnalyticsOverview | undefined)?.messaging.outbound ?? 0) > 0

  const allSteps: SetupStep[] = useMemo(
    () => [
      {
        id: "connect",
        title: "Connect WhatsApp",
        description:
          "Link your Facebook Business account so we can send and receive messages on your behalf.",
        done: connected,
        cta: "Connect",
        blocked: false,
      },
      {
        id: "number",
        title: "Register a phone number",
        description:
          "Your business number has to be verified with Meta before it can send anything.",
        done: hasRegisteredNumber,
        href: "/dashboard/whatsapp",
        cta: "Set up number",
        blocked: !connected,
      },
      {
        id: "contacts",
        title: "Add your contacts",
        description:
          "Import a CSV or add people one at a time. You can only message contacts who opted in.",
        done: hasContacts,
        href: "/dashboard/contacts",
        cta: "Add contacts",
        blocked: !connected,
      },
      {
        id: "template",
        title: "Get a template approved",
        description:
          "To start a conversation, Meta requires a pre-approved message template. Review usually takes minutes.",
        done: hasApprovedTemplate,
        // The route's [wabaId] segment is actually the account id (every
        // other onboarding/templates link in the app agrees on this — see
        // app/dashboard/whatsapp/page.tsx's own "Manage Templates" item);
        // the real WABA id only belongs in the ?wabaId= query string the
        // templates page reads itself. This used to put the WABA id in the
        // route slot and never pass it as a query param at all, so the page
        // always showed "Missing WABA ID in the URL" no matter how far
        // along setup was.
        href:
          wabaId && accountId
            ? `/dashboard/whatsapp/${accountId}/templates?wabaId=${wabaId}`
            : "/dashboard/whatsapp",
        cta: "Create template",
        blocked: !wabaId,
      },
      {
        id: "meta-payment",
        title: "Add a payment method at Meta",
        description: paymentFailed
          ? "Meta rejected a message because of a payment problem on your WhatsApp Business account (error 131042). Check the card and the tax details in Meta's billing settings."
          : "Meta bills your messages directly, to a card on your WhatsApp Business account. Until one is added, Meta rejects every template you send.",
        done: hasMetaPayment,
        // This WABA's own billing page: Business Suite otherwise opens the
        // account last used, and a business can own several.
        href: metaFixUrl(META_BILLING_URL, { wabaId: onlyWabaId }) ?? META_BILLING_URL,
        external: true,
        cta: "Open Meta billing",
        blocked: !wabaId,
        // Asks Meta's health check now, so the step ticks over without waiting
        // for the next sweep, and releases campaigns held on billing.
        secondary: {
          label: paymentFailed ? "I've fixed it, check again" : "I've added it, check",
          onClick: () => confirmPayment(),
          pending: confirmPending,
        },
      },
      {
        id: "send",
        title: "Send your first message",
        description:
          "Reply to someone in the inbox, or run a campaign to your contacts. This is the finish line.",
        done: hasSent,
        href: "/dashboard/campaigns",
        cta: "Send a campaign",
        blocked: !hasRegisteredNumber,
      },
    ],
    [
      accountId,
      connected,
      hasRegisteredNumber,
      hasContacts,
      hasApprovedTemplate,
      hasMetaPayment,
      paymentFailed,
      confirmPayment,
      confirmPending,
      hasSent,
      wabaId,
      onlyWabaId,
    ]
  )
  const steps = useMemo(() => {
    let result = allSteps
    if (!isOwner) result = result.filter((s) => s.id !== "meta-payment")
    return result
  }, [allSteps, isOwner])

  const completed = steps.filter((s) => s.done).length
  const allDone = completed === steps.length

  // Only the checks that can actually run count as loading — templates stay
  // `isLoading` forever while disabled (no WABA yet), which would otherwise pin
  // the card in a skeleton for exactly the accounts that need it most.
  const loading =
    Boolean(accountId) &&
    (phoneNumbers.isLoading ||
      contacts.isLoading ||
      wallet.isLoading ||
      accounts.isLoading ||
      (Boolean(wabaId) && payment.isLoading) ||
      overview.isLoading ||
      (Boolean(wabaId) && templates.isLoading))

  // Milestones are celebrated on the transition, never on arrival: the first
  // settled read is only a baseline, so an account that finished setup last
  // month isn't congratulated every time the dashboard loads. The stored flag
  // keeps a second tab or a reload from firing the same one twice.
  const baseline = useRef<{ allDone: boolean; hasSent: boolean } | null>(null)
  useEffect(() => {
    if (!accountId || loading) return
    const previous = baseline.current
    baseline.current = { allDone, hasSent }
    if (!previous) return
    const once = (key: string, message: string) => {
      const flag = `milestone:${key}:${accountId}`
      try {
        if (window.localStorage.getItem(flag)) return
        window.localStorage.setItem(flag, "1")
      } catch {
        // Without storage it may repeat in another tab; still worth showing.
      }
      celebrate()
      toast.success(message, { duration: 5000 })
    }
    if (!previous.hasSent && hasSent) once("first-send", "Your first message is out. You're live on WhatsApp!")
    if (!previous.allDone && allDone) once("setup-complete", "Setup complete. Everything's ready to grow.")
  }, [accountId, loading, allDone, hasSent])

  return {
    steps,
    completed,
    total: steps.length,
    allDone,
    loading,
    /** Hide entirely: dismissed by the user, or every step is done. */
    hidden: !mounted || dismissed || allDone,
    dismiss,
  }
}
