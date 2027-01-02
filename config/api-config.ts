/**
 * API Configuration
 *
 * This file contains all API endpoints used in the application.
 * Replace these dummy URLs with your actual API endpoints when ready.
 */

import { env } from "@/lib/env"

// Base API URL — validated at boot (lib/env.ts). Required in production; falls
// back to localhost only in development.
export const API_BASE_URL = env.NEXT_PUBLIC_API_BASE_URL

// Auth endpoints
export const AUTH_ENDPOINTS = {
  LOGIN: `${API_BASE_URL}/auth/login`,
  SIGNUP: `${API_BASE_URL}/auth/signup`,
  LOGOUT: `${API_BASE_URL}/auth/logout`,
  ME: `${API_BASE_URL}/auth/me`,
  REFRESH_TOKEN: `${API_BASE_URL}/auth/refresh-token`,
  FACEBOOK_LOGIN_URL: `${API_BASE_URL}/auth/facebook/login-url`,
  FACEBOOK_CALLBACK: `${API_BASE_URL}/auth/facebook/callback`,
  FORGOT_PASSWORD: `${API_BASE_URL}/auth/forgot-password`,
  RESET_PASSWORD: `${API_BASE_URL}/auth/reset-password`,
  VERIFY_EMAIL: `${API_BASE_URL}/auth/verify-email`,
  RESEND_VERIFICATION: `${API_BASE_URL}/auth/resend-verification`,
  // Meta Embedded Signup — backend exchanges the popup `code` for a WABA+phone.
  EMBEDDED_SIGNUP: `${API_BASE_URL}/auth/facebook/embedded-signup`,
}

// WhatsApp calls answered from the dashboard (backend src/calls/).
export const CALL_ENDPOINTS = {
  RINGING: (accountId: string) => `${API_BASE_URL}/calls/ringing?accountId=${accountId}`,
  LIST: (accountId: string, filters: Record<string, string | number | undefined> = {}) => {
    const params = new URLSearchParams({ accountId })
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== "") params.set(key, String(value))
    }
    return `${API_BASE_URL}/calls?${params.toString()}`
  },
  GET: (accountId: string, callId: string) => `${API_BASE_URL}/calls/${callId}?accountId=${accountId}`,
  START: `${API_BASE_URL}/calls`,
  PERMISSION: (accountId: string, phoneNumberId: string, customerWaId: string) =>
    `${API_BASE_URL}/calls/permission?accountId=${accountId}&phoneNumberId=${phoneNumberId}&customerWaId=${customerWaId}`,
  PERMISSION_REQUEST: `${API_BASE_URL}/calls/permission-request`,
  ANSWER: (callId: string) => `${API_BASE_URL}/calls/${callId}/answer`,
  REJECT: (callId: string) => `${API_BASE_URL}/calls/${callId}/reject`,
  HANGUP: (callId: string) => `${API_BASE_URL}/calls/${callId}/hangup`,
}

// Billing: flat Starter/Growth/Pro subscription (see §15, PROJECT.md).
// accountId is the Facebook account's `id` (UUID — the backend 400s a
// malformed one rather than 500ing).
export const BILLING_ENDPOINTS = {
  /** Read-only, for `metaBilling` alone — nothing debits this any more and no
   *  UI shows a balance. See `Wallet`'s docstring in services/api.ts. */
  WALLET: (accountId: string) => `${API_BASE_URL}/billing/wallet?accountId=${accountId}`,
  /**
   * What Meta itself charged, per WABA, from Meta's pricing_analytics. Paid to
   * Meta directly — not a wallet figure. ISO-8601 `from`/`to`.
   */
  META_SPEND: (accountId: string, from?: string, to?: string) => {
    const query = new URLSearchParams({ accountId })
    if (from) query.set("from", from)
    if (to) query.set("to", to)
    return `${API_BASE_URL}/billing/meta-spend?${query.toString()}`
  },
  /**
   * Cost per template, from Meta's template_analytics. Comes back
   * `not_enabled` per WABA until the account owner confirms template
   * analytics in WhatsApp Manager themselves — we never flip that for them.
   */
  TEMPLATE_SPEND: (accountId: string, from?: string, to?: string) => {
    const query = new URLSearchParams({ accountId })
    if (from) query.set("from", from)
    if (to) query.set("to", to)
    return `${API_BASE_URL}/billing/template-spend?${query.toString()}`
  },
  /**
   * What a broadcast would cost, before the campaign exists. A pure read — no
   * wallet entry, no reservation, no funds held. Audience params mirror campaign
   * creation: `audienceTag` and `segmentId` are mutually exclusive, and sending
   * neither prices every opted-in contact.
   */
  ESTIMATE: (params: {
    accountId: string
    templateName: string
    templateLanguage?: string
    audienceTag?: string
    segmentId?: string
    /** Ad-hoc tag rules, sent JSON-encoded — this is a GET. */
    audienceRules?: unknown
    followUpCampaignId?: string
    followUpFilter?: string
    phoneNumberId?: string
    /** Drips: count only opted-in contacts. */
    optedInOnly?: boolean
    /** Leave out people who already got this template. */
    skipAlreadyReceived?: boolean
  }) => {
    const query = new URLSearchParams({
      accountId: params.accountId,
      templateName: params.templateName,
    })
    if (params.templateLanguage) query.set("templateLanguage", params.templateLanguage)
    if (params.audienceTag) query.set("audienceTag", params.audienceTag)
    if (params.segmentId) query.set("segmentId", params.segmentId)
    if (params.audienceRules) query.set("audienceRules", JSON.stringify(params.audienceRules))
    if (params.followUpCampaignId) query.set("followUpCampaignId", params.followUpCampaignId)
    if (params.followUpFilter) query.set("followUpFilter", params.followUpFilter)
    if (params.phoneNumberId) query.set("phoneNumberId", params.phoneNumberId)
    if (params.optedInOnly) query.set("optedInOnly", "true")
    if (params.skipAlreadyReceived) query.set("skipAlreadyReceived", "true")
    return `${API_BASE_URL}/billing/estimate?${query.toString()}`
  },
  /** The customer's invoicing details, and the tax the subscription charge attracts. */
  TAX_PROFILE: (accountId: string) => `${API_BASE_URL}/billing/tax-profile?accountId=${accountId}`,
  SET_TAX_PROFILE: `${API_BASE_URL}/billing/tax-profile`,
  /** Read-only. The backend refuses `PATCH /billing/markup*` outright since
   *  flat pricing shipped 2026-10-10 — no write endpoint to call any more. */
  MARKUP: (accountId: string) => `${API_BASE_URL}/billing/markup?accountId=${accountId}`,
  /** Every tier's limits + pricing, for the plan comparison page. Not account-scoped. */
  PLANS: `${API_BASE_URL}/billing/plans`,
  /** "Pay 12, get 15" launch-deal status — describes the offer itself, not any one account. */
  LAUNCH_DEAL: `${API_BASE_URL}/billing/launch-deal`,
  /** Starter/Growth/Pro recurring subscription — null body/404-free GET means "never subscribed". */
  SUBSCRIPTION: (accountId: string) => `${API_BASE_URL}/billing/subscription?accountId=${accountId}`,
  CREATE_SUBSCRIPTION: `${API_BASE_URL}/billing/subscription`,
  CHANGE_SUBSCRIPTION: `${API_BASE_URL}/billing/subscription`,
  CANCEL_SUBSCRIPTION: `${API_BASE_URL}/billing/subscription/cancel`,
  REFUND_SUBSCRIPTION: `${API_BASE_URL}/billing/subscription/refund`,
  /** One per settled subscription charge — the recurring equivalent of INVOICES/INVOICE. */
  SUBSCRIPTION_INVOICES: (accountId: string, limit?: number) => {
    const query = new URLSearchParams({ accountId })
    if (limit != null) query.set("limit", String(limit))
    return `${API_BASE_URL}/billing/subscription/invoices?${query.toString()}`
  },
  SUBSCRIPTION_INVOICE: (invoiceId: string, accountId: string) =>
    `${API_BASE_URL}/billing/subscription/invoices/${invoiceId}?accountId=${accountId}`,
  /** Pro-only extra-WhatsApp-number add-on — null body means "never bought one". */
  NUMBER_ADDON: (accountId: string) => `${API_BASE_URL}/billing/number-addon?accountId=${accountId}`,
  PURCHASE_NUMBER_ADDON: `${API_BASE_URL}/billing/number-addon`,
  CANCEL_NUMBER_ADDON: `${API_BASE_URL}/billing/number-addon/cancel`,
}

// Plan allowances (Starter/Growth/Pro) and this account's usage against them.
export const ENTITLEMENTS_ENDPOINTS = {
  USAGE: (accountId: string) => `${API_BASE_URL}/entitlements/usage?accountId=${accountId}`,
  /** Admin-only escape hatch (support/ops corrections) — customers subscribe through BILLING_ENDPOINTS.CREATE_SUBSCRIPTION instead. */
  SET_PLAN: `${API_BASE_URL}/entitlements/plan`,
}

// Facebook endpoints
export const FACEBOOK_ENDPOINTS = {
  // The backend derives the user from the session cookie on every route below.
  // A client-supplied userId is both redundant and the IDOR that was closed —
  // the DTOs now reject unknown properties with a 400, so it must not be sent.
  GET_ACCOUNTS: () => `${API_BASE_URL}/auth/facebook-accounts`,
  GET_BUSINESS_MANAGERS: (accountId: string) =>
    `${API_BASE_URL}/business/facebook?accountId=${accountId}`,
  SET_BUSINESS_DETAILS: `${API_BASE_URL}/business/facebook-business-details`,
  GET_WHATSAPP_BUSINESS_ACCOUNT: (accountId: string) => `${API_BASE_URL}/business/whatsapp-business-accounts?accountId=${accountId}`,
  SYNC_BUSINESS: (accountId?: string) =>
    `${API_BASE_URL}/business/sync${accountId ? `?accountId=${accountId}` : ""}`,
  // Self-service recovery for a number whose Embedded Signup popup finished
  // at Meta but never made it back to us (see connect-whatsapp-button.tsx's
  // stuck-popup fallback).
  RECOVER_NUMBER_START: `${API_BASE_URL}/business/number-recovery/start`,
  RECOVER_NUMBER_CONFIRM: `${API_BASE_URL}/business/number-recovery/confirm`,
  // Read-only check of whether the customer has granted Converszio's partner
  // access full ("MANAGE") tasks on their WABA yet — see
  // fix-whatsapp-permissions-dialog.tsx.
  PARTNER_ACCESS_STATUS: (accountId: string) =>
    `${API_BASE_URL}/business/partner-access-status?accountId=${accountId}`,
  // Platform-admin only (app/admin/number-recovery) — the "contact support"
  // dead end in RECOVER_NUMBER_CONFIRM, for an orphaned WABA that's VERIFIED
  // at Meta but the customer's own Facebook business doesn't list it.
  ADMIN_ORPHANED_ACCOUNTS: `${API_BASE_URL}/business/orphaned-whatsapp-accounts`,
  ADMIN_DIRECTORY: `${API_BASE_URL}/business/admin/directory`,
  /** GET — what one account's saved Facebook token can do (never the token itself). */
  ADMIN_TOKEN_SCOPES: (accountId: string) =>
    `${API_BASE_URL}/business/admin/token-scopes?${new URLSearchParams({ accountId }).toString()}`,
  ADMIN_ACCOUNT_SEARCH: (q: string) =>
    `${API_BASE_URL}/business/admin/accounts?${new URLSearchParams({ q }).toString()}`,
  ADMIN_ORPHANED_WABA_NUMBERS: (wabaId: string) =>
    `${API_BASE_URL}/business/admin/orphaned-whatsapp-accounts/${wabaId}/numbers`,
  ADMIN_NUMBER_RECOVERY_CONFIRM: `${API_BASE_URL}/business/admin/number-recovery/confirm`,
  ADMIN_NUMBER_RECOVERY_EVIDENCE: (accountId: string, wabaId: string, phoneNumberId: string) =>
    `${API_BASE_URL}/business/admin/number-recovery/evidence?${new URLSearchParams({
      accountId,
      wabaId,
      phoneNumberId,
    })}`,
}

// WhatsApp Cloud API endpoints
export const WHATSAPP_ENDPOINTS = {
  REGISTER: `${API_BASE_URL}/whatsapp/register`,
  SUBSCRIBE: `${API_BASE_URL}/whatsapp/subscribe`,
  LINK_PHONE_NUMBER: `${API_BASE_URL}/whatsapp/link`,
  SEND: `${API_BASE_URL}/whatsapp/send`,
  // Is the 24-hour customer-service window open for this recipient? Gate the
  // free-form composer on this instead of letting the send 400 with 131047.
  SESSION_WINDOW: (accountId: string, phoneNumberId: string, to: string) =>
    `${API_BASE_URL}/whatsapp/session-window?${new URLSearchParams({
      accountId,
      phoneNumberId,
      to,
    }).toString()}`,
  SEND_TEMPLATE: `${API_BASE_URL}/whatsapp/send-template`,
  TEMPLATES: `${API_BASE_URL}/whatsapp/templates`,
  GENERATE_TEMPLATE: `${API_BASE_URL}/whatsapp/templates/generate`,
  LIST_TEMPLATES: (accountId: string, wabaId: string) =>
    `${API_BASE_URL}/whatsapp/templates?accountId=${accountId}&wabaId=${wabaId}`,
  UPDATE_TEMPLATE: (templateId: string) => `${API_BASE_URL}/whatsapp/templates/${templateId}`,
  /** What to change in a rejected template so Meta approves it; nothing is submitted. */
  FIX_TEMPLATE: (templateId: string) => `${API_BASE_URL}/whatsapp/templates/${templateId}/fix`,
  DELETE_TEMPLATE: (name: string, accountId: string, wabaId: string) =>
    `${API_BASE_URL}/whatsapp/templates/${name}?accountId=${accountId}&wabaId=${wabaId}`,
  /**
   * multipart/form-data upload → a Cloud API media id, valid for 30 days.
   * The only way to get an id for `send-media` or a template header without
   * hosting the file publicly first.
   */
  UPLOAD_MEDIA: `${API_BASE_URL}/whatsapp/media`,
  SEND_MEDIA: `${API_BASE_URL}/whatsapp/send-media`,
  SEND_LOCATION: `${API_BASE_URL}/whatsapp/send-location`,
  SEND_CONTACT: `${API_BASE_URL}/whatsapp/send-contact`,
  SEND_INTERACTIVE: `${API_BASE_URL}/whatsapp/send-interactive`,
  MEDIA_METADATA: (mediaId: string, accountId: string) =>
    `${API_BASE_URL}/whatsapp/media/${mediaId}?accountId=${accountId}`,
  MEDIA_DOWNLOAD: (mediaId: string, accountId: string) =>
    `${API_BASE_URL}/whatsapp/media/${mediaId}/download?accountId=${accountId}`,
  ADD_PHONE_NUMBER: `${API_BASE_URL}/whatsapp/phone-numbers`,
  LIST_PHONE_NUMBERS: (accountId: string) => `${API_BASE_URL}/whatsapp/phone-numbers?accountId=${accountId}`,
  COEXISTENCE_SYNC: `${API_BASE_URL}/whatsapp/phone-numbers/coexistence-sync`,
  DISCONNECT_PHONE_NUMBER: `${API_BASE_URL}/whatsapp/phone-numbers/disconnect`,
  PAYMENT_METHOD: (accountId: string) => `${API_BASE_URL}/whatsapp/payment-method?accountId=${accountId}`,
  CONFIRM_PAYMENT_METHOD: `${API_BASE_URL}/whatsapp/payment-method/confirm`,
  CHECK_PAYMENT_METHOD: `${API_BASE_URL}/whatsapp/payment-method/check`,
  /** Meta's health_status per number; `refresh` asks Meta now. */
  HEALTH: (accountId: string, refresh = false) =>
    `${API_BASE_URL}/whatsapp/health?${new URLSearchParams({ accountId, ...(refresh ? { refresh: "true" } : {}) }).toString()}`,
  REQUEST_CODE: `${API_BASE_URL}/whatsapp/request-code`,
  VERIFY_CODE: `${API_BASE_URL}/whatsapp/verify-code`,
  EVENTS: (accountId: string, wabaId?: string, phoneNumberId?: string) => {
    const params = new URLSearchParams({ accountId })
    if (wabaId) params.set("wabaId", wabaId)
    if (phoneNumberId) params.set("phoneNumberId", phoneNumberId)
    return `${API_BASE_URL}/whatsapp/events?${params.toString()}`
  },
  CONVERSATIONAL_AUTOMATION: (accountId: string, phoneNumberId: string) =>
    `${API_BASE_URL}/whatsapp/conversational-automation?accountId=${accountId}&phoneNumberId=${phoneNumberId}`,
}

// Realtime chat socket — a second server on its own port, raw ws:// (no
// Socket.IO). One connection is scoped to one accountId.
const CHAT_WS_PORT = env.NEXT_PUBLIC_CHAT_WS_PORT
const CHAT_WS_URL_OVERRIDE = env.NEXT_PUBLIC_CHAT_WS_URL

/**
 * Normalises the override to a bare origin, because `/ws` is appended below.
 *
 * Two corrections rather than a rejection, since both mistakes are near-certain
 * and neither is visible when it happens — a wrong socket URL shows up as an
 * inbox that silently stops updating, with a working REST API next to it:
 *
 * - a trailing `/ws`, because the deploy notes quote the full socket URL and
 *   pasting it whole would otherwise produce `/ws/ws`;
 * - an `http(s)://` scheme, because it is copied from the API URL next to it and
 *   `new WebSocket("https://…")` throws.
 */
function normaliseWsOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "").replace(/\/ws$/, "")
  return trimmed.replace(/^http(s?):\/\//, "ws$1://")
}

function chatWsBase(): string {
  // An explicit origin always wins — the escape hatch for a realtime server that
  // genuinely lives somewhere else.
  if (CHAT_WS_URL_OVERRIDE) return normaliseWsOrigin(CHAT_WS_URL_OVERRIDE)

  try {
    const apiUrl = new URL(API_BASE_URL)

    // An https API means the backend is behind TLS, and TLS means something is
    // terminating in front of it — a proxy, a tunnel, a load balancer, a PaaS.
    // Every one of those publishes ONE origin and routes the realtime server by
    // path, because they route a single port per service. So the socket is on
    // that same origin, and appending :3002 to it reaches nothing: the port is
    // not published, and the connection does not get refused, it hangs until the
    // browser gives up with ERR_CONNECTION_TIMED_OUT.
    //
    // `.host`, not `.hostname`, so a non-default port in the API URL is kept.
    if (apiUrl.protocol === "https:") return `wss://${apiUrl.host}`

    // Plain http is the local shape, where the two servers really are two ports
    // on one machine and nothing sits in front of them.
    return `ws://${apiUrl.hostname}:${CHAT_WS_PORT}`
  } catch {
    return `ws://localhost:${CHAT_WS_PORT}`
  }
}

// No token in the URL — the httpOnly access_token cookie authenticates the
// handshake (Phase 4). accountId stays as a query param; it is not a secret.
export const CHAT_WS_URL = (accountId: string) =>
  `${chatWsBase()}/ws?accountId=${encodeURIComponent(accountId)}`

// Chat inbox endpoints
export const CHAT_ENDPOINTS = {
  LIST_CONVERSATIONS: (
    accountId: string,
    filters?: { assigneeId?: string; unassigned?: boolean; label?: string; needsPerson?: boolean }
  ) => {
    const params = new URLSearchParams({ accountId })
    // unassigned wins over assigneeId server-side, so don't send both
    if (filters?.unassigned) params.set("unassigned", "true")
    else if (filters?.assigneeId) params.set("assigneeId", filters.assigneeId)
    if (filters?.label) params.set("label", filters.label)
    if (filters?.needsPerson) params.set("needsPerson", "true")
    return `${API_BASE_URL}/chat/conversations?${params.toString()}`
  },
  LIST_MESSAGES: (conversationId: string, accountId: string, before?: string, limit?: number) => {
    const params = new URLSearchParams({ accountId })
    if (before) params.set("before", before)
    if (limit != null) params.set("limit", String(limit))
    return `${API_BASE_URL}/chat/conversations/${conversationId}/messages?${params.toString()}`
  },
  SEARCH_MESSAGES: (accountId: string, text: string, phoneNumberId: string, conversationId?: string) =>
    `${API_BASE_URL}/chat/conversations/search?${new URLSearchParams({ accountId, q: text, phoneNumberId, ...(conversationId && { conversationId }) })}`,
  /** A page of the photos and videos, documents or links in one chat. */
  SHARED: (conversationId: string, accountId: string, kind: string, before?: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/shared?${new URLSearchParams({ accountId, kind, ...(before && { before }) })}`,
  BLOCK: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/block`,
  /** The signed-in user's own pin, archive, mute and unread mark. */
  SETTINGS: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/settings`,
  /**
   * Inbox badge total for the signed-in user. Built on the same list the inbox
   * renders, so an agent with a restricted conversation scope can't carry a
   * badge counting threads they aren't allowed to open.
   */
  UNREAD_TOTAL: (accountId: string) =>
    `${API_BASE_URL}/chat/conversations/unread?accountId=${accountId}`,
  MARK_READ: (conversationId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/read?accountId=${accountId}`,
  REACT: (conversationId: string, messageId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/messages/${messageId}/reaction`,
  FORWARD: (conversationId: string, messageId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/messages/${messageId}/forward`,
  STAR: (conversationId: string, messageId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/messages/${messageId}/star`,
  MESSAGE_INFO: (conversationId: string, messageId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/messages/${messageId}/info?accountId=${accountId}`,
  /** What the customer said in a voice message, written out by AI. */
  TRANSCRIPT: (conversationId: string, messageId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/messages/${messageId}/transcript`,
  /** Title and picture of the first link in a message. */
  LINK_PREVIEW: (conversationId: string, messageId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/messages/${messageId}/link-preview?accountId=${accountId}`,
  /** The long address behind a short Google Maps link. */
  MAP_LINK: (url: string) => `${API_BASE_URL}/chat/map-link?${new URLSearchParams({ url })}`,
  /** Stickers seen in this number's chats, or places sent from them, newest first. */
  REUSABLE: (accountId: string, phoneNumberId: string, type: "sticker" | "location") =>
    `${API_BASE_URL}/chat/reusable?${new URLSearchParams({ accountId, phoneNumberId, type })}`,
  /** Messages the signed-in user starred. */
  STARRED: (accountId: string, phoneNumberId: string, conversationId?: string) =>
    `${API_BASE_URL}/chat/starred?${new URLSearchParams({ accountId, phoneNumberId, ...(conversationId && { conversationId }) })}`,
  /** Shows the customer "typing…". */
  TYPING: (conversationId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/typing?accountId=${accountId}`,
  ASSIGN: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/assign`,
  UNASSIGN: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/unassign`,
  RESUME_AI: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/resume-ai`,
  /** Tags the AI added to the contact in this chat. */
  AI_TAGS: (conversationId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/ai-tags?accountId=${accountId}`,
  ADD_LABEL: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/labels`,
  REMOVE_LABEL: (conversationId: string, label: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/labels/${encodeURIComponent(label)}?accountId=${accountId}`,
  LIST_NOTES: (conversationId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/notes?accountId=${accountId}`,
  ADD_NOTE: (conversationId: string) => `${API_BASE_URL}/chat/conversations/${conversationId}/notes`,
  DELETE_NOTE: (conversationId: string, noteId: string, accountId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/notes/${noteId}?accountId=${accountId}`,
  /** AI-drafted replies for the agent to pick from. Nothing is sent. */
  REPLY_SUGGESTIONS: (conversationId: string) =>
    `${API_BASE_URL}/chat/conversations/${conversationId}/reply-suggestions`,
}

// Team management endpoints
export const TEAM_ENDPOINTS = {
  LIST_MEMBERS: (accountId: string) => `${API_BASE_URL}/team/members?accountId=${accountId}`,
  ADD_MEMBER: `${API_BASE_URL}/team/members`,
  UPDATE_MEMBER: (memberId: string) => `${API_BASE_URL}/team/members/${memberId}`,
  DELETE_MEMBER: (memberId: string, accountId: string) =>
    `${API_BASE_URL}/team/members/${memberId}?accountId=${accountId}`,
  /** Invite by email, whether or not that address has an account here yet. */
  CREATE_INVITE: `${API_BASE_URL}/team/invites`,
  LIST_INVITES: (accountId: string) => `${API_BASE_URL}/team/invites?accountId=${accountId}`,
  REVOKE_INVITE: (inviteId: string, accountId: string) =>
    `${API_BASE_URL}/team/invites/${inviteId}?accountId=${accountId}`,
  /** Redeemed by the signed-in user — the token identifies the invite, not a person. */
  ACCEPT_INVITE: `${API_BASE_URL}/team/invites/accept`,
  /** Unauthenticated: what the /invite page shows. POST so the code stays out of URLs and logs. */
  PREVIEW_INVITE: `${API_BASE_URL}/team/invites/preview`,
  /** Live invites addressed to the signed-in user's verified email. */
  MY_INVITES: `${API_BASE_URL}/team/invites/mine`,
  ACCEPT_MY_INVITE: (inviteId: string) => `${API_BASE_URL}/team/invites/${inviteId}/accept`,
}

// Contacts (CRM) endpoints
export const CONTACTS_ENDPOINTS = {
  LIST: (params: {
    accountId: string
    tag?: string
    search?: string
    optedIn?: boolean
    limit?: number
    offset?: number
  }) => {
    const query = new URLSearchParams({ accountId: params.accountId })
    if (params.tag) query.set("tag", params.tag)
    if (params.search) query.set("search", params.search)
    if (params.optedIn != null) query.set("optedIn", String(params.optedIn))
    if (params.limit != null) query.set("limit", String(params.limit))
    if (params.offset != null) query.set("offset", String(params.offset))
    return `${API_BASE_URL}/contacts?${query.toString()}`
  },
  CREATE: `${API_BASE_URL}/contacts`,
  ATTRIBUTE_KEYS: (accountId: string) =>
    `${API_BASE_URL}/contacts/attribute-keys?accountId=${accountId}`,
  /**
   * Every distinct tag on the account with its contact counts — a real
   * server-side aggregate, not the tags that happen to be on a page of
   * contacts. Sorted by usage, most-used first.
   */
  TAGS: (accountId: string) => `${API_BASE_URL}/contacts/tags?accountId=${accountId}`,
  /** Add/remove tags on everyone matching the list filters. */
  BULK_TAGS: `${API_BASE_URL}/contacts/tags/bulk`,
  /** Rename a tag on every contact; onto an existing tag, the two merge. */
  RENAME_TAG: `${API_BASE_URL}/contacts/tags/rename`,
  /** Remove a tag from every contact. In the query: a tag may contain a slash. */
  DELETE_TAG: (accountId: string, tag: string) =>
    `${API_BASE_URL}/contacts/tags?${new URLSearchParams({ accountId, tag }).toString()}`,
  GET: (contactId: string, accountId: string) =>
    `${API_BASE_URL}/contacts/${contactId}?accountId=${accountId}`,
  UPDATE: (contactId: string) => `${API_BASE_URL}/contacts/${contactId}`,
  DELETE: (contactId: string, accountId: string) =>
    `${API_BASE_URL}/contacts/${contactId}?accountId=${accountId}`,
  /**
   * Campaign sends and drip enrolments for one contact, newest first — the
   * reverse index nothing else provides. `total` counts across both kinds.
   */
  ACTIVITY: (contactId: string, accountId: string, limit?: number, offset?: number) => {
    const query = new URLSearchParams({ accountId })
    if (limit != null) query.set("limit", String(limit))
    if (offset != null) query.set("offset", String(offset))
    return `${API_BASE_URL}/contacts/${contactId}/activity?${query.toString()}`
  },
  OPT_IN: (contactId: string) => `${API_BASE_URL}/contacts/${contactId}/opt-in`,
  OPT_OUT: (contactId: string) => `${API_BASE_URL}/contacts/${contactId}/opt-out`,
  REACHABLE: (contactId: string) => `${API_BASE_URL}/contacts/${contactId}/reachable`,
  IMPORT: `${API_BASE_URL}/contacts/import`,
}

// Chatbot flows endpoints
// Drip sequences endpoints
export const DRIPS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/drips`,
  LIST: (accountId: string) => `${API_BASE_URL}/drips?accountId=${accountId}`,
  GET: (dripId: string, accountId: string) => `${API_BASE_URL}/drips/${dripId}?accountId=${accountId}`,
  UPDATE: (dripId: string) => `${API_BASE_URL}/drips/${dripId}`,
  DELETE: (dripId: string, accountId: string) => `${API_BASE_URL}/drips/${dripId}?accountId=${accountId}`,
  ENROLL: (dripId: string) => `${API_BASE_URL}/drips/${dripId}/enroll`,
  ENROLLMENTS: (params: {
    dripId: string
    accountId: string
    status?: string
    limit?: number
    offset?: number
  }) => {
    const query = new URLSearchParams({ accountId: params.accountId })
    if (params.status) query.set("status", params.status)
    if (params.limit != null) query.set("limit", String(params.limit))
    if (params.offset != null) query.set("offset", String(params.offset))
    return `${API_BASE_URL}/drips/${params.dripId}/enrollments?${query.toString()}`
  },
  CANCEL_ENROLLMENT: (dripId: string, enrollmentId: string) =>
    `${API_BASE_URL}/drips/${dripId}/enrollments/${enrollmentId}/cancel`,
}

export const FLOWS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/flows`,
  /** A chatbot from a plain-words description; nothing is saved. */
  AI_DRAFT: `${API_BASE_URL}/ai-flows/draft`,
  LIST: (accountId: string) => `${API_BASE_URL}/flows?accountId=${accountId}`,
  GET: (flowId: string, accountId: string) => `${API_BASE_URL}/flows/${flowId}?accountId=${accountId}`,
  UPDATE: (flowId: string) => `${API_BASE_URL}/flows/${flowId}`,
  DELETE: (flowId: string, accountId: string) =>
    `${API_BASE_URL}/flows/${flowId}?accountId=${accountId}`,
  SESSIONS: (params: {
    flowId: string
    accountId: string
    status?: string
    limit?: number
    offset?: number
  }) => {
    const query = new URLSearchParams({ accountId: params.accountId })
    if (params.status) query.set("status", params.status)
    if (params.limit != null) query.set("limit", String(params.limit))
    if (params.offset != null) query.set("offset", String(params.offset))
    return `${API_BASE_URL}/flows/${params.flowId}/sessions?${query.toString()}`
  },
}

// Segments (audience rules) endpoints
export const SEGMENTS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/segments`,
  /** Rules from a plain-words description; nothing is saved. */
  AI_DRAFT: `${API_BASE_URL}/ai-segments/draft`,
  LIST: (accountId: string) => `${API_BASE_URL}/segments?accountId=${accountId}`,
  GET: (segmentId: string, accountId: string) =>
    `${API_BASE_URL}/segments/${segmentId}?accountId=${accountId}`,
  CONTACTS: (segmentId: string, accountId: string, limit?: number, offset?: number) => {
    const query = new URLSearchParams({ accountId })
    if (limit != null) query.set("limit", String(limit))
    if (offset != null) query.set("offset", String(offset))
    return `${API_BASE_URL}/segments/${segmentId}/contacts?${query.toString()}`
  },
  UPDATE: (segmentId: string) => `${API_BASE_URL}/segments/${segmentId}`,
  DELETE: (segmentId: string, accountId: string) =>
    `${API_BASE_URL}/segments/${segmentId}?accountId=${accountId}`,
  PREVIEW: `${API_BASE_URL}/segments/preview`,
  /** Static segments only — rejected on a dynamic one. Idempotent. */
  ADD_MEMBERS: (segmentId: string) => `${API_BASE_URL}/segments/${segmentId}/members`,
  /** POST, not DELETE: ids go in the body, and DELETE-with-body is unreliable through proxies. */
  REMOVE_MEMBERS: (segmentId: string) => `${API_BASE_URL}/segments/${segmentId}/members/remove`,
}

// Analytics endpoints
export const ANALYTICS_ENDPOINTS = {
  OVERVIEW: (accountId: string, from?: string, to?: string, phoneNumberId?: string) => {
    const query = new URLSearchParams({ accountId })
    if (from) query.set("from", from)
    if (to) query.set("to", to)
    if (phoneNumberId) query.set("phoneNumberId", phoneNumberId)
    return `${API_BASE_URL}/analytics/overview?${query.toString()}`
  },
  CAMPAIGN: (campaignId: string, accountId: string, interval?: "hour" | "day") => {
    const query = new URLSearchParams({ accountId })
    if (interval) query.set("interval", interval)
    return `${API_BASE_URL}/analytics/campaigns/${campaignId}?${query.toString()}`
  },
  MESSAGING: (
    accountId: string,
    from?: string,
    to?: string,
    interval?: "hour" | "day",
    phoneNumberId?: string,
  ) => {
    const query = new URLSearchParams({ accountId })
    if (from) query.set("from", from)
    if (to) query.set("to", to)
    if (interval) query.set("interval", interval)
    if (phoneNumberId) query.set("phoneNumberId", phoneNumberId)
    return `${API_BASE_URL}/analytics/messaging?${query.toString()}`
  },
}

// Broadcast campaign endpoints
export const CAMPAIGNS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/campaigns`,
  LIST: (accountId: string) => `${API_BASE_URL}/campaigns?accountId=${accountId}`,
  GET: (campaignId: string, accountId: string) =>
    `${API_BASE_URL}/campaigns/${campaignId}?accountId=${accountId}`,
  RECIPIENTS: (params: {
    campaignId: string
    accountId: string
    status?: string
    replied?: boolean
    limit?: number
    offset?: number
  }) => {
    const query = new URLSearchParams({ accountId: params.accountId })
    if (params.status) query.set("status", params.status)
    if (params.replied) query.set("replied", "true")
    if (params.limit != null) query.set("limit", String(params.limit))
    if (params.offset != null) query.set("offset", String(params.offset))
    return `${API_BASE_URL}/campaigns/${params.campaignId}/recipients?${query.toString()}`
  },
  /** Reversible stop — recipients stay `pending`. Only from `scheduled`/`running`. */
  PAUSE: (campaignId: string) => `${API_BASE_URL}/campaigns/${campaignId}/pause`,
  /** Back to `running` if it had started, else `scheduled`. Only from `paused`. */
  RESUME: (campaignId: string) => `${API_BASE_URL}/campaigns/${campaignId}/resume`,
  CANCEL: (campaignId: string) => `${API_BASE_URL}/campaigns/${campaignId}/cancel`,
  /** GET — failed messages grouped by Meta's code, with what can be resent. */
  FAILURES: (campaignId: string, accountId: string) =>
    `${API_BASE_URL}/campaigns/${campaignId}/failures?accountId=${accountId}`,
  /** POST { accountId, code } — send again to one resendable group. */
  RESEND: (campaignId: string) => `${API_BASE_URL}/campaigns/${campaignId}/resend`,
  /** POST — who an audience would reach now, plus the tags those people carry. */
  AUDIENCE_PREVIEW: `${API_BASE_URL}/campaigns/audience-preview`,
}

/**
 * Repeating broadcasts. Each planned send becomes an ordinary campaign at its
 * own time, so its audience and labels are read on the day.
 */
export const CAMPAIGN_SERIES_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/campaign-series`,
  LIST: (accountId: string) => `${API_BASE_URL}/campaign-series?accountId=${accountId}`,
  PAUSE: (seriesId: string) => `${API_BASE_URL}/campaign-series/${seriesId}/pause`,
  RESUME: (seriesId: string) => `${API_BASE_URL}/campaign-series/${seriesId}/resume`,
  CANCEL: (seriesId: string) => `${API_BASE_URL}/campaign-series/${seriesId}/cancel`,
  SKIP_RUN: (seriesId: string, runId: string) =>
    `${API_BASE_URL}/campaign-series/${seriesId}/runs/${runId}/skip`,
}

// Quality/health alerts endpoints (backend AlertsModule)
/**
 * Tracked short links. The public `/r/:token` redirect is what counts a click;
 * it isn't called from here, only handed to recipients inside messages.
 */
export const LINKS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/links`,
  LIST: (accountId: string, limit = 50, offset = 0) =>
    `${API_BASE_URL}/links?accountId=${accountId}&limit=${Math.min(
      Math.max(1, Math.trunc(limit)),
      200
    )}&offset=${Math.max(0, Math.trunc(offset))}`,
}

/**
 * Sales reported against a contact, so messaging can be measured in money.
 * We can't derive these — we don't sell the customer's products and Meta
 * reports nothing about them — so revenue only exists here if their store or
 * CRM posts it.
 */
/** Click-to-WhatsApp ad attribution (backend src/ads/). Read-only. */
export const ADS_ENDPOINTS = {
  LIST: (accountId: string, days?: number) => {
    const query = new URLSearchParams({ accountId })
    if (days) query.set("days", String(days))
    return `${API_BASE_URL}/ads?${query.toString()}`
  },
  CLICKS: (accountId: string, adKey: string, days?: number, limit?: number) => {
    const query = new URLSearchParams({ accountId, adKey })
    if (days) query.set("days", String(days))
    if (limit) query.set("limit", String(limit))
    return `${API_BASE_URL}/ads/clicks?${query.toString()}`
  },
}

export const CONVERSIONS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/conversions`,
  LIST: (params: {
    accountId: string
    campaignId?: string
    waId?: string
    from?: string
    to?: string
    limit?: number
    offset?: number
  }) => {
    const query = new URLSearchParams({ accountId: params.accountId })
    if (params.campaignId) query.set("campaignId", params.campaignId)
    if (params.waId) query.set("waId", params.waId)
    if (params.from) query.set("from", params.from)
    if (params.to) query.set("to", params.to)
    if (params.limit != null) query.set("limit", String(params.limit))
    if (params.offset != null) query.set("offset", String(params.offset))
    return `${API_BASE_URL}/conversions?${query.toString()}`
  },
  /** A refund is a void, never a delete — a total that silently drops rows can't be reconciled. */
  VOID: (conversionId: string) => `${API_BASE_URL}/conversions/${conversionId}/void`,
}

/**
 * API-key routes for automation tools (Zapier, Make, Pabbly, n8n). Named for
 * Zapier on the backend, usable by any of them. They take no accountId: the
 * key's own account is used, and an extra body field is refused with a 400.
 */
export const AUTOMATION_TOOL_ENDPOINTS = {
  /** Create a contact, or add tags and fields to the one with that number. */
  CONTACTS: `${API_BASE_URL}/zapier/contacts`,
}

/**
 * The revenue ledger: wallet spend against reported sales, per range. `tz` is
 * the viewer's IANA zone, so daily buckets match the calendar they read in.
 */
export const LEDGER_ENDPOINTS = {
  SUMMARY: (accountId: string, from: string, to: string) =>
    `${API_BASE_URL}/ledger/summary?${new URLSearchParams({ accountId, from, to })}`,
  TIMESERIES: (accountId: string, from: string, to: string, tz: string) =>
    `${API_BASE_URL}/ledger/timeseries?${new URLSearchParams({ accountId, from, to, tz })}`,
  BREAKDOWN: (accountId: string, by: string, from: string, to: string) =>
    `${API_BASE_URL}/ledger/breakdown?${new URLSearchParams({ accountId, by, from, to })}`,
  SETTINGS: (accountId: string) =>
    `${API_BASE_URL}/ledger/settings?${new URLSearchParams({ accountId })}`,
  UPDATE_SETTINGS: `${API_BASE_URL}/ledger/settings`,
}

/**
 * Online-store connections. Connecting is a browser redirect: INSTALL returns
 * Shopify's approval URL, and Shopify sends the owner back to the backend's
 * callback, which redirects to /dashboard/integrations.
 */
export const INTEGRATIONS_ENDPOINTS = {
  STORES: (accountId: string) =>
    `${API_BASE_URL}/integrations/stores?${new URLSearchParams({ accountId })}`,
  SHOPIFY_INSTALL: `${API_BASE_URL}/integrations/shopify/install`,
  WOOCOMMERCE_INSTALL: `${API_BASE_URL}/integrations/woocommerce/install`,
  RESYNC: (id: string) => `${API_BASE_URL}/integrations/stores/${id}/resync`,
  DISCONNECT: (id: string) => `${API_BASE_URL}/integrations/stores/${id}/disconnect`,
}

/** Payment links on the business's own Razorpay account. */
export const PAYMENTS_ENDPOINTS = {
  RAZORPAY: (accountId: string) =>
    `${API_BASE_URL}/payments/razorpay?${new URLSearchParams({ accountId })}`,
  RAZORPAY_CONNECT: `${API_BASE_URL}/payments/razorpay/connect`,
  RAZORPAY_DISCONNECT: `${API_BASE_URL}/payments/razorpay/disconnect`,
  LINKS: `${API_BASE_URL}/payments/links`,
  CHAT_LINKS: (accountId: string, phoneNumberId: string, contactWaId: string) =>
    `${API_BASE_URL}/payments/links/chat?${new URLSearchParams({ accountId, phoneNumberId, contactWaId })}`,
  LIST: (accountId: string, opts: { status?: string; limit?: number; before?: string } = {}) => {
    const params = new URLSearchParams({ accountId })
    if (opts.status) params.set("status", opts.status)
    if (opts.limit) params.set("limit", String(opts.limit))
    if (opts.before) params.set("before", opts.before)
    return `${API_BASE_URL}/payments/links?${params}`
  },
  REFRESH: (id: string) => `${API_BASE_URL}/payments/links/${id}/refresh`,
  CANCEL: (id: string) => `${API_BASE_URL}/payments/links/${id}/cancel`,
}

/** Contacts export to a spreadsheet in the owner's own Google Drive. */
export const GOOGLE_SHEETS_ENDPOINTS = {
  STATUS: (accountId: string) => `${API_BASE_URL}/google-sheets?${new URLSearchParams({ accountId })}`,
  CONNECT: `${API_BASE_URL}/google-sheets/connect`,
  COMPLETE: `${API_BASE_URL}/google-sheets/complete`,
  RESYNC: `${API_BASE_URL}/google-sheets/resync`,
  NEW_SHEET: `${API_BASE_URL}/google-sheets/new-sheet`,
  DISCONNECT: `${API_BASE_URL}/google-sheets/disconnect`,
}

/** Customer-facing API keys: mint, list, per-endpoint usage, revoke. */
export const API_KEYS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/api-keys`,
  LIST: (accountId: string) => `${API_BASE_URL}/api-keys?accountId=${accountId}`,
  USAGE: (accountId: string, from?: string, to?: string, limit?: number) => {
    const query = new URLSearchParams({ accountId })
    if (from) query.set("from", from)
    if (to) query.set("to", to)
    if (limit != null) query.set("limit", String(limit))
    return `${API_BASE_URL}/api-keys/usage?${query.toString()}`
  },
  /** Revoke, not delete — the key's usage history has to outlive it. */
  REVOKE: (keyId: string, accountId: string) =>
    `${API_BASE_URL}/api-keys/${keyId}?accountId=${accountId}`,
}

export const ALERTS_ENDPOINTS = {
  LIST: (accountId: string, unacknowledgedOnly?: boolean) => {
    const query = new URLSearchParams({ accountId })
    if (unacknowledgedOnly) query.set("unacknowledged", "true")
    return `${API_BASE_URL}/alerts?${query.toString()}`
  },
  ACK: (alertId: string, accountId: string) =>
    `${API_BASE_URL}/alerts/${alertId}/ack?accountId=${accountId}`,
}

export const SUPPORT_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/support/tickets`,
  LIST: (accountId: string) => `${API_BASE_URL}/support/tickets?accountId=${accountId}`,
  GET: (ticketId: string, accountId: string) =>
    `${API_BASE_URL}/support/tickets/${ticketId}?accountId=${accountId}`,
  ADMIN_LIST: (filters: { status?: string; category?: string; assignedToUserId?: string } = {}) => {
    const query = new URLSearchParams()
    if (filters.status) query.set("status", filters.status)
    if (filters.category) query.set("category", filters.category)
    if (filters.assignedToUserId) query.set("assignedToUserId", filters.assignedToUserId)
    const qs = query.toString()
    return `${API_BASE_URL}/support/admin/tickets${qs ? `?${qs}` : ""}`
  },
  ADMIN_UPDATE: (ticketId: string) => `${API_BASE_URL}/support/admin/tickets/${ticketId}`,
}

// Automation rules endpoints
/** AI auto-reply outside business hours, one setting per WhatsApp number. */
export const AI_AUTO_REPLY_ENDPOINTS = {
  SETTINGS: (phoneNumberId: string, accountId: string) =>
    `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}?accountId=${accountId}`,
  SAVE: (phoneNumberId: string) => `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}`,
  /** Websites and PDFs the AI answers from. */
  ADD_WEBSITE: (phoneNumberId: string) =>
    `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/sources/website`,
  ADD_PDF: (phoneNumberId: string) => `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/sources/pdf`,
  REFRESH_SOURCE: (phoneNumberId: string, sourceId: string) =>
    `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/sources/${sourceId}/refresh`,
  /** PATCH: whether the AI may send a PDF source to customers. */
  SOURCE: (phoneNumberId: string, sourceId: string) =>
    `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/sources/${sourceId}`,
  REMOVE_SOURCE: (phoneNumberId: string, sourceId: string, accountId: string) =>
    `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/sources/${sourceId}?accountId=${accountId}`,
  /** What the AI would answer in a test chat; nothing is sent. */
  TEST: (phoneNumberId: string) => `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/test`,
  /** What the AI would read on the booking page for a booking a week ahead. */
  TEST_BOOKING_LOOKUP: (phoneNumberId: string) =>
    `${API_BASE_URL}/ai-auto-reply/${encodeURIComponent(phoneNumberId)}/booking-lookup/test`,
}

/** AI tagging of incoming messages, one setting per WhatsApp number. */
export const AI_TAGS_ENDPOINTS = {
  SETTINGS: (phoneNumberId: string, accountId: string) =>
    `${API_BASE_URL}/ai-tags/${encodeURIComponent(phoneNumberId)}?accountId=${accountId}`,
  SAVE: (phoneNumberId: string) => `${API_BASE_URL}/ai-tags/${encodeURIComponent(phoneNumberId)}`,
  /** Which tags a message would get; nothing is tagged. */
  TEST: (phoneNumberId: string) => `${API_BASE_URL}/ai-tags/${encodeURIComponent(phoneNumberId)}/test`,
}

/** The Monday email to the account owner on what the AI did last week. */
export const AI_WEEKLY_SUMMARY_ENDPOINTS = {
  SETTING: (accountId: string) => `${API_BASE_URL}/ai-weekly-summary?accountId=${accountId}`,
  SAVE: `${API_BASE_URL}/ai-weekly-summary`,
}

export const AUTOMATION_ENDPOINTS = {
  CREATE_RULE: `${API_BASE_URL}/automation/rules`,
  LIST_RULES: (accountId: string) => `${API_BASE_URL}/automation/rules?accountId=${accountId}`,
  UPDATE_RULE: (ruleId: string) => `${API_BASE_URL}/automation/rules/${ruleId}`,
  DELETE_RULE: (ruleId: string, accountId: string) =>
    `${API_BASE_URL}/automation/rules/${ruleId}?accountId=${accountId}`,
}

/**
 * Meta **WhatsApp Flows**: forms rendered inside the WhatsApp client from JSON
 * registered with Meta.
 *
 * Not to be confused with `FLOWS_ENDPOINTS` above, which is our own chatbot
 * engine driving a conversation through ordinary messages. Different product,
 * different lifecycle, deliberately separate.
 */
export const WHATSAPP_FLOWS_ENDPOINTS = {
  CREATE: `${API_BASE_URL}/whatsapp-flows`,
  LIST: (accountId: string) => `${API_BASE_URL}/whatsapp-flows?accountId=${accountId}`,
  GET: (flowId: string, accountId: string) =>
    `${API_BASE_URL}/whatsapp-flows/${flowId}?accountId=${accountId}`,
  /** Rejected once the flow is published — Meta freezes the JSON at that point. */
  UPLOAD_DEFINITION: (flowId: string) =>
    `${API_BASE_URL}/whatsapp-flows/${flowId}/definition`,
  PUBLISH: (flowId: string) => `${API_BASE_URL}/whatsapp-flows/${flowId}/publish`,
  DEPRECATE: (flowId: string) => `${API_BASE_URL}/whatsapp-flows/${flowId}/deprecate`,
  /** Re-read status from Meta: it throttles or blocks a flow without a webhook. */
  SYNC: (flowId: string) => `${API_BASE_URL}/whatsapp-flows/${flowId}/sync`,
  DELETE: (flowId: string, accountId: string) =>
    `${API_BASE_URL}/whatsapp-flows/${flowId}?accountId=${accountId}`,
  SEND: `${API_BASE_URL}/whatsapp-flows/send`,
  RESPONSES: (params: {
    accountId: string
    metaFlowId?: string
    limit?: number
    offset?: number
  }) => {
    const query = new URLSearchParams({ accountId: params.accountId })
    if (params.metaFlowId) query.set("metaFlowId", params.metaFlowId)
    if (params.limit != null) query.set("limit", String(params.limit))
    if (params.offset != null) query.set("offset", String(params.offset))
    return `${API_BASE_URL}/whatsapp-flows/responses?${query.toString()}`
  },
  /** Endpoint (data_api) encryption keys, per phone number. */
  KEY_STATUS: (accountId: string, phoneNumberId: string) =>
    `${API_BASE_URL}/whatsapp-flows/keys/status?accountId=${accountId}&phoneNumberId=${phoneNumberId}`,
  ROTATE_KEY: `${API_BASE_URL}/whatsapp-flows/keys`,
}

/**
 * **Outbound** webhooks: endpoints the customer registers with us, which we
 * POST message events to.
 *
 * Not to be confused with Meta's inbound webhook, which points the other way —
 * the backend route is `/webhook-endpoints` rather than `/webhooks` for exactly
 * that reason, and the names here keep the distinction.
 *
 * JWT only on the backend, never an API key: a key that could re-point an
 * endpoint would let one leaked credential silently redirect every future event.
 */
export const WEBHOOK_ENDPOINTS = {
  /** The response carries the signing secret — the only time it is readable. */
  CREATE: `${API_BASE_URL}/webhook-endpoints`,
  LIST: (accountId: string) => `${API_BASE_URL}/webhook-endpoints?accountId=${accountId}`,
  UPDATE: (endpointId: string) => `${API_BASE_URL}/webhook-endpoints/${endpointId}`,
  DELETE: (endpointId: string, accountId: string) =>
    `${API_BASE_URL}/webhook-endpoints/${endpointId}?accountId=${accountId}`,
  /** Attempt history: status, response code and last error per event. */
  DELIVERIES: (endpointId: string, accountId: string, limit?: number, offset?: number) => {
    const query = new URLSearchParams({ accountId })
    if (limit != null) query.set("limit", String(limit))
    if (offset != null) query.set("offset", String(offset))
    return `${API_BASE_URL}/webhook-endpoints/${endpointId}/deliveries?${query.toString()}`
  },
}

// Web Push — this device's subscription, so new messages reach it with the
// browser closed. Per user and per device, not per account; the backend picks
// recipients per conversation.
export const PUSH_ENDPOINTS = {
  VAPID_PUBLIC_KEY: `${API_BASE_URL}/push/vapid-public-key`,
  SUBSCRIPTIONS: `${API_BASE_URL}/push/subscriptions`,
}
