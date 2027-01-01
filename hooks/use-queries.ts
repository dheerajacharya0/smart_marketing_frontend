"use client"

/**
 * Typed TanStack Query hooks (Phase A.1) wrapping the typed API layer.
 *
 * These are the migration target for pages still hand-rolling `useState + fetch`.
 * Each hook keys on the resource + account so results dedup and cache across the
 * app. Add one per read as you migrate a page; mutations use `useMutation` with
 * `queryClient.invalidateQueries` to refresh affected lists.
 */
import { useEffect, useState } from "react"
import { infiniteQueryOptions, keepPreviousData, useInfiniteQuery, useQueries, useQuery, type QueryClient } from "@tanstack/react-query"
import {
  listSegments,
  listTrackedLinks,
  listContacts,
  getContact,
  getChatConversations,
  getContactAttributeKeys,
  listContactTags,
  getWallet,
  getEntitlementUsage,
  getSubscription,
  getNumberAddon,
  getPlanCatalog,
  getLaunchDealStatus,
  getMetaSpend,
  getTemplateSpend,
  getMetaPaymentStatus,
  getWabaHealth,
  getUnreadTotal,
  listShared,
  SHARED_PAGE,
  type SharedKind,
  listStarredMessages,
  searchChatMessages,
  listAlerts,
  listSupportTickets,
  listAdminSupportTickets,
  getSessionWindow,
  listWhatsappPhoneNumbers,
  listWhatsappTemplates,
  listSubscriptionInvoices,
  getTaxProfile,
  listApiKeys,
  listWebhookEndpoints,
  getWebhookDeliveries,
  listCampaigns,
  listCampaignSeries,
  listDrips,
  getDrip,
  listFlows,
  getFlow,
  listFlowSessions,
  listWhatsappFlows,
  listAutomationRules,
  getCampaign,
  getCampaignAnalytics,
  listCampaignRecipients,
  getCampaignFailures,
  getSegment,
  listSegmentContacts,
  listDripEnrollments,
  getWhatsappFlow,
  getFlowKeyStatus,
  listWhatsappFlowResponses,
  type DripEnrollmentStatus,
  type DripSequence,
  type FlowSession,
  getLedgerSummary,
  getLedgerTimeseries,
  getLedgerBreakdown,
  getLedgerSettings,
  listStores,
  getRazorpayConnection,
  getGoogleSheetsStatus,
  listChatPaymentLinks,
  listPaymentLinks,
  type PaymentLinkStatus,
  getMe,
  getUserDataFromCookie,
  getAdminDirectory,
  listAds,
  listAdClicks,
  type LedgerBreakdownBy,
  type Campaign,
  type CampaignRecipientStatus,
  type ContactListFilters,
  type WhatsappTemplate,
  getFacebookAccountsCached,
  getPartnerAccessStatus,
  type FacebookAccount,
  getAiAutoReply,
  getAiTags,
  getAiWeeklySummary,
  getConversationAiTags,
} from "@/services/api"

export const queryKeys = {
  aiAutoReply: (accountId: string, phoneNumberId: string) =>
    ["ai-auto-reply", accountId, phoneNumberId] as const,
  aiTags: (accountId: string, phoneNumberId: string) => ["ai-tags", accountId, phoneNumberId] as const,
  aiWeeklySummary: (accountId: string) => ["ai-weekly-summary", accountId] as const,
  conversationAiTags: (accountId: string, conversationId: string) =>
    ["conversation-ai-tags", accountId, conversationId] as const,
  segments: (accountId: string) => ["segments", accountId] as const,
  trackedLinks: (accountId: string) => ["tracked-links", accountId] as const,
  contacts: (accountId: string, filters?: ContactListFilters) =>
    ["contacts", accountId, filters ?? {}] as const,
  contact: (accountId: string, contactId: string) => ["contact", accountId, contactId] as const,
  contactAttributeKeys: (accountId: string) => ["contact-attribute-keys", accountId] as const,
  contactTags: (accountId: string) => ["contact-tags", accountId] as const,
  conversations: (accountId: string) => ["conversations", accountId] as const,
  unreadTotal: (accountId: string) => ["unread-total", accountId] as const,
  messageSearch: (accountId: string, phoneNumberId: string, text: string) =>
    ["message-search", accountId, phoneNumberId, text] as const,
  starred: (accountId: string) => ["starred-messages", accountId] as const,
  phoneNumbers: (accountId: string) => ["phone-numbers", accountId] as const,
  partnerAccessStatus: (accountId: string) => ["partner-access-status", accountId] as const,
  templates: (accountId: string, wabaId: string) => ["templates", accountId, wabaId] as const,
  wallet: (accountId: string) => ["wallet", accountId] as const,
  entitlementUsage: (accountId: string) => ["entitlement-usage", accountId] as const,
  subscription: (accountId: string) => ["subscription", accountId] as const,
  numberAddon: (accountId: string) => ["number-addon", accountId] as const,
  planCatalog: ["plan-catalog"] as const,
  launchDeal: ["launch-deal"] as const,
  metaSpend: (accountId: string, from: string, to: string) => ["meta-spend", accountId, from, to] as const,
  templateSpend: (accountId: string, from: string, to: string) => ["template-spend", accountId, from, to] as const,
  ledger: (accountId: string) => ["ledger", accountId] as const,
  ledgerSummary: (accountId: string, from: string, to: string) =>
    ["ledger", accountId, "summary", from, to] as const,
  ledgerTimeseries: (accountId: string, from: string, to: string, tz: string) =>
    ["ledger", accountId, "timeseries", from, to, tz] as const,
  ledgerBreakdown: (accountId: string, by: LedgerBreakdownBy, from: string, to: string) =>
    ["ledger", accountId, "breakdown", by, from, to] as const,
  ledgerSettings: (accountId: string) => ["ledger", accountId, "settings"] as const,
  stores: (accountId: string) => ["stores", accountId] as const,
  razorpay: (accountId: string) => ["payments", accountId, "razorpay"] as const,
  googleSheets: (accountId: string) => ["google-sheets", accountId] as const,
  chatPaymentLinks: (accountId: string, phoneNumberId: string, contactWaId: string) =>
    ["payments", accountId, "links", phoneNumberId, contactWaId] as const,
  paymentLinks: (accountId: string, status: string) => ["payments", accountId, "links", "all", status] as const,
  ads: (accountId: string, days: number) => ["ads", accountId, days] as const,
  adClicks: (accountId: string, adKey: string, days: number) =>
    ["ads", accountId, "clicks", adKey, days] as const,
  metaPaymentStatus: (accountId: string) => ["meta-payment-status", accountId] as const,
  wabaHealth: (accountId: string) => ["waba-health", accountId] as const,
  alerts: (accountId: string) => ["alerts", accountId] as const,
  supportTickets: (accountId: string) => ["support-tickets", accountId] as const,
  adminDirectory: ["admin-directory"] as const,
  me: (userId: string) => ["me", userId] as const,
  adminSupportTickets: (filters: Record<string, string | undefined>) =>
    ["admin-support-tickets", filters] as const,
  subscriptionInvoices: (accountId: string) => ["subscription-invoices", accountId] as const,
  taxProfile: (accountId: string) => ["tax-profile", accountId] as const,
  apiKeys: (accountId: string) => ["api-keys", accountId] as const,
  webhookEndpoints: (accountId: string) => ["webhook-endpoints", accountId] as const,
  webhookDeliveries: (accountId: string, endpointId: string, limit: number) =>
    ["webhook-deliveries", accountId, endpointId, limit] as const,
  campaigns: (accountId: string) => ["campaigns", accountId] as const,
  campaignSeries: (accountId: string) => ["campaign-series", accountId] as const,
  campaign: (accountId: string, campaignId: string) => ["campaign", accountId, campaignId] as const,
  campaignFailures: (accountId: string, campaignId: string) =>
    ["campaign-failures", accountId, campaignId] as const,
  campaignAnalytics: (accountId: string, campaignId: string, interval: string) =>
    ["campaign-analytics", accountId, campaignId, interval] as const,
  campaignRecipients: (
    accountId: string,
    campaignId: string,
    status: string,
    limit: number,
    offset: number,
  ) => ["campaign-recipients", accountId, campaignId, status, limit, offset] as const,
  segment: (accountId: string, segmentId: string) => ["segment", accountId, segmentId] as const,
  segmentContacts: (accountId: string, segmentId: string, limit: number, offset: number) =>
    ["segment-contacts", accountId, segmentId, limit, offset] as const,
  dripEnrollments: (
    accountId: string,
    dripId: string,
    status: string,
    limit: number,
    offset: number,
  ) => ["drip-enrollments", accountId, dripId, status, limit, offset] as const,
  drips: (accountId: string) => ["drips", accountId] as const,
  drip: (accountId: string, dripId: string) => ["drip", accountId, dripId] as const,
  dripCounts: (accountId: string, dripId: string) => ["drip-counts", accountId, dripId] as const,
  flows: (accountId: string) => ["flows", accountId] as const,
  flow: (accountId: string, flowId: string) => ["flow", accountId, flowId] as const,
  /** Every page and count of who talked to it. */
  flowSessions: (accountId: string, flowId: string) => ["flow-sessions", accountId, flowId] as const,
  whatsappFlows: (accountId: string) => ["whatsapp-flows", accountId] as const,
  whatsappFlow: (accountId: string, flowId: string) =>
    ["whatsapp-flow", accountId, flowId] as const,
  flowKeyStatus: (accountId: string, phoneNumberId: string) =>
    ["flow-key-status", accountId, phoneNumberId] as const,
  whatsappFlowResponses: (accountId: string, metaFlowId: string) => ["whatsapp-flow-responses", accountId, metaFlowId] as const,
  automationRules: (accountId: string) => ["automation-rules", accountId] as const,
  sessionWindow: (accountId: string, phoneNumberId: string, to: string) =>
    ["session-window", accountId, phoneNumberId, to] as const,
}

/**
 * Refetch the plan for every account, not only the selected one: an owner's
 * accounts share one plan, so a change made from one number shows on the others.
 */
export function refreshOwnerPlan(queryClient: QueryClient) {
  return Promise.all(
    [queryKeys.entitlementUsage(""), queryKeys.subscription(""), queryKeys.numberAddon("")].map(
      ([resource]) => queryClient.invalidateQueries({ queryKey: [resource] })
    )
  )
}

/** Live segment list for an account. Disabled until an accountId is known. */
export function useSegments(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.segments(accountId ?? ""),
    queryFn: () => listSegments(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** The newest 100 short links. */
export function useTrackedLinks(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.trackedLinks(accountId ?? ""),
    queryFn: () => listTrackedLinks(accountId as string, 100, 0),
    enabled: Boolean(accountId),
  })
}

/**
 * The customers list, gathered page by page as it is scrolled. Options rather
 * than only a hook because the nav prefetcher has to ask for exactly the same.
 */
export const contactPages = (accountId: string | null | undefined, filters: Omit<ContactListFilters, "limit" | "offset"> = {}) =>
  infiniteQueryOptions({
    queryKey: [...queryKeys.contacts(accountId ?? "", filters), "pages"],
    queryFn: ({ pageParam }) => 
      listContacts(accountId as string, { ...filters, limit: pageParam === 0 ? FIRST_CONTACTS : MORE_CONTACTS, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const seen = pages.reduce((n, page) => n + page.items.length, 0)
      return last.items.length > 0 && seen < last.total ? seen : undefined
    },
  })

/** The first page is quick to show. Later ones are big: an edit reads every page again, and the API allows 120 requests a minute. */
const FIRST_CONTACTS = 40
const MORE_CONTACTS = 200

export function useContactPages(accountId: string | null | undefined, filters: Omit<ContactListFilters, "limit" | "offset">) {
  return useInfiniteQuery({ ...contactPages(accountId, filters), enabled: Boolean(accountId), placeholderData: keepPreviousData })
}

/** Paginated/filtered contacts for an account. */
export function useContacts(accountId: string | null | undefined, filters?: ContactListFilters) {
  return useQuery({
    queryKey: queryKeys.contacts(accountId ?? "", filters),
    queryFn: () => listContacts(accountId as string, filters),
    enabled: Boolean(accountId),
  })
}

/**
 * A single contact. A 404 here means "no such contact on this account", which
 * no amount of retrying fixes, so retry is off — the profile page renders its
 * not-found state immediately instead of spinning through the default backoff.
 */
export function useContact(
  accountId: string | null | undefined,
  contactId: string | null | undefined
) {
  return useQuery({
    queryKey: queryKeys.contact(accountId ?? "", contactId ?? ""),
    queryFn: () => getContact(contactId as string, accountId as string),
    enabled: Boolean(accountId && contactId),
    retry: false,
  })
}

/**
 * Every conversation on the account. The contact profile uses this to find the
 * one thread belonging to a contact — there is no conversation-by-waId endpoint,
 * so the match happens client-side on `contactWaId`.
 *
 * Deliberately not the `useWhatsappConversations` hook the inbox uses: that one
 * opens a chat websocket and tracks the active phone-number context, neither of
 * which a read-only profile view needs.
 */
export function useConversations(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.conversations(accountId ?? ""),
    queryFn: () => getChatConversations(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 30 * 1000,
  })
}

/**
 * The signed-in user's unread badge total. Cheap and server-scoped, so the
 * sidebar doesn't have to load every conversation to render a number — and,
 * unlike summing the list client-side, it stays correct for an agent whose
 * conversation scope hides part of the inbox.
 *
 * Inbound messages arrive by webhook, so a short staleness window keeps every
 * route change from refiring it; the chat socket is what makes it feel live.
 */
export function useUnreadTotal(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.unreadTotal(accountId ?? ""),
    queryFn: () => getUnreadTotal(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 30 * 1000,
  })
}

/** Distinct custom-attribute keys (server-side DISTINCT). */
export function useContactAttributeKeys(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.contactAttributeKeys(accountId ?? ""),
    queryFn: () => getContactAttributeKeys(accountId as string),
    enabled: Boolean(accountId),
  })
}

/**
 * Every tag on the account with its counts, most-used first. Tags change only
 * when someone edits a contact or a rule fires, so a minute of staleness beats
 * refetching it in every builder that opens.
 */
export function useContactTags(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.contactTags(accountId ?? ""),
    queryFn: () => listContactTags(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 60 * 1000,
  })
}

/**
 * WhatsApp numbers linked to an account, registered or not. Meta only changes
 * these on an onboarding action or a quality webhook, so a minute of staleness
 * is fine and keeps route changes from refiring the Graph-backed call.
 */
/**
 * The accounts the signed-in user can reach — owned, or joined as a team
 * member (each carries its `role`). Rides the same short-lived promise cache
 * useAccountId resolves from, so it costs no extra request.
 */
export function useFacebookAccounts(enabled = true) {
  return useQuery({
    queryKey: ["facebook-accounts"] as const,
    queryFn: async () => {
      const res: unknown = await getFacebookAccountsCached()
      return (
        Array.isArray(res) ? res : ((res as { data?: unknown[] } | null)?.data ?? [])
      ) as FacebookAccount[]
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  })
}

export function useWhatsappPhoneNumbers(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.phoneNumbers(accountId ?? ""),
    queryFn: () => listWhatsappPhoneNumbers(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 60 * 1000,
  })
}

/**
 * Only call this for an account known (from useWhatsappPhoneNumbers) to have
 * at least one recovered number — see fix-whatsapp-permissions-dialog-banner.
 * It's a live Meta round trip; a normal account never needs it and should
 * never pay for it.
 */
export function usePartnerAccessStatus(accountId: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.partnerAccessStatus(accountId ?? ""),
    queryFn: () => getPartnerAccessStatus(accountId as string),
    enabled: Boolean(accountId) && enabled,
    staleTime: 60 * 1000,
  })
}

/**
 * Message templates for one WABA. Approval is decided by Meta's review queue
 * (minutes to hours), so this is cached the same as the number list rather than
 * refetched per mount.
 */
export function useWhatsappTemplates(
  accountId: string | null | undefined,
  wabaId: string | null | undefined,
  {
    pollWhile,
    intervalMs = 10000,
  }: {
    /**
     * Given the last result, keep polling? Meta pushes template approvals by
     * webhook in the background, so the templates screen watches for a PENDING
     * row and stops once none are left.
     */
    pollWhile?: (templates: WhatsappTemplate[]) => boolean
    intervalMs?: number
  } = {},
) {
  return useQuery({
    queryKey: queryKeys.templates(accountId ?? "", wabaId ?? ""),
    queryFn: () => listWhatsappTemplates(accountId as string, wabaId as string),
    enabled: Boolean(accountId && wabaId),
    staleTime: 60 * 1000,
    refetchInterval: pollWhile
      ? (query) => (pollWhile(query.state.data ?? []) ? intervalMs : false)
      : false,
  })
}

/**
 * Whether Meta has a payment method for the account's WABA. Refetched when the
 * window regains focus: the customer adds the card in another tab, and the
 * checklist should tick over when they come back without a reload.
 */
export function useMetaPaymentStatus(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.metaPaymentStatus(accountId ?? ""),
    queryFn: () => getMetaPaymentStatus(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
  })
}

/**
 * Meta's health_status for every number on the account (stored reads, a few
 * minutes old at most). Refetched on focus for the same reason as above: the
 * fix happens in Meta's tab.
 */
export function useWabaHealth(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.wabaHealth(accountId ?? ""),
    queryFn: () => getWabaHealth(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
  })
}

/**
 * `GET /billing/wallet` — read only for `metaBilling`, the one field anything
 * still consumes (see `Wallet`'s docstring). Nothing debits this balance any
 * more; no UI shows it.
 */
export function useWallet(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.wallet(accountId ?? ""),
    queryFn: () => getWallet(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Current plan (Starter/Growth/Pro), its allowances, and usage against each this month. */
export function useEntitlementUsage(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.entitlementUsage(accountId ?? ""),
    queryFn: () => getEntitlementUsage(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Current Razorpay subscription (null if the account has never had one). */
export function useSubscription(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.subscription(accountId ?? ""),
    queryFn: () => getSubscription(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Pro's extra-number add-on state (null if the account has never bought one). */
export function useNumberAddon(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.numberAddon(accountId ?? ""),
    queryFn: () => getNumberAddon(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Every tier's limits + pricing — static product data, not account-scoped. */
export function usePlanCatalog() {
  return useQuery({
    queryKey: queryKeys.planCatalog,
    queryFn: getPlanCatalog,
    staleTime: 60 * 60 * 1000,
  })
}

/** "Pay 12, get 15" launch-deal status — not account-scoped, changes rarely but the spots-left count is real. */
export function useLaunchDealStatus() {
  return useQuery({
    queryKey: queryKeys.launchDeal,
    queryFn: getLaunchDealStatus,
    staleTime: 5 * 60 * 1000,
  })
}

/**
 * Meta's charges for the range, per WABA. The server caches Meta's answer for
 * 15 minutes and Meta itself lags by hours, so refetching sooner is pointless.
 * Keyed on the day, not the instant: the dashboard's range ends at "now", and
 * a key that moved every render would refetch forever.
 */
export function useMetaSpend(accountId: string | null | undefined, from: Date, to: Date, enabled = true) {
  const fromDay = from.toISOString().slice(0, 10)
  const toDay = to.toISOString().slice(0, 10)
  return useQuery({
    queryKey: queryKeys.metaSpend(accountId ?? "", fromDay, toDay),
    queryFn: () => getMetaSpend(accountId as string, `${fromDay}T00:00:00.000Z`, `${toDay}T00:00:00.000Z`),
    enabled: Boolean(accountId) && enabled,
    staleTime: 15 * 60 * 1000,
  })
}

/** Same caching rationale as useMetaSpend — Meta's own cache is 15 minutes. */
export function useTemplateSpend(accountId: string | null | undefined, from: Date, to: Date, enabled = true) {
  const fromDay = from.toISOString().slice(0, 10)
  const toDay = to.toISOString().slice(0, 10)
  return useQuery({
    queryKey: queryKeys.templateSpend(accountId ?? "", fromDay, toDay),
    queryFn: () => getTemplateSpend(accountId as string, `${fromDay}T00:00:00.000Z`, `${toDay}T00:00:00.000Z`),
    enabled: Boolean(accountId) && enabled,
    staleTime: 15 * 60 * 1000,
  })
}

/**
 * Number-health alerts for an account — the full list, acknowledged included, so
 * the sidebar badge and the notifications page read the same cache entry and
 * can't disagree. Count unacknowledged client-side rather than refetching with
 * `unacknowledgedOnly`, which would be a second, divergent cache entry.
 */
/**
 * Quality alerts. `enabled` is for callers that know the user can't read them
 * — alerts are owner/admin only, and an agent's request is a guaranteed 403.
 */
export function useAlerts(accountId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: queryKeys.alerts(accountId ?? ""),
    queryFn: () => listAlerts(accountId as string),
    enabled: enabled && Boolean(accountId),
    // Alerts arrive from Meta webhooks, not user action; a minute of staleness
    // is fine and keeps every route change from refiring the request.
    staleTime: 60 * 1000,
  })
}

/** An account's own support tickets, newest first. */
export function useSupportTickets(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.supportTickets(accountId ?? ""),
    queryFn: () => listSupportTickets(accountId as string),
    enabled: Boolean(accountId),
  })
}

/**
 * Platform-admin ticket queue. `enabled` defaults true like the other
 * owner/admin-only reads (`useAlerts`) — a non-admin's request is a
 * guaranteed 403, which the admin page itself renders as its access gate.
 */
export function useAdminSupportTickets(
  filters: { status?: string; category?: string; assignedToUserId?: string } = {},
  enabled = true
) {
  return useQuery({
    queryKey: queryKeys.adminSupportTickets(filters),
    queryFn: () => listAdminSupportTickets(filters as Parameters<typeof listAdminSupportTickets>[0]),
    enabled,
  })
}

/**
 * Whether the signed-in user is a platform admin: `role = 'admin'` on the
 * backend, the same flag AdminGuard checks. Drives admin-only navigation and
 * the mid-build pages (Revenue, Store sync). Replaces an email list in the
 * frontend's env that had to be kept in step with the role by hand.
 *
 * `resolved` is false until the answer is in: a gate should render nothing
 * until then, so neither a customer nor an admin sees the wrong screen flash.
 * Any failure reads as "not an admin": menus hide, the backend still decides.
 */
export function useIsPlatformAdmin(): { isPlatformAdmin: boolean; resolved: boolean } {
  // The session cookie is client-only; read it after mount so SSR matches.
  const [userId, setUserId] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setUserId(getUserDataFromCookie()?.id ?? null)
    setMounted(true)
  }, [])
  const query = useQuery({
    queryKey: queryKeys.me(userId ?? ""),
    queryFn: () => getMe(),
    enabled: mounted && Boolean(userId),
    // The role changes rarely; one request per session is plenty.
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  return {
    isPlatformAdmin: query.data?.isPlatformAdmin === true,
    resolved: mounted && (!userId || query.isSuccess || query.isError),
  }
}

/** Platform-admin directory: every account, owner and number. 403 for non-admins. */
export function useAdminDirectory() {
  return useQuery({
    queryKey: queryKeys.adminDirectory,
    queryFn: () => getAdminDirectory(),
    // A 403 is the page's access gate, not a blip worth retrying.
    retry: false,
  })
}

/**
 * Campaigns for an account.
 *
 * `refetchInterval` expresses the "poll while something is live" rule that the
 * campaigns page used to run as a `setInterval` next to a ref holding the
 * latest `hasActive`. Pass `pollWhileActive` and the polling stops on its own
 * when nothing is scheduled or running.
 */
/**
 * Repeating broadcasts. Polls while any is active, since a run turning into a
 * campaign is how the list changes; stops once none is.
 */
export function useCampaignSeries(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.campaignSeries(accountId ?? ""),
    queryFn: () => listCampaignSeries(accountId as string),
    enabled: Boolean(accountId),
    refetchInterval: (query) =>
      (query.state.data ?? []).some((s) => s.status === "active") ? 30_000 : false,
  })
}

export function useCampaigns(
  accountId: string | null | undefined,
  {
    pollWhile,
    intervalMs = 5000,
  }: {
    /** Given the last result, should it keep polling? Omit for no polling. */
    pollWhile?: (campaigns: Campaign[]) => boolean
    intervalMs?: number
  } = {},
) {
  return useQuery({
    queryKey: queryKeys.campaigns(accountId ?? ""),
    queryFn: () => listCampaigns(accountId as string),
    enabled: Boolean(accountId),
    // The predicate is re-evaluated against the latest result, so polling stops
    // by itself when the last campaign finishes. The page previously did this
    // with a setInterval plus a ref, because the interval's closure would
    // otherwise keep testing the `hasActive` it was created with.
    refetchInterval: pollWhile
      ? (query) => (pollWhile(query.state.data ?? []) ? intervalMs : false)
      : false,
  })
}

/**
 * One campaign. Polls while it is scheduled or running, on the same
 * `pollWhile` shape as the list — the detail page had its own setInterval and
 * its own ref for the same reason, and now has neither.
 */
export function useCampaign(
  accountId: string | null | undefined,
  campaignId: string | null | undefined,
  {
    pollWhile,
    intervalMs = 5000,
  }: { pollWhile?: (campaign: Campaign | undefined) => boolean; intervalMs?: number } = {},
) {
  return useQuery({
    queryKey: queryKeys.campaign(accountId ?? "", campaignId ?? ""),
    queryFn: () => getCampaign(campaignId as string, accountId as string),
    enabled: Boolean(accountId && campaignId),
    refetchInterval: pollWhile
      ? (query) => (pollWhile(query.state.data) ? intervalMs : false)
      : false,
  })
}

/**
 * A campaign's analytics. Separate query from the campaign itself because it
 * fails separately: the page kept a `.catch(() => null)` around this one so a
 * missing analytics block never took the campaign down with it, and two queries
 * express that without the catch.
 */
export function useCampaignAnalytics(
  accountId: string | null | undefined,
  campaignId: string | null | undefined,
  interval: "hour" | "day" | null,
  { refetchIntervalMs }: { refetchIntervalMs?: number | false } = {},
) {
  return useQuery({
    queryKey: queryKeys.campaignAnalytics(accountId ?? "", campaignId ?? "", interval ?? "day"),
    queryFn: () => getCampaignAnalytics(campaignId as string, accountId as string, interval ?? "day"),
    enabled: Boolean(accountId && campaignId && interval),
    refetchInterval: refetchIntervalMs ?? false,
  })
}

/** A page of a campaign's recipients, filtered by delivery status or to those who replied. */
export function useCampaignRecipients(
  accountId: string | null | undefined,
  campaignId: string | null | undefined,
  params: { status?: CampaignRecipientStatus; replied?: boolean; limit: number; offset: number },
  { refetchIntervalMs }: { refetchIntervalMs?: number | false } = {},
) {
  return useQuery({
    queryKey: queryKeys.campaignRecipients(
      accountId ?? "",
      campaignId ?? "",
      params.replied ? "replied" : (params.status ?? "all"),
      params.limit,
      params.offset,
    ),
    queryFn: () =>
      listCampaignRecipients(campaignId as string, accountId as string, {
        ...(params.status ? { status: params.status } : {}),
        ...(params.replied ? { replied: true } : {}),
        limit: params.limit,
        offset: params.offset,
      }),
    enabled: Boolean(accountId && campaignId),
    refetchInterval: refetchIntervalMs ?? false,
  })
}

/** A campaign's failed messages grouped by Meta's code. */
export function useCampaignFailures(
  accountId: string | null | undefined,
  campaignId: string | null | undefined,
  { enabled = true, refetchIntervalMs }: { enabled?: boolean; refetchIntervalMs?: number | false } = {},
) {
  return useQuery({
    queryKey: queryKeys.campaignFailures(accountId ?? "", campaignId ?? ""),
    queryFn: () => getCampaignFailures(campaignId as string, accountId as string),
    enabled: Boolean(accountId && campaignId) && enabled,
    refetchInterval: refetchIntervalMs ?? false,
  })
}

/** One segment, with its rules. */
export function useSegment(
  accountId: string | null | undefined,
  segmentId: string | null | undefined,
) {
  return useQuery({
    queryKey: queryKeys.segment(accountId ?? "", segmentId ?? ""),
    queryFn: () => getSegment(segmentId as string, accountId as string),
    enabled: Boolean(accountId && segmentId),
  })
}

/**
 * A page of a segment's members.
 *
 * On a dynamic segment this is a sample the server picked, not a stored list;
 * on a static one it is the membership. Add and remove write to the static one,
 * so a mutation invalidates every page rather than patching the current one —
 * removing a row shifts every page after it.
 */
export function useSegmentContacts(
  accountId: string | null | undefined,
  segmentId: string | null | undefined,
  params: { limit: number; offset: number },
) {
  return useQuery({
    queryKey: queryKeys.segmentContacts(
      accountId ?? "",
      segmentId ?? "",
      params.limit,
      params.offset,
    ),
    queryFn: () =>
      listSegmentContacts(segmentId as string, accountId as string, params.limit, params.offset),
    enabled: Boolean(accountId && segmentId),
  })
}

/** A page of a sequence's enrolments, filtered by status. */
export function useDripEnrollments(
  accountId: string | null | undefined,
  dripId: string | null | undefined,
  params: { status?: string; limit: number; offset: number },
) {
  return useQuery({
    queryKey: queryKeys.dripEnrollments(
      accountId ?? "",
      dripId ?? "",
      params.status ?? "all",
      params.limit,
      params.offset,
    ),
    queryFn: () =>
      listDripEnrollments(dripId as string, accountId as string, {
        ...(params.status ? { status: params.status as never } : {}),
        limit: params.limit,
        offset: params.offset,
      }),
    enabled: Boolean(accountId && dripId),
  })
}

/** Drip sequences for an account. */
export function useDrips(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.drips(accountId ?? ""),
    queryFn: () => listDrips(accountId as string),
    enabled: Boolean(accountId),
  })
}

const dripQuery = (accountId: string | null | undefined, dripId: string) => ({
  queryKey: queryKeys.drip(accountId ?? "", dripId),
  queryFn: () => getDrip(dripId, accountId as string),
  enabled: Boolean(accountId),
})

/** One follow-up series, with how many people are in it. */
export function useDrip(accountId: string | null | undefined, dripId: string) {
  return useQuery(dripQuery(accountId, dripId))
}

const DRIP_STATUSES: DripEnrollmentStatus[] = ["active", "completed", "stopped", "cancelled"]

/** How many people are in it, finished it, or left it. */
export function useDripPeople(accountId: string | null | undefined, dripId: string) {
  return useQuery({
    queryKey: queryKeys.dripCounts(accountId ?? "", dripId),
    queryFn: async () => {
      const totals = await Promise.all(
        DRIP_STATUSES.map((status) => listDripEnrollments(dripId, accountId as string, { status, limit: 1 })),
      )
      return Object.fromEntries(DRIP_STATUSES.map((status, i) => [status, totals[i].total ?? 0])) as Record<DripEnrollmentStatus, number>
    },
    enabled: Boolean(accountId),
  })
}

/** The API takes 120 requests a minute, and each count is one. */
const MOST_DRIP_COUNTS = 40

/**
 * `useDrip` for each in the list, which comes without the counts. One that fails leaves only its own row without.
 * In a very long list the switched-on ones go first and the rest show no count.
 */
export function useDripCounts(accountId: string | null | undefined, drips: readonly DripSequence[]) {
  const counted = [...drips].sort((a, b) => Number(b.isActive) - Number(a.isActive)).slice(0, MOST_DRIP_COUNTS)
  return useQueries({
    queries: counted.map((d) => ({ ...dripQuery(accountId, d.id), staleTime: 60_000 })),
    combine: (results) =>
      Object.fromEntries(results.flatMap((r, i) => (r.data?.enrollments ? [[counted[i].id, r.data.enrollments] as const] : []))),
  })
}

/** Chatbot flows — ours, not Meta's forms. */
export function useFlows(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.flows(accountId ?? ""),
    queryFn: () => listFlows(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** One chatbot, with its steps. */
export function useFlow(accountId: string | null | undefined, flowId: string) {
  return useQuery({
    queryKey: queryKeys.flow(accountId ?? "", flowId),
    queryFn: () => getFlow(flowId, accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Who talked to a chatbot, a page at a time. */
export function useFlowSessions(
  accountId: string | null | undefined,
  flowId: string,
  params: { status?: FlowSession["status"]; limit: number; offset: number },
) {
  return useQuery({
    queryKey: [...queryKeys.flowSessions(accountId ?? "", flowId), params],
    queryFn: () => listFlowSessions(flowId, accountId as string, params),
    enabled: Boolean(accountId),
  })
}

/** Meta WhatsApp Flows — the native forms, a different product from `useFlows`. */
export function useWhatsappFlows(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.whatsappFlows(accountId ?? ""),
    queryFn: () => listWhatsappFlows(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** One Meta form, with its definition. */
export function useWhatsappFlow(
  accountId: string | null | undefined,
  flowId: string | null | undefined,
) {
  return useQuery({
    queryKey: queryKeys.whatsappFlow(accountId ?? "", flowId ?? ""),
    queryFn: () => getWhatsappFlow(flowId as string, accountId as string),
    enabled: Boolean(accountId && flowId),
  })
}

/** What people filled in, a page at a time. */
export function useWhatsappFlowResponses(
  accountId: string | null | undefined,
  metaFlowId: string,
  params: { limit: number; offset: number },
) {
  return useQuery({
    queryKey: [...queryKeys.whatsappFlowResponses(accountId ?? "", metaFlowId), params],
    queryFn: () => listWhatsappFlowResponses({ accountId: accountId as string, metaFlowId, ...params }),
    enabled: Boolean(accountId),
  })
}

/**
 * Whether an endpoint keypair is configured for this number.
 *
 * `enabled` is the caller's call, because only a `data_api` form needs a
 * keypair: asking for every form would put an alarming "not configured" panel
 * on one that never calls out.
 */
export function useFlowKeyStatus(
  accountId: string | null | undefined,
  phoneNumberId: string | null | undefined,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: queryKeys.flowKeyStatus(accountId ?? "", phoneNumberId ?? ""),
    queryFn: () => getFlowKeyStatus(accountId as string, phoneNumberId as string),
    enabled: enabled && Boolean(accountId && phoneNumberId),
  })
}

/** Automation rules, in the priority order the backend evaluates them. */
export function useAutomationRules(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.automationRules(accountId ?? ""),
    queryFn: () => listAutomationRules(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Tax invoices for settled subscription charges. */
export function useSubscriptionInvoices(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.subscriptionInvoices(accountId ?? ""),
    queryFn: () => listSubscriptionInvoices(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** Invoicing details — legal name, GSTIN, and the tax the subscription charge attracts. */
export function useTaxProfile(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.taxProfile(accountId ?? ""),
    queryFn: () => getTaxProfile(accountId as string),
    enabled: Boolean(accountId),
  })
}

/** API keys for calling this account from the customer's own systems. */
export function useApiKeys(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.apiKeys(accountId ?? ""),
    queryFn: () => listApiKeys(accountId as string),
    enabled: Boolean(accountId),
  })
}

/**
 * Is the recipient's 24-hour service window open? Gates the free-form composer:
 * outside the window Meta only accepts approved templates, and a send would come
 * back 400/131047. The window closes on a wall clock, so this goes stale fast —
 * 30s, and it refetches when the tab regains focus.
 */
export function useSessionWindow(
  accountId: string | null | undefined,
  phoneNumberId: string | null | undefined,
  to: string | null | undefined
) {
  return useQuery({
    queryKey: queryKeys.sessionWindow(accountId ?? "", phoneNumberId ?? "", to ?? ""),
    queryFn: () => getSessionWindow(accountId as string, phoneNumberId as string, to as string),
    enabled: Boolean(accountId && phoneNumberId && to),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: true,
  })
}

/** Outbound webhook endpoints registered on an account. */
export function useWebhookEndpoints(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.webhookEndpoints(accountId ?? ""),
    queryFn: () => listWebhookEndpoints(accountId as string),
    enabled: Boolean(accountId),
  })
}

/**
 * Delivery attempts for one endpoint. Only fetched while the drawer showing
 * them is open — `endpointId` is null the rest of the time.
 *
 * Deliveries move without user action (a queued attempt retries on its own
 * schedule), so this refetches on focus rather than serving a cache that
 * silently ages while someone watches it for a retry to land.
 */
export function useWebhookDeliveries(
  accountId: string | null | undefined,
  endpointId: string | null | undefined,
  limit = 20
) {
  return useQuery({
    queryKey: queryKeys.webhookDeliveries(accountId ?? "", endpointId ?? "", limit),
    queryFn: () => getWebhookDeliveries(endpointId as string, accountId as string, limit),
    enabled: Boolean(accountId && endpointId),
    staleTime: 10 * 1000,
  })
}

/*
 * The revenue ledger. Every key starts ["ledger", accountId], so recording or
 * voiding a sale refreshes all of it with one
 * `invalidateQueries({ queryKey: queryKeys.ledger(accountId) })`.
 */

export function useLedgerSummary(accountId: string | null | undefined, from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.ledgerSummary(accountId ?? "", from, to),
    queryFn: () => getLedgerSummary(accountId as string, from, to),
    enabled: Boolean(accountId),
  })
}

export function useLedgerTimeseries(
  accountId: string | null | undefined,
  from: string,
  to: string,
  tz: string
) {
  return useQuery({
    queryKey: queryKeys.ledgerTimeseries(accountId ?? "", from, to, tz),
    queryFn: () => getLedgerTimeseries(accountId as string, from, to, tz),
    enabled: Boolean(accountId),
  })
}

export function useLedgerSources(accountId: string | null | undefined, from: string, to: string) {
  return useQuery({
    queryKey: queryKeys.ledgerBreakdown(accountId ?? "", "source", from, to),
    queryFn: () => getLedgerBreakdown(accountId as string, "source", from, to),
    enabled: Boolean(accountId),
  })
}

export function useLedgerSenders(
  accountId: string | null | undefined,
  from: string,
  to: string,
  enabled = true
) {
  return useQuery({
    queryKey: queryKeys.ledgerBreakdown(accountId ?? "", "sender", from, to),
    queryFn: () => getLedgerBreakdown(accountId as string, "sender", from, to),
    enabled: Boolean(accountId) && enabled,
  })
}

export function useLedgerCustomers(
  accountId: string | null | undefined,
  from: string,
  to: string,
  enabled = true
) {
  return useQuery({
    queryKey: queryKeys.ledgerBreakdown(accountId ?? "", "customer", from, to),
    queryFn: () => getLedgerBreakdown(accountId as string, "customer", from, to),
    enabled: Boolean(accountId) && enabled,
  })
}

export function useLedgerSettings(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.ledgerSettings(accountId ?? ""),
    queryFn: () => getLedgerSettings(accountId as string),
    enabled: Boolean(accountId),
  })
}

/**
 * Connected stores. Polls every 5s while any store is still pulling in its
 * history, so the order count visibly climbs, and stops once all are done.
 */
/** Whether this account can send payment links, and (for managers) how its Razorpay is set up. */
/**
 * The Google Sheets export's state. Polls while contacts are waiting or a
 * pass is running, so progress moves without a reload.
 */
export function useGoogleSheets(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.googleSheets(accountId ?? ""),
    queryFn: () => getGoogleSheetsStatus(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 15_000,
    refetchInterval: (query) => {
      const c = query.state.data?.connection
      return c && c.status === "connected" && (c.pendingContacts > 0 || c.fullPassRunning) ? 15_000 : false
    },
  })
}

export function useRazorpayConnection(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.razorpay(accountId ?? ""),
    queryFn: () => getRazorpayConnection(accountId as string),
    enabled: Boolean(accountId),
    staleTime: 60_000,
  })
}

/**
 * Payment links sent in one chat. Polls while any is unpaid, so "Paid" shows
 * up without a reload; the server settles from Razorpay's webhook or its own
 * poller.
 */
export function useChatPaymentLinks(
  accountId: string | null | undefined,
  phoneNumberId: string | null | undefined,
  contactWaId: string | null | undefined
) {
  return useQuery({
    queryKey: queryKeys.chatPaymentLinks(accountId ?? "", phoneNumberId ?? "", contactWaId ?? ""),
    queryFn: () => listChatPaymentLinks(accountId as string, phoneNumberId as string, contactWaId as string),
    enabled: Boolean(accountId && phoneNumberId && contactWaId),
    refetchInterval: (query) => (query.state.data?.some((l) => l.status === "created") ? 15_000 : false),
  })
}

/** Every payment link on the account (owners and admins). */
export function usePaymentLinks(accountId: string | null | undefined, status?: PaymentLinkStatus) {
  return useQuery({
    queryKey: queryKeys.paymentLinks(accountId ?? "", status ?? "all"),
    queryFn: () => listPaymentLinks(accountId as string, { status, limit: 100 }),
    enabled: Boolean(accountId),
    refetchInterval: (query) => (query.state.data?.some((l) => l.status === "created") ? 30_000 : false),
  })
}

export function useStores(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.stores(accountId ?? ""),
    queryFn: () => listStores(accountId as string),
    enabled: Boolean(accountId),
    refetchInterval: (query) =>
      query.state.data?.stores.some(
        (s) => s.status === "syncing" || s.backfillStatus === "pending" || s.backfillStatus === "running"
      )
        ? 5000
        : false,
  })
}

/**
 * Click-to-WhatsApp ads that started chats in the last `days`. Also feeds the
 * ad pickers in the automation and segment builders.
 */
export function useAds(accountId: string | null | undefined, days = 30, enabled = true) {
  return useQuery({
    queryKey: queryKeys.ads(accountId ?? "", days),
    queryFn: () => listAds(accountId as string, days),
    enabled: Boolean(accountId) && enabled,
  })
}

/** The people one ad brought in, newest first. */
export function useAdClicks(
  accountId: string | null | undefined,
  adKey: string | null | undefined,
  days = 30
) {
  return useQuery({
    queryKey: queryKeys.adClicks(accountId ?? "", adKey ?? "", days),
    queryFn: () => listAdClicks(accountId as string, adKey as string, days),
    enabled: Boolean(accountId && adKey),
  })
}

/**
 * AI auto-reply settings for one number. Owners and admins only: an agent
 * gets a 403, which no retry fixes, so the card hides itself on it.
 */
export function useAiAutoReply(accountId: string | null | undefined, phoneNumberId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.aiAutoReply(accountId ?? "", phoneNumberId ?? ""),
    queryFn: () => getAiAutoReply(phoneNumberId as string, accountId as string),
    enabled: Boolean(accountId && phoneNumberId),
    retry: false,
  })
}

/**
 * AI tagging settings for one number. Owners and admins only: an agent gets
 * a 403, and an older backend a 404; the card hides itself on either.
 */
export function useAiTags(accountId: string | null | undefined, phoneNumberId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.aiTags(accountId ?? "", phoneNumberId ?? ""),
    queryFn: () => getAiTags(phoneNumberId as string, accountId as string),
    enabled: Boolean(accountId && phoneNumberId),
    retry: false,
  })
}

/**
 * Whether the owner gets the Monday email on what the AI did. Owners and
 * admins only: an agent gets a 403, and an older backend a 404; the card hides
 * itself on either.
 */
export function useAiWeeklySummary(accountId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.aiWeeklySummary(accountId ?? ""),
    queryFn: () => getAiWeeklySummary(accountId as string),
    enabled: Boolean(accountId),
    retry: false,
  })
}

/**
 * Tags the AI added in a chat, newest first. The AI tags a minute after the
 * customer goes quiet, so this looks again every minute while the chat is open.
 */
export function useConversationAiTags(accountId: string | null | undefined, conversationId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.conversationAiTags(accountId ?? "", conversationId ?? ""),
    queryFn: () => getConversationAiTags(conversationId as string, accountId as string),
    enabled: Boolean(accountId && conversationId),
    // Not after an error: an older backend has no such route, and would be
    // asked again every minute for as long as the chat is open.
    refetchInterval: (q) => (q.state.status === "error" ? false : 60_000),
    retry: false,
  })
}

/** Messages on this number containing the text. Idle under two letters, like the server. */
/** The signed-in user's stars, in one chat or in all of a number's. */
export function useStarredMessages(accountId: string | undefined, phoneNumberId: string | undefined, conversationId?: string, enabled = true) {
  return useQuery({
    queryKey: [...queryKeys.starred(accountId ?? ""), phoneNumberId ?? "", conversationId ?? ""],
    queryFn: () => listStarredMessages(accountId as string, phoneNumberId as string, conversationId),
    enabled: enabled && Boolean(accountId && phoneNumberId),
  })
}

/** What was shared in one chat, a page at a time. */
export function useSharedInChat(conversationId: string, accountId: string, kind: SharedKind) {
  return useInfiniteQuery({
    queryKey: ["shared-in-chat", conversationId, accountId, kind],
    queryFn: ({ pageParam }) => listShared(conversationId, accountId, kind, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.length === SHARED_PAGE ? page[page.length - 1].id : undefined),
    // What was sent or deleted a moment ago must be right when this opens.
    staleTime: 0,
  })
}

export function useMessageSearch(accountId: string | undefined, phoneNumberId: string | undefined, text: string, conversationId?: string) {
  return useQuery({
    queryKey: [...queryKeys.messageSearch(accountId ?? "", phoneNumberId ?? "", text), conversationId ?? ""],
    queryFn: () => searchChatMessages(accountId as string, text, phoneNumberId as string, conversationId),
    enabled: Boolean(accountId && phoneNumberId) && text.length >= 2,
    staleTime: 30 * 1000,
  })
}
