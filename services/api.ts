import Cookies from "js-cookie" // If you use js-cookie, otherwise use document.cookie
import { AUTH_ENDPOINTS, WEBHOOK_ENDPOINTS, LINKS_ENDPOINTS, ADS_ENDPOINTS, CONVERSIONS_ENDPOINTS, LEDGER_ENDPOINTS, INTEGRATIONS_ENDPOINTS, PAYMENTS_ENDPOINTS, GOOGLE_SHEETS_ENDPOINTS, API_KEYS_ENDPOINTS, WHATSAPP_FLOWS_ENDPOINTS, FACEBOOK_ENDPOINTS, WHATSAPP_ENDPOINTS, CHAT_ENDPOINTS, AUTOMATION_ENDPOINTS, AI_AUTO_REPLY_ENDPOINTS, AI_TAGS_ENDPOINTS, AI_WEEKLY_SUMMARY_ENDPOINTS, CONTACTS_ENDPOINTS, CAMPAIGNS_ENDPOINTS, CAMPAIGN_SERIES_ENDPOINTS, ANALYTICS_ENDPOINTS, SEGMENTS_ENDPOINTS, FLOWS_ENDPOINTS, TEAM_ENDPOINTS, DRIPS_ENDPOINTS, ALERTS_ENDPOINTS, SUPPORT_ENDPOINTS, BILLING_ENDPOINTS, ENTITLEMENTS_ENDPOINTS, PUSH_ENDPOINTS, CALL_ENDPOINTS } from "@/config/api-config"
import type { TemplateComponent } from "@/lib/whatsapp-template"
import type { MetaErrorCategory } from "@/lib/meta-errors"
import type { GoogleSheetsStatus } from "@/lib/google-sheets"
import { isPushActive, setPushActive } from "@/lib/push-state"
import { clearDrafts } from "@/lib/chat-drafts"
import { forgetFlowAiDraft } from "@/lib/flow-ai-draft"
import { formDrafts } from "@/lib/form-drafts"
import { clearCachedMedia } from "@/lib/media-device-cache"

export interface WhatsappContext {
  accountId: string
  wabaId: string
  phoneNumberId: string
  displayPhoneNumber?: string
  verifiedName?: string
}

/** localStorage key for the active number; also what other tabs watch to follow a switch. */
export const ACTIVE_PHONE_NUMBER_KEY = "activeWhatsappPhoneNumberId"

/**
 * Cookie attributes for the `userData` session marker. `secure` is set only on
 * HTTPS so local dev over http://localhost still stores it; prod is HSTS-preload
 * so this is always true there. `sameSite: "lax"` blocks cross-site sends while
 * still allowing the top-level login -> redirect navigation to carry the marker.
 */
const USERDATA_COOKIE_OPTS: Cookies.CookieAttributes = {
  expires: 7,
  sameSite: "lax",
  secure: typeof window !== "undefined" && window.location.protocol === "https:",
}

/** What the `userData` marker holds — and all any caller ever reads off it. */
export interface SessionUser {
  id: string
  name?: string
  email: string
}

/**
 * Pick only the identity fields before persisting a user. Auth responses carry
 * more than this (login and the Facebook callback include `accounts`), and
 * anything written to a JS-readable cookie or localStorage is readable by any
 * script on the page — so persist a whitelist, never the raw payload. Also keeps
 * the cookie well under the 4KB limit for users with many accounts.
 */
export function toSessionUser(user: { id: string; name?: string; email: string }): SessionUser {
  return { id: user.id, name: user.name, email: user.email }
}

/**
 * NOT the shape of our backend's responses. The backend has no global response
 * interceptor — every controller returns its raw service result, never
 * `{ success, data }`. Kept only because some endpoints proxy Meta's Graph API,
 * whose own envelope really is `{ data: [...] }`. Reach for it only when the
 * body genuinely comes from Meta; for our own routes the payload is top-level.
 */
export interface MetaEnvelope<T> {
  data: T
}

/**
 * `POST /auth/login` response body. The JWT is NOT here — it is set as an
 * httpOnly cookie by the backend, so the body carries only the user.
 */
export interface LoginResponse {
  user: AuthUser
}

/**
 * The authenticated user as the backend actually returns it. The `User` entity
 * has no role column and auth never sends one, so there is deliberately no
 * `role` field here — anything reading `user.role` is reading undefined.
 */
export interface AuthUser {
  id: string
  name?: string
  email: string
  accounts: Array<Record<string, unknown>>
}

/** `GET /auth/me`: the signed-in user, with the platform-admin flag (`role = 'admin'`). */
export interface Me {
  id: string
  email: string
  name: string
  isPlatformAdmin: boolean
}

export async function getMe(): Promise<Me> {
  return apiRequest<Me>(AUTH_ENDPOINTS.ME)
}

/** `POST /auth/signup` — the controller returns only these three fields. */
export interface SignupResponse {
  id: string
  name: string
  email: string
}

// Error handling
export class ApiError extends Error {
  status: number
  /**
   * Stable machine code from the backend error body (e.g. FACEBOOK_NOT_LINKED,
   * OUTSIDE_24H_WINDOW). Branch on this, never on `message` — message text is
   * human-facing and changes freely. Undefined for errors that carry no code.
   */
  code?: string
  /** Meta's numeric error code, when the failure originated at the Graph API. */
  metaCode?: number
  /**
   * Nest's validation array, one entry per offending property, kept unjoined.
   *
   * `message` above is those same entries joined into prose, which is fine to
   * show but throws away which field each one belongs to. Each entry starts
   * with the property name ("to is not a valid phone number for country IN …"),
   * so a form can pin the error to the field that caused it — see
   * `getFieldError` in lib/errors.ts. Undefined when the body carried a plain
   * string message, which is every non-validation 4xx.
   */
  details?: string[]

  constructor(
    message: string,
    status: number,
    code?: string,
    metaCode?: number,
    details?: string[]
  ) {
    super(message)
    this.status = status
    this.code = code
    this.metaCode = metaCode
    this.details = details
    this.name = "ApiError"
  }
}

/**
 * Every "you must reconnect Facebook" situation the backend can report — an
 * account that was never linked, a token that expired, or a token missing a
 * WhatsApp permission — collapses to these two codes. UI shows one reconnect
 * prompt for either.
 */
export function isFacebookReconnectError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === "FACEBOOK_NOT_LINKED" ||
      error.code === "FACEBOOK_PERMISSION_MISSING") &&
    !isBusinessListingRefused(error)
  )
}

/**
 * Meta refused to list this login's Facebook businesses (code 100 on
 * /me/businesses): our app's business_management permission is still at
 * Standard Access, and the backend found no WhatsApp accounts granted to the
 * login to fall back on. Not a reconnect case: a fresh login hits the same
 * wall, so this is kept out of isFacebookReconnectError.
 */
export function isBusinessListingRefused(error: unknown): boolean {
  return error instanceof ApiError && error.code === "FACEBOOK_PERMISSION_MISSING" && error.metaCode === 100
}

/**
 * True when the backend refused to register a number because the account is
 * already at its plan's limit. This is the **real** gate — the frontend's own
 * pre-check (ConnectWhatsAppButton) is a soft UX shortcut only and can be
 * skipped entirely by calling this endpoint directly, so submitEmbeddedSignup
 * must still be rejected server-side on this condition.
 */
export function isPlanLimitError(error: unknown): boolean {
  return error instanceof ApiError && error.code === "PLAN_LIMIT_REACHED"
}

/**
 * True when a send failed because the contact's 24-hour window is closed.
 * Matches on the code in every shape the backend can send it — the stable
 * string, or Meta's numeric 131047 in either `code` or `metaCode`. Never match
 * on the message text; it is prose and it changes.
 */
export const OUTSIDE_24H_WINDOW_META_CODE = 131047

export function isOutside24hWindow(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.code === "OUTSIDE_24H_WINDOW" ||
    error.code === "outside_24h_window" ||
    error.code === String(OUTSIDE_24H_WINDOW_META_CODE) ||
    error.metaCode === OUTSIDE_24H_WINDOW_META_CODE
  )
}

/**
 * 403 — authenticated but not allowed. Distinct from 401 (no/expired session):
 * a 403 must NOT bounce the user to login, it means this account lacks the role.
 */
export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403
}

/**
 * 503 — the feature exists but its dependency isn't configured on the server.
 * `POST /billing/subscription` throws this when RAZORPAY_KEY_ID/SECRET are
 * unset. Nothing the user can do, so don't invite a retry.
 */
export function isServiceUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503
}

// Auth routes that legitimately return 401 for their own reasons (bad
// credentials, unverified email) — a 401 here is not an expired session.
const AUTH_URL_PATTERN = /\/auth\/(login|signup|forgot-password|reset-password|verify-email|resend-verification)/

/** Pages where redirecting to /login on a 401 would loop or make no sense. */
const AUTH_PAGE_PATTERN = /^\/(login|signup|forgot-password|reset-password|verify-email)/

let redirectingToLogin = false

/** On an expired/invalid session, clear the token once and send the user to login. */
function handleUnauthorized(requestUrl: string): void {
  if (typeof window === "undefined") return
  if (AUTH_URL_PATTERN.test(requestUrl)) return
  if (AUTH_PAGE_PATTERN.test(window.location.pathname)) return
  if (redirectingToLogin) return
  redirectingToLogin = true

  // The httpOnly token cannot be cleared from JS; it is already invalid (that is
  // why we got 401) and the backend rejects it. Clear the UI session marker and
  // bounce to login, which overwrites the stale cookie on the next sign-in.
  Cookies.remove("userData")
  window.location.href = "/login?expired=1"
}

/**
 * Base fetch wrapper. Resolves to the response body exactly as the backend sent
 * it — there is no wrapper to unpack.
 */
/** Default hard timeout for any request; a hung fetch would otherwise spin forever. */
const REQUEST_TIMEOUT_MS = 20_000

/**
 * Read a response body without assuming JSON. The backend has a byte endpoint
 * (`media/.../download`) and returns HTML on 5xx/proxy errors, so a blanket
 * `.json()` throws and masks the real status. Parse only when the content-type
 * says JSON and there is a body (not 204); otherwise return null.
 */
async function parseBody(response: Response): Promise<any> {
  if (response.status === 204) return null
  const contentType = response.headers.get("content-type") || ""
  if (!contentType.includes("application/json")) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

async function apiRequest<T>(
  url: string,
  { timeoutMs = REQUEST_TIMEOUT_MS, noAnswer, ...options }: RequestInit & { timeoutMs?: number; noAnswer?: string } = {}
): Promise<T> {
  // Abort a hung request after timeoutMs. Respect a caller-supplied
  // signal too by not overwriting it when one is passed.
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
  try {
    // Default headers. A FormData body must NOT carry an explicit Content-Type:
    // the browser has to set it itself so it can append the multipart boundary,
    // and forcing application/json here makes the server parse a file upload as
    // JSON and reject it.
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData
    const headers = {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...options.headers,
    }

    // Auth rides entirely on the httpOnly access_token cookie: `credentials:
    // "include"` sends it on this cross-site request. JS never holds the token,
    // so there is no Authorization header to attach.
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: "include",
      signal: options.signal ?? controller.signal,
    })

    // Parse the body only when it is JSON with content (guards byte/HTML/204).
    const data = await parseBody(response)
    // Handle API errors
    if (!response.ok) {
      // Central session recovery: a 401 from any guarded route means the JWT is
      // missing/expired (the backend signs 1-day tokens; the authToken cookie
      // lingers up to 7). Clear it and bounce to login so the user isn't
      // stranded with silent failures. Excludes the auth endpoints themselves —
      // a wrong-password login also 401s and must surface its own error — and
      // guards against a redirect loop when already on an auth page.
      // A Facebook reconnect error also comes back as 401 (expired/invalid
      // Graph token), but it must NOT clear the app session — only the Facebook
      // link is stale, the user's JWT is fine. Distinguish by the stable code.
      const isFacebookAuth =
        data?.code === "FACEBOOK_NOT_LINKED" ||
        data?.code === "FACEBOOK_PERMISSION_MISSING"
      if (response.status === 401 && !isFacebookAuth) {
        handleUnauthorized(url)
      }
      // Meta/Graph API errors are sometimes proxied through as-is (error_user_msg/error_user_title),
      // sometimes wrapped under data.error or data.message — prefer the most human-readable field.
      const metaError = data?.error?.error_user_msg
        ? data.error
        : data?.error_user_msg
          ? data
          : null
      // NestJS validation errors come back as `message: string[]` — join them so
      // the user sees text, not `[object Object]`. Fall back to the HTTP status
      // line when the body was non-JSON (HTML 5xx, empty).
      const rawMessage =
        metaError?.error_user_msg ||
        metaError?.error_user_title ||
        data?.message ||
        data?.error?.message
      const message = Array.isArray(rawMessage)
        ? rawMessage.join(", ")
        : rawMessage || response.statusText || "An error occurred"
      // Validation failures come back as `message: string[]`, one entry per
      // offending property ("property userId should not exist"). Joined prose is
      // fine for the user but useless when debugging, so in dev log the raw
      // array next to the request that caused it — the field name is right there.
      if (process.env.NODE_ENV !== "production" && response.status === 400 && Array.isArray(rawMessage)) {
        console.error(
          `[api] 400 validation failure — ${options.method ?? "GET"} ${url}`,
          rawMessage
        )
      }
      // 403 is "your role can't do this", not "log in again" — handleUnauthorized
      // above deliberately does not fire. Give it a message when the body has none.
      if (response.status === 403 && !rawMessage) {
        throw new ApiError(
          "You don't have permission to do that on this account.",
          403,
          data?.code,
          data?.metaCode
        )
      }
      // Backend now attaches a stable `code` on mapped Facebook/Graph errors
      // (FACEBOOK_NOT_LINKED, OUTSIDE_24H_WINDOW, …). `metaCode` is Meta's raw
      // numeric code when the failure came from Graph. Both are optional.
      throw new ApiError(
        message,
        response.status,
        data?.code,
        data?.metaCode,
        Array.isArray(rawMessage) ? rawMessage.map(String) : undefined
      )
    }

    return data as T
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    // An AbortError here is our own timeout firing (or a caller cancel).
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(noAnswer ?? "Request timed out. Please try again.", 408)
    }

    // fetch gives a TypeError when it can't connect, or the connection drops
    // before the answer: "Failed to fetch" in Chrome, other words elsewhere.
    if (error instanceof TypeError) {
      throw new ApiError(noAnswer ?? "Couldn't connect. Check your internet and try again.", 500)
    }
    throw new ApiError(error instanceof Error ? error.message : "Network error", 500)
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * What reaches a customer. No answer doesn't mean it didn't go, and trying
 * again would send it twice: so wait longer, then say just that.
 */
async function sendRequest<T>(
  url: string,
  details: object,
  timeoutMs = 60_000,
  noAnswer = "No answer came back, so it may have been sent. Check the chat before sending it again.",
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new ApiError("You're offline, so nothing was sent.", 500)
  return apiRequest<T>(url, {
    method: "POST",
    body: JSON.stringify(details),
    timeoutMs,
    noAnswer,
  })
}

/** Every recipient is saved before the answer comes, which takes a while for a long list. */
const LONG_LIST_TIMEOUT_MS = 180_000
const CAMPAIGN_NO_ANSWER = "No answer came back, so the campaign may have been created. Check your campaigns before creating it again."

// Auth services

/** Resolves to the signed-in user, not the whole login payload. */
export async function loginWithEmail(email: string, password: string): Promise<AuthUser> {
  const response = await apiRequest<LoginResponse>(AUTH_ENDPOINTS.LOGIN, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  if (response?.user) {
    // The JWT is set by the backend as an httpOnly cookie (not JS-readable).
    // We only persist non-sensitive userData for UI/session-presence checks.
    Cookies.set("userData", JSON.stringify(toSessionUser(response.user)), USERDATA_COOKIE_OPTS);
    // A different user may have been signed in on this tab a moment ago.
    invalidateAccountCaches();
    return response.user;
  } else {
    throw new Error("Login failed");
  }
}

export async function signup(name: string, email: string, password: string): Promise<SignupResponse> {
  const response = await apiRequest<SignupResponse>(AUTH_ENDPOINTS.SIGNUP, {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  })

  if (response.id) {
    try {
      localStorage.setItem("userData", JSON.stringify(toSessionUser(response)))
    } catch {
      // Storage is full or blocked. The account exists, so this must not read as a failed sign-up.
    }
    return response
  } else {
    throw new Error("Signup failed")
  }
}

// Request a password-reset email. Backend always returns 200 (never reveals
// whether the email exists) — we surface a generic success either way.
export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const response: any = await apiRequest<any>(AUTH_ENDPOINTS.FORGOT_PASSWORD, {
    method: "POST",
    body: JSON.stringify({ email }),
  })
  return { message: response?.message || "If that email exists, a reset link is on its way." }
}

// Complete a password reset with the token from the emailed link.
export async function resetPassword(token: string, password: string): Promise<{ message: string }> {
  const response: any = await apiRequest<any>(AUTH_ENDPOINTS.RESET_PASSWORD, {
    method: "POST",
    body: JSON.stringify({ token, password }),
  })
  return { message: response?.message || "Password updated. You can now sign in." }
}

// Confirm an email address via the token in the verification link.
export async function verifyEmail(token: string): Promise<{ message: string }> {
  const response: any = await apiRequest<any>(AUTH_ENDPOINTS.VERIFY_EMAIL, {
    method: "POST",
    body: JSON.stringify({ token }),
  })
  return { message: response?.message || "Email verified." }
}

// Re-send the verification email to an address that hasn't confirmed yet.
export async function resendVerification(email: string): Promise<{ message: string }> {
  const response: any = await apiRequest<any>(AUTH_ENDPOINTS.RESEND_VERIFICATION, {
    method: "POST",
    body: JSON.stringify({ email }),
  })
  return { message: response?.message || "Verification email sent." }
}

export async function logout(): Promise<void> {
  // Drop this device's push subscription first, while the session still
  // authenticates the DELETE — otherwise a shared phone keeps showing the
  // previous user's customers' messages on its lock screen.
  await dropPushSubscriptionOnSignOut()

  // The httpOnly access_token cookie is not JS-readable, so only the server can
  // clear it — hit the logout endpoint first. Best-effort: even if it fails
  // (offline, already-expired session), still clear the client-side state below.
  try {
    await apiRequest<DeleteResult>(AUTH_ENDPOINTS.LOGOUT, { method: "POST" })
  } catch {
    // ignore — clearing local state is what matters for the user
  }

  // The httpOnly token was cleared by the backend logout above. Drop the
  // client-side userData marker so isAuthenticated() reflects the logout.
  Cookies.remove("userData")

  // The account/context caches are keyed on nothing but time, so the next user
  // to sign in on this tab would otherwise inherit this one's answer.
  invalidateAccountCaches()

  // Customers' photos and documents cached on this device for fast reopening
  // must not outlive the session that was allowed to see them.
  await clearCachedMedia()
  // Nor may replies this person started and didn't send.
  clearDrafts()
  formDrafts.clear()
  forgetFlowAiDraft()
}

// The real session lives in the httpOnly access_token cookie, which JS cannot
// read. We use the presence of the userData cookie (written only by a real
// login / Facebook connect, never by signup) as the client-visible session
// marker. A stale marker still yields a clean 401 -> login redirect via
// handleUnauthorized, so this only gates UI, never actual authorization.
export function isAuthenticated(): boolean {
  if (typeof window === "undefined") return false

  return !!Cookies.get("userData")
}

/** The user stored at login. Shape mirrors what `POST /auth/login` returned. */
export function getCurrentUser(): AuthUser | null {
  if (typeof window === "undefined") return null

  const userData = Cookies.get("userData")
  if (!userData) return null
  try {
    return JSON.parse(userData) as AuthUser
  } catch {
    return null
  }
}

export async function getFacebookLoginUrl(): Promise<string> {
  const response = await apiRequest<{ url: string }>(AUTH_ENDPOINTS.FACEBOOK_LOGIN_URL)
  if (!response.url) {
    throw new Error("Failed to fetch Facebook login URL")
  }
  return response.url
}

// --- Meta Embedded Signup -------------------------------------------------
export interface EmbeddedSignupResult {
  accountId: string
  wabaId: string
  phoneNumberId: string
  status: string
  registered: boolean
  registerError?: string
  /** Coexistence only: Meta's contact/history sync could not be started. */
  syncError?: string
}

/**
 * Hand the backend the `code` from the Embedded Signup popup, plus the WABA and
 * number the customer picked in it, so a second number is connected rather than
 * the first one Meta lists. The backend does token exchange, WABA discovery,
 * phone register, and app subscribe. A 400 means the user granted no WABA or has
 * no phone number yet — surface `message`.
 *
 * `mode: "coexistence"` tells the backend the number stays on the WhatsApp
 * Business app, so it skips the register call the app already made.
 */
export async function submitEmbeddedSignup(
  code: string,
  picked: { wabaId?: string; phoneNumberId?: string; mode?: "new" | "coexistence" } = {}
): Promise<EmbeddedSignupResult> {
  const result = await apiRequest<EmbeddedSignupResult>(AUTH_ENDPOINTS.EMBEDDED_SIGNUP, {
    method: "POST",
    body: JSON.stringify({
      code,
      wabaId: picked.wabaId,
      phoneNumberId: picked.phoneNumberId,
      mode: picked.mode,
    }),
  })
  // A new account and number now exist; a cached "none" would hide them.
  numbersChanged()
  return result
}

/**
 * `GET /billing/wallet`'s response, trimmed to the one field anything still
 * reads. The endpoint returns `accountId`/`currency`/`balanceMicros`/`balance`
 * too, but nothing debits this balance since flat pricing shipped 2026-10-10
 * and no UI shows it anymore — `metaBilling` is the only reason this call
 * still happens.
 */
export interface Wallet {
  /**
   * Who pays Meta for this account's messages. `customer` (every real account
   * today): Meta bills the card on their WhatsApp account directly, at 0%
   * markup — this wallet pays nothing. `partner`: the wallet would cover
   * Meta's own cost on a partner credit line instead; never active in
   * production. Optional so an older backend that doesn't send it still
   * type-checks.
   */
  metaBilling?: "customer" | "partner"
}

/**
 * Whether Meta can bill the account's WhatsApp Business account. Customers pay
 * Meta for messages directly, and Embedded Signup leaves the WABA with no card —
 * until they add one in WhatsApp Manager, every paid template fails at Meta.
 *
 * Meta won't answer this for us directly, so the backend decides from evidence:
 * a billable message Meta accepted, a send Meta rejected for payment (131042),
 * or the customer saying they added one. The newest wins.
 */
export interface MetaPaymentStatus {
  /**
   * `null` is *unknown* — no evidence yet. Never render it as "missing", or
   * someone who already added a card is told they haven't.
   */
  hasPaymentMethod: boolean | null
  /** `health`: Meta's own health check answered (see WabaHealth). */
  basis: "billed_message" | "payment_failure" | "confirmed" | "none" | "health"
  evidenceAt: string | null
}

export async function getMetaPaymentStatus(accountId: string): Promise<MetaPaymentStatus> {
  return apiRequest<MetaPaymentStatus>(WHATSAPP_ENDPOINTS.PAYMENT_METHOD(accountId))
}

/** "Check again": the backend asks Meta now (health_status), then answers. */
export async function checkMetaPayment(accountId: string): Promise<MetaPaymentStatus> {
  return apiRequest<MetaPaymentStatus>(WHATSAPP_ENDPOINTS.CHECK_PAYMENT_METHOD, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/** One thing Meta reports against a number, account, business or app. */
export interface WabaHealthProblem {
  /** PHONE_NUMBER, WABA, BUSINESS, APP. */
  entity: string
  entityId: string | null
  code: number | null
  /** Stops sending (vs only limits it). */
  blocks: boolean
  label: string
  hint: string
  fixUrl?: string
  category: string
}

/**
 * Meta's health_status for one number: whether Meta lets it send right now.
 * `status` null: never read yet (treat as unknown, never as a problem).
 * BLOCKED stops campaigns, drips and templates; LIMITED only slows them.
 */
export interface WabaHealth {
  phoneNumberId: string
  displayPhoneNumber: string | null
  wabaId: string
  /**
   * Meta's names for the WhatsApp Business account and its business, read
   * once something is wrong (null before, or when Meta won't say). A business
   * can own several WhatsApp Business accounts: say which one to fix.
   */
  wabaName?: string | null
  businessId?: string | null
  businessName?: string | null
  status: "AVAILABLE" | "LIMITED" | "BLOCKED" | null
  problems: WabaHealthProblem[]
  notes: string[]
  checkedAt: string | null
  changedAt: string | null
}

export async function getWabaHealth(accountId: string, refresh = false): Promise<WabaHealth[]> {
  return apiRequest<WabaHealth[]>(WHATSAPP_ENDPOINTS.HEALTH(accountId, refresh))
}

/** The customer says they added a payment method. A later payment failure overrides it. */
export async function confirmMetaPayment(accountId: string): Promise<MetaPaymentStatus> {
  return apiRequest<MetaPaymentStatus>(WHATSAPP_ENDPOINTS.CONFIRM_PAYMENT_METHOD, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/**
 * One WhatsApp call, as the backend records it. `sdpOffer` is only present
 * while an incoming call is ringing — it is what the answering browser needs;
 * `sdpAnswer` only while an outgoing one is being set up — it is the
 * customer's side, which the calling browser applies.
 *
 * Outgoing calls reuse the words: `dialing` (placed, not yet ringing),
 * `ringing`, `active` (picked up), `missed` (no answer, or cancelled),
 * `rejected` (declined by the customer), `failed`.
 */
export type CallStatus =
  | "dialing"
  | "ringing"
  | "answering"
  | "active"
  | "ended"
  | "missed"
  | "rejected"
  | "failed"

export interface WhatsappCall {
  id: string
  accountId: string
  phoneNumberId: string
  metaCallId: string
  direction: "inbound" | "outbound"
  customerWaId: string
  customerName: string | null
  conversationId: string | null
  status: CallStatus
  sdpOffer: string | null
  sdpAnswer?: string | null
  initiatedByUserId?: string | null
  answeredByUserId: string | null
  answeredAt: string | null
  endedAt: string | null
  durationSeconds: number | null
  endReason: string | null
  createdAt: string
}

export async function getRingingCalls(accountId: string): Promise<WhatsappCall[]> {
  return apiRequest<WhatsappCall[]>(CALL_ENDPOINTS.RINGING(accountId))
}

export interface CallListFilters {
  customerWaId?: string
  /** Only calls on this business number. */
  phoneNumberId?: string
  direction?: "inbound" | "outbound"
  status?: CallStatus
  /** ISO timestamp — only calls created after it. */
  since?: string
  limit?: number
  offset?: number
}

export async function listCalls(
  accountId: string,
  filters: CallListFilters = {},
): Promise<{ items: WhatsappCall[]; total: number }> {
  return apiRequest(CALL_ENDPOINTS.LIST(accountId, { ...filters }))
}

/** One call — used to recover an outgoing call's answer if the socket missed it. */
export async function getCall(accountId: string, callId: string): Promise<WhatsappCall> {
  return apiRequest<WhatsappCall>(CALL_ENDPOINTS.GET(accountId, callId))
}

/**
 * Whether a customer lets the business call them, as Meta reports it right
 * now. `permanent` never expires; `temporary` lasts 7 days.
 */
export interface CallPermission {
  status: "permanent" | "temporary" | "no_permission"
  expiresAt: string | null
  canCall: boolean
  canRequest: boolean
  /** When a new permission request becomes possible, if the limit is spent. */
  requestAvailableAt: string | null
}

export async function getCallPermission(
  accountId: string,
  phoneNumberId: string,
  customerWaId: string,
): Promise<CallPermission> {
  return apiRequest<CallPermission>(CALL_ENDPOINTS.PERMISSION(accountId, phoneNumberId, customerWaId))
}

/** Send WhatsApp's "allow calls from this business" prompt to the customer. */
export async function requestCallPermission(input: {
  accountId: string
  phoneNumberId: string
  customerWaId: string
  bodyText?: string
}): Promise<unknown> {
  return apiRequest(CALL_ENDPOINTS.PERMISSION_REQUEST, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

/**
 * Call a customer with this browser's WebRTC offer. 409 with
 * `code: "NO_CALL_PERMISSION"` when they haven't allowed calls.
 */
export async function startCall(input: {
  accountId: string
  phoneNumberId: string
  customerWaId: string
  sdp: string
}): Promise<WhatsappCall> {
  return apiRequest<WhatsappCall>(CALL_ENDPOINTS.START, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

/** Take a ringing call with this browser's WebRTC answer. 409 if someone beat us to it. */
export async function answerCall(
  accountId: string,
  callId: string,
  sdp: string,
): Promise<WhatsappCall> {
  return apiRequest<WhatsappCall>(CALL_ENDPOINTS.ANSWER(callId), {
    method: "POST",
    body: JSON.stringify({ accountId, sdp }),
  })
}

export async function rejectCall(accountId: string, callId: string): Promise<WhatsappCall> {
  return apiRequest<WhatsappCall>(CALL_ENDPOINTS.REJECT(callId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function hangupCall(accountId: string, callId: string): Promise<WhatsappCall> {
  return apiRequest<WhatsappCall>(CALL_ENDPOINTS.HANGUP(callId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function getWallet(accountId: string): Promise<Wallet> {
  return apiRequest<Wallet>(BILLING_ENDPOINTS.WALLET(accountId))
}

// --- Entitlements (Starter/Growth/Pro allowances) -------------------------

export type PlanTier = "starter" | "growth" | "pro"

export interface PlanLimits {
  /** `null` means unlimited (the backend can't send `Infinity` over JSON — it would serialize as `null` anyway, so this makes that explicit). */
  numbers: number | null
  broadcastsPerMonth: number | null
  activeDrips: number | null
  chatbotJourneys: number | null
  publishedFlows: number | null
  api: boolean
  aiDraftsPerMonth: number | null
  /** AI reply suggestions in the inbox per month. Optional until every backend sends it. */
  aiRepliesPerMonth?: number | null
  /** AI auto-reply messages per month; 0 on plans without it. */
  aiAutoRepliesPerMonth?: number | null
  /** AI tagging checks per month; 0 on plans without it. Missing from an older backend. */
  aiTagsPerMonth?: number | null
  /** AI segment drafts per month. Missing from an older backend. */
  aiSegmentDraftsPerMonth?: number | null
  /** AI chatbot drafts per month. Missing from an older backend. */
  aiFlowDraftsPerMonth?: number | null
  aiCalling: boolean
  support: "self_serve" | "priority_email" | "priority_dedicated"
}

export interface EntitlementUsage {
  plan: PlanTier
  /** ISO timestamp, only while a 30-day trial is actually live — null once it lapses or never existed. */
  trialEndsAt: string | null
  limits: PlanLimits
  usage: {
    numbers: number
    broadcastsThisMonth: number
    activeDrips: number
    chatbotJourneys: number
    publishedFlows: number
    aiDraftsThisMonth: number
    aiRepliesThisMonth?: number
    aiAutoRepliesThisMonth?: number
    aiTagsThisMonth?: number
    aiSegmentDraftsThisMonth?: number
    aiFlowDraftsThisMonth?: number
  }
}

export async function getEntitlementUsage(accountId: string): Promise<EntitlementUsage> {
  return apiRequest<EntitlementUsage>(ENTITLEMENTS_ENDPOINTS.USAGE(accountId))
}

/**
 * What we charge over Meta's cost, and where that number comes from.
 *
 * All three are returned because the effective rate alone can't say whether an
 * account is on a negotiated rate or just following the default — which is the
 * actual question when someone asks why a customer pays what they pay.
 */
export interface MarkupSettings {
  accountId: string
  /** What this account is billed at right now. */
  effectivePercent: number
  /** Null = following the global default rather than a negotiated rate. */
  accountPercent: number | null
  globalPercent: number
  /** The deployment's env floor — what clearing the global setting falls back to. */
  envDefaultPercent: number
  /** Unreclaimable GST on Meta's invoice; compounds into the per-message price as cost. */
  inputTaxPercent: number
}

export async function getMarkupSettings(accountId: string): Promise<MarkupSettings> {
  return apiRequest<MarkupSettings>(BILLING_ENDPOINTS.MARKUP(accountId))
}

/**
 * Which tax treatment applies. Not cosmetic: an intra-state supply is split
 * into two lines (CGST + SGST) while an inter-state one is a single IGST line,
 * and an invoice whose lines don't add up to its own total is what an auditor
 * finds first.
 */
export type OutputTaxKind =
  | "gst_cgst_sgst"
  | "gst_igst"
  /** Outside India under a Letter of Undertaking — an actual 0% line. */
  | "export_zero_rated"
  /** Outside India without an LUT — IGST charged, refund claimed later. */
  | "export_igst"
  /** No supplier registration configured, so nothing is charged. */
  | "none"

/**
 * The customer's own invoicing details. Customer-writable, unlike the markup:
 * a GSTIN is their registration number, and getting it onto the invoice is what
 * lets them claim input credit on what we charge.
 */
export interface TaxProfile {
  accountId: string
  /** 2-letter ISO code. Defaults to IN. */
  taxCountry: string
  taxState: string | null
  gstin: string | null
  legalName: string | null
  billingAddress: string | null
  currency: string
  /** What the subscription charge will actually be taxed at, resolved server-side. */
  outputTax: {
    kind: OutputTaxKind
    percent: number
    placeOfSupply: string | null
    /** Labels only — the amounts depend on the charge. */
    components: string[]
    /** False when we have no GSTIN configured, in which case nothing is charged. */
    supplierRegistered: boolean
  }
}

export async function getTaxProfile(accountId: string): Promise<TaxProfile> {
  return apiRequest<TaxProfile>(BILLING_ENDPOINTS.TAX_PROFILE(accountId))
}

/**
 * Updates invoicing details. A GSTIN outranks the state field server-side,
 * because the invoice has to agree with the registration it names or the
 * customer can't claim the credit.
 */
export async function setTaxProfile(details: {
  accountId: string
  taxCountry?: string
  taxState?: string | null
  gstin?: string | null
  legalName?: string | null
  billingAddress?: string | null
}): Promise<TaxProfile> {
  return apiRequest<TaxProfile>(BILLING_ENDPOINTS.SET_TAX_PROFILE, {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

/** One row per settled subscription charge. */
export interface SubscriptionInvoiceSummary {
  id: string
  invoiceNumber: string
  issuedAt: string
  currency: string
  tier: PlanTier
  billingPeriod: BillingPeriod
  subtotal: number
  tax: number
  total: number
  taxKind: OutputTaxKind
}

export interface SubscriptionInvoiceDetail {
  invoiceNumber: string
  issuedAt: string
  currency: string
  supplier: { name: string | null; address: string | null; gstin: string | null }
  customer: {
    accountId: string
    name: string | null
    address: string | null
    gstin: string | null
  }
  placeOfSupply: string | null
  taxKind: OutputTaxKind
  taxPercent: number
  lines: { description: string; amountMicros: string; amount: number }[]
  taxLines: { label: string; amountMicros: string; amount: number }[]
  subtotalMicros: string
  subtotal: number
  taxMicros: string
  tax: number
  totalMicros: string
  total: number
  payment: {
    provider: string
    paymentId: string | null
    paidAt: string | null
  }
}

/** Issued subscription invoices, newest first. */
export async function listSubscriptionInvoices(
  accountId: string,
  limit?: number
): Promise<SubscriptionInvoiceSummary[]> {
  return apiRequest<SubscriptionInvoiceSummary[]>(
    BILLING_ENDPOINTS.SUBSCRIPTION_INVOICES(accountId, limit)
  )
}

export async function getSubscriptionInvoice(
  invoiceId: string,
  accountId: string
): Promise<SubscriptionInvoiceDetail> {
  return apiRequest<SubscriptionInvoiceDetail>(
    BILLING_ENDPOINTS.SUBSCRIPTION_INVOICE(invoiceId, accountId)
  )
}

// --- Subscriptions (Starter/Growth/Pro, recurring via Razorpay) -----------

export type BillingPeriod = "monthly" | "quarterly" | "yearly"

/** One period's price — ex-GST headline rate, and what the card is actually charged. */
export interface PlanCatalogPrice {
  amountUnits: number
  /** 0 when the deployment isn't GST-registered. */
  taxPercent: number
  grossUnits: number
}

/** One tier's limits + pricing, for the plan comparison page. */
export interface PlanCatalogEntry {
  tier: PlanTier
  limits: PlanLimits
  pricing: Record<BillingPeriod, PlanCatalogPrice>
  /** Pro's extra-WhatsApp-number add-on price, by period — `null` on every other tier. */
  extraNumberPricing: Record<BillingPeriod, PlanCatalogPrice> | null
}

/** Every tier side by side — the single source of truth the backend computes from plan-limits.ts, never duplicated here. */
export async function getPlanCatalog(): Promise<PlanCatalogEntry[]> {
  return apiRequest<PlanCatalogEntry[]>(BILLING_ENDPOINTS.PLANS)
}

/** Current subscription state for the account; `null` if it's never had one. */
export interface Subscription {
  id: string
  tier: PlanTier
  billingPeriod: BillingPeriod
  /** Razorpay's own vocabulary: created | authenticated | active | halted | cancelled | completed. */
  status: string
  /** True once cancelSubscription has been called — access runs out at `currentEnd`, not immediately. */
  cancelAtCycleEnd: boolean
  currentStart: string | null
  currentEnd: string | null
  /** Whole currency units, ex-GST, charged once per cycle. */
  amount: number
  /** 0 when the deployment isn't GST-registered. */
  taxPercent: number
  tax: number
  /** What the card is actually charged — amount + tax. */
  total: number
  currency: string
  /** True on a yearly subscribe made while the "Pay 12, get 15" deal was open — a candidate marker, not a confirmation. */
  launchDeal: boolean
  /** Set only once the deal is confirmed (a slot was claimed under the 250-business cap) — the date `tier` access should be kept past the normal cycle end. */
  bonusAccessUntil: string | null
  /** First 250 confirmed launch-deal subscribers. */
  foundingMember: boolean
  /** Renewal price lock promise (tracked only — honored manually by support at resubscribe). */
  foundingMemberPriceLockUntil: string | null
  /** ISO timestamp; null once the 30-day refund guarantee has lapsed or already been used. */
  refundEligibleUntil: string | null
  refundedAt: string | null
}

/** "Pay 12, get 15" launch-deal status — the offer itself, not account-scoped. */
export interface LaunchDealStatus {
  open: boolean
  /** `null` once the cutoff date has passed (distinct from 0, which means the cap was hit first). */
  spotsRemaining: number | null
  cutoffDate: string
}

export async function getLaunchDealStatus(): Promise<LaunchDealStatus> {
  return apiRequest<LaunchDealStatus>(BILLING_ENDPOINTS.LAUNCH_DEAL)
}

/** What opening Razorpay Checkout in subscription mode needs — no `amount`/`order_id`, the subscription object already carries the price. */
export interface CreateSubscriptionResponse {
  localId: string
  subscriptionId: string
  keyId: string
  tier: PlanTier
  period: BillingPeriod
  amount: number
  taxPercent: number
  tax: number
  total: number
  currency: string
  accountId: string
}

export async function getSubscription(accountId: string): Promise<Subscription | null> {
  return apiRequest<Subscription | null>(BILLING_ENDPOINTS.SUBSCRIPTION(accountId))
}

export async function createSubscription(
  accountId: string,
  tier: PlanTier,
  period: BillingPeriod
): Promise<CreateSubscriptionResponse> {
  return apiRequest<CreateSubscriptionResponse>(BILLING_ENDPOINTS.CREATE_SUBSCRIPTION, {
    method: "POST",
    body: JSON.stringify({ accountId, tier, period }),
  })
}

/** Swaps tier/period on a live subscription — entitlements flip now, billing follows next cycle. */
export async function changeSubscription(
  accountId: string,
  tier: PlanTier,
  period: BillingPeriod
): Promise<{
  tier: PlanTier
  period: BillingPeriod
  amount: number
  taxPercent: number
  tax: number
  total: number
  currency: string
}> {
  return apiRequest(BILLING_ENDPOINTS.CHANGE_SUBSCRIPTION, {
    method: "PATCH",
    body: JSON.stringify({ accountId, tier, period }),
  })
}

/** Keeps access until the paid-for cycle ends, then stops renewing. */
export async function cancelSubscription(
  accountId: string
): Promise<{ tier: PlanTier; cancelAtCycleEnd: true; currentEnd: string | null }> {
  return apiRequest(BILLING_ENDPOINTS.CANCEL_SUBSCRIPTION, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/** 30-day money-back guarantee — full refund of the first charge, once per account ever, access ends immediately. */
export async function requestSubscriptionRefund(
  accountId: string
): Promise<{ refunded: number; currency: string; refundId: string }> {
  return apiRequest(BILLING_ENDPOINTS.REFUND_SUBSCRIPTION, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// --- Pro's extra-number add-on ---------------------------------------------

export interface NumberAddon {
  quantity: number
  billingPeriod: BillingPeriod
  /** Razorpay's own vocabulary: created | authenticated | active | halted | cancelled | completed. */
  status: string
  cancelAtCycleEnd: boolean
  currentEnd: string | null
  /** Whole currency units, ex-GST, per single extra number. */
  amountPerUnit: number
  currency: string
}

/** What opening Razorpay Checkout for a first-time add-on purchase needs; absent on a quantity resize (`checkoutRequired: false`). */
export interface NumberAddonResponse {
  localId?: string
  subscriptionId?: string
  keyId?: string
  quantity: number
  billingPeriod: BillingPeriod
  amountPerUnit: number
  total: number
  currency: string
  checkoutRequired: boolean
}

/** `null` if the account has never bought one. */
export async function getNumberAddon(accountId: string): Promise<NumberAddon | null> {
  return apiRequest<NumberAddon | null>(BILLING_ENDPOINTS.NUMBER_ADDON(accountId))
}

/** Buys the add-on (first purchase needs Checkout) or resizes an existing one (no new Checkout, flips now). */
export async function purchaseNumberAddon(
  accountId: string,
  quantity: number
): Promise<NumberAddonResponse> {
  return apiRequest<NumberAddonResponse>(BILLING_ENDPOINTS.PURCHASE_NUMBER_ADDON, {
    method: "POST",
    body: JSON.stringify({ accountId, quantity }),
  })
}

export async function cancelNumberAddon(
  accountId: string
): Promise<{ cancelAtCycleEnd: true; currentEnd: string | null }> {
  return apiRequest(BILLING_ENDPOINTS.CANCEL_NUMBER_ADDON, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// Facebook-connect exchanges the OAuth code for a linked Account, not an app
// access_token — app auth only ever comes from loginWithEmail. Requires an
// existing session (the httpOnly cookie is sent automatically); the backend 401s
// otherwise rather than silently creating/merging an account by email. Store the
// returned user under userData.
export async function handleFacebookCallback(code: string) {
  try {
    const response: any = await apiRequest<any>(AUTH_ENDPOINTS.FACEBOOK_CALLBACK, {
      method: "POST",
      body: JSON.stringify({ code }),
    })

    if (!response.id) {
      throw new Error("No user received from Facebook login")
    }

    Cookies.set("userData", JSON.stringify(toSessionUser(response)), USERDATA_COOKIE_OPTS)

    return response
  } catch (error) {
    console.error("Facebook login failed:", error)
    throw error
  }
}

export function getUserDataFromCookie() {
  // signup() only writes userData to localStorage, not the cookie, so fall
  // back to it — otherwise a signed-up-but-never-logged-in session looks
  // unauthenticated to every caller that reads this (chat history, etc).
  const userData = Cookies.get("userData") || (typeof window !== "undefined" ? localStorage.getItem("userData") : null);
  if (!userData) return null;
  try {
    return JSON.parse(userData);
  } catch {
    return null;
  }
}

// A linked Facebook account as returned by GET /auth/facebook-accounts.
export interface FacebookAccount {
  id: string
  facebookId?: string
  name?: string
  email?: string
  status?: string
  whatsappBusinessDetails?: { wabaId: string; phoneNumberId: string } | null
  /** Set once a Business has been picked (onboarding step 1) — lets a caller skip straight to step 2's live number picker instead of redoing the Facebook/Business steps. */
  facebookBusinessDetails?: { businessId?: string } | null
  type: "facebook"
  /** True when the stored FB token is dead and the account must be re-linked. */
  needsReauth?: boolean
  /** ISO date the FB token expires (~60 days out), or null if unknown. */
  tokenExpiresAt?: string | null
  /** Portfolio daily messaging limit (e.g. TIER_1K), null when unknown. */
  messagingLimit?: string | null
  /**
   * How the signed-in user reaches this account: they own it, or were added to
   * its team. Absent from a backend older than team-member listing, which only
   * ever returned owned accounts — so absent means owner.
   */
  role?: "owner" | "admin" | "agent"
}

// No userId argument by design: the session cookie identifies the user, and
// sending one alongside it is the IDOR the backend just closed.
export async function getFacebookAccounts(): Promise<FacebookAccount[]> {
  return apiRequest<FacebookAccount[]>(FACEBOOK_ENDPOINTS.GET_ACCOUNTS())
}

// Proxies Meta's Graph API — the response is Meta's own envelope, shape varies
// by Graph version, so it stays loosely typed.
export async function getFacebookBusinessManagers(accountId: string): Promise<unknown> {
  return apiRequest<unknown>(FACEBOOK_ENDPOINTS.GET_BUSINESS_MANAGERS(accountId));
}



// SetBusinessDetailsDto declares exactly these two properties and the backend
// rejects anything else with a 400 — no index signature, or a stray field ships
// a request that fails validation instead of being dropped.
export async function setWhatsappBusinessDetails(details: {
  accountId: string
  accountDetails: Record<string, unknown>
}): Promise<unknown> {
  return apiRequest<any>(FACEBOOK_ENDPOINTS.SET_BUSINESS_DETAILS, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

// Meta's WhatsApp Business Account, enriched by the backend with a `details`
// phone-number object. Loose because it mirrors Meta's Graph response.
export interface WhatsappBusinessAccountItem {
  id: string
  name?: string
  details?: {
    id?: string
    display_phone_number?: string
    verified_name?: string
    code_verification_status?: string
    // "CLOUD_API" once registered on the Cloud API, "NOT_APPLICABLE" before.
    platform_type?: string
    // Also live on the WhatsApp Business app (Meta coexistence).
    is_on_biz_app?: boolean
    [key: string]: unknown
  } | null
  /** Every number in the WABA (`details` is the first). Absent from an older backend. */
  numbers?: NonNullable<WhatsappBusinessAccountItem["details"]>[]
  [key: string]: unknown
}

// Returns Meta's `{ data: [...] }` envelope (consumers destructure `{ data }`).
/**
 * Every WABA under one of *our* accounts — the parameter is an accountId, not a
 * WABA id, which the endpoint's own query string (`?accountId=`) is the only
 * thing that used to say. Callers match the WABA they want out of the result by
 * `item.id`; passing a wabaId here returns nothing and looks like "no numbers".
 */
export async function getWhatsappBusinessAccount(
  accountId: string
): Promise<MetaEnvelope<WhatsappBusinessAccountItem[]>> {
  return apiRequest<MetaEnvelope<WhatsappBusinessAccountItem[]>>(
    FACEBOOK_ENDPOINTS.GET_WHATSAPP_BUSINESS_ACCOUNT(accountId)
  )
}

export async function syncBusiness(accountId?: string): Promise<unknown> {
  return apiRequest<unknown>(FACEBOOK_ENDPOINTS.SYNC_BUSINESS(accountId), {
    method: "POST",
  })
}

export async function startNumberRecovery(
  accountId: string,
  phoneNumber: string
): Promise<{ sent: boolean; alreadyVerified: boolean }> {
  return apiRequest<{ sent: boolean; alreadyVerified: boolean }>(FACEBOOK_ENDPOINTS.RECOVER_NUMBER_START, {
    method: "POST",
    body: JSON.stringify({ accountId, phoneNumber }),
  })
}

export async function confirmNumberRecovery(
  accountId: string,
  phoneNumber: string,
  code?: string,
  pin?: string
): Promise<{ success: true; wabaId: string; phoneNumberId: string }> {
  const result = await apiRequest<{ success: true; wabaId: string; phoneNumberId: string }>(
    FACEBOOK_ENDPOINTS.RECOVER_NUMBER_CONFIRM,
    { method: "POST", body: JSON.stringify({ accountId, phoneNumber, code, pin }) }
  )
  // A new (or newly re-registered) number just appeared — the same caches
  // registering or linking one already invalidates.
  numbersChanged()
  return result
}

export async function getPartnerAccessStatus(
  accountId: string
): Promise<{ portfolioId: string | null; wabaId: string; granted: boolean; tasks: string[] }> {
  return apiRequest<{ portfolioId: string | null; wabaId: string; granted: boolean; tasks: string[] }>(
    FACEBOOK_ENDPOINTS.PARTNER_ACCESS_STATUS(accountId)
  )
}

// --- Platform-admin number recovery (app/admin/number-recovery) -----------
// The "contact support" dead end in confirmNumberRecovery above
// (ALREADY_VERIFIED_NO_SELF_SERVICE): an orphaned WABA that's VERIFIED at
// Meta where the customer's own Facebook business doesn't list it, so
// self-service can't confirm ownership. 403s for anyone whose session isn't
// a platform admin (AdminGuard) — these are not account-scoped the way
// everything else in this file is.

/** An account the admin recovery tool shows next to a WABA, or offers as the target. */
export interface AdminAccountHint {
  accountId: string
  accountName: string | null
  ownerEmail: string | null
  ownerName: string | null
  /** Latest activity on the WABA for this account (history hints only). */
  lastSeenAt: string | null
  /** Where the WABA was seen for this account: chats, templates, automation. */
  sources?: string[]
  /** WhatsApp numbers linked to the account now (search results only). */
  numbers?: number
}

export interface AdminOrphanedWabaSummary {
  id: string
  name?: string
  /** The Facebook business that owns the WABA at Meta, when Meta says. */
  ownerBusiness?: { id: string | null; name: string | null } | null
  /** Accounts that used this WABA here before, most recent first. */
  previousAccounts?: AdminAccountHint[]
}

export interface AdminDirectoryNumber {
  phoneNumberId: string
  wabaId: string
  displayPhoneNumber: string | null
  verifiedName: string | null
  /** Our row's status: "registered" (live), "verified" (code confirmed, not registered yet), "disconnected". */
  status: string
  /** Also on the WhatsApp Business app. */
  coexistence: boolean
  qualityRating: string | null
  messagingTier: string | null
  /** When the number was linked here. */
  connectedAt: string | null
  /** Meta's health_status (AVAILABLE / LIMITED / BLOCKED); null if never read. */
  healthStatus?: string | null
  /** Short labels of what Meta reports, blocking ones first. */
  healthProblems?: string[]
  healthCheckedAt?: string | null
}

export interface AdminDirectoryAccount {
  accountId: string
  accountName: string | null
  type: string
  plan: string | null
  /** Meta rejected the stored token; the owner has to reconnect Facebook. */
  needsReauth: boolean
  /** The Facebook step was completed (a token is stored). */
  facebookConnected: boolean
  owner: { userId: string; email: string | null; name: string | null; emailVerified: boolean } | null
  /** Teammates (not the owner). */
  members: { email: string | null; name: string | null; role: string }[]
  numbers: AdminDirectoryNumber[]
}

export interface AdminDirectory {
  accounts: AdminDirectoryAccount[]
  /** Signed up, but own no account and belong to none. */
  usersWithoutAccount: { userId: string; email: string; name: string | null; emailVerified: boolean }[]
  /** A list hit its cap; the page must not look complete. */
  truncated: boolean
}

/** One permission this app relies on, and whether the account's token has it. */
export interface AdminTokenPermission {
  scope: string
  usedFor: string
  granted: boolean
  /** Ids the grant is limited to (WABAs, businesses), when Meta says. */
  targetIds: string[]
}

/**
 * Meta's debug_token on an account's saved Facebook token, for the admin
 * accounts page. The token itself is never sent.
 */
export type AdminTokenScopes = {
  accountId: string
  accountName: string | null
  needsReauth: boolean
} & (
  | {
      checked: true
      valid: boolean
      /** Issued to this app. */
      appMatches: boolean
      /** USER, SYSTEM_USER, PAGE… */
      tokenType: string | null
      /** Null when Meta says it never expires. */
      expiresAt: string | null
      permissions: AdminTokenPermission[]
      allScopes: string[]
    }
  | { checked: false; reason: "no_token" | "app_not_configured" | "meta_error" }
)

/** Platform admin only. */
export async function getAdminTokenScopes(accountId: string): Promise<AdminTokenScopes> {
  return apiRequest<AdminTokenScopes>(FACEBOOK_ENDPOINTS.ADMIN_TOKEN_SCOPES(accountId))
}

/** Every account with owner and numbers, plus signups with no account. Admin only. */
export async function getAdminDirectory(): Promise<AdminDirectory> {
  return apiRequest(FACEBOOK_ENDPOINTS.ADMIN_DIRECTORY)
}

/** Accounts by owner email, name or exact id, for the recovery tool's target. */
export async function searchAdminAccounts(q: string): Promise<AdminAccountHint[]> {
  return apiRequest(FACEBOOK_ENDPOINTS.ADMIN_ACCOUNT_SEARCH(q))
}

export async function getAdminOrphanedWhatsappAccounts(): Promise<{
  checked: number
  orphaned: AdminOrphanedWabaSummary[]
}> {
  return apiRequest(FACEBOOK_ENDPOINTS.ADMIN_ORPHANED_ACCOUNTS)
}

export interface AdminOrphanedWabaPhoneNumber {
  id: string
  display_phone_number?: string
  verified_name?: string
  platform_type?: string
  /** Also on the WhatsApp Business app (coexistence). Never registered by the admin tool. */
  is_on_biz_app?: boolean
}

/**
 * What the target account's own Facebook connection says about a WABA/number,
 * from BusinessService.ownershipEvidence. "unavailable" means the check
 * couldn't run (no Facebook connection, no synced business, Meta error), not
 * "no".
 */
export interface AdminRecoveryEvidence {
  facebookConnected: boolean
  tokenGrant: "granted" | "not_granted" | "unavailable"
  businessListing: "listed" | "not_listed" | "unavailable"
}

export async function getAdminRecoveryEvidence(details: {
  accountId: string
  wabaId: string
  phoneNumberId: string
}): Promise<AdminRecoveryEvidence> {
  return apiRequest(
    FACEBOOK_ENDPOINTS.ADMIN_NUMBER_RECOVERY_EVIDENCE(details.accountId, details.wabaId, details.phoneNumberId)
  )
}

export async function getAdminOrphanedWabaPhoneNumbers(
  wabaId: string
): Promise<AdminOrphanedWabaPhoneNumber[]> {
  return apiRequest(FACEBOOK_ENDPOINTS.ADMIN_ORPHANED_WABA_NUMBERS(wabaId))
}

export async function adminConfirmNumberRecovery(details: {
  accountId: string
  wabaId: string
  phoneNumberId: string
  pin?: string
}): Promise<{ success: true; wabaId: string; phoneNumberId: string }> {
  return apiRequest(FACEBOOK_ENDPOINTS.ADMIN_NUMBER_RECOVERY_CONFIRM, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

// Meta's message-send response. text/media/interactive sends are wrapped by the
// backend's buildSendResult, which adds messageId/deliveryStatus/session on top
// of Meta's fields; sendTemplate returns Meta's fields raw. All the extras are
// optional so this one type covers both paths.
export interface WhatsappSendResult {
  messaging_product?: string
  contacts?: { input: string; wa_id: string }[]
  messages?: { id: string; message_status?: string }[]
  messageId?: string | null
  deliveryStatus?: "accepted"
  session?: { open: boolean; lastInboundAt: string | null; expiresAt: string | null }
}

// A registered phone number row as stored by the backend.
export interface WhatsappPhoneNumber {
  id: string
  wabaId: string
  phoneNumberId: string
  displayPhoneNumber?: string | null
  verifiedName?: string | null
  status: string
  createdAt?: string
  // Meta number-health fields, populated after the first quality webhook.
  qualityRating?: string | null
  messagingTier?: string | null
  qualityUpdatedAt?: string | null
  /**
   * The app user who connected the number. Null on numbers connected before
   * the backend recorded it; absent from an older backend.
   */
  addedBy?: { id: string; name: string; email: string } | null
  /**
   * Also on the WhatsApp Business app (Meta coexistence). Absent from an older
   * backend. The app's contacts and chats must be requested within 24 hours of
   * `coexistenceOnboardedAt`; `coexistenceSyncStartedAt` is set once they were,
   * `coexistenceSyncError` says why the last request failed.
   */
  coexistence?: boolean
  coexistenceOnboardedAt?: string | null
  coexistenceSyncStartedAt?: string | null
  coexistenceSyncError?: string | null
  /**
   * Claimed through number recovery rather than a normal OAuth signup — see
   * fix-whatsapp-permissions-dialog.tsx. Sticky once true; not a live
   * indicator of current grant status, only of how the number was connected.
   */
  usesSystemToken?: boolean
  /**
   * Whether Meta's WhatsApp Calling is actually turned on for this number —
   * separate from the account's plan entitlement (that's `limits.aiCalling`
   * from `useEntitlementUsage`). `false` is the default for every number,
   * including ones nobody has checked yet — only `callingIneligibleReason`
   * means Meta actually refused it, so that field (not this one) is what
   * should lock the call button.
   */
  callingEnabled?: boolean
  /**
   * Set only once Meta has explicitly refused to enable calling for this
   * number — already in plain language, safe to show directly. Null means
   * either it works or it just hasn't been tried; don't treat null as
   * broken.
   */
  callingIneligibleReason?: string | null
}

/**
 * Take a number out of this workspace, keeping its history. Nothing changes at
 * Meta. Owner or admin only; refused (409) while a campaign or drip sequence
 * would still send from it.
 */
export async function disconnectWhatsappPhone(
  accountId: string,
  phoneNumberId: string,
): Promise<{ phoneNumberId: string; status: string }> {
  const result = await apiRequest<{ phoneNumberId: string; status: string }>(
    WHATSAPP_ENDPOINTS.DISCONNECT_PHONE_NUMBER,
    { method: "POST", body: JSON.stringify({ accountId, phoneNumberId }) },
  )
  // The set of usable numbers just changed; sender pickers must not offer it.
  numbersChanged()
  return result
}

/** Ask Meta again for a coexistence number's app contacts and chat history. */
export async function retryCoexistenceSync(
  accountId: string,
  phoneNumberId: string,
): Promise<{ phoneNumberId: string; started: boolean; syncError?: string }> {
  return apiRequest(WHATSAPP_ENDPOINTS.COEXISTENCE_SYNC, {
    method: "POST",
    body: JSON.stringify({ accountId, phoneNumberId }),
  })
}

// Meta media metadata (GET /{mediaId}); loose — mirrors Meta's Graph response.
export interface WhatsappMediaMetadata {
  id?: string
  url?: string
  mime_type?: string
  sha256?: string
  file_size?: number
  messaging_product?: string
  [key: string]: unknown
}

// A Meta message template (list/create/update responses); loose — mirrors Meta.
export interface WhatsappTemplate {
  id?: string
  name: string
  status?: string
  category?: string
  language?: string
  components?: TemplateComponent[]
  parameter_format?: "POSITIONAL" | "NAMED"
  [key: string]: unknown
}

export async function addWhatsappPhoneNumber(details: {
  accountId: string
  wabaId: string
  phoneNumber: string
  verifiedName: string
  cc?: string
}): Promise<{ id?: string; data?: { id?: string } }> {
  const result = await apiRequest<{ id?: string; data?: { id?: string } }>(
    WHATSAPP_ENDPOINTS.ADD_PHONE_NUMBER,
    { method: "POST", body: JSON.stringify(details) },
  )
  // The set of numbers just changed; don't let onboarding read a cached "none".
  numbersChanged()
  return result
}

export async function listWhatsappPhoneNumbers(accountId: string): Promise<WhatsappPhoneNumber[]> {
  return apiRequest<WhatsappPhoneNumber[]>(WHATSAPP_ENDPOINTS.LIST_PHONE_NUMBERS(accountId))
}

// Meta returns a success acknowledgement; the result is not consumed beyond
// throw-on-error, so it stays loosely typed.
export async function requestWhatsappVerificationCode(details: {
  accountId: string
  phoneNumberId: string
  codeMethod: "SMS" | "VOICE"
  language?: string
}): Promise<unknown> {
  return apiRequest<unknown>(WHATSAPP_ENDPOINTS.REQUEST_CODE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function verifyWhatsappCode(details: {
  accountId: string
  phoneNumberId: string
  code: string
}): Promise<unknown> {
  return apiRequest<unknown>(WHATSAPP_ENDPOINTS.VERIFY_CODE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function registerWhatsappPhone(details: {
  accountId: string
  wabaId: string
  phoneNumberId: string
  pin: string
}): Promise<unknown> {
  const result = await apiRequest<unknown>(WHATSAPP_ENDPOINTS.REGISTER, {
    method: "POST",
    body: JSON.stringify(details),
  })
  // Registration is exactly what flips a number into `getAvailableWhatsappContexts`.
  numbersChanged()
  return result
}

/**
 * Connect a number Meta already has registered on the Cloud API, without a
 * PIN. Onboarding used to skip registration for such a number and never
 * record it here, so it worked at Meta but was missing from this app.
 */
export async function linkWhatsappPhone(details: {
  accountId: string
  wabaId: string
  phoneNumberId: string
}): Promise<{ phoneNumberId: string; wabaId: string; status: string; coexistence?: boolean }> {
  const result = await apiRequest<{ phoneNumberId: string; wabaId: string; status: string; coexistence?: boolean }>(
    WHATSAPP_ENDPOINTS.LINK_PHONE_NUMBER,
    { method: "POST", body: JSON.stringify(details) },
  )
  numbersChanged()
  return result
}

export async function subscribeWhatsappWaba(details: {
  accountId: string
  wabaId: string
}): Promise<unknown> {
  return apiRequest<unknown>(WHATSAPP_ENDPOINTS.SUBSCRIBE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

/**
 * State of the 24-hour customer-service window for one recipient. Meta only
 * allows free-form messages inside it; outside, an approved template is the only
 * way through. Check this before enabling the composer so the user learns the
 * rule from a disabled input, not a rejected send.
 */
export interface SessionWindow {
  open: boolean
  lastInboundAt: string | null
  expiresAt: string | null
}

export async function getSessionWindow(
  accountId: string,
  phoneNumberId: string,
  to: string
): Promise<SessionWindow> {
  return apiRequest<SessionWindow>(WHATSAPP_ENDPOINTS.SESSION_WINDOW(accountId, phoneNumberId, to))
}

export async function sendWhatsappMessage(details: {
  accountId: string
  phoneNumberId: string
  to: string
  message: string
  /** The WhatsApp id of the message this answers. */
  replyTo?: string
}): Promise<WhatsappSendResult> {
  return sendRequest<WhatsappSendResult>(WHATSAPP_ENDPOINTS.SEND, details)
}

export type WhatsappMediaType = "image" | "video" | "audio" | "document" | "sticker"

/**
 * Uploads a file to the Cloud API and returns its media id.
 *
 * The id is valid for **30 days** and is scoped to the phone number it was
 * uploaded for, so don't cache one across numbers. Body is FormData on purpose
 * — `apiRequest` leaves the Content-Type off so the browser can set the
 * multipart boundary.
 *
 * Size and type are enforced server-side (which sniffs the bytes rather than
 * trusting `File.type`); `lib/media-upload.ts` mirrors the rules so an
 * over-limit file can be refused before the upload starts.
 */
export async function uploadWhatsappMedia(details: {
  accountId: string
  phoneNumberId: string
  type: WhatsappMediaType
  file: File
}): Promise<{ id: string }> {
  const form = new FormData()
  form.append("file", details.file)
  form.append("accountId", details.accountId)
  form.append("phoneNumberId", details.phoneNumberId)
  form.append("type", details.type)
  return apiRequest<{ id: string }>(WHATSAPP_ENDPOINTS.UPLOAD_MEDIA, {
    method: "POST",
    body: form,
    // Long enough for a weak mobile connection, at 50 kB a second.
    timeoutMs: 60_000 + details.file.size / 50,
  })
}

// Either link (public URL) or mediaId — exactly one. caption only for
// image/video/document; filename only for document.
export async function sendWhatsappMedia(details: {
  accountId: string
  phoneNumberId: string
  to: string
  type: WhatsappMediaType
  link?: string
  mediaId?: string
  caption?: string
  filename?: string
  /** Recorded in the chat: the customer sees a voice message. OGG/Opus only. */
  voice?: boolean
  replyTo?: string
}): Promise<WhatsappSendResult> {
  return sendRequest<WhatsappSendResult>(WHATSAPP_ENDPOINTS.SEND_MEDIA, details)
}

export async function sendWhatsappLocation(details: {
  accountId: string
  phoneNumberId: string
  to: string
  latitude: number
  longitude: number
  name?: string
  address?: string
  replyTo?: string
}): Promise<WhatsappSendResult> {
  return sendRequest<WhatsappSendResult>(WHATSAPP_ENDPOINTS.SEND_LOCATION, details)
}

export async function sendWhatsappContact(details: {
  accountId: string
  phoneNumberId: string
  to: string
  name: string
  /** Digits only, country code included. */
  phone: string
  /** Gives the card a "Message" button in place of "Invite to WhatsApp". */
  onWhatsapp: boolean
  replyTo?: string
}): Promise<WhatsappSendResult> {
  return sendRequest<WhatsappSendResult>(WHATSAPP_ENDPOINTS.SEND_CONTACT, details)
}

export interface InteractiveButtonsInput {
  kind: "buttons"
  bodyText: string
  headerText?: string
  footerText?: string
  buttons: { id: string; title: string }[]
}

export interface InteractiveListInput {
  kind: "list"
  bodyText: string
  headerText?: string
  footerText?: string
  buttonText: string
  sections: { title?: string; rows: { id: string; title: string; description?: string }[] }[]
}

export type InteractiveInput = InteractiveButtonsInput | InteractiveListInput

export async function sendWhatsappInteractive(details: {
  accountId: string
  phoneNumberId: string
  to: string
} & InteractiveInput): Promise<WhatsappSendResult> {
  return sendRequest<WhatsappSendResult>(WHATSAPP_ENDPOINTS.SEND_INTERACTIVE, details)
}

export async function getWhatsappMediaMetadata(
  mediaId: string,
  accountId: string
): Promise<WhatsappMediaMetadata> {
  return apiRequest<WhatsappMediaMetadata>(WHATSAPP_ENDPOINTS.MEDIA_METADATA(mediaId, accountId))
}

// Raw media bytes via the authenticated download proxy — the metadata `url`
// and payload URLs are Meta lookaside links the browser can't fetch directly.
// Not routed through apiRequest because the response is binary, not JSON; auth
// rides on the httpOnly cookie via credentials: "include".
export async function fetchWhatsappMediaBlob(mediaId: string, accountId: string): Promise<Blob> {
  const response = await fetch(WHATSAPP_ENDPOINTS.MEDIA_DOWNLOAD(mediaId, accountId), {
    credentials: "include",
  })
  if (!response.ok) {
    throw new ApiError("Media no longer available", response.status)
  }
  return response.blob()
}

export async function sendWhatsappTemplate(details: {
  accountId: string
  phoneNumberId: string
  to: string
  templateName: string
  languageCode: string
  components?: any[]
}): Promise<WhatsappSendResult> {
  return sendRequest<WhatsappSendResult>(WHATSAPP_ENDPOINTS.SEND_TEMPLATE, details)
}

export async function createWhatsappTemplate(details: {
  accountId: string
  wabaId: string
  template: {
    name: string
    category: string
    language: string
    components: any[]
  }
}): Promise<WhatsappTemplate> {
  return apiRequest<WhatsappTemplate>(WHATSAPP_ENDPOINTS.TEMPLATES, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function updateWhatsappTemplate(
  templateId: string,
  details: {
    accountId: string
    category?: string
    components: any[]
    parameter_format?: "POSITIONAL" | "NAMED"
  }
): Promise<WhatsappTemplate> {
  return apiRequest<WhatsappTemplate>(WHATSAPP_ENDPOINTS.UPDATE_TEMPLATE(templateId), {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

/** The AI's fix for a rejected template, checked by the template rules. Nothing is submitted. */
export interface TemplateFix {
  id: string
  name: string
  language: string
  reason: string | null
  /** Meta's reason in plain words. */
  reasonText: string
  /** False when no rewording can make it acceptable (content WhatsApp prohibits), or when categoryBlocked. */
  fixable: boolean
  /** The fix was asked to keep the template's category. */
  keepCategory?: boolean
  /** Asked to keep the category, but the message only works in neededCategory: nothing is fixed. */
  categoryBlocked?: boolean
  neededCategory?: string | null
  explanation: string
  changes: string[]
  /** Whether the fix differs from the rejected template at all. */
  changed: boolean
  original: { category: string; body: string; footer: string | null; examples: string[] }
  fixed: {
    category: string
    body: string
    footer: string | null
    variables: { position: number; name: string; example: string }[]
  }
  /** The whole template with the fix in place, ready to resubmit. */
  components: TemplateComponent[]
  compliance: { riskLevel: "low" | "medium" | "high"; notes: string[] }
}

/** keepCategory: fix it without moving it to another category (a Utility template stays Utility). */
export async function suggestTemplateFix(
  templateId: string,
  accountId: string,
  keepCategory = false,
): Promise<TemplateFix> {
  return apiRequest<TemplateFix>(WHATSAPP_ENDPOINTS.FIX_TEMPLATE(templateId), {
    method: "POST",
    body: JSON.stringify(keepCategory ? { accountId, keepCategory: true } : { accountId }),
    // One AI call, and the backend may try a second provider.
    timeoutMs: 90_000,
  })
}

export async function listWhatsappTemplates(accountId: string, wabaId: string): Promise<WhatsappTemplate[]> {
  return apiRequest<WhatsappTemplate[]>(WHATSAPP_ENDPOINTS.LIST_TEMPLATES(accountId, wabaId))
}

export interface GeneratedTemplateVariable {
  position: number
  name: string
  example: string
}

export interface GeneratedTemplateCompliance {
  passed: boolean
  riskLevel: "low" | "medium" | "high"
  notes: string[]
}

export interface GeneratedTemplate {
  tone: "professional" | "casual" | "promotional"
  name: string
  category: "UTILITY" | "MARKETING"
  language: string
  body: string
  variables: GeneratedTemplateVariable[]
  compliance: GeneratedTemplateCompliance
  components: any[]
}

export interface GenerateTemplatesResponse {
  providers: { draft: string; review: string }
  templates: GeneratedTemplate[]
}

export async function generateWhatsappTemplates(details: {
  accountId: string
  wabaId: string
  prompt: string
  provider?: "anthropic" | "gemini"
}): Promise<GenerateTemplatesResponse> {
  return apiRequest<GenerateTemplatesResponse>(WHATSAPP_ENDPOINTS.GENERATE_TEMPLATE, {
    method: "POST",
    body: JSON.stringify(details),
    // Two LLM round-trips (draft, then compliance review). The backend gives
    // each 55 s (DRAFT_STEP_TIMEOUT_MS), so it answers within ~110 s; waiting
    // less threw away drafts the backend still finished and counted.
    timeoutMs: 120_000,
  })
}

export async function deleteWhatsappTemplate(
  name: string,
  accountId: string,
  wabaId: string
): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(WHATSAPP_ENDPOINTS.DELETE_TEMPLATE(name, accountId, wabaId), {
    method: "DELETE",
  })
}

// Chat inbox
export interface ConversationFilters {
  assigneeId?: string
  unassigned?: boolean
  label?: string
  needsPerson?: boolean
}

// Mirrors the backend Conversation entity (listConversations returns raw rows).
export interface Conversation {
  id: string
  wabaId: string
  phoneNumberId: string
  contactWaId: string
  contactName?: string
  lastMessageAt?: string
  lastMessagePreview?: string
  lastMessageDirection?: "inbound" | "outbound"
  /**
   * Unread **for the signed-in user**, derived from their own read cursor
   * (`conversation_read_state`), not a team-wide counter. Two agents looking at
   * the same conversation can legitimately see different numbers, and one of
   * them opening it no longer clears the other's badge.
   *
   * The one exception is a realtime socket payload, which has no viewer to
   * compute a count for and still carries the legacy shared number.
   */
  unreadCount: number
  assigneeId?: string | null
  assigneeName?: string | null
  /** The customer's labels: the same ones as `Contact.tags`. */
  labels: string[]
  /**
   * When AI auto-reply last handed this chat to the team. The AI stays out of
   * the chat for a day after, unless someone resumes it. Absent from backends
   * before AI auto-reply.
   */
  aiHandoffAt?: string | null
  /**
   * What the AI told the team when it last handed the chat over: what the
   * customer wants. Absent from older backends; null when it wrote none.
   */
  aiHandoffSummary?: string | null
  /**
   * Waiting for a person since: the AI or a chatbot handed it over, and nobody
   * has replied, been assigned or resumed the AI yet.
   */
  needsPersonAt?: string | null
  /** When the signed-in user archived it in their own list. Absent from older backends. */
  archivedAt?: string | null
  createdAt: string
}

export async function getChatConversations(
  accountId: string,
  filters?: ConversationFilters
): Promise<Conversation[]> {
  return apiRequest<Conversation[]>(CHAT_ENDPOINTS.LIST_CONVERSATIONS(accountId, filters))
}

/** `total` is unread messages, `conversations` how many threads they're spread over. */
export interface UnreadTotal {
  total: number
  conversations: number
  /** Unread per business number. Absent from backends before it was added. */
  byPhoneNumber?: Record<string, number>
  /** Chats this user muted (until then) or archived (no end). Absent from older backends. */
  silenced?: { id: string; until: string | null }[]
}

export type MuteFor = "8h" | "1w" | "always" | "off"

/** Only what is sent changes, and only in the signed-in user's own list. */
export async function updateChatSettings(
  conversationId: string,
  accountId: string,
  changes: { pinned?: boolean; archived?: boolean; mute?: MuteFor; markedUnread?: boolean }
): Promise<void> {
  await apiRequest(CHAT_ENDPOINTS.SETTINGS(conversationId), {
    method: "PATCH",
    body: JSON.stringify({ accountId, ...changes }),
  })
}

export interface MessageHit {
  id: string
  conversationId: string
  direction: "inbound" | "outbound"
  text: string
  receivedAt: string
}

/** The newest messages containing this text, in chats the user may open or in just one. */
export async function searchChatMessages(accountId: string, text: string, phoneNumberId: string, conversationId?: string): Promise<MessageHit[]> {
  return apiRequest<MessageHit[]>(CHAT_ENDPOINTS.SEARCH_MESSAGES(accountId, text, phoneNumberId, conversationId))
}

export type SharedKind = "media" | "docs" | "links"
/** How many `listShared` gives at once: fewer means there are no more. */
export const SHARED_PAGE = 60

/** What was shared in one chat, newest first, before the message `before`. */
export async function listShared(conversationId: string, accountId: string, kind: SharedKind, before?: string): Promise<ChatMessage[]> {
  return apiRequest<ChatMessage[]>(CHAT_ENDPOINTS.SHARED(conversationId, accountId, kind, before))
}

/** Blocks the customer in WhatsApp, or unblocks them. */
export async function setChatBlocked(conversationId: string, accountId: string, blocked: boolean): Promise<{ blockedAt: string | null }> {
  return apiRequest(CHAT_ENDPOINTS.BLOCK(conversationId), { method: "POST", body: JSON.stringify({ accountId, blocked }) })
}

/**
 * The signed-in user's unread total. Scoped both ways: to their read cursor and
 * to the conversations their `conversationScope` lets them see, so it can't
 * advertise work they can't open.
 */
export async function getUnreadTotal(accountId: string): Promise<UnreadTotal> {
  return apiRequest<UnreadTotal>(CHAT_ENDPOINTS.UNREAD_TOTAL(accountId))
}

export async function assignConversation(
  conversationId: string,
  accountId: string,
  assigneeId: string
): Promise<Conversation> {
  return apiRequest<Conversation>(CHAT_ENDPOINTS.ASSIGN(conversationId), {
    method: "POST",
    body: JSON.stringify({ accountId, assigneeId }),
  })
}

export interface ReplySuggestions {
  /** Up to three drafts, for the agent to edit and send. */
  suggestions: string[]
  /** Suggestions used this month, this one included. */
  used: number
  /** Monthly allowance; null when unlimited. */
  limit: number | null
}

/**
 * Ask the AI for reply drafts for a conversation. Uses one of the account's
 * monthly AI reply suggestions; a 403 with PLAN_LIMIT_REACHED means none are
 * left this month.
 */
export async function suggestReplies(conversationId: string, accountId: string): Promise<ReplySuggestions> {
  return apiRequest<ReplySuggestions>(CHAT_ENDPOINTS.REPLY_SUGGESTIONS(conversationId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
    // The backend may listen to voice messages for 30s first, then gives each
    // AI provider 25s and may try a second one: the default 20s would abort a
    // result it still produces and counts.
    timeoutMs: 90_000,
  })
}

export const HOURS_WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const
export type Weekday = (typeof HOURS_WEEKDAYS)[number]
/** "HH:MM" 24-hour local time; `end` after `start`. */
export interface OpenRange {
  start: string
  end: string
}
/** A day with no ranges is closed all day. */
export type WeeklyHours = Record<Weekday, OpenRange[]>

export interface AiAutoReplySettings {
  phoneNumberId: string
  enabled: boolean
  /** What the AI may tell customers; it states nothing that isn't here. */
  businessInfo: string
  timeZone: string
  hours: WeeklyHours
  /** Empty means the default below is sent. */
  handoffMessage: string
  defaultHandoffMessage: string
  /** The default sent inside business hours. Missing from an older backend. */
  defaultHandoffMessageDuringHours?: string
  /**
   * Inside business hours, minutes the AI waits for the team before answering
   * (0: right away); null: only outside business hours. Missing from an older backend.
   */
  duringHoursWaitMinutes?: number | null
  /** The waits the backend accepts. Missing from an older backend. */
  duringHoursWaitOptions?: number[]
  /** The online booking page the AI links to; "" for none. Missing from an older backend. */
  bookingUrl?: string
  /**
   * The saved link as a customer booking a week from now would get it: a stay
   * (checkin to checkout) or one date (no checkout), whichever the link takes.
   */
  bookingLinkExample?: {
    url: string
    /** Their dates are in it; when not, the link goes as it is. */
    filled: boolean
    checkin: string
    checkout?: string | null
    adults?: number
  } | null
  /** The AI reads the booking page for the customer's dates and answers from it. Missing from an older backend. */
  bookingLookup?: boolean
  /** Whether the server can read booking pages at all. */
  bookingLookupAvailable?: boolean
  /** False on plans without AI auto-reply (Starter). */
  planAllows: boolean
  /** Websites and PDFs the AI also answers from. Missing from an older backend. */
  sources?: AiKnowledgeSource[]
  /** Characters of text kept from all sources, against maxKnowledgeChars. */
  knowledgeChars?: number
  maxKnowledgeChars?: number
  /** Most characters kept from one website or PDF. */
  maxSourceChars?: number
  maxSources?: number
  /** This month's AI messages; null on a plan without AI auto-reply, missing from an older backend. */
  usage?: AiAutoReplyUsage | null
}

/** AI auto-reply messages this month. */
export interface AiAutoReplyUsage {
  /** All the account's numbers together, against the plan's monthly allowance. */
  used: number
  /** Null when the plan has no monthly cap. */
  limit: number | null
  /** This number: answers sent, and chats handed to the team. */
  replies: number
  handoffs: number
  /** The day the count starts again, YYYY-MM-DD. */
  resetsOn: string
}

/** A website or PDF whose text the AI answers from (the text itself isn't sent). */
export interface AiKnowledgeSource {
  id: string
  kind: "website" | "pdf"
  /** The website's address, or the PDF's file name. */
  name: string
  /** Website pages read, or PDF pages. */
  pages: number
  /** Characters of text kept. */
  chars: number
  /** The text was cut to fit the limit. */
  truncated: boolean
  fetchedAt: string | null
  /** Website photos the AI may send. Missing from an older backend. */
  photos?: number
  /** The AI may send this PDF to customers. Missing from an older backend. */
  sendable?: boolean
  /**
   * The PDF's file was kept, so the AI can send it; false for a PDF uploaded
   * before files were kept. Missing from an older backend.
   */
  canSend?: boolean
}

export type AiAutoReplyInput = Partial<
  Pick<
    AiAutoReplySettings,
    | "enabled"
    | "businessInfo"
    | "timeZone"
    | "hours"
    | "handoffMessage"
    | "duringHoursWaitMinutes"
    | "bookingUrl"
    | "bookingLookup"
  >
>

/** Owners and admins only: an agent gets a 403. */
export async function getAiAutoReply(phoneNumberId: string, accountId: string): Promise<AiAutoReplySettings> {
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.SETTINGS(phoneNumberId, accountId))
}

export async function saveAiAutoReply(
  phoneNumberId: string,
  accountId: string,
  input: AiAutoReplyInput,
): Promise<AiAutoReplySettings> {
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.SAVE(phoneNumberId), {
    method: "PUT",
    body: JSON.stringify({ accountId, ...input }),
  })
}

// Reading a website (up to 10 pages) or a long PDF takes a while: the backend
// allows 30s for a website, so the default 20s would abort a read that works.
const KNOWLEDGE_TIMEOUT_MS = 60_000
// A PDF up to 50 MB is uploaded, read and then has its photos shrunk (up to
// 60s on the server, one at a time): a slow mobile connection needs minutes.
// Giving up early is worse than waiting: the server still saves the PDF, the
// list here isn't updated, and a retry adds it twice. Node's own limit for
// receiving a request is 5 minutes, so wait that long.
const PDF_UPLOAD_TIMEOUT_MS = 300_000

/** Reads the website now; answers with the settings, sources included. */
export async function addAiKnowledgeWebsite(
  phoneNumberId: string,
  accountId: string,
  url: string,
): Promise<AiAutoReplySettings> {
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.ADD_WEBSITE(phoneNumberId), {
    method: "POST",
    body: JSON.stringify({ accountId, url }),
    timeoutMs: KNOWLEDGE_TIMEOUT_MS,
  })
}

/** Keeps the PDF's text (up to 10 MB) and the file, for the AI to send once allowed. */
export async function addAiKnowledgePdf(
  phoneNumberId: string,
  accountId: string,
  file: File,
): Promise<AiAutoReplySettings> {
  const form = new FormData()
  form.append("accountId", accountId)
  form.append("file", file)
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.ADD_PDF(phoneNumberId), {
    method: "POST",
    body: form,
    timeoutMs: PDF_UPLOAD_TIMEOUT_MS,
  })
}

/** Reads a website source again; on failure the old text stays. */
export async function refreshAiKnowledgeSource(
  phoneNumberId: string,
  accountId: string,
  sourceId: string,
): Promise<AiAutoReplySettings> {
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.REFRESH_SOURCE(phoneNumberId, sourceId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
    timeoutMs: KNOWLEDGE_TIMEOUT_MS,
  })
}

/** Lets the AI send a PDF source to customers, or stops it. */
export async function setAiKnowledgeSourceSendable(
  phoneNumberId: string,
  accountId: string,
  sourceId: string,
  sendable: boolean,
): Promise<AiAutoReplySettings> {
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.SOURCE(phoneNumberId, sourceId), {
    method: "PATCH",
    body: JSON.stringify({ accountId, sendable }),
  })
}

export async function removeAiKnowledgeSource(
  phoneNumberId: string,
  accountId: string,
  sourceId: string,
): Promise<AiAutoReplySettings> {
  return apiRequest<AiAutoReplySettings>(AI_AUTO_REPLY_ENDPOINTS.REMOVE_SOURCE(phoneNumberId, sourceId, accountId), {
    method: "DELETE",
  })
}

export interface AiTestMessage {
  from: "customer" | "business"
  text: string
}

export interface AiTestReply {
  /** "handoff": the AI would hand the chat to the team. */
  action: "reply" | "handoff"
  /** For a handoff: the summary the team would see. Missing from an older backend. */
  summary?: string | null
  /** What the customer would get: the reply, or the handoff message. */
  text: string
  /** Whether a real customer writing now would get the AI at all. */
  aiAnswersNow: boolean
  /** Inside business hours: minutes a real customer would wait for the team first. */
  waitMinutes?: number | null
  /**
   * The AI wrote an answer, but it had a number, link or email address your
   * info doesn't, so it handed over instead. Missing from an older backend.
   */
  heldBack?: { kind: "number" | "link" | "email"; value: string } | null
  /** Website photos sent after the reply. Missing from an older backend. */
  photos?: { url: string; alt: string }[]
  /** PDFs sent after the photos, by file name. Missing from an older backend. */
  files?: { name: string }[]
  /**
   * Live availability for this message: "found" when the AI answered from the
   * booking page, "off" when it wasn't asked to, else why the page wasn't read.
   */
  liveAvailability?:
    | "found"
    | "off"
    | "no-dates"
    | "link-without-dates"
    | "unavailable"
    | "busy"
    | "blocked"
    | "refused"
    | "failed"
  /** "Checking availability now…", sent before the answer while the page was read. */
  checking?: string | null
}

/** What the AI read on the booking page in a lookup test. */
export interface AiBookingLookupTest {
  /** The page, with the sample booking's dates in it. */
  url: string
  checkin: string
  checkout: string | null
  adults: number | null
  ok: boolean
  reason: "unavailable" | "busy" | "blocked" | "refused" | "failed" | null
  /** The start of the page text the AI reads. */
  text: string | null
}

/** Reads the booking page (the form's link, else the saved one) as the AI would. */
export async function testAiBookingLookup(
  phoneNumberId: string,
  accountId: string,
  bookingUrl?: string,
): Promise<AiBookingLookupTest> {
  return apiRequest<AiBookingLookupTest>(AI_AUTO_REPLY_ENDPOINTS.TEST_BOOKING_LOOKUP(phoneNumberId), {
    method: "POST",
    body: JSON.stringify({ accountId, ...(bookingUrl !== undefined ? { bookingUrl } : {}) }),
    // Opening the page takes the backend up to 30s.
    timeoutMs: 60_000,
  })
}

/**
 * What the AI would answer this chat, from the form's values (saved or not)
 * and the saved websites and PDFs. Nothing is sent to WhatsApp.
 */
export async function testAiAutoReply(
  phoneNumberId: string,
  accountId: string,
  input: Omit<AiAutoReplyInput, "enabled"> & { messages: AiTestMessage[] },
): Promise<AiTestReply> {
  return apiRequest<AiTestReply>(AI_AUTO_REPLY_ENDPOINTS.TEST(phoneNumberId), {
    method: "POST",
    body: JSON.stringify({ accountId, ...input }),
    // The backend gives the model up to 25s, and may try a second one; with
    // live availability it reads the booking page (up to 30s) and asks again.
    timeoutMs: 120_000,
  })
}

/** One tag the AI may add, and what it means. The AI reads the meaning. */
export interface AiTagDefinition {
  name: string
  meaning: string
}

/** AI tagging for one number. */
export interface AiTagSettings {
  phoneNumberId: string
  enabled: boolean
  tags: AiTagDefinition[]
  /** Nothing saved yet: `tags` are suggestions. */
  suggested: boolean
  /** False on plans without AI tagging (Starter). */
  planAllows: boolean
  /** This month's checks for the whole account; null on a plan without AI tagging. */
  usage: { used: number; limit: number | null; resetsOn: string } | null
  maxTags: number
  maxTagNameChars: number
  maxTagMeaningChars: number
}

/** Owners and admins only: an agent gets a 403. */
/** Whether the account owner gets the Monday email on what the AI did last week. */
export interface AiWeeklySummarySetting {
  enabled: boolean
}

export async function getAiWeeklySummary(accountId: string): Promise<AiWeeklySummarySetting> {
  return apiRequest<AiWeeklySummarySetting>(AI_WEEKLY_SUMMARY_ENDPOINTS.SETTING(accountId))
}

export async function saveAiWeeklySummary(accountId: string, enabled: boolean): Promise<AiWeeklySummarySetting> {
  return apiRequest<AiWeeklySummarySetting>(AI_WEEKLY_SUMMARY_ENDPOINTS.SAVE, {
    method: "PUT",
    body: JSON.stringify({ accountId, enabled }),
  })
}

export async function getAiTags(phoneNumberId: string, accountId: string): Promise<AiTagSettings> {
  return apiRequest<AiTagSettings>(AI_TAGS_ENDPOINTS.SETTINGS(phoneNumberId, accountId))
}

export async function saveAiTags(
  phoneNumberId: string,
  accountId: string,
  input: { enabled?: boolean; tags?: AiTagDefinition[] },
): Promise<AiTagSettings> {
  return apiRequest<AiTagSettings>(AI_TAGS_ENDPOINTS.SAVE(phoneNumberId), {
    method: "PUT",
    body: JSON.stringify({ accountId, ...input }),
  })
}

/** Which of the tags (the form's, saved or not) a message would get. Nothing is tagged. */
export async function testAiTags(
  phoneNumberId: string,
  accountId: string,
  input: { text: string; tags: AiTagDefinition[] },
): Promise<{ tags: string[] }> {
  return apiRequest<{ tags: string[] }>(AI_TAGS_ENDPOINTS.TEST(phoneNumberId), {
    method: "POST",
    body: JSON.stringify({ accountId, ...input }),
    // The backend gives the model 20s, and may try a second one.
    timeoutMs: 60_000,
  })
}

/** A tag the AI added to the contact in a chat. */
export interface ConversationAiTag {
  tag: string
  createdAt: string
}

/** Newest first. */
export async function getConversationAiTags(conversationId: string, accountId: string): Promise<ConversationAiTag[]> {
  return apiRequest<ConversationAiTag[]>(CHAT_ENDPOINTS.AI_TAGS(conversationId, accountId))
}

export async function unassignConversation(
  conversationId: string,
  accountId: string
): Promise<Conversation> {
  return apiRequest<Conversation>(CHAT_ENDPOINTS.UNASSIGN(conversationId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/** Lift the AI auto-reply's day-long pause after it handed this chat over. */
export async function resumeAiAutoReply(
  conversationId: string,
  accountId: string
): Promise<Conversation> {
  return apiRequest<Conversation>(CHAT_ENDPOINTS.RESUME_AI(conversationId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// Labels are stored lowercased server-side — send raw.
export async function addConversationLabel(
  conversationId: string,
  accountId: string,
  label: string
): Promise<Conversation> {
  return apiRequest<Conversation>(CHAT_ENDPOINTS.ADD_LABEL(conversationId), {
    method: "POST",
    body: JSON.stringify({ accountId, label }),
  })
}

export async function removeConversationLabel(
  conversationId: string,
  accountId: string,
  label: string
): Promise<Conversation> {
  return apiRequest<Conversation>(CHAT_ENDPOINTS.REMOVE_LABEL(conversationId, label, accountId), {
    method: "DELETE",
  })
}

export interface ConversationNote {
  id: string
  conversationId: string
  authorId: string
  authorName: string
  body: string
  createdAt: string
}

export async function getConversationNotes(
  conversationId: string,
  accountId: string
): Promise<ConversationNote[]> {
  return apiRequest<ConversationNote[]>(CHAT_ENDPOINTS.LIST_NOTES(conversationId, accountId))
}

export async function addConversationNote(
  conversationId: string,
  accountId: string,
  body: string
): Promise<ConversationNote> {
  return apiRequest<ConversationNote>(CHAT_ENDPOINTS.ADD_NOTE(conversationId), {
    method: "POST",
    body: JSON.stringify({ accountId, body }),
  })
}

export async function deleteConversationNote(
  conversationId: string,
  accountId: string,
  noteId: string
): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(CHAT_ENDPOINTS.DELETE_NOTE(conversationId, noteId, accountId), {
    method: "DELETE",
  })
}

// Team management
export type TeamRole = "owner" | "admin" | "agent"

/**
 * How much of the shared inbox a member can see.
 *
 * - `all` — every conversation on the account.
 * - `unassigned_and_own` — the queue plus what's assigned to them.
 * - `own` — only their own assignments.
 *
 * Only meaningful for an **agent**: the server resolves an admin (and the
 * owner) to `all` regardless of what's stored, so don't offer the choice for
 * them — it would be a setting that silently does nothing.
 */
export type ConversationScope = "all" | "unassigned_and_own" | "own"

/**
 * Which WhatsApp numbers a member can switch to and act on — orthogonal to
 * `ConversationScope` (that's *which conversations* on a number; this is
 * *which numbers* at all). `"all"` tracks every number the account ever
 * connects, future ones included. A list is phoneNumberIds, exactly.
 *
 * The backend's wire value is `string[] | null` (`null` = every number);
 * `"all"` is this client's nicer name for that `null`, converted at the
 * wire boundary by {@link numberAccessToWire} on the way out. On the way in,
 * a raw `null`/absent value is handled the same as `"all"` by every reader
 * here (`!access`, `?? "all"`) without needing a matching fromWire step.
 */
export type NumberAccess = "all" | string[]

function numberAccessToWire(access: NumberAccess | undefined): string[] | null | undefined {
  if (access === undefined) return undefined
  return access === "all" ? null : access
}

export interface TeamOwner {
  userId: string
  name: string
  email: string
  role: "owner"
}

export interface TeamMember {
  id: string
  userId: string
  name: string
  email: string
  role: "admin" | "agent"
  /** Resolved, not raw: an admin always comes back as `all`. */
  conversationScope: ConversationScope
  /** Resolved, not raw: an admin always comes back as `"all"`. Wire `null` reads the same way. */
  numberAccess?: NumberAccess | null
  createdAt: string
}

export interface TeamMembersResponse {
  owner: TeamOwner | null
  members: TeamMember[]
}

export async function getTeamMembers(accountId: string): Promise<TeamMembersResponse> {
  return apiRequest<TeamMembersResponse>(TEAM_ENDPOINTS.LIST_MEMBERS(accountId))
}

// Backend's addMember returns the member without `createdAt` (only listMembers
// includes it), so the response is TeamMember minus that field.
export type AddedTeamMember = Omit<TeamMember, "createdAt">

/**
 * Adds someone who already has an account here. For an address that doesn't yet,
 * create an invite instead — `addTeamMember` 404s on an unknown email.
 */
export async function addTeamMember(
  accountId: string,
  email: string,
  role: "admin" | "agent" = "agent",
  conversationScope?: ConversationScope,
  numberAccess?: NumberAccess
): Promise<AddedTeamMember> {
  return apiRequest<AddedTeamMember>(TEAM_ENDPOINTS.ADD_MEMBER, {
    method: "POST",
    body: JSON.stringify({
      accountId,
      email,
      role,
      ...(conversationScope ? { conversationScope } : {}),
      ...(numberAccess !== undefined ? { numberAccess: numberAccessToWire(numberAccess) } : {}),
    }),
  })
}

/**
 * Patches role, inbox scope, and/or number access. All optional server-side,
 * so pass only what changed — sending a scope or number restriction alongside
 * a promotion to `admin` is harmless but pointless, since an admin resolves
 * to `all`/every-number either way.
 */
export async function updateTeamMember(
  memberId: string,
  accountId: string,
  changes: { role?: "admin" | "agent"; conversationScope?: ConversationScope; numberAccess?: NumberAccess }
): Promise<{ id: string; role: "admin" | "agent"; conversationScope: ConversationScope; numberAccess?: NumberAccess | null }> {
  const { role, conversationScope, numberAccess } = changes
  return apiRequest<{
    id: string
    role: "admin" | "agent"
    conversationScope: ConversationScope
    numberAccess?: NumberAccess | null
  }>(TEAM_ENDPOINTS.UPDATE_MEMBER(memberId), {
    method: "PATCH",
    body: JSON.stringify({
      accountId,
      role,
      conversationScope,
      ...(numberAccess !== undefined ? { numberAccess: numberAccessToWire(numberAccess) } : {}),
    }),
  })
}

// Customer API keys

/** Per-minute request ceilings: free 60, starter 300, pro 1200, enterprise 6000. */
export type ApiKeyTier = "free" | "starter" | "pro" | "enterprise"

export interface ApiKey {
  id: string
  name: string
  /** First characters of the key — enough to recognise it, useless as a credential. */
  prefix: string
  tier: ApiKeyTier
  /** Effective ceiling: the override if set, else the tier's limit. */
  rateLimitPerMin: number
  /** The raw override, or null when the key just follows its tier. */
  rateLimitOverride: number | null
  revokedAt: string | null
  expiresAt: string | null
  lastUsedAt: string | null
  createdAt: string
}

/**
 * The create response — the **only** place the key itself exists. Only its hash
 * is stored, so it can never be shown again; offer it for copying now or the
 * customer has to mint another.
 */
export interface CreatedApiKey {
  id: string
  name: string
  key: string
  prefix: string
  tier: ApiKeyTier
  rateLimitPerMin: number
  expiresAt: string | null
  createdAt: string
}

/** One row of the per-endpoint usage table. Named so callers can type columns. */
export interface ApiUsageEndpoint {
  path: string
  method: string
  requests: number
  errors: number
  rateLimited: number
  avgDurationMs: number
}

export interface ApiUsageSummary {
  endpoints: ApiUsageEndpoint[]
  totalRequests: number
}

/**
 * Mints a key. `rateLimitPerMin` overrides the tier ceiling; **0 is honoured as
 * zero**, which is the deliberate way to park a key without revoking it — omit
 * the field entirely to follow the tier instead.
 */
export async function createApiKey(details: {
  accountId: string
  name: string
  tier?: ApiKeyTier
  rateLimitPerMin?: number
  expiresAt?: string
}): Promise<CreatedApiKey> {
  return apiRequest<CreatedApiKey>(API_KEYS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listApiKeys(accountId: string): Promise<ApiKey[]> {
  return apiRequest<ApiKey[]>(API_KEYS_ENDPOINTS.LIST(accountId))
}

/** Request counts, errors and throttling per endpoint. Account-wide, not per key. */
export async function getApiUsage(
  accountId: string,
  from?: string,
  to?: string,
  limit?: number
): Promise<ApiUsageSummary> {
  return apiRequest<ApiUsageSummary>(API_KEYS_ENDPOINTS.USAGE(accountId, from, to, limit))
}

/**
 * Revokes a key. Idempotent, and deliberately not a delete: deleting one
 * orphans its usage history and frees the hash to be minted again.
 */
export async function revokeApiKey(
  keyId: string,
  accountId: string
): Promise<{ id: string; prefix: string; revokedAt: string | null }> {
  return apiRequest<{ id: string; prefix: string; revokedAt: string | null }>(
    API_KEYS_ENDPOINTS.REVOKE(keyId, accountId),
    { method: "DELETE" }
  )
}

export type InviteStatus = "pending" | "accepted" | "revoked" | "expired"

export interface TeamInvite {
  id: string
  email: string
  role: "admin" | "agent"
  conversationScope: ConversationScope
  /** Raw, not resolved — an admin invite's is meaningless; wire `null`/absent means `"all"`. */
  numberAccess?: NumberAccess | null
  status: InviteStatus
  expiresAt: string
  acceptedAt: string | null
  revokedAt: string | null
  createdAt: string
}

/**
 * The create response — the **only** time the token exists in readable form.
 * Only its hash is stored, so a database dump isn't a set of working
 * invitations, and it can never be fetched again. Offer it for copying at this
 * moment or it's gone.
 */
export interface CreatedTeamInvite {
  id: string
  email: string
  role: "admin" | "agent"
  conversationScope: ConversationScope
  /** Raw, not resolved — an admin invite's is meaningless; wire `null`/absent means `"all"`. */
  numberAccess?: NumberAccess | null
  expiresAt: string
  token: string
}

/**
 * Invites someone by email whether or not they've signed up here — unlike
 * `addTeamMember`, which 404s on an unknown address. Creating one supersedes
 * any live invite to the same address, so two valid links can't coexist.
 * They expire in seven days.
 */
export async function createTeamInvite(details: {
  accountId: string
  email: string
  role?: "admin" | "agent"
  conversationScope?: ConversationScope
  numberAccess?: NumberAccess
}): Promise<CreatedTeamInvite> {
  const { numberAccess, ...rest } = details
  return apiRequest<CreatedTeamInvite>(TEAM_ENDPOINTS.CREATE_INVITE, {
    method: "POST",
    body: JSON.stringify({
      ...rest,
      ...(numberAccess !== undefined ? { numberAccess: numberAccessToWire(numberAccess) } : {}),
    }),
  })
}

export async function listTeamInvites(accountId: string): Promise<TeamInvite[]> {
  return apiRequest<TeamInvite[]>(TEAM_ENDPOINTS.LIST_INVITES(accountId))
}

/** Marks rather than deletes: "who was invited, and what happened" stays answerable. */
export async function revokeTeamInvite(
  inviteId: string,
  accountId: string
): Promise<{ id: string; status: InviteStatus }> {
  return apiRequest<{ id: string; status: InviteStatus }>(
    TEAM_ENDPOINTS.REVOKE_INVITE(inviteId, accountId),
    { method: "DELETE" }
  )
}

export interface AcceptedTeamInvite {
  accountId: string
  /** The joined team's name; absent from a backend older than the field. */
  accountName?: string | null
  role: "admin" | "agent"
  conversationScope: ConversationScope
  /** Resolved, not raw: an admin always comes back as `"all"`. Wire `null` reads the same way. */
  numberAccess?: NumberAccess | null
}

/**
 * Redeems an invite as the signed-in user, and only for the invited address.
 *
 * Every rejection comes back with the same message on purpose — expired,
 * revoked, already used, unknown and wrong-address are indistinguishable, so a
 * stale link can't be used to learn about an account. Don't try to explain
 * *why* one failed.
 */
export async function acceptTeamInvite(
  token: string
): Promise<AcceptedTeamInvite> {
  return apiRequest<AcceptedTeamInvite>(TEAM_ENDPOINTS.ACCEPT_INVITE, {
    method: "POST",
    body: JSON.stringify({ token }),
  })
}

/** What an invitation code is for, before anyone signs in (the /invite page). */
export interface TeamInvitePreview {
  id: string
  email: string
  teamName: string | null
  inviterName: string | null
  role: "admin" | "agent"
  expiresAt: string
  /** Whether `email` already has an account — sign in, rather than sign up. */
  hasAccount: boolean
}

/** Unauthenticated. Fails with the same generic message as accepting does. */
export async function previewTeamInvite(token: string): Promise<TeamInvitePreview> {
  return apiRequest<TeamInvitePreview>(TEAM_ENDPOINTS.PREVIEW_INVITE, {
    method: "POST",
    body: JSON.stringify({ token }),
  })
}

/** A live invite addressed to the signed-in user, joinable without the code. */
export interface MyTeamInvite {
  id: string
  teamName: string | null
  inviterName: string | null
  role: "admin" | "agent"
  expiresAt: string
}

export async function listMyTeamInvites(): Promise<MyTeamInvite[]> {
  return apiRequest<MyTeamInvite[]>(TEAM_ENDPOINTS.MY_INVITES)
}

export async function acceptMyTeamInvite(inviteId: string): Promise<AcceptedTeamInvite> {
  return apiRequest<AcceptedTeamInvite>(TEAM_ENDPOINTS.ACCEPT_MY_INVITE(inviteId), {
    method: "POST",
  })
}

export async function deleteTeamMember(memberId: string, accountId: string): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(TEAM_ENDPOINTS.DELETE_MEMBER(memberId, accountId), {
    method: "DELETE",
  })
}

// One stored WhatsApp message/status event. `payload` is the raw Meta message
// JSON (many shapes by messageType), consumed polymorphically by the renderer,
// so it stays `any` — the envelope around it is typed.
export interface ChatMessage {
  id: string
  wabaId: string
  phoneNumberId: string
  direction: "inbound" | "outbound" | "status"
  waMessageId?: string
  from?: string
  recipientId?: string
  messageType?: string
  status?: string
  errorCode?: number | null
  errorTitle?: string | null
  payload: any
  conversationId?: string
  receivedAt: string
}

export async function getChatMessages(
  conversationId: string,
  accountId: string,
  before?: string,
  limit?: number
): Promise<ChatMessage[]> {
  return apiRequest<ChatMessage[]>(CHAT_ENDPOINTS.LIST_MESSAGES(conversationId, accountId, before, limit))
}

/**
 * Also shows the customer blue ticks. `previousReadAt` is how far this person
 * had read before, null when they never opened the chat; an older backend
 * leaves it out.
 */
export async function markChatConversationRead(
  conversationId: string,
  accountId: string
): Promise<Conversation & { previousReadAt?: string | null }> {
  return apiRequest(CHAT_ENDPOINTS.MARK_READ(conversationId, accountId), {
    method: "POST",
  })
}

/** Our emoji on a message of the customer's; an empty one takes it back. */
export async function reactToMessage(conversationId: string, messageId: string, accountId: string, emoji: string): Promise<void> {
  await apiRequest(CHAT_ENDPOINTS.REACT(conversationId, messageId), {
    method: "POST",
    body: JSON.stringify({ accountId, emoji }),
  })
}

export interface ForwardResult {
  conversationId: string
  sent: boolean
  code?: string
  message?: string
}

/** Up to five chats. One that fails doesn't stop the others. */
export async function forwardMessage(
  conversationId: string,
  messageId: string,
  accountId: string,
  conversationIds: string[],
  /** The message it answers. To one chat only. */
  replyTo?: string
): Promise<ForwardResult[]> {
  // A video goes down once, up again, then out to each chat.
  return sendRequest<ForwardResult[]>(CHAT_ENDPOINTS.FORWARD(conversationId, messageId), { accountId, conversationIds, ...(replyTo && { replyTo }) }, 120_000)
}

/** A sticker or place that can be sent again, by forwarding its message. */
export interface ReusableMessage<T> {
  id: string
  conversationId: string
  content: T
}
export type ReusableSticker = ReusableMessage<{ id?: string }>
export type ReusablePlace = ReusableMessage<{ latitude: number | string; longitude: number | string; name?: string; address?: string }>

export const listStickers = (accountId: string, phoneNumberId: string) =>
  apiRequest<ReusableSticker[]>(CHAT_ENDPOINTS.REUSABLE(accountId, phoneNumberId, "sticker"))

export const listSentPlaces = (accountId: string, phoneNumberId: string) =>
  apiRequest<ReusablePlace[]>(CHAT_ENDPOINTS.REUSABLE(accountId, phoneNumberId, "location"))

/** For the signed-in user alone; the rest of the team doesn't see it. */
export async function starMessage(conversationId: string, messageId: string, accountId: string, starred: boolean): Promise<void> {
  await apiRequest(CHAT_ENDPOINTS.STAR(conversationId, messageId), {
    method: "PATCH",
    body: JSON.stringify({ accountId, starred }),
  })
}

export interface StarredHit extends MessageHit {
  /** The kind of message, for one without words. */
  type: string | null
}

export async function listStarredMessages(accountId: string, phoneNumberId: string, conversationId?: string): Promise<StarredHit[]> {
  return apiRequest<StarredHit[]>(CHAT_ENDPOINTS.STARRED(accountId, phoneNumberId, conversationId))
}

export async function getMessageInfo(
  conversationId: string,
  messageId: string,
  accountId: string
): Promise<{ sentAt: string; deliveredAt: string | null; readAt: string | null; playedAt?: string | null }> {
  return apiRequest(CHAT_ENDPOINTS.MESSAGE_INFO(conversationId, messageId, accountId))
}

/** Two AI models get a turn on a long one. */
export const transcribeVoice = (conversationId: string, messageId: string, accountId: string) =>
  apiRequest<{ transcript: string }>(CHAT_ENDPOINTS.TRANSCRIPT(conversationId, messageId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
    timeoutMs: 90_000,
    noAnswer: "This is taking too long. Try again in a minute.",
  })

export interface LinkPreview {
  url: string
  title: string
  description: string
  site: string
  /** A data: address, so the site never sees who reads the chat. */
  image: string | null
}

export const getLinkPreview = async (conversationId: string, messageId: string, accountId: string, signal?: AbortSignal) =>
  (await apiRequest<{ preview: LinkPreview | null }>(CHAT_ENDPOINTS.LINK_PREVIEW(conversationId, messageId, accountId), { signal })).preview

export const expandMapLink = async (url: string, signal?: AbortSignal) =>
  (await apiRequest<{ url: string }>(CHAT_ENDPOINTS.MAP_LINK(url), { signal })).url

/** Shows the customer "typing…" for up to 25 seconds, or until a message goes out. */
export async function sendTyping(conversationId: string, accountId: string): Promise<void> {
  await apiRequest(CHAT_ENDPOINTS.TYPING(conversationId, accountId), { method: "POST" })
}

// Automation rules
/**
 * Automation is a rule engine: one trigger, optional conditions, an ordered
 * list of actions. These mirror the zod schemas in the backend's
 * `src/automation/automation-rules.ts` — that file validates every write, so a
 * shape not expressible here is a 400, and a shape it accepts but we don't
 * model is a rule our UI can't display. Keep the two in step.
 *
 * (This replaced the old keyword/reply columns, which the rule-engine migration
 * dropped. There is no compatibility mode: the server no longer understands
 * `matchType`/`replyText`.)
 */
export type AutomationTrigger =
  /** `any` fires on every inbound text — the catch-all, usually lowest priority. */
  | { type: "keyword"; matchType: "exact" | "contains" | "any"; keywords: string[] }
  /** Empty `buttonIds` = any button reply. Ids are the payload ids Meta echoes back. */
  | { type: "button"; buttonIds: string[] }
  | { type: "new_contact" }
  | { type: "tag_added"; tag: string }
  /** Hours since our last outbound with no inbound after it. Server caps at 720 (30 days). */
  | { type: "no_reply"; hours: number }
  /**
   * First message of a chat started from a Click-to-WhatsApp ad. Empty `adKeys`
   * = any ad; otherwise `adKey`s from `listAds`. Tried before keyword and
   * button rules for that message.
   */
  | { type: "ad_click"; adKeys: string[] }
  /**
   * An order on a connected Shopify/WooCommerce store was placed, shipped or
   * cancelled — live changes only, never the history a new connection pulls
   * in. Empty `platforms` = any store. Fires once per order and event, and
   * skips opted-out shoppers.
   */
  | {
      type: "store_order"
      event: StoreOrderEvent
      platforms: StorePlatform[]
    }
  /**
   * A payment link sent from this number was paid (Razorpay). Fires once per
   * link. Its actions can use {{payment.amount}} and {{payment.description}}.
   */
  | { type: "payment_received" }

export type StoreOrderEvent = "placed" | "fulfilled" | "cancelled"

export type AutomationTriggerType = AutomationTrigger["type"]

/**
 * Evaluated against the contact + the triggering message, in memory. Narrower
 * than segment rules on purpose: those compile to SQL and can ask about history,
 * which would mean a query per inbound message.
 */
export type AutomationCondition =
  | { type: "tag"; operator: "has" | "not_has"; value: string }
  | {
      type: "attribute"
      key: string
      operator: "equals" | "not_equals" | "contains" | "exists" | "not_exists"
      value?: string
    }
  | { type: "opted_in"; value: boolean }
  | { type: "text"; operator: "contains" | "equals" | "not_contains"; value: string }

export interface AutomationConditions {
  combinator: "and" | "or"
  conditions: AutomationCondition[]
}

/** What a template send needs: a send_template action, or send_text's closed-window fallback. */
export interface TemplateActionFields {
  templateName: string
  templateLanguage: string
  parameters?: string[]
  headerMedia?: TemplateHeaderMedia
  /** Value for the template's text-header variable ("Hi {{1}},"), when it has one. */
  headerText?: string
  /** One value per URL button whose link ends in a variable, in button order. */
  buttonParameters?: string[]
}

/**
 * Executed in order, each independently fallible — one failing action does not
 * abort the rest. `start_flow` is how a rule branches: the flow engine owns the
 * graph walk, automation deliberately doesn't duplicate it.
 */
export type AutomationAction =
  /**
   * Supports {{name}}, {{waId}}, {{attributes.key}} — same tokens as campaigns.
   * `fallbackTemplate` is sent instead when the contact's 24-hour window has
   * closed, where WhatsApp refuses free text.
   */
  | { type: "send_text"; text: string; fallbackTemplate?: TemplateActionFields }
  | ({ type: "send_template" } & TemplateActionFields)
  | { type: "add_tag"; tag: string }
  | { type: "remove_tag"; tag: string }
  | { type: "set_attribute"; key: string; value: string }
  | { type: "assign_agent"; agentUserId: string; agentName?: string }
  | { type: "start_flow"; flowId: string }
  | { type: "call_webhook"; url: string; includeContact?: boolean }
  /**
   * A Razorpay payment link on the business's own account, sent as a "Pay now"
   * button. Free-form, so it only goes out inside the 24-hour window. `amount`
   * is rupees ("499", "1,499.50") or a token such as {{attributes.due}}.
   */
  | {
      type: "send_payment_link"
      amount: string
      description: string
      message?: string
      buttonText?: string
      expiresInHours?: number
    }

export interface AutomationRuleDetails {
  accountId: string
  wabaId: string
  phoneNumberId: string
  name: string
  trigger: AutomationTrigger
  /** Omitted or null = fire whenever the trigger matches. */
  conditions?: AutomationConditions | null
  actions: AutomationAction[]
  isActive?: boolean
  /** Lower runs first; only the first matching rule fires per event. 0–1000. */
  priority?: number
}

/**
 * A persisted rule: the input fields (minus the accountId relation) plus the
 * server-assigned id, timestamps, and `triggerType` — denormalized out of
 * `trigger` server-side so the engine can load only the rules an event could
 * possibly fire. Read `trigger.type`; `triggerType` is the same value and exists
 * for the index.
 */
export interface AutomationRule extends Omit<AutomationRuleDetails, "accountId"> {
  id: string
  triggerType: AutomationTriggerType
  isActive: boolean
  priority: number
  createdAt: string
  updatedAt: string
}

export async function createAutomationRule(details: AutomationRuleDetails): Promise<AutomationRule> {
  return apiRequest<AutomationRule>(AUTOMATION_ENDPOINTS.CREATE_RULE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listAutomationRules(accountId: string): Promise<AutomationRule[]> {
  return apiRequest<AutomationRule[]>(AUTOMATION_ENDPOINTS.LIST_RULES(accountId))
}

export async function updateAutomationRule(
  ruleId: string,
  details: { accountId: string } & Partial<Omit<AutomationRuleDetails, "accountId">>
): Promise<AutomationRule> {
  return apiRequest<AutomationRule>(AUTOMATION_ENDPOINTS.UPDATE_RULE(ruleId), {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

export async function deleteAutomationRule(ruleId: string, accountId: string): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(AUTOMATION_ENDPOINTS.DELETE_RULE(ruleId, accountId), {
    method: "DELETE",
  })
}

// Analytics
export interface AnalyticsRates {
  deliveryRate: number
  readRate: number
  replyRate: number
  /**
   * Unique recipients who clicked / sent. Only meaningful for a campaign that
   * tracked its links — one without them reports 0%, which is honest rather
   * than missing: a plain URL in a message is genuinely invisible to us.
   */
  clickRate: number
  failureRate: number
}

export interface AnalyticsOverview {
  range: { from: string; to: string }
  campaigns: {
    total: number
    /**
     * Every status gets a bucket. The backend counts these against a `COUNT(*)`
     * total, so a status missing here appears nowhere while still inflating the
     * total — the numbers stop adding up rather than obviously breaking.
     */
    byStatus: {
      scheduled: number
      running: number
      paused: number
      completed: number
      cancelled: number
    }
  }
  recipients: {
    totalRecipients: number
    sentCount: number
    deliveredCount: number
    readCount: number
    failedCount: number
    skippedCount: number
    repliedCount: number
    /** Unique recipients who clicked a tracked link. */
    clickedCount: number
  }
  rates: AnalyticsRates
  messaging: { inbound: number; outbound: number }
  /** Ranged on when each sale happened, not when it was reported. */
  revenue: RevenueSummary
}

export interface CampaignTimelinePoint {
  bucket: string
  sent: number
  delivered: number
  read: number
  replied: number
}

export interface CampaignAnalytics {
  campaign: Campaign
  rates: AnalyticsRates
  interval: "hour" | "day"
  timeline: CampaignTimelinePoint[]
  /**
   * Money for this campaign. `cost` comes from the `message_cost` table joined
   * to recipients by wamid (moved off `wallet_entry` 2026-10-10, when flat
   * pricing shipped) — what it actually cost when it ran, never re-priced at
   * today's rates, because rates move and re-pricing an old campaign restates
   * history.
   */
  revenue: {
    conversions: number
    revenueMicros: string
    revenue: number
    currency: string
    costMicros: string
    cost: number
    /**
     * Revenue per unit of message cost. **Null rather than 0** when nothing was
     * charged — a campaign that cost nothing has no return to compute, and a 0
     * would sort it below a profitable one.
     */
    roas: number | null
    netMicros: string
  }
}

export interface MessagingPoint {
  bucket: string
  inbound: number
  outbound: number
}

export interface MessagingAnalytics {
  range: { from: string; to: string }
  interval: "hour" | "day"
  points: MessagingPoint[]
}

/** `phoneNumberId` narrows to one number; omitted, the whole account. Revenue stays account-wide. */
export async function getAnalyticsOverview(
  accountId: string,
  from?: string,
  to?: string,
  phoneNumberId?: string
): Promise<AnalyticsOverview> {
  return apiRequest<AnalyticsOverview>(ANALYTICS_ENDPOINTS.OVERVIEW(accountId, from, to, phoneNumberId))
}

export async function getCampaignAnalytics(
  campaignId: string,
  accountId: string,
  interval?: "hour" | "day"
): Promise<CampaignAnalytics> {
  return apiRequest<CampaignAnalytics>(ANALYTICS_ENDPOINTS.CAMPAIGN(campaignId, accountId, interval))
}

export async function getMessagingAnalytics(
  accountId: string,
  from?: string,
  to?: string,
  interval?: "hour" | "day",
  phoneNumberId?: string
): Promise<MessagingAnalytics> {
  return apiRequest<MessagingAnalytics>(ANALYTICS_ENDPOINTS.MESSAGING(accountId, from, to, interval, phoneNumberId))
}

// Drip sequences
/**
 * A media header on a template send. Most approved marketing templates have
 * one, and until the backend accepted this they were unusable here.
 *
 * `link` XOR `mediaId` — sending both is a 400, as is sending neither. `link`
 * may contain the same `{{name}}` / `{{attributes.key}}` tokens as body
 * parameters, which is how a per-recipient image works; a campaign freezes them
 * at creation, a drip resolves them at send time. `filename` is documents only
 * (Meta ignores it elsewhere, which reads as the filename silently failing).
 */
export interface TemplateHeaderMedia {
  type: "image" | "video" | "document"
  link?: string
  mediaId?: string
  filename?: string
}

export interface DripStep {
  delayHours: number
  templateName: string
  templateLanguage: string
  templateParameters?: string[]
  headerMedia?: TemplateHeaderMedia
  /** Value for the template's text-header variable ("Hi {{1}},"), when it has one. */
  headerText?: string
  /** One value per URL button whose link ends in a variable, in button order. */
  buttonParameters?: string[]
}

/**
 * What ends an enrollment before its last step. An empty list means run to
 * completion regardless, which is the old behaviour and stays the default.
 *
 * Without one of these, a sequence keeps sending on schedule to someone who
 * already answered — read as being spammed by a bot that isn't listening, and
 * every step after the reply is a charged message with negative value.
 */
export type DripExitCondition =
  | { type: "reply" }
  /** Omit `buttonId` to exit on any button tap. */
  | { type: "button_click"; buttonId?: string }
  | { type: "tag_added"; tag: string }
  | { type: "tag_removed"; tag: string }

/**
 * Why an enrollment stopped early — recorded for every auto-stop, not just the
 * exit conditions. `replied` is the sequence working; `opted_out` is it
 * failing. The status alone (`stopped`) can't tell them apart.
 */
export type DripExitReason =
  | "replied"
  | "button_clicked"
  | "tag_added"
  | "tag_removed"
  | "opted_out"
  | "contact_deleted"
  | "unreachable"
  | "sequence_inactive"
  | "send_failed"

export interface DripSequence {
  id: string
  name: string
  description: string | null
  phoneNumberId: string
  wabaId: string
  triggerType: "manual" | "tag"
  triggerTag: string | null
  isActive: boolean
  steps: DripStep[]
  /** Empty = run every step regardless of what the contact does. */
  exitConditions: DripExitCondition[]
  enrollments?: { active: number; completed: number }
  /**
   * Set while the sequence is held although `isActive` is true. Only
   * `meta_payment` today: Meta refused a step with 131042 (the WhatsApp
   * Business account's payment method or tax details are incomplete), so no
   * step goes out except one probe every 30 minutes, and anyone whose step
   * was refused is back on it. Clears by itself once a step sent after the
   * hold is delivered, or when the customer says they fixed it.
   */
  heldReason?: "meta_payment" | null
  /** The latest refusal, or the latest probe. */
  heldAt?: string | null
  createdAt: string
  updatedAt: string
}

export type DripEnrollmentStatus = "active" | "completed" | "cancelled" | "stopped"

export interface DripEnrollment {
  id: string
  contactId: string
  waId: string
  conversationId?: string | null
  currentStepIndex: number
  nextStepAt: string | null
  status: DripEnrollmentStatus
  sentCount: number
  /**
   * Why it stopped. Set on every auto-stop, so a `stopped` enrollment can say
   * whether the contact replied (the sequence worked) or opted out (it didn't).
   */
  exitReason?: DripExitReason | null
  exitedAt?: string | null
  lastError: string | null
  /** Meta's code for `lastError`, and its category (lib/meta-errors.ts). */
  lastErrorCode?: number | null
  lastErrorCategory?: MetaErrorCategory | null
  createdAt: string
  updatedAt: string
}

export interface DripDetails {
  accountId: string
  phoneNumberId: string
  wabaId: string
  name: string
  description?: string
  triggerType: "manual" | "tag"
  triggerTag?: string
  isActive?: boolean
  steps: DripStep[]
  /** Omit to leave unchanged on update; `[]` explicitly clears them. */
  exitConditions?: DripExitCondition[]
}

export async function createDrip(details: DripDetails): Promise<DripSequence> {
  return apiRequest<DripSequence>(DRIPS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listDrips(accountId: string): Promise<DripSequence[]> {
  return apiRequest<DripSequence[]>(DRIPS_ENDPOINTS.LIST(accountId))
}

export async function getDrip(dripId: string, accountId: string): Promise<DripSequence> {
  return apiRequest<DripSequence>(DRIPS_ENDPOINTS.GET(dripId, accountId))
}

export async function updateDrip(
  dripId: string,
  details: { accountId: string } & Partial<Omit<DripDetails, "accountId">>
): Promise<DripSequence> {
  return apiRequest<DripSequence>(DRIPS_ENDPOINTS.UPDATE(dripId), {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

export async function deleteDrip(dripId: string, accountId: string): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(DRIPS_ENDPOINTS.DELETE(dripId, accountId), {
    method: "DELETE",
  })
}

// Enrolls specific contacts and/or all opted-in contacts of a tag. Backend
// skips contacts not opted in or already actively enrolled → skipped count.
export async function enrollDripContacts(
  dripId: string,
  accountId: string,
  payload: { contactIds?: string[]; tag?: string }
): Promise<{ enrolled: number; skipped: number }> {
  return apiRequest<{ enrolled: number; skipped: number }>(DRIPS_ENDPOINTS.ENROLL(dripId), {
    method: "POST",
    timeoutMs: LONG_LIST_TIMEOUT_MS,
    body: JSON.stringify({ accountId, ...payload }),
  })
}

export async function listDripEnrollments(
  dripId: string,
  accountId: string,
  filters: { status?: DripEnrollmentStatus; limit?: number; offset?: number } = {}
): Promise<{ items: DripEnrollment[]; total: number }> {
  return apiRequest<{ items: DripEnrollment[]; total: number }>(
    DRIPS_ENDPOINTS.ENROLLMENTS({ dripId, accountId, ...filters })
  )
}

export async function cancelDripEnrollment(
  dripId: string,
  enrollmentId: string,
  accountId: string
): Promise<DripEnrollment> {
  return apiRequest<DripEnrollment>(DRIPS_ENDPOINTS.CANCEL_ENROLLMENT(dripId, enrollmentId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// Quality / health alerts (backend AlertsModule — raised from
// phone_number_quality_update webhooks when a number's quality degrades)
export interface QualityAlert {
  id: string
  accountId?: string | null
  wabaId?: string | null
  phoneNumberId?: string | null
  displayPhoneNumber?: string | null
  oldRating?: string | null
  newRating: string
  tier?: string | null
  reason?: string | null
  acknowledged: boolean
  createdAt: string
}

export async function listAlerts(
  accountId: string,
  unacknowledgedOnly = false
): Promise<QualityAlert[]> {
  return apiRequest<QualityAlert[]>(ALERTS_ENDPOINTS.LIST(accountId, unacknowledgedOnly))
}

export async function acknowledgeAlert(alertId: string, accountId: string): Promise<QualityAlert> {
  return apiRequest<QualityAlert>(ALERTS_ENDPOINTS.ACK(alertId, accountId), {
    method: "POST",
  })
}

export type SupportTicketCategory =
  | "billing"
  | "template_rejected"
  | "whatsapp_connection"
  | "messaging_limits"
  | "other"

export type SupportTicketStatus = "open" | "in_progress" | "resolved" | "closed"

export interface SupportTicket {
  id: string
  accountId: string
  createdByUserId: string
  category: SupportTicketCategory
  subject: string
  description: string
  status: SupportTicketStatus
  assignedToUserId?: string | null
  resolvedAt?: string | null
  createdAt: string
  updatedAt: string
}

/**
 * Admin-queue shape only — adds who to actually email back, since replies go
 * out over email outside this system for now and an admin shouldn't have to
 * go look the account up to find its owner.
 */
export interface AdminSupportTicket extends SupportTicket {
  accountName: string | null
  accountOwnerEmail: string | null
}

export async function createSupportTicket(input: {
  accountId: string
  category: SupportTicketCategory
  subject: string
  description: string
}): Promise<SupportTicket> {
  return apiRequest<SupportTicket>(SUPPORT_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function listSupportTickets(accountId: string): Promise<SupportTicket[]> {
  return apiRequest<SupportTicket[]>(SUPPORT_ENDPOINTS.LIST(accountId))
}

export async function getSupportTicket(ticketId: string, accountId: string): Promise<SupportTicket> {
  return apiRequest<SupportTicket>(SUPPORT_ENDPOINTS.GET(ticketId, accountId))
}

export async function listAdminSupportTickets(filters: {
  status?: SupportTicketStatus
  category?: SupportTicketCategory
  assignedToUserId?: string
} = {}): Promise<AdminSupportTicket[]> {
  return apiRequest<AdminSupportTicket[]>(SUPPORT_ENDPOINTS.ADMIN_LIST(filters))
}

export async function updateAdminSupportTicket(
  ticketId: string,
  changes: { status?: SupportTicketStatus; assignedToUserId?: string | null }
): Promise<SupportTicket> {
  return apiRequest<SupportTicket>(SUPPORT_ENDPOINTS.ADMIN_UPDATE(ticketId), {
    method: "PATCH",
    body: JSON.stringify(changes),
  })
}

// Chatbot flows
export type FlowNode =
  | { id: string; type: "message"; text: string; next?: string }
  | {
      id: string
      type: "buttons"
      text: string
      /**
       * `id` is the interactive reply id Meta echoes back when the button is
       * tapped, and what the engine matches a reply on. The builder doesn't
       * invent one: the server fills a missing id with `<nodeId>-<index>` on
       * save, and never rewrites one it was given — so a button read back from
       * the API carries an id, and editing a node must not drop it.
       */
      buttons: { id?: string; title: string; next?: string }[]
      fallbackNext?: string
    }
  | { id: string; type: "question"; text: string; variable: string; next?: string }
  | {
      id: string
      type: "condition"
      /** Evaluated in order; the first match wins. */
      branches: FlowConditionBranch[]
      /**
       * Where to go when nothing matches. Omitting it ends the flow, which is a
       * real choice ("only these answers continue") — so the builder doesn't
       * force one.
       */
      defaultNext?: string
    }
  | {
      id: string
      type: "delay"
      /** 1–1440. A day is the cap because free-form text can't leave the 24h window. */
      minutes: number
      /** Required: a delay with nowhere to go holds a session open for nothing. */
      next: string
    }
  | { id: string; type: "handoff"; text?: string }
  | { id: string; type: "end"; text?: string }

/**
 * Comparison operators a condition branch can use.
 *
 * There is deliberately no regex operator: a customer-supplied pattern runs on
 * every reply, Node's regex engine has no timeout, and a catastrophically
 * backtracking pattern would take the process down.
 */
export type FlowConditionOperator =
  | "equals"
  | "not_equals"
  | "contains"
  | "not_contains"
  | "starts_with"
  | "ends_with"
  | "is_set"
  | "is_empty"
  | "gt"
  | "gte"
  | "lt"
  | "lte"

export interface FlowConditionBranch {
  /** A collected variable, or the built-in `name` / `waId`. */
  variable: string
  operator: FlowConditionOperator
  /** Required except for `is_set`/`is_empty`, which reject one. Supports {{tokens}}. */
  value?: string
  next: string
}

export interface FlowDefinition {
  entryNodeId: string
  nodes: FlowNode[]
  /**
   * Canvas coordinates, keyed by node id. Pure presentation — the engine never
   * reads it, and a key whose node is gone is ignored rather than rejected. It
   * rides along with the definition so a hand-arranged canvas follows the flow
   * to another machine and to teammates, which a browser-local copy can't do.
   * Capped server-side at 200 entries.
   */
  layout?: Record<string, { x: number; y: number }>
}

export interface Flow {
  id: string
  name: string
  description: string | null
  phoneNumberId: string
  triggerMatchType: "exact" | "contains" | "any"
  triggerKeywords: string[]
  isActive: boolean
  priority: number
  definition: FlowDefinition
  createdAt: string
  updatedAt: string
}

export interface FlowSession {
  id: string
  contactWaId: string
  conversationId?: string | null
  currentNodeId: string | null
  variables: Record<string, string>
  /**
   * When a `delay` node's timer is due. **Its presence, not the status, is what
   * distinguishes "waiting on a timer" from "waiting on a reply"** — the status
   * stays `active` through a delay so a keyword or a `start_flow` action can't
   * open a second session for a contact who is already mid-conversation.
   */
  resumeAt?: string | null
  status: "active" | "completed" | "handed_off"
  createdAt: string
  updatedAt: string
}

export interface FlowDetails {
  accountId: string
  phoneNumberId: string
  name: string
  description?: string
  triggerMatchType: "exact" | "contains" | "any"
  triggerKeywords?: string[]
  isActive?: boolean
  priority?: number
  definition: FlowDefinition
}

export interface FlowDraft {
  /** Null when nothing could be built; `notes` say why. */
  flow: Pick<Flow, "name" | "triggerMatchType" | "triggerKeywords" | "definition"> & { description: string } | null
  /** For the owner to read before saving. */
  notes: string[]
  /** AI chatbot drafts used this month, this one included. */
  used: number
  /** Monthly allowance; null when unlimited. */
  limit: number | null
}

/** A chatbot from a plain-words description. Nothing is saved. */
export async function draftFlowWithAi(accountId: string, prompt: string): Promise<FlowDraft> {
  return apiRequest<FlowDraft>(FLOWS_ENDPOINTS.AI_DRAFT, {
    method: "POST",
    body: JSON.stringify({ accountId, prompt }),
    // The backend answers within about 55s.
    timeoutMs: 65_000,
  })
}

export async function createFlow(details: FlowDetails): Promise<Flow> {
  return apiRequest<Flow>(FLOWS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listFlows(accountId: string): Promise<Flow[]> {
  return apiRequest<Flow[]>(FLOWS_ENDPOINTS.LIST(accountId))
}

export async function getFlow(flowId: string, accountId: string): Promise<Flow> {
  return apiRequest<Flow>(FLOWS_ENDPOINTS.GET(flowId, accountId))
}

export async function updateFlow(
  flowId: string,
  details: { accountId: string } & Partial<Omit<FlowDetails, "accountId">>
): Promise<Flow> {
  return apiRequest<Flow>(FLOWS_ENDPOINTS.UPDATE(flowId), {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

export async function deleteFlow(flowId: string, accountId: string): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(FLOWS_ENDPOINTS.DELETE(flowId, accountId), {
    method: "DELETE",
  })
}

export async function listFlowSessions(
  flowId: string,
  accountId: string,
  filters: { status?: FlowSession["status"]; limit?: number; offset?: number } = {}
): Promise<{ items: FlowSession[]; total: number }> {
  return apiRequest<{ items: FlowSession[]; total: number }>(
    FLOWS_ENDPOINTS.SESSIONS({ flowId, accountId, ...filters })
  )
}

// Segments (saved audience filters, evaluated live server-side)
export type SegmentCondition =
  | { type: "field"; field: "name" | "waId"; operator: "equals" | "not_equals" | "contains" | "starts_with"; value: string }
  | { type: "field"; field: "optedIn"; operator: "is_true" | "is_false" }
  | { type: "field"; field: "createdAt"; operator: "before" | "after"; value: string }
  | { type: "attribute"; key: string; operator: "equals" | "not_equals" | "contains"; value: string }
  | { type: "attribute"; key: string; operator: "exists" | "not_exists" }
  | { type: "tag"; operator: "has" | "not_has"; value: string }
  | { type: "activity"; operator: "active_within" | "inactive_within"; days: number }
  | {
      type: "campaign"
      /**
       * `clicked` needs a tracked link on the campaign — one that never tracked
       * simply matches nobody, which is truthful rather than an error.
       */
      event: "received" | "read" | "replied" | "clicked"
      operator: "within" | "not_within"
      days: number
      campaignId?: string
    }
  | {
      type: "ad"
      /** Started a chat from a Click-to-WhatsApp ad in the last `days` (or didn't). */
      operator: "within" | "not_within"
      days: number
      /** One ad, by `AdSummary.adKey`; omitted = any ad. */
      adKey?: string
    }

/**
 * Conditions joined by one combinator, where any member may itself be a group.
 *
 * The old flat shape is exactly a group with no nesting, so every stored rule
 * set still parses — but a nested group **must** carry `type: "group"`, which
 * is what keeps it distinguishable from a leaf condition. Omitting it makes a
 * malformed condition parse as an empty group instead of failing.
 *
 * Bounded server-side: 5 levels deep, 20 members per group, 50 leaf conditions
 * in total. Those bound the SQL this compiles to — past them Postgres accepts
 * the query and plans it badly, which shows up as a preview that hangs rather
 * than an error anyone can act on.
 */
export interface SegmentRules {
  type?: "group"
  combinator: "and" | "or"
  conditions: Array<SegmentCondition | SegmentRules>
}

/**
 * `dynamic` — membership is a live query over `rules`, re-evaluated every time.
 * `static` — an explicit list (`rules` is null); membership changes only when
 * someone adds or removes contacts.
 */
export type SegmentType = "dynamic" | "static"

export interface Segment {
  id: string
  name: string
  description: string | null
  type: SegmentType
  /** Null on a static segment, whose membership lives in an explicit list. */
  rules: SegmentRules | null
  memberCount: number
  createdAt: string
  updatedAt: string
}

/** A group node vs a leaf condition, for walking rules. */
export function isSegmentGroup(node: SegmentCondition | SegmentRules): node is SegmentRules {
  return (node as SegmentRules).conditions !== undefined
}

export interface SegmentPreviewResult {
  total: number
  sample: Contact[]
}

/**
 * `rules` is required for a dynamic segment and refused on a static one;
 * `contactIds` is the reverse. Sending both, or neither, is a 400 — the two
 * kinds of segment answer "who matches?" in incompatible ways.
 */
export async function createSegment(details: {
  accountId: string
  name: string
  description?: string
  type?: SegmentType
  rules?: SegmentRules
  /** Static segments only: initial membership, up to 5000 ids. */
  contactIds?: string[]
}): Promise<Segment> {
  return apiRequest<Segment>(SEGMENTS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listSegments(accountId: string): Promise<Segment[]> {
  return apiRequest<Segment[]>(SEGMENTS_ENDPOINTS.LIST(accountId))
}

export async function getSegment(segmentId: string, accountId: string): Promise<Segment> {
  return apiRequest<Segment>(SEGMENTS_ENDPOINTS.GET(segmentId, accountId))
}

export async function listSegmentContacts(
  segmentId: string,
  accountId: string,
  limit?: number,
  offset?: number
): Promise<ContactListResponse> {
  return apiRequest<ContactListResponse>(SEGMENTS_ENDPOINTS.CONTACTS(segmentId, accountId, limit, offset))
}

export async function updateSegment(
  segmentId: string,
  details: { accountId: string; name?: string; description?: string; rules?: SegmentRules }
): Promise<Segment> {
  return apiRequest<Segment>(SEGMENTS_ENDPOINTS.UPDATE(segmentId), {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

/**
 * Static segments only — the server rejects these on a dynamic segment rather
 * than accepting a write the next membership query would ignore. Idempotent:
 * re-adding an existing member is a no-op, not an error.
 */
export async function addSegmentMembers(
  segmentId: string,
  accountId: string,
  contactIds: string[]
): Promise<{ added: number; skipped: number }> {
  return apiRequest<{ added: number; skipped: number }>(
    SEGMENTS_ENDPOINTS.ADD_MEMBERS(segmentId),
    { method: "POST", body: JSON.stringify({ accountId, contactIds }) }
  )
}

/** POST, not DELETE: the ids travel in a body, and DELETE-with-body is unreliable through proxies. */
export async function removeSegmentMembers(
  segmentId: string,
  accountId: string,
  contactIds: string[]
): Promise<{ removed: number }> {
  return apiRequest<{ removed: number }>(
    SEGMENTS_ENDPOINTS.REMOVE_MEMBERS(segmentId),
    { method: "POST", body: JSON.stringify({ accountId, contactIds }) }
  )
}

export async function deleteSegment(segmentId: string, accountId: string): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(SEGMENTS_ENDPOINTS.DELETE(segmentId, accountId), {
    method: "DELETE",
  })
}

export interface SegmentDraft {
  /** Null when nothing in the description could be turned into rules. */
  rules: SegmentRules | null
  /** Suggested segment name. */
  name: string
  /** What the rules leave out, to read before saving. */
  notes: string[]
  /** AI segment drafts used this month, this one included. */
  used: number
  /** Monthly allowance; null when unlimited. */
  limit: number | null
}

/** Segment rules from a plain-words description. Nothing is saved. */
export async function draftSegmentWithAi(accountId: string, prompt: string): Promise<SegmentDraft> {
  return apiRequest<SegmentDraft>(SEGMENTS_ENDPOINTS.AI_DRAFT, {
    method: "POST",
    body: JSON.stringify({ accountId, prompt }),
    // The backend gives each AI provider 25s and may try a second one.
    timeoutMs: 60_000,
  })
}

// Evaluates rules without saving — powers the live builder preview.
export async function previewSegment(
  accountId: string,
  rules: SegmentRules,
  limit?: number
): Promise<SegmentPreviewResult> {
  return apiRequest<SegmentPreviewResult>(SEGMENTS_ENDPOINTS.PREVIEW, {
    method: "POST",
    body: JSON.stringify({ accountId, rules, ...(limit != null ? { limit } : {}) }),
  })
}

// Broadcast campaigns

/**
 * `paused` is a real status, unlike deferral — and the distinction is the point.
 * A deferred campaign wants to send and can't (tier cap, empty wallet); a paused
 * one has been stopped by a human. Pausing clears any deferral reason, so the
 * two never render together.
 */
export type CampaignStatus = "scheduled" | "running" | "paused" | "completed" | "cancelled"

export type CampaignRecipientStatus = "pending" | "sent" | "delivered" | "read" | "failed" | "skipped"

/**
 * Which recipients of an earlier campaign a follow-up goes to. All of them
 * count only people that campaign actually reached.
 */
export type FollowUpFilter = "reached" | "not_replied" | "not_read" | "replied" | "not_received"

export interface Campaign {
  id: string
  name: string
  wabaId: string
  phoneNumberId: string
  templateName: string
  templateLanguage: string
  templateParameters: string[]
  audienceTag: string | null
  segmentId?: string | null
  /** Set when the audience was ad-hoc tag rules picked in the wizard. */
  audienceRules?: SegmentRules | null
  /** Set when this campaign followed up an earlier one; its audience came from that campaign. */
  followUpCampaignId?: string | null
  followUpFilter?: FollowUpFilter | null
  /** Set when this campaign is one send of a repeating broadcast. */
  seriesId?: string | null
  headerMedia?: TemplateHeaderMedia | null
  headerText?: string | null
  buttonParameters?: string[] | null
  status: CampaignStatus
  scheduledAt: string | null
  totalRecipients: number
  sentCount: number
  deliveredCount: number
  readCount: number
  failedCount: number
  skippedCount: number
  repliedCount?: number
  /** Unique recipients who clicked a tracked link. 0 on a campaign that didn't track. */
  clickedCount?: number
  /** Whether URLs in this campaign's parameters were rewritten as tracked links. */
  trackLinks?: boolean
  /** Opt-in: 131049 failures are sent once more automatically, 24h later. */
  autoRetryMarketingLimit?: boolean
  /** People who already got this template from an earlier campaign were left out. */
  skipAlreadyReceived?: boolean
  /** Labels added to each contact once their message was sent. */
  recipientTags?: string[]
  startedAt: string | null
  completedAt: string | null
  createdAt: string
  updatedAt: string
  /**
   * Why a campaign that is still `running` isn't sending. Deliberately not a
   * `CampaignStatus` value — the campaign is starved, not paused — so treat it
   * as a modifier on `running`, never as a status of its own.
   *
   * `tier_cap`: the number hit its Meta messaging-tier daily allowance of unique
   * recipients. The dispatcher clears this by itself once the rolling 24h window
   * frees up budget or the tier is upgraded.
   *
   * `insufficient_balance`: the prepaid wallet ran dry mid-send, back when
   * sends were billed per-message. Dead since flat pricing shipped
   * 2026-10-10 — `BillingService.assertCanSend` is a permanent no-op
   * backend-side, so this can no longer be produced on a new deferral, and
   * any pre-cutover row self-clears on its next dispatch tick. Kept in the
   * type only so an already-stale row still type-checks.
   *
   * `meta_payment`: Meta refused a send with 131042 — the WhatsApp Business
   * account's payment method or tax details are incomplete. Nothing is sent
   * except one probe message every 30 minutes; it clears by itself once a message
   * sent after the hold is delivered, or when the customer says they fixed it
   * (`confirmMetaPayment`). Recipients Meta refused are queued again, not
   * failed.
   */
  deferredReason?: "tier_cap" | "insufficient_balance" | "meta_payment" | "template_paused" | "meta_blocked" | null
  /**
   * Deferred *since* — stamped once when deferral starts, not per dispatcher
   * tick. For `meta_payment` it is the last probe instead.
   */
  deferredAt?: string | null
  /**
   * Best-effort resume estimate (oldest send in the 24h window + 24h). Can be in
   * the past: concurrent campaigns on one number can overshoot the cap, and this
   * isn't re-stamped while the deferral holds. Always check before displaying.
   *
   * Only ever set for `tier_cap`; the backend passes `null` for
   * `insufficient_balance` (dead — see that case's own doc above).
   */
  deferredUntil?: string | null
  /** Set while `status === "paused"`, cleared on resume. */
  pausedAt?: string | null
  /**
   * Why it is paused when no person paused it. `high_failure_rate`: at least
   * 20 messages failed and they were half or more of the known outcomes.
   * Null for a human pause; cleared on resume.
   */
  pauseReason?: "high_failure_rate" | null
  /** Set once the owner resumed past a failure-rate pause; it won't pause for that again. */
  failurePauseOff?: boolean
  /**
   * Why the dispatcher auto-cancelled a scheduled campaign — nobody matched
   * its audience at send time. Null on a campaign a person cancelled; that
   * already has its own per-recipient reason.
   */
  cancelReason?: string | null
  /**
   * How the audience was decided. `snapshot` — membership resolved once and
   * frozen into recipient rows. Consent is still re-checked per recipient at
   * send time, so this freezes *membership*, not permission.
   *
   * For a `scheduledAt` campaign the resolve happens at send time, not at
   * creation — until then `totalRecipients` is 0 and `status` is `scheduled`.
   */
  audienceMode?: "snapshot"
  /**
   * What the send was expected to cost, stamped at creation. Present on the
   * create response; the rate card and markup both move, so this is what the
   * campaign was quoted at, not what it would cost today.
   */
  estimatedCost?: number
  estimatedCostMicros?: string
}

export interface CampaignRecipient {
  id: string
  contactId: string
  waId: string
  contactName: string | null
  status: CampaignRecipientStatus
  error: string | null
  /** Meta's code for `error`, and its category (lib/meta-errors.ts). */
  errorCode?: number | null
  errorCategory?: MetaErrorCategory | null
  attempts: number
  sentAt: string | null
  deliveredAt: string | null
  readAt: string | null
  repliedAt?: string | null
  /** When they first clicked a tracked link in this campaign. */
  clickedAt?: string | null
}

export interface CampaignRecipientListResponse {
  items: CampaignRecipient[]
  total: number
  limit: number
  offset: number
}

export async function createCampaign(details: {
  accountId: string
  wabaId: string
  phoneNumberId: string
  name: string
  templateName: string
  templateLanguage: string
  templateParameters?: string[]
  /** Required if the template has a media header — the send fails at Meta without it. */
  headerMedia?: TemplateHeaderMedia
  /** Value for the template's text-header variable ("Hi {{1}},"), when it has one. */
  headerText?: string
  /** One value per URL button whose link ends in a variable, in button order. */
  buttonParameters?: string[]

  /**
   * Replace bare-URL template parameters with per-recipient tracked links so
   * clicks can be counted. Off by default on purpose: it changes the URL the
   * recipient actually sees, which is the customer's call, not a default.
   */
  trackLinks?: boolean
  /**
   * Send once more, automatically, to people Meta refused for its marketing
   * limit (131049), 24h after the failure. Off by default: retries cost money.
   */
  autoRetryMarketingLimit?: boolean
  /** Leave out people who already got this template from an earlier campaign. */
  skipAlreadyReceived?: boolean
  /** Labels added to each contact once their message is sent (max 5). */
  recipientTags?: string[]
  // At most one of audienceTag, segmentId, audienceRules, followUpCampaignId (400 otherwise)
  audienceTag?: string
  segmentId?: string
  /** Ad-hoc tag rules ("vip, not sent-2-oct") — same shape as a segment's. */
  audienceRules?: SegmentRules
  followUpCampaignId?: string
  followUpFilter?: FollowUpFilter
  scheduledAt?: string
}): Promise<Campaign> {
  return sendRequest<Campaign>(CAMPAIGNS_ENDPOINTS.CREATE, details, LONG_LIST_TIMEOUT_MS, CAMPAIGN_NO_ANSWER)
}

/**
 * A tracked short link. Campaign sends mint one **per recipient**, not per
 * campaign — a shared link can only say "someone clicked", and attributing a
 * click to a person is what feeds the unique CTR and the `clicked` segment
 * condition.
 */
export interface TrackedLink {
  id: string
  /** The short URL handed to the recipient. */
  url: string
  destination: string
  campaignId: string | null
  contactWaId: string | null
  clickCount: number
  firstClickedAt: string | null
  lastClickedAt: string | null
  expiresAt: string | null
  createdAt: string
}

export interface TrackedLinkListResponse {
  total: number
  links: TrackedLink[]
}

/**
 * A reported sale. Attribution is **last touch** inside the server's window
 * (7 days by default), where a touch is the click if there was one and the send
 * otherwise — and `attributionModel`/`touchAt` are stored on the row rather
 * than derived, so revenue reported under one rule isn't silently restated when
 * the rule changes.
 */
export interface Conversion {
  id: string
  /** The caller's own order id. Supplying it is what makes reporting idempotent. */
  externalId: string | null
  waId: string
  contactId: string | null
  /** Integer-string micros; use for exact math. */
  valueMicros: string
  /** Decimal in `currency` — display this. */
  value: number
  currency: string
  occurredAt: string
  /** Null when nothing could be attributed — the sale still counts in the total. */
  campaignId: string | null
  /**
   * The kind of sender credited. Campaign credit also fills `campaignId`. Absent
   * on responses from a backend older than the ledger.
   */
  sourceType?: CreditedSource | null
  /** The credited campaign, drip, flow or automation rule id. Null for the inbox. */
  sourceRefId?: string | null
  /** The window this sale was attributed under — it may differ from today's. */
  attributionWindowDays?: number | null
  attributionModel: string
  touchAt: string | null
  /** What recorded it: "dashboard", "api" (a customer's key), "shopify", "woocommerce" or "razorpay" (a paid payment link). */
  source: string
  /** The store order behind a synced sale, "shopify:<order id>". */
  orderRef?: string | null
  voidedAt: string | null
  voidReason: string | null
  metadata: Record<string, unknown> | null
  createdAt: string
}

/**
 * Senders that can take credit for a sale. `manual` is the inbox: one sender
 * with no id, credited only while the account allows it
 * (`LedgerSettings.creditInboxSales`). API and system sends never are.
 */
export type CreditedSource = "campaign" | "drip" | "flow" | "automation" | "manual"

/** A money amount from the ledger: exact integer-string micros + display units. */
export interface LedgerMoney {
  micros: string
  units: number
}

export interface LedgerTotals {
  /** Every message's Meta cost in the range, from `message_cost` — reconciles to the billing page. */
  spend: LedgerMoney
  messages: number
  /** Every non-voided sale in the range, credited or not. */
  revenue: LedgerMoney
  orders: number
  attributedRevenue: LedgerMoney
  attributedOrders: number
  /** Sales no message can take credit for. Shown so the total matches the store's. */
  unattributedRevenue: LedgerMoney
  averageOrderValue: LedgerMoney | null
  /** Attributed revenue per unit of spend; null when nothing was spent. */
  returnOnSpend: number | null
}

export interface LedgerSummary {
  currency: string
  attributionWindowDays: number
  range: { from: string; to: string }
  previousRange: { from: string; to: string }
  current: LedgerTotals
  previous: LedgerTotals
}

export interface LedgerPoint {
  /** Calendar day in the requested zone, YYYY-MM-DD. */
  day: string
  spend: LedgerMoney
  revenue: LedgerMoney
  attributedRevenue: LedgerMoney
}

export interface LedgerTimeseries {
  range: { from: string; to: string }
  timeZone: string
  points: LedgerPoint[]
}

interface LedgerRowFigures {
  spend: LedgerMoney
  messages: number
  revenue: LedgerMoney
  orders: number
  returnOnSpend: number | null
}

/** `source` is a MessageSource (campaign, drip, manual, api…) or "unattributed". */
export interface LedgerSourceRow extends LedgerRowFigures {
  source: string
}

export interface LedgerSenderRow extends LedgerRowFigures {
  sourceType: CreditedSource
  /** Null for the inbox row. */
  sourceRefId: string | null
  /** Null when the sender has been deleted since — its money still happened. */
  name: string | null
}

export interface LedgerCustomerRow {
  waId: string
  name: string | null
  revenue: LedgerMoney
  orders: number
  attributedOrders: number
  lastOrderAt: string
  spend: LedgerMoney
  messages: number
  returnOnSpend: number | null
}

export type LedgerBreakdownBy = "source" | "sender" | "customer"

export interface LedgerBreakdown<Row> {
  by: LedgerBreakdownBy
  range: { from: string; to: string }
  rows: Row[]
}

export interface LedgerSettings {
  /** The window in force: the account's own, else the default. */
  attributionWindowDays: number
  /** The account's own choice, or null when it follows the default. */
  customWindow: number | null
  defaultWindowDays: number
  windowChoices: number[]
  /** Whether inbox replies can take credit for sales recorded from now on. */
  creditInboxSales: boolean
}

export interface ConversionListResponse {
  total: number
  conversions: Conversion[]
}

/**
 * Revenue over a window. The attributed/total split is the honest answer to
 * "how much of our revenue did messaging touch" — the rest happened anyway, or
 * happened outside the attribution window.
 */
export interface RevenueSummary {
  conversions: number
  attributedConversions: number
  revenueMicros: string
  revenue: number
  attributedRevenueMicros: string
  attributedRevenue: number
}

/**
 * Records a sale. `value` is in **major units** (499.50, not micros) — an
 * integration has an order total, not a micro count. A currency the account
 * doesn't bill in is refused rather than converted: there is no FX anywhere in
 * this product.
 *
 * Supplying `externalId` makes the call idempotent, and a repeat returns the
 * existing row instead of erroring — a store retrying a failed webhook must not
 * double its reported revenue.
 */
export async function recordConversion(details: {
  accountId: string
  waId: string
  value: number
  currency?: string
  externalId?: string
  occurredAt?: string
  /** Overrides the resolver — use when a coupon code ties the sale to one campaign. */
  campaignId?: string
  metadata?: Record<string, unknown>
}): Promise<Conversion> {
  return apiRequest<Conversion>(CONVERSIONS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

// ---- Click-to-WhatsApp ads ----------------------------------------------

/** One ad (or boosted post) that started chats, as `GET /ads` returns it. */
export interface AdSummary {
  /** The ad id, or its url when Meta sent no id. What triggers and segments store. */
  adKey: string
  /** "ad" or "post". */
  sourceType: string
  sourceId: string | null
  sourceUrl: string | null
  headline: string | null
  body: string | null
  mediaType: string | null
  thumbnailUrl: string | null
  /** Chats started from the ad in the window. */
  clicks: number
  /** Distinct people among them. */
  contacts: number
  firstClickAt: string
  lastClickAt: string
}

export interface AdClick {
  contactWaId: string
  contactName: string | null
  phoneNumberId: string
  conversationId: string | null
  clickedAt: string
}

export async function listAds(accountId: string, days?: number): Promise<AdSummary[]> {
  return apiRequest<AdSummary[]>(ADS_ENDPOINTS.LIST(accountId, days))
}

export async function listAdClicks(
  accountId: string,
  adKey: string,
  days?: number,
  limit?: number
): Promise<AdClick[]> {
  return apiRequest<AdClick[]>(ADS_ENDPOINTS.CLICKS(accountId, adKey, days, limit))
}

export async function listConversions(params: {
  accountId: string
  campaignId?: string
  waId?: string
  from?: string
  to?: string
  limit?: number
  offset?: number
}): Promise<ConversionListResponse> {
  return apiRequest<ConversionListResponse>(CONVERSIONS_ENDPOINTS.LIST(params))
}

/** Refund or cancellation. Marks the row rather than deleting it. */
export async function voidConversion(
  conversionId: string,
  accountId: string,
  reason?: string
): Promise<Conversion> {
  return apiRequest<Conversion>(CONVERSIONS_ENDPOINTS.VOID(conversionId), {
    method: "POST",
    body: JSON.stringify({ accountId, ...(reason ? { reason } : {}) }),
  })
}

/** Spend and revenue for a range, with the same-length range before it. */
export async function getLedgerSummary(
  accountId: string,
  from: string,
  to: string
): Promise<LedgerSummary> {
  return apiRequest<LedgerSummary>(LEDGER_ENDPOINTS.SUMMARY(accountId, from, to))
}

/** One point per calendar day in `tz`, empty days included. */
export async function getLedgerTimeseries(
  accountId: string,
  from: string,
  to: string,
  tz: string
): Promise<LedgerTimeseries> {
  return apiRequest<LedgerTimeseries>(LEDGER_ENDPOINTS.TIMESERIES(accountId, from, to, tz))
}

export function getLedgerBreakdown(
  accountId: string,
  by: "source",
  from: string,
  to: string
): Promise<LedgerBreakdown<LedgerSourceRow>>
export function getLedgerBreakdown(
  accountId: string,
  by: "sender",
  from: string,
  to: string
): Promise<LedgerBreakdown<LedgerSenderRow>>
export function getLedgerBreakdown(
  accountId: string,
  by: "customer",
  from: string,
  to: string
): Promise<LedgerBreakdown<LedgerCustomerRow>>
export async function getLedgerBreakdown(
  accountId: string,
  by: LedgerBreakdownBy,
  from: string,
  to: string
): Promise<LedgerBreakdown<unknown>> {
  return apiRequest<LedgerBreakdown<unknown>>(LEDGER_ENDPOINTS.BREAKDOWN(accountId, by, from, to))
}

export async function getLedgerSettings(accountId: string): Promise<LedgerSettings> {
  return apiRequest<LedgerSettings>(LEDGER_ENDPOINTS.SETTINGS(accountId))
}

/**
 * Changes how sales recorded from now on are credited. A field left out stays
 * as it is; `attributionWindowDays: null` returns the account to the default.
 */
export async function updateLedgerSettings(
  accountId: string,
  changes: { attributionWindowDays?: number | null; creditInboxSales?: boolean }
): Promise<LedgerSettings> {
  return apiRequest<LedgerSettings>(LEDGER_ENDPOINTS.UPDATE_SETTINGS, {
    method: "PATCH",
    body: JSON.stringify({ accountId, ...changes }),
  })
}

export type StorePlatform = "shopify" | "woocommerce"

/**
 * `syncing` until the first 60 days of orders are in; `error` means the store
 * refused our access and the owner has to reconnect.
 */
export type StoreConnectionStatus = "syncing" | "connected" | "error" | "disconnected"

export interface StoreConnection {
  id: string
  platform: StorePlatform
  storeDomain: string
  storeName: string | null
  currency: string
  status: StoreConnectionStatus
  backfillStatus: "pending" | "running" | "done" | "failed"
  ordersSynced: number
  /** Orders with no usable phone number — they can't be joined to a WhatsApp contact. */
  ordersWithoutPhone: number
  lastOrderAt: string | null
  lastSyncedAt: string | null
  lastError: string | null
  lastErrorAt: string | null
  disconnectedAt: string | null
  createdAt: string
}

export interface StoreList {
  /** Whether each platform is configured on the server at all. */
  platforms: {
    shopify: { available: boolean }
    /** Missing from a backend older than WooCommerce support. */
    woocommerce?: { available: boolean }
  }
  stores: StoreConnection[]
}

export async function listStores(accountId: string): Promise<StoreList> {
  return apiRequest<StoreList>(INTEGRATIONS_ENDPOINTS.STORES(accountId))
}

/** Returns Shopify's approval page; the caller sends the browser there. */
export async function startShopifyInstall(
  accountId: string,
  shop: string
): Promise<{ authorizeUrl: string }> {
  return apiRequest<{ authorizeUrl: string }>(INTEGRATIONS_ENDPOINTS.SHOPIFY_INSTALL, {
    method: "POST",
    body: JSON.stringify({ accountId, shop }),
  })
}

/**
 * Checks the address is a WooCommerce store and returns its own approval page;
 * the caller sends the browser there.
 */
export async function startWooCommerceInstall(
  accountId: string,
  store: string
): Promise<{ authorizeUrl: string }> {
  return apiRequest<{ authorizeUrl: string }>(INTEGRATIONS_ENDPOINTS.WOOCOMMERCE_INSTALL, {
    method: "POST",
    body: JSON.stringify({ accountId, store }),
  })
}

export async function resyncStore(id: string, accountId: string): Promise<StoreConnection> {
  return apiRequest<StoreConnection>(INTEGRATIONS_ENDPOINTS.RESYNC(id), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/**
 * Stops syncing. Shopify: removes the app from the store. WooCommerce: removes
 * our webhooks (the API key can only be deleted in the store's admin). Past
 * sales stay.
 */
export async function disconnectStore(id: string, accountId: string): Promise<StoreConnection> {
  return apiRequest<StoreConnection>(INTEGRATIONS_ENDPOINTS.DISCONNECT(id), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// ---- Payment links (the business's own Razorpay account) ----

/**
 * Members see whether links can be sent; owners and admins also get the key id
 * and the webhook details (`keyId`, `webhookUrl`, `webhookSecret`). The webhook
 * is optional: without it, links settle by polling.
 */
export type RazorpayConnection =
  /** `previouslyConnected`: disconnected, but links sent before still show in their chats. */
  | { connected: false; previouslyConnected?: boolean }
  | {
      connected: true
      id: string
      provider: "razorpay"
      mode: "live" | "test"
      status: "connected" | "error"
      lastError: string | null
      /** Last signed webhook received. Null = webhook not set up (or never fired). */
      webhookSeenAt: string | null
      connectedAt: string
      keyId?: string
      /** Null when the server has no public webhook address configured. */
      webhookUrl?: string | null
      webhookSecret?: string
      webhookEvents?: string[]
    }

export type PaymentLinkStatus = "creating" | "failed" | "created" | "paid" | "expired" | "cancelled"

export interface PaymentLink {
  id: string
  provider: "razorpay"
  phoneNumberId: string
  contactWaId: string
  /** Paise. */
  amountMinor: number
  /** Formatted, e.g. "₹1,499.00". */
  amount: string
  currency: string
  description: string
  status: PaymentLinkStatus
  shortUrl: string | null
  expiresAt: string | null
  source: "manual" | "automation"
  sourceRefId: string | null
  createdByUserId: string | null
  waMessageId: string | null
  paidAt: string | null
  amountPaidMinor: number | null
  /** Refunded so far (paise). The link stays "paid"; Revenue counts it net. */
  amountRefundedMinor: number | null
  providerLinkId: string | null
  providerPaymentId: string | null
  lastError: string | null
  createdAt: string
}

export async function getGoogleSheetsStatus(accountId: string): Promise<GoogleSheetsStatus> {
  return apiRequest<GoogleSheetsStatus>(GOOGLE_SHEETS_ENDPOINTS.STATUS(accountId))
}

/** Google's consent page URL; the browser goes there and comes back to Integrations. */
export async function startGoogleSheetsConnect(accountId: string): Promise<{ url: string }> {
  return apiRequest<{ url: string }>(GOOGLE_SHEETS_ENDPOINTS.CONNECT, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/** Hands Google's answer to the API, which checks the signed-in user started the connect. */
export async function completeGoogleSheetsConnect(input: {
  code?: string
  state?: string
  error?: string
}): Promise<{ result: "connected" } | { result: "error"; error: string }> {
  return apiRequest(GOOGLE_SHEETS_ENDPOINTS.COMPLETE, {
    method: "POST",
    body: JSON.stringify(input),
  })
}

export async function resyncGoogleSheets(accountId: string): Promise<GoogleSheetsStatus> {
  return apiRequest<GoogleSheetsStatus>(GOOGLE_SHEETS_ENDPOINTS.RESYNC, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function newGoogleSheet(accountId: string): Promise<GoogleSheetsStatus> {
  return apiRequest<GoogleSheetsStatus>(GOOGLE_SHEETS_ENDPOINTS.NEW_SHEET, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function disconnectGoogleSheets(accountId: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(GOOGLE_SHEETS_ENDPOINTS.DISCONNECT, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function getRazorpayConnection(accountId: string): Promise<RazorpayConnection> {
  return apiRequest<RazorpayConnection>(PAYMENTS_ENDPOINTS.RAZORPAY(accountId))
}

export async function connectRazorpay(accountId: string, keyId: string, keySecret: string): Promise<RazorpayConnection> {
  return apiRequest<RazorpayConnection>(PAYMENTS_ENDPOINTS.RAZORPAY_CONNECT, {
    method: "POST",
    body: JSON.stringify({ accountId, keyId, keySecret }),
  })
}

export async function disconnectRazorpay(accountId: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(PAYMENTS_ENDPOINTS.RAZORPAY_DISCONNECT, {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/**
 * Creates the link at Razorpay and sends it in the chat as a "Pay now" button.
 * Only inside the 24-hour window (the server answers `outside_24h_window`).
 * `amount` is rupees as typed: "499", "1,499.50".
 */
export async function createPaymentLink(details: {
  accountId: string
  phoneNumberId: string
  to: string
  amount: string
  description: string
  message?: string
  expiresInHours?: number
}): Promise<PaymentLink> {
  return sendRequest<PaymentLink>(PAYMENTS_ENDPOINTS.LINKS, details)
}

export async function listChatPaymentLinks(
  accountId: string,
  phoneNumberId: string,
  contactWaId: string
): Promise<PaymentLink[]> {
  return apiRequest<PaymentLink[]>(PAYMENTS_ENDPOINTS.CHAT_LINKS(accountId, phoneNumberId, contactWaId))
}

/** Every link on the account, newest first. Owners and admins only. */
export async function listPaymentLinks(
  accountId: string,
  opts: { status?: PaymentLinkStatus; limit?: number; before?: string } = {}
): Promise<PaymentLink[]> {
  return apiRequest<PaymentLink[]>(PAYMENTS_ENDPOINTS.LIST(accountId, opts))
}

/** Asks Razorpay now, instead of waiting for the webhook or the next poll. */
export async function refreshPaymentLink(id: string, accountId: string): Promise<PaymentLink> {
  return apiRequest<PaymentLink>(PAYMENTS_ENDPOINTS.REFRESH(id), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function cancelPaymentLink(id: string, accountId: string): Promise<PaymentLink> {
  return apiRequest<PaymentLink>(PAYMENTS_ENDPOINTS.CANCEL(id), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/** Mints a standalone tracked link — campaign links are minted by the send itself. */
export async function createTrackedLink(details: {
  accountId: string
  destination: string
  expiresAt?: string
}): Promise<TrackedLink> {
  return apiRequest<TrackedLink>(LINKS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listTrackedLinks(
  accountId: string,
  limit = 50,
  offset = 0
): Promise<TrackedLinkListResponse> {
  return apiRequest<TrackedLinkListResponse>(LINKS_ENDPOINTS.LIST(accountId, limit, offset))
}

export async function listCampaigns(accountId: string): Promise<Campaign[]> {
  return apiRequest<Campaign[]>(CAMPAIGNS_ENDPOINTS.LIST(accountId))
}

export async function getCampaign(campaignId: string, accountId: string): Promise<Campaign> {
  return apiRequest<Campaign>(CAMPAIGNS_ENDPOINTS.GET(campaignId, accountId))
}

export async function listCampaignRecipients(
  campaignId: string,
  accountId: string,
  filters: { status?: CampaignRecipientStatus; replied?: boolean; limit?: number; offset?: number } = {}
): Promise<CampaignRecipientListResponse> {
  return apiRequest<CampaignRecipientListResponse>(
    CAMPAIGNS_ENDPOINTS.RECIPIENTS({ campaignId, accountId, ...filters })
  )
}

/**
 * Stop sending, reversibly — recipients stay `pending`, which is the difference
 * from `cancelCampaign`, where they're skipped and can't be restored. Rejected
 * with a 400 unless the campaign is `scheduled` or `running`.
 */
export async function pauseCampaign(campaignId: string, accountId: string): Promise<Campaign> {
  return apiRequest<Campaign>(CAMPAIGNS_ENDPOINTS.PAUSE(campaignId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/**
 * Put a paused campaign back. The server picks the target from `startedAt`: one
 * that never started returns to `scheduled` (the dispatcher promotes it on the
 * next tick even if its scheduled time passed while paused — the work is still
 * owed), one that had started returns to `running`.
 */
export async function resumeCampaign(campaignId: string, accountId: string): Promise<Campaign> {
  return apiRequest<Campaign>(CAMPAIGNS_ENDPOINTS.RESUME(campaignId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/**
 * A campaign's failed messages, grouped by Meta's code. Biggest group first,
 * failures Meta never answered ("Other errors", `code: null`) last.
 */
export interface CampaignFailureGroup {
  code: number | null
  category: string | null
  label: string
  hint: string
  fixUrl: string | null
  count: number
  /** Whether a later send can work (billing fixed, throttle over...). */
  resendable: boolean
  /** How many of `count` can be resent now (131049 waits 24h after failing). */
  readyCount: number
  /** When the next waiting one becomes resendable. */
  readyAt: string | null
  /**
   * How many of `count` failed again after already being resent from this
   * page. Optional: a backend from before the field omits it.
   */
  repeatCount?: number
  /**
   * Of `readyCount`, how many were already resent (repeats still inside
   * Meta's 24h aren't counted). Optional, like `repeatCount`.
   */
  readyRepeatCount?: number
  /**
   * How many of `count` got the same message from another campaign since. Never
   * sent again, so the other counts leave them out. Optional, like `repeatCount`.
   */
  receivedCount?: number
  /**
   * Meta's marketing limit only: when an automatic retry (if the campaign has
   * it on) sends the never-resent ones. In the past means "on the next sweep".
   */
  autoRetryAt?: string | null
}

export async function getCampaignFailures(
  campaignId: string,
  accountId: string
): Promise<CampaignFailureGroup[]> {
  return apiRequest<CampaignFailureGroup[]>(CAMPAIGNS_ENDPOINTS.FAILURES(campaignId, accountId))
}

/**
 * Send again to the recipients that failed with `code`, on the same campaign:
 * they go back to `pending` and a completed campaign runs again. 400 when the
 * code isn't resendable, Meta is blocking the number, or none are ready.
 */
export async function resendCampaignFailures(
  campaignId: string,
  accountId: string,
  code: number
): Promise<{ resent: number; campaign: Campaign }> {
  return apiRequest<{ resent: number; campaign: Campaign }>(CAMPAIGNS_ENDPOINTS.RESEND(campaignId), {
    method: "POST",
    body: JSON.stringify({ accountId, code }),
    timeoutMs: LONG_LIST_TIMEOUT_MS,
  })
}

/** Irreversible: remaining recipients are skipped. `paused` campaigns are cancellable directly. */
export async function cancelCampaign(campaignId: string, accountId: string): Promise<Campaign> {
  return apiRequest<Campaign>(CAMPAIGNS_ENDPOINTS.CANCEL(campaignId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// Contacts (CRM)
export interface Contact {
  id: string
  waId: string
  name: string | null
  tags: string[]
  attributes: Record<string, string>
  optedIn: boolean
  optedInAt: string | null
  optedOutAt: string | null
  optInSource: string | null
  /**
   * Meta 131026 ("not reachable on WhatsApp") failures in a row. From
   * UNREACHABLE_AFTER on, campaigns and drips skip the contact until a message
   * gets through, they write in, or someone tries again (markContactReachable).
   */
  undeliverableCount?: number
  undeliverableAt?: string | null
  createdAt: string
  updatedAt: string
}

export interface ContactListResponse {
  items: Contact[]
  total: number
  limit: number
  offset: number
}

export interface ContactImportResult {
  total: number
  created: number
  updated: number
  skipped: { line: number; reason: string }[]
}

/** Backend delete/remove handlers return this, not the deleted entity. */
export interface DeleteResult {
  success: boolean
}

export interface ContactListFilters {
  tag?: string
  search?: string
  optedIn?: boolean
  limit?: number
  offset?: number
}

export async function listContacts(
  accountId: string,
  filters: ContactListFilters = {}
): Promise<ContactListResponse> {
  return apiRequest<ContactListResponse>(CONTACTS_ENDPOINTS.LIST({ accountId, ...filters }))
}

// Distinct custom-attribute keys across all contacts (backend does the DISTINCT
// server-side — complete + cheap, unlike deriving from a contact sample).
export async function getContactAttributeKeys(accountId: string): Promise<string[]> {
  return apiRequest<string[]>(CONTACTS_ENDPOINTS.ATTRIBUTE_KEYS(accountId))
}

export interface ContactTag {
  tag: string
  /** Contacts carrying this tag. */
  count: number
  /** How many of those can actually be messaged — the rest are opted out. */
  optedInCount: number
}

/**
 * Every distinct tag on the account, most-used first, counted server-side.
 *
 * Replaces deriving tags from a page of contacts, which quietly omitted any tag
 * that didn't appear in the first 100 rows — so the tag you were looking for
 * was missing exactly when you had enough contacts for tags to matter.
 */
export async function listContactTags(accountId: string): Promise<ContactTag[]> {
  return apiRequest<ContactTag[]>(CONTACTS_ENDPOINTS.TAGS(accountId))
}

/** The most hand-picked contacts the backend takes in one request. */
const MAX_BULK_CONTACTS = 1000

/**
 * Adds and/or removes tags on every contact matching `filters` — the Contacts
 * list's own filters, so it touches the people on screen, however many pages
 * that is. Doesn't start tag-triggered drips or automations. `updated` counts
 * contacts that actually changed (someone already tagged isn't counted).
 */
export async function bulkTagContacts(details: {
  accountId: string
  /** Hand-picked contacts. When given, `filters` is ignored. */
  contactIds?: string[]
  filters?: Pick<ContactListFilters, "tag" | "search" | "optedIn">
  add?: string[]
  remove?: string[]
}): Promise<{ updated: number }> {
  const { accountId, contactIds, filters, add, remove } = details
  const send = (who: object) =>
    apiRequest<{ updated: number }>(CONTACTS_ENDPOINTS.BULK_TAGS, {
      method: "POST",
      body: JSON.stringify({ accountId, ...who, add, remove }),
    })
  if (!contactIds) return send({ ...filters })
  let updated = 0
  for (let from = 0; from < contactIds.length; from += MAX_BULK_CONTACTS) {
    updated += (await send({ contactIds: contactIds.slice(from, from + MAX_BULK_CONTACTS) })).updated
  }
  return { updated }
}

/**
 * Renames a tag on every contact. Segments, drips and automations that name
 * the old tag are not rewritten.
 */
export async function renameContactTag(
  accountId: string,
  from: string,
  to: string
): Promise<{ updated: number }> {
  return apiRequest<{ updated: number }>(CONTACTS_ENDPOINTS.RENAME_TAG, {
    method: "POST",
    body: JSON.stringify({ accountId, from, to }),
  })
}

/** Removes a tag from every contact. The contacts stay. */
export async function deleteContactTag(accountId: string, tag: string): Promise<{ updated: number }> {
  return apiRequest<{ updated: number }>(CONTACTS_ENDPOINTS.DELETE_TAG(accountId, tag), {
    method: "DELETE",
  })
}

/**
 * One contact by id. `CONTACTS_ENDPOINTS.GET` and the backend's
 * `GET /contacts/:id` both already existed; only this wrapper was missing, so
 * the contact profile page can load a single row instead of paging the list
 * looking for it.
 *
 * Throws (404) when the id doesn't belong to the account — callers should treat
 * a failure as "not found" rather than retrying.
 */
export async function getContact(contactId: string, accountId: string): Promise<Contact> {
  return apiRequest<Contact>(CONTACTS_ENDPOINTS.GET(contactId, accountId))
}

export async function createContact(details: {
  accountId: string
  waId: string
  name?: string
  tags?: string[]
  attributes?: Record<string, string>
  optedIn?: boolean
}): Promise<Contact> {
  return apiRequest<Contact>(CONTACTS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

// tags/attributes are full replacements on the backend, not merges
export async function updateContact(
  contactId: string,
  details: {
    accountId: string
    name?: string
    tags?: string[]
    attributes?: Record<string, string>
  }
): Promise<Contact> {
  return apiRequest<Contact>(CONTACTS_ENDPOINTS.UPDATE(contactId), {
    method: "PATCH",
    body: JSON.stringify(details),
  })
}

export async function deleteContact(contactId: string, accountId: string): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(CONTACTS_ENDPOINTS.DELETE(contactId, accountId), {
    method: "DELETE",
  })
}

export async function optInContact(
  contactId: string,
  accountId: string,
  source = "manual"
): Promise<Contact> {
  return apiRequest<Contact>(CONTACTS_ENDPOINTS.OPT_IN(contactId), {
    method: "POST",
    body: JSON.stringify({ accountId, source }),
  })
}

/** "Try again": let campaigns and drips reach a contact marked not reachable. */
export async function markContactReachable(contactId: string, accountId: string): Promise<Contact> {
  return apiRequest<Contact>(CONTACTS_ENDPOINTS.REACHABLE(contactId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function optOutContact(contactId: string, accountId: string): Promise<Contact> {
  return apiRequest<Contact>(CONTACTS_ENDPOINTS.OPT_OUT(contactId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

// CSV is sent as plain text in the JSON body (no multipart) — read the file
// client-side with FileReader before calling this.
export async function importContactsCsv(accountId: string, csv: string): Promise<ContactImportResult> {
  return apiRequest<ContactImportResult>(CONTACTS_ENDPOINTS.IMPORT, {
    method: "POST",
    body: JSON.stringify({ accountId, csv }),
    // Thousands of rows take a while to save.
    timeoutMs: 120_000,
  })
}

export interface ConversationalAutomation {
  enableWelcomeMessage?: boolean
  prompts?: string[]
  commands?: { commandName: string; commandDescription: string }[]
}

// Backend returns the fields flat (NOT wrapped in `{ data }`) — it maps Meta's
// snake_case response to these camelCase fields.
export async function getWhatsappConversationalAutomation(
  accountId: string,
  phoneNumberId: string
): Promise<ConversationalAutomation> {
  return apiRequest<ConversationalAutomation>(
    WHATSAPP_ENDPOINTS.CONVERSATIONAL_AUTOMATION(accountId, phoneNumberId)
  )
}

export async function updateWhatsappConversationalAutomation(details: {
  accountId: string
  phoneNumberId: string
  enableWelcomeMessage: boolean
  prompts: string[]
  commands: { commandName: string; commandDescription: string }[]
}): Promise<unknown> {
  return apiRequest<unknown>(WHATSAPP_ENDPOINTS.CONVERSATIONAL_AUTOMATION(details.accountId, details.phoneNumberId), {
    method: "POST",
    body: JSON.stringify(details),
  })
}

// Lists every WhatsApp number the user has actually completed registration
// for, across all of their linked Facebook accounts. Backed by our own DB
// (fast, no live Graph round-trip) rather than the live Meta WABA list used
// during onboarding.
// Resolving the WhatsApp context sits on the critical path of nearly every
// dashboard page: each one asks for it on mount, and answering costs two
// sequential round trips (the linked accounts, then that account's numbers)
// before the page's own request can even start. Uncached, that was three serial
// round trips on every single navigation.
//
// These module-level caches collapse it to zero after the first resolve and
// dedupe concurrent callers onto one in-flight promise — the sidebar, the
// wallet banner and the page itself all mount together and used to fire the
// same chain three times over.
//
// Deliberately short-lived and explicitly invalidated: `invalidateAccountCaches()`
// runs wherever the answer can actually change (session change, a number added
// or registered), so nothing here can outlive the fact it caches.
const ACCOUNT_CACHE_TTL_MS = 60_000

interface PromiseCache<T> {
  value: Promise<T> | null
  at: number
}

const facebookAccountsCache: PromiseCache<FacebookAccount[]> = { value: null, at: 0 }
const whatsappContextsCache: PromiseCache<WhatsappContext[]> = { value: null, at: 0 }

function cachedFor<T>(cache: PromiseCache<T>, load: () => Promise<T>): Promise<T> {
  if (cache.value && Date.now() - cache.at < ACCOUNT_CACHE_TTL_MS) return cache.value

  cache.at = Date.now()
  // A rejection must never stay in the cache, or one transient network failure
  // poisons every caller for the rest of the TTL — which for this particular
  // lookup means the whole dashboard reporting "no account connected".
  const pending = load().catch((err) => {
    if (cache.value === pending) cache.value = null
    throw err
  })
  cache.value = pending
  return pending
}

/**
 * Drop the cached account/context lookups. Call after anything that can change
 * which accounts or registered numbers exist.
 */
export function invalidateAccountCaches(): void {
  facebookAccountsCache.value = null
  whatsappContextsCache.value = null
}

/** Window event `useActiveNumber` listens for to re-read the active number. */
export const NUMBERS_CHANGED_EVENT = "whatsapp-numbers-changed"

/**
 * The set of numbers itself changed (added, registered, linked, recovered,
 * disconnected). Beyond dropping the module caches, the dashboard's cached
 * active number has to be re-read — it may be the one that was just removed.
 *
 * Deliberately separate from `invalidateAccountCaches()`, which also runs at
 * the start of a number switch: re-reading there would race the switch and
 * could land the old number back on top of the new one.
 */
function numbersChanged(): void {
  invalidateAccountCaches()
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NUMBERS_CHANGED_EVENT))
}

/**
 * `getFacebookAccounts()` behind the shared short-lived cache. Prefer this on
 * any render path; the uncached original is for code that has just mutated the
 * account list and needs the new truth.
 */
export function getFacebookAccountsCached(): Promise<FacebookAccount[]> {
  return cachedFor(facebookAccountsCache, () => getFacebookAccounts())
}

export async function getAvailableWhatsappContexts(): Promise<WhatsappContext[]> {
  return cachedFor(whatsappContextsCache, async () => {
    const accountsRes: any = await getFacebookAccountsCached()
    const accounts = Array.isArray(accountsRes) ? accountsRes : accountsRes?.data
    const facebookAccounts = (accounts || []).filter((a: any) => a.type === "facebook")

    const perAccount = await Promise.all(
      facebookAccounts.map(async (account: any) => {
        try {
          const res: any = await listWhatsappPhoneNumbers(account.id)
          const numbers = Array.isArray(res) ? res : res?.data
          return (numbers || [])
            .filter((n: any) => n.status === "registered")
            .map((n: any) => ({
              accountId: account.id,
              wabaId: n.wabaId,
              phoneNumberId: n.phoneNumberId,
              displayPhoneNumber: n.displayPhoneNumber,
              verifiedName: n.verifiedName,
            }))
        } catch {
          return []
        }
      })
    )

    return perAccount.flat()
  })
}

/** The pick, for as long as this page is open, when the browser refuses to store it. */
let unstoredPhoneNumberId: string | null = null

export function getActiveWhatsappPhoneNumberId(): string | null {
  if (typeof window === "undefined") return null
  if (unstoredPhoneNumberId) return unstoredPhoneNumberId
  try {
    return localStorage.getItem(ACTIVE_PHONE_NUMBER_KEY)
  } catch {
    return null
  }
}

export function setActiveWhatsappPhoneNumberId(phoneNumberId: string): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(ACTIVE_PHONE_NUMBER_KEY, phoneNumberId)
    unstoredPhoneNumberId = null
  } catch {
    // Storage is full or blocked. Thrown, it would take the whole dashboard down with it.
    unstoredPhoneNumberId = phoneNumberId
  }
}

// Resolves which WhatsApp number is "active" for chat/templates: the user's
// last-picked number if it's still registered, otherwise falls back to the
// first available one (and persists that as the new pick).
export async function getActiveWhatsappContext(): Promise<WhatsappContext | null> {
  const contexts = await getAvailableWhatsappContexts()
  if (contexts.length === 0) return null

  const savedId = getActiveWhatsappPhoneNumberId()
  const active = (savedId && contexts.find((c) => c.phoneNumberId === savedId)) || contexts[0]
  setActiveWhatsappPhoneNumberId(active.phoneNumberId)
  return active
}
// ---- Meta WhatsApp Flows -------------------------------------------------
//
// Forms rendered inside the WhatsApp client from JSON registered with Meta.
// Deliberately separate from `Flow` above, which is our own chatbot engine
// driving a conversation through ordinary messages — different product,
// different lifecycle, and conflating them in the UI would be a support burden.

/**
 * Meta owns these transitions; we mirror whatever it reports.
 *
 * `DRAFT` can be edited and only delivered to the account's own testers.
 * `PUBLISHED` is live and its JSON is **frozen forever**. `DEPRECATED` can no
 * longer be sent. `BLOCKED` and `THROTTLED` are imposed by Meta without a
 * webhook, which is why syncing exists.
 */
export type WhatsappFlowStatus = "DRAFT" | "PUBLISHED" | "DEPRECATED" | "BLOCKED" | "THROTTLED"

export interface WhatsappFlow {
  id: string
  accountId: string
  wabaId: string
  /** Meta's id for the flow — what a send actually references. */
  metaFlowId: string
  name: string
  /** Meta's own categories, stored as given: it adds new ones without notice. */
  categories: string[]
  status: WhatsappFlowStatus
  definition?: Record<string, unknown> | null
  /** What Meta objected to in the JSON, when it objected. */
  validationErrors?: Record<string, unknown>[] | null
  publishedAt?: string | null
  deprecatedAt?: string | null
  /** Set only on a `data_api` flow that calls the customer's own server. */
  endpointUrl?: string | null
  lastSyncedAt?: string | null
  createdAt: string
  updatedAt: string
}

/** `sent` — delivered, nothing submitted yet. `orphaned` — a submission whose token we never issued. */
export type WhatsappFlowResponseStatus = "sent" | "completed" | "orphaned"

export interface WhatsappFlowResponse {
  id: string
  accountId: string
  metaFlowId: string
  contactWaId: string
  phoneNumberId?: string | null
  conversationId?: string | null
  waMessageId?: string | null
  status: WhatsappFlowResponseStatus
  /** What the contact filled in. Null until they submit. */
  responseJson?: Record<string, unknown> | null
  submittedAt?: string | null
  createdAt: string
}

export interface WhatsappFlowResponseList {
  total: number
  items: WhatsappFlowResponse[]
}

/**
 * Endpoint encryption keys, per phone number.
 *
 * `configured: true` with `uploadedAt: null` is the single most useful
 * diagnostic here — the pair exists locally but Meta still holds an older
 * public key, so every endpoint request fails to decrypt.
 */
export type FlowKeyStatus =
  | { phoneNumberId: string; configured: false }
  | {
      phoneNumberId: string
      configured: true
      publicKey: string
      uploadedAt: string | null
      createdAt: string
    }

export async function createWhatsappFlow(details: {
  accountId: string
  wabaId: string
  name: string
  categories: string[]
  definition?: Record<string, unknown>
  endpointUrl?: string
}): Promise<WhatsappFlow> {
  return apiRequest<WhatsappFlow>(WHATSAPP_FLOWS_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listWhatsappFlows(accountId: string): Promise<WhatsappFlow[]> {
  return apiRequest<WhatsappFlow[]>(WHATSAPP_FLOWS_ENDPOINTS.LIST(accountId))
}

export async function getWhatsappFlow(flowId: string, accountId: string): Promise<WhatsappFlow> {
  return apiRequest<WhatsappFlow>(WHATSAPP_FLOWS_ENDPOINTS.GET(flowId, accountId))
}

/** Replaces the flow JSON. Rejected once published — Meta freezes it at that point. */
export async function uploadWhatsappFlowDefinition(
  flowId: string,
  accountId: string,
  definition: Record<string, unknown>
): Promise<WhatsappFlow> {
  return apiRequest<WhatsappFlow>(WHATSAPP_FLOWS_ENDPOINTS.UPLOAD_DEFINITION(flowId), {
    method: "POST",
    body: JSON.stringify({ accountId, definition }),
  })
}

/** Irreversible: a published flow's JSON can never be edited again. */
export async function publishWhatsappFlow(
  flowId: string,
  accountId: string
): Promise<WhatsappFlow> {
  return apiRequest<WhatsappFlow>(WHATSAPP_FLOWS_ENDPOINTS.PUBLISH(flowId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/** Retires a flow. It can no longer be sent, and this can't be undone either. */
export async function deprecateWhatsappFlow(
  flowId: string,
  accountId: string
): Promise<WhatsappFlow> {
  return apiRequest<WhatsappFlow>(WHATSAPP_FLOWS_ENDPOINTS.DEPRECATE(flowId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

/**
 * Re-reads status from Meta. Needed because Meta throttles or blocks a flow on
 * its own and neither arrives as a webhook — without this the list can show
 * `PUBLISHED` for something Meta stopped delivering days ago.
 */
export async function syncWhatsappFlow(flowId: string, accountId: string): Promise<WhatsappFlow> {
  return apiRequest<WhatsappFlow>(WHATSAPP_FLOWS_ENDPOINTS.SYNC(flowId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export async function deleteWhatsappFlow(
  flowId: string,
  accountId: string
): Promise<DeleteResult> {
  return apiRequest<DeleteResult>(WHATSAPP_FLOWS_ENDPOINTS.DELETE(flowId, accountId), {
    method: "DELETE",
  })
}

/**
 * Sends a flow to one contact.
 *
 * Goes through this route rather than the ordinary send endpoints because the
 * correlation token has to be issued *before* the send and attached to the
 * message: Meta's submission carries no reference to what triggered it, so a
 * hand-assembled send would produce a response with nothing to attribute it to.
 *
 * `draft: true` delivers a DRAFT flow to a WABA tester — Meta rejects it for
 * anyone else.
 */
export async function sendWhatsappFlowMessage(details: {
  accountId: string
  phoneNumberId: string
  to: string
  /** Our local flow id; the Meta id is resolved server-side. */
  flowId: string
  cta: string
  bodyText: string
  headerText?: string
  footerText?: string
  screen?: string
  data?: Record<string, unknown>
  draft?: boolean
}): Promise<WhatsappSendResult & { flowToken: string }> {
  return sendRequest<WhatsappSendResult & { flowToken: string }>(WHATSAPP_FLOWS_ENDPOINTS.SEND, details)
}

export async function listWhatsappFlowResponses(params: {
  accountId: string
  metaFlowId?: string
  limit?: number
  offset?: number
}): Promise<WhatsappFlowResponseList> {
  return apiRequest<WhatsappFlowResponseList>(WHATSAPP_FLOWS_ENDPOINTS.RESPONSES(params))
}

export async function getFlowKeyStatus(
  accountId: string,
  phoneNumberId: string
): Promise<FlowKeyStatus> {
  return apiRequest<FlowKeyStatus>(
    WHATSAPP_FLOWS_ENDPOINTS.KEY_STATUS(accountId, phoneNumberId)
  )
}

/**
 * Generates a keypair and uploads the public half to Meta. The private half is
 * never returned.
 *
 * **Rotating breaks any flow session in flight** — Meta encrypted those
 * requests to the previous public key — so it's a quiet-window operation, not
 * something to do casually.
 */
export async function rotateFlowKey(
  accountId: string,
  phoneNumberId: string
): Promise<FlowKeyStatus> {
  return apiRequest<FlowKeyStatus>(WHATSAPP_FLOWS_ENDPOINTS.ROTATE_KEY, {
    method: "POST",
    body: JSON.stringify({ accountId, phoneNumberId }),
  })
}

/**
 * What a broadcast would cost, priced before the campaign exists.
 *
 * **An upper bound, not a quote.** Meta bills per 24-hour conversation, so a
 * recipient already inside an open window may cost nothing — and which ones
 * those are can't be known here, because the window moves between the estimate
 * and the send. Over-estimating is the safe direction: visible and fixable,
 * where an under-estimate strands a campaign mid-flight.
 */
export interface CampaignCostEstimate {
  currency: string
  recipientCount: number
  /** Integer-string micros — the total exceeds Number's safe range at scale. */
  totalMicros: string
  /** The pricing category the estimate used. */
  category: string
  /**
   * True when the template wasn't found locally, so `category` is the assumed
   * worst case rather than Meta's own answer. Actual billing uses the category
   * on Meta's status webhook, and Meta re-categorises templates on its own.
   */
  categoryAssumed: boolean
  byCountry: {
    country: string
    count: number
    unitMicros: string
    subtotalMicros: string
  }[]
  /** Stated in the payload so a client reading only JSON still learns the caveat. */
  basis: string
  /** Who pays Meta — see `Wallet.metaBilling`. Provenance only: no markup since
   *  2026-10-10, so it never changes the price. */
  metaBilling?: "customer" | "partner"
  /**
   * What Meta will bill the card on the customer's WhatsApp account for the
   * same sends. Same figure as `totalMicros` — there's no markup, so nothing
   * else is added on top of Meta's own rate-card cost.
   */
  billedByMetaMicros?: string
}

/**
 * Prices a send without creating anything. Audience params mirror campaign
 * creation — `audienceTag` and `segmentId` are mutually exclusive, and omitting
 * both prices every opted-in contact.
 */
// ---------- Repeating broadcasts ----------

export type CampaignSeriesStatus = "active" | "paused" | "cancelled" | "completed"

/**
 *   pending   — waiting for its time
 *   sent      — its campaign was created (open it for delivery)
 *   skipped   — nobody in the audience that day, or skipped by hand
 *   missed    — its time passed while paused or during downtime; never sent late
 *   failed    — creating the campaign failed
 *   cancelled — the series was cancelled first
 */
export type CampaignSeriesRunStatus = "pending" | "sent" | "skipped" | "missed" | "failed" | "cancelled"

export interface CampaignSeriesRun {
  id: string
  runAt: string
  status: CampaignSeriesRunStatus
  campaignId: string | null
  error: string | null
}

export interface CampaignSeries {
  id: string
  name: string
  wabaId?: string
  phoneNumberId?: string
  templateName: string
  templateLanguage: string
  audienceTag: string | null
  segmentId: string | null
  audienceRules?: SegmentRules | null
  recipientTags: string[]
  timeZone: string
  status: CampaignSeriesStatus
  createdAt: string
  runs: CampaignSeriesRun[]
  nextRunAt: string | null
  sentCount: number
}

/** Plans a repeating broadcast: one campaign per time in `runAt`, created at that time. */
export async function createCampaignSeries(details: {
  accountId: string
  wabaId: string
  phoneNumberId: string
  name: string
  templateName: string
  templateLanguage: string
  templateParameters?: string[]
  headerMedia?: TemplateHeaderMedia
  /** Value for the template's text-header variable ("Hi {{1}},"), when it has one. */
  headerText?: string
  /** One value per URL button whose link ends in a variable, in button order. */
  buttonParameters?: string[]
  trackLinks?: boolean
  audienceTag?: string
  segmentId?: string
  audienceRules?: SegmentRules
  recipientTags?: string[]
  timeZone: string
  runAt: string[]
}): Promise<CampaignSeries> {
  return sendRequest<CampaignSeries>(CAMPAIGN_SERIES_ENDPOINTS.CREATE, details, LONG_LIST_TIMEOUT_MS, CAMPAIGN_NO_ANSWER)
}

export async function listCampaignSeries(accountId: string): Promise<CampaignSeries[]> {
  return apiRequest<CampaignSeries[]>(CAMPAIGN_SERIES_ENDPOINTS.LIST(accountId))
}

export async function updateCampaignSeries(
  seriesId: string,
  accountId: string,
  action: "pause" | "resume" | "cancel"
): Promise<CampaignSeries> {
  const url =
    action === "pause"
      ? CAMPAIGN_SERIES_ENDPOINTS.PAUSE(seriesId)
      : action === "resume"
        ? CAMPAIGN_SERIES_ENDPOINTS.RESUME(seriesId)
        : CAMPAIGN_SERIES_ENDPOINTS.CANCEL(seriesId)
  return apiRequest<CampaignSeries>(url, { method: "POST", body: JSON.stringify({ accountId }) })
}

export async function skipCampaignSeriesRun(
  seriesId: string,
  runId: string,
  accountId: string
): Promise<CampaignSeries> {
  return apiRequest<CampaignSeries>(CAMPAIGN_SERIES_ENDPOINTS.SKIP_RUN(seriesId, runId), {
    method: "POST",
    body: JSON.stringify({ accountId }),
  })
}

export interface MetaSpendBucket {
  cost: number
  volume: number
}

/** Why Meta's figures for a WABA failed; `reconnect`/`no_access` both mean "reconnect WhatsApp". */
export type MetaFiguresErrorCode = "reconnect" | "no_access" | "meta"

/** One WABA's charges from Meta — each WABA has its own currency and invoice. */
export interface WabaMetaSpend {
  wabaId: string
  currency: string | null
  /**
   * `cost_unavailable`: the WABA is on a partner's credit line, where Meta
   * reports volume but no cost. `error`: Meta refused; `errorCode: "reconnect"`
   * means the stored token is dead, `"no_access"` that it's live but can't
   * reach this WABA (the login that connected it no longer manages it). Both
   * are fixed by reconnecting.
   */
  status: "ok" | "cost_unavailable" | "error"
  error?: string
  errorCode?: MetaFiguresErrorCode
  total: MetaSpendBucket
  /** Delivered free: inside a customer-service window or a free entry point. */
  freeVolume: number
  byCategory: Array<MetaSpendBucket & { category: string }>
  byNumber: Array<MetaSpendBucket & { phoneNumber: string; phoneNumberId: string | null; verifiedName: string | null }>
  daily: Array<MetaSpendBucket & { date: string }>
  /** ISO 3166-1 alpha-2, as Meta reports it; costliest first. */
  byCountry: Array<MetaSpendBucket & { country: string }>
}

export interface MetaSpend {
  /** The window Meta was asked for: whole UTC days. */
  from: string
  to: string
  wabas: WabaMetaSpend[]
}

/** Meta's own figures; approximate and a few hours behind, per Meta. */
export async function getMetaSpend(accountId: string, from?: string, to?: string): Promise<MetaSpend> {
  return apiRequest<MetaSpend>(BILLING_ENDPOINTS.META_SPEND(accountId, from, to))
}

export interface TemplateSpend {
  /** Meta's template id, or `local:<name>:<language>` for a send whose template row is gone. */
  templateId: string
  /** From our own stored template, not Meta's response. Null if we don't have it locally anymore. */
  name: string | null
  language?: string | null
  category: string | null
  /**
   * Counts are the backend's own send records (status webhooks), maxed with
   * Meta's figure: Meta's template counters stay 0 until the owner confirms
   * template insights and are never backfilled, so alone they read
   * "0 delivered" next to a cost Meta billed.
   */
  sent: number
  delivered: number
  read: number
  /** Ours only. Optional: absent from responses before backend #140. */
  failed?: number
  /** Ours only: sends Meta's status webhook marked billable. */
  charged?: number
  urlClicks: number
  quickReplyClicks: number
  /** Meta's own figure, ex-tax, in `WabaTemplateSpend.currency`. 0 when unknown. */
  amountSpent: number
  /** Our rate-card estimate for `charged`, tax-inclusive, in `estimateCurrency`. */
  estimatedCost?: number | null
  /** Derived from aggregated totals; null with nothing delivered/clicked yet. */
  costPerDelivered: number | null
  costPerUrlClick: number | null
}

export interface WabaTemplateSpend {
  wabaId: string
  /** Currency of Meta's `amountSpent`. Null when Meta's call failed. */
  currency: string | null
  /** Currency of our `estimatedCost` (the billing rate card). */
  estimateCurrency?: string
  /**
   * The state of **Meta's** figures only — `templates` still lists what was
   * sent (our counts, our estimate) whatever this says.
   * `not_enabled`: the account owner hasn't confirmed template analytics for
   * this WABA in WhatsApp Manager yet — we never do that on their behalf.
   * `cost_unavailable`: partner credit line, same as meta-spend.
   */
  status: "ok" | "cost_unavailable" | "not_enabled" | "error"
  error?: string
  errorCode?: MetaFiguresErrorCode | "not_enabled" | "not_available"
  templates: TemplateSpend[]
}

export interface TemplateSpendResponse {
  from: string
  to: string
  wabas: WabaTemplateSpend[]
}

/** Cost per template, from Meta's template_analytics — same information-only framing as getMetaSpend. */
export async function getTemplateSpend(accountId: string, from?: string, to?: string): Promise<TemplateSpendResponse> {
  return apiRequest<TemplateSpendResponse>(BILLING_ENDPOINTS.TEMPLATE_SPEND(accountId, from, to))
}

export interface CampaignAudiencePreview {
  /** People the send would reach now — opted-out contacts are never counted. */
  total: number
  /** Tags those people carry, most common first (top 50). */
  tags: { tag: string; count: number }[]
  /** Per requested attribute: how many of those people have no value for it. */
  missingAttributes?: Record<string, number>
  /** Of `total`, how many the send skips as not reachable on WhatsApp. */
  unreachable?: number
  /** How many in the audience already got `templateName`, whether or not `total` leaves them out. */
  alreadyReceived?: number
}

/** Same audience query the send uses, so the count is the count messaged. */
export async function previewCampaignAudience(details: {
  accountId: string
  audienceTag?: string
  segmentId?: string
  audienceRules?: SegmentRules
  followUpCampaignId?: string
  followUpFilter?: FollowUpFilter
  /** The template to be sent, to count who already got it. */
  templateName?: string
  /** Leave those people out of `total`, as the campaign would. */
  skipAlreadyReceived?: boolean
  /** Contact attributes the message uses, to count who is missing each. */
  attributeKeys?: string[]
}): Promise<CampaignAudiencePreview> {
  return apiRequest<CampaignAudiencePreview>(CAMPAIGNS_ENDPOINTS.AUDIENCE_PREVIEW, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function estimateCampaignCost(params: {
  accountId: string
  templateName: string
  templateLanguage?: string
  audienceTag?: string
  segmentId?: string
  audienceRules?: SegmentRules
  followUpCampaignId?: string
  followUpFilter?: FollowUpFilter
  /** The sending number: numbers in different WABAs can be billed differently by Meta. */
  phoneNumberId?: string
  /** Drips: only opted-in contacts are enrolled, so only they are priced. */
  optedInOnly?: boolean
  /** Leave out people who already got this template, as the campaign will. */
  skipAlreadyReceived?: boolean
}): Promise<CampaignCostEstimate> {
  return apiRequest<CampaignCostEstimate>(BILLING_ENDPOINTS.ESTIMATE(params))
}

/**
 * One thing that happened to a contact. `at` is when the campaign message was
 * sent, or when the drip enrolment started — a pending recipient has no send
 * time and falls back to when the row was created, so the newest campaign
 * doesn't sort last.
 */
export type ContactActivityItem =
  | {
      kind: "campaign"
      at: string
      status: CampaignRecipientStatus
      campaignId: string
      campaignName: string
      /** Free text, not a Meta code/title pair — that's all the column holds. */
      error: string | null
    }
  | {
      kind: "drip"
      at: string
      status: DripEnrollmentStatus
      dripId: string
      dripName: string
      stepIndex: number
      error: string | null
    }

export interface ContactActivityResponse {
  items: ContactActivityItem[]
  /** Across both kinds, not the length of this page. */
  total: number
  limit: number
  offset: number
}

/**
 * Campaign sends and drip enrolments for one contact, newest first.
 *
 * The reverse index nothing else provides: sends are otherwise queryable only
 * per-campaign and per-drip, so assembling this client-side would mean fanning
 * out across every campaign and drip on the account.
 */
export async function getContactActivity(
  contactId: string,
  accountId: string,
  limit?: number,
  offset?: number
): Promise<ContactActivityResponse> {
  return apiRequest<ContactActivityResponse>(
    CONTACTS_ENDPOINTS.ACTIVITY(contactId, accountId, limit, offset)
  )
}

// Outbound webhooks — endpoints the customer registers, which we POST events to.

/**
 * The events the backend publishes. Mirrored from its `WEBHOOK_EVENTS`, which
 * is the single list the DTO, the service and the dispatcher all check against —
 * so an event accepted here but unknown there comes back as a 400 naming the
 * valid ones rather than silently never firing.
 */
export const WEBHOOK_EVENT_NAMES = [
  "message.sent",
  "message.delivered",
  "message.read",
  "message.failed",
  "message.received",
  "contact.created",
  "payment.received",
  "payment.refunded",
  "order.placed",
  "order.fulfilled",
  "order.cancelled",
] as const

export type WebhookEventName = (typeof WEBHOOK_EVENT_NAMES)[number]

/**
 * Who made an endpoint: a person here, or Zapier with an API key when a Zap
 * was turned on. Absent from an older backend, which only had the first.
 */
export type WebhookEndpointSource = "dashboard" | "zapier"

/**
 * An endpoint as the backend presents it — an explicit allowlist on that side,
 * so the signing secret is deliberately absent from every read.
 */
export interface WebhookEndpoint {
  id: string
  accountId: string
  createdByUserId: string | null
  name: string
  url: string
  source?: WebhookEndpointSource
  events: WebhookEventName[]
  active: boolean
  lastSuccessAt: string | null
  lastFailureAt: string | null
  lastError: string | null
  createdAt: string
  updatedAt: string
}

/**
 * The create response — the **only** place the signing secret is readable. It
 * is stored but never returned again, so show it once and say so; a customer
 * who loses it has to rotate rather than ask.
 */
export interface CreatedWebhookEndpoint extends WebhookEndpoint {
  secret: string
}

export type WebhookDeliveryStatus = "pending" | "sending" | "sent" | "failed"

/**
 * One attempt to deliver one event to one endpoint.
 *
 * Deliveries carry no foreign key to the endpoint and outlive it on purpose:
 * what we tried to send is the evidence in a dispute about a missed event.
 */
export interface WebhookDelivery {
  id: string
  endpointId: string
  accountId: string
  event: WebhookEventName
  payload: Record<string, unknown>
  status: WebhookDeliveryStatus
  attempts: number
  nextAttemptAt: string | null
  /** The endpoint's HTTP status, kept on success too — a 2xx that isn't 200 is worth seeing. */
  responseStatus: number | null
  lastError: string | null
  sentAt: string | null
  createdAt: string
}

export interface WebhookDeliveriesResponse {
  items: WebhookDelivery[]
  total: number
  limit: number
  offset: number
}

/**
 * Registers an endpoint. `url` must be https with no credentials in it — the
 * backend rejects http and userinfo rather than trying them at delivery time.
 */
export async function createWebhookEndpoint(details: {
  accountId: string
  name: string
  url: string
  events: WebhookEventName[]
}): Promise<CreatedWebhookEndpoint> {
  return apiRequest<CreatedWebhookEndpoint>(WEBHOOK_ENDPOINTS.CREATE, {
    method: "POST",
    body: JSON.stringify(details),
  })
}

export async function listWebhookEndpoints(accountId: string): Promise<WebhookEndpoint[]> {
  return apiRequest<WebhookEndpoint[]>(WEBHOOK_ENDPOINTS.LIST(accountId))
}

/**
 * Partial update. `accountId` travels in the body here, not the query string —
 * the backend's update DTO is account-scoped on the body.
 */
export async function updateWebhookEndpoint(
  endpointId: string,
  changes: {
    accountId: string
    name?: string
    url?: string
    events?: WebhookEventName[]
    active?: boolean
  }
): Promise<WebhookEndpoint> {
  return apiRequest<WebhookEndpoint>(WEBHOOK_ENDPOINTS.UPDATE(endpointId), {
    method: "PATCH",
    body: JSON.stringify(changes),
  })
}

/**
 * Removes the endpoint. A real delete, unlike revoking an API key — but the
 * delivery history stays behind, so nothing about past events is lost.
 */
export async function deleteWebhookEndpoint(
  endpointId: string,
  accountId: string
): Promise<{ id: string; deleted: boolean }> {
  return apiRequest<{ id: string; deleted: boolean }>(
    WEBHOOK_ENDPOINTS.DELETE(endpointId, accountId),
    { method: "DELETE" }
  )
}

/** Recent attempts for one endpoint, newest first. The debugging surface. */
export async function getWebhookDeliveries(
  endpointId: string,
  accountId: string,
  limit?: number,
  offset?: number
): Promise<WebhookDeliveriesResponse> {
  return apiRequest<WebhookDeliveriesResponse>(
    WEBHOOK_ENDPOINTS.DELIVERIES(endpointId, accountId, limit, offset)
  )
}

// ---------------------------------------------------------------------------
// Web Push — the subscription for this browser, so an incoming message reaches
// the device with the tab closed or the phone locked. The socket can't do that:
// a suspended tab has no socket.

/** `null` when the server has no VAPID keys — push isn't offered then. */
export async function getVapidPublicKey(): Promise<string | null> {
  const res = await apiRequest<{ publicKey: string | null }>(PUSH_ENDPOINTS.VAPID_PUBLIC_KEY)
  return res?.publicKey || null
}

export interface PushSubscriptionBody {
  endpoint: string
  keys: { p256dh: string; auth: string }
  userAgent?: string
}

/** Upsert on endpoint; the server re-points it to whoever is signed in. */
export async function savePushSubscription(body: PushSubscriptionBody): Promise<void> {
  await apiRequest<unknown>(PUSH_ENDPOINTS.SUBSCRIPTIONS, {
    method: "POST",
    body: JSON.stringify(body),
  })
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await apiRequest<unknown>(PUSH_ENDPOINTS.SUBSCRIPTIONS, {
    method: "DELETE",
    body: JSON.stringify({ endpoint }),
  })
}

/**
 * Sign-out half of push, here rather than in lib/web-push.ts because that
 * module imports this one. Bounded by the request timeout; never throws.
 */
async function dropPushSubscriptionOnSignOut(): Promise<void> {
  if (!isPushActive()) return
  setPushActive(false)
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/")
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await deletePushSubscription(sub.endpoint).catch(() => undefined)
    await sub.unsubscribe()
  } catch {
    // Sign-out must not fail over this; the server prunes dead endpoints.
  }
}
