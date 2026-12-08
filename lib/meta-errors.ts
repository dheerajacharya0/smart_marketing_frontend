/**
 * Mirror of the backend's src/common/meta-error-catalog.ts: same codes, same
 * categories, same wording. Change both together; meta-errors.test.ts compares
 * them when the backend checkout sits next to this one.
 *
 * One place that knows what each Meta (WhatsApp Cloud API) error code means
 * for us: which kind of problem it is, who can fix it, how a sender should
 * react, and what to tell the customer.
 *
 * Before this, every sender kept its own sets (RETRYABLE_META_CODES,
 * ACCOUNT_LEVEL_META_CODES, TEMPLATE_REJECTION_CODES, ...) and the frontend a
 * separate three-entry hint table, so the same code was handled and worded
 * differently depending on where it surfaced.
 *
 * Sources: Meta's Cloud API error-code reference and health-status docs.
 * Codes 141xxx come from the health-status endpoint, not from a send.
 */

export type MetaErrorCategory =
  /** Meta won't bill the WhatsApp Business account. */
  | "billing"
  /** The account itself is restricted (locked, unverified, policy block). */
  | "account"
  /** Meta refused the template, not the recipient. */
  | "template"
  /** This recipient can't get the message (not on WhatsApp, blocked, ...). */
  | "recipient"
  /** Meta's per-person cap on marketing messages from all businesses. */
  | "marketing_limit"
  /** Throttled; the same send works later. */
  | "rate_limit"
  /** Meta-side hiccup; the same send works later. */
  | "transient"
  /** The 24-hour customer-service window has closed. */
  | "window_closed"
  /** A code this table doesn't know yet. */
  | "unknown"

/** How a bulk sender (campaign, drip) should react. */
export type MetaErrorHandling =
  /** Try the same recipient again later, within the attempt budget. */
  | "retry"
  /** Nothing is wrong with the recipient; hold every send on the account. */
  | "hold_account"
  /** Every recipient would get the same answer; stop the whole send. */
  | "stop_campaign"
  /** The template is paused and comes back by itself; wait. */
  | "wait_template"
  /** Give up on this recipient only. */
  | "fail"

/** Who can make it go away. */
export type MetaErrorFixer =
  /** The customer, in Meta Business Settings / WhatsApp Manager. */
  | "customer_meta"
  /** The customer, by editing the template or its values. */
  | "customer_template"
  /** Nobody: it's the recipient's side or Meta's policy. */
  | "nobody"
  /** Clears by itself with time. */
  | "time"

export interface MetaErrorInfo {
  code: number
  category: MetaErrorCategory
  handling: MetaErrorHandling
  fixer: MetaErrorFixer
  /** A few words, for a badge or a group heading. */
  label: string
  /** One or two plain sentences: what happened and what to do. */
  hint: string
  /** Where the customer fixes it, when that's a Meta page. */
  fixUrl?: string
}

/**
 * Meta's pages, before metaFixUrl points them at one account. Without an
 * account Business Suite opens whichever business and WhatsApp Business
 * account the person last used, which is how a card ends up on the wrong
 * one when a business has several.
 */
export const META_BILLING_URL = "https://business.facebook.com/billing_hub/accounts"
export const META_SECURITY_CENTER_URL =
  "https://business.facebook.com/latest/settings/security_center/"
export const META_WHATSAPP_MANAGER_URL =
  "https://business.facebook.com/wa/manage/home/"
export const META_TEMPLATES_URL =
  "https://business.facebook.com/wa/manage/message-templates/"
export const META_PHONE_NUMBERS_URL =
  "https://business.facebook.com/wa/manage/phone-numbers/"

/** The Meta account a fix link should open. */
export interface MetaAccountRef {
  wabaId?: string | null
  businessId?: string | null
}

/** Links stored before metaFixUrl existed (health rows keep their problems). */
const LEGACY_URLS: Readonly<Record<string, string>> = {
  "https://business.facebook.com/billing_hub/": META_BILLING_URL,
  "https://business.facebook.com/settings/security": META_SECURITY_CENTER_URL,
}

/** Meta's ids are digits; anything else is dropped rather than put in a URL. */
function metaId(v: string | null | undefined): string | null {
  return v && /^\d{1,30}$/.test(v) ? v : null
}

function withQuery(base: string, params: [string, string | null][]): string {
  const q = params
    .filter((p): p is [string, string] => p[1] !== null)
    .map(([k, v]) => `${k}=${v}`)
    .join("&")
  return q ? `${base}?${q}` : base
}

/**
 * A catalogue link opened on one account: the WhatsApp Business account's
 * own Billing & payments page, its WhatsApp Manager pages, or the business's
 * Security Center. Any other link, an already-specific one included, comes
 * back unchanged, so applying it twice is harmless.
 */
export function metaFixUrl(
  url: string | null | undefined,
  ref: MetaAccountRef = {}
): string | undefined {
  if (!url) return undefined
  const base = LEGACY_URLS[url] ?? url
  const waba = metaId(ref.wabaId)
  const business = metaId(ref.businessId)
  switch (base) {
    case META_BILLING_URL:
      return waba
        ? withQuery("https://business.facebook.com/billing_hub/payment_settings/", [
            ["asset_id", waba],
            ["business_id", business],
            ["placement", "standalone"],
          ])
        : base
    case META_SECURITY_CENTER_URL:
      return withQuery(base, [["business_id", business]])
    case META_WHATSAPP_MANAGER_URL:
    case META_TEMPLATES_URL:
    case META_PHONE_NUMBERS_URL:
      return withQuery(base, [
        ["waba_id", waba],
        ["business_id", business],
      ])
    default:
      return base
  }
}

type Entry = Omit<MetaErrorInfo, "code">

const RATE_LIMIT: Entry = {
  category: "rate_limit",
  handling: "retry",
  fixer: "time",
  label: "Sending too fast",
  hint: "Meta is limiting how fast this number can send. It clears within minutes.",
}

const TRANSIENT: Entry = {
  category: "transient",
  handling: "retry",
  fixer: "time",
  label: "Temporary Meta error",
  hint: "Meta had a temporary problem. It usually clears within minutes.",
}

// The connection to Meta, not the message. Retried: nothing is wrong with
// the recipient, and the customer fixes it by reconnecting.
const CONNECTION_EXPIRED: Entry = {
  category: "account",
  handling: "retry",
  fixer: "customer_meta",
  label: "WhatsApp connection expired",
  hint: "Meta no longer accepts this account's connection (the login expired or was revoked). Reconnect WhatsApp in Settings.",
}

const PERMISSION_MISSING: Entry = {
  category: "account",
  handling: "retry",
  fixer: "customer_meta",
  label: "Permission missing",
  hint: "The WhatsApp connection is missing a permission this needs. Reconnect WhatsApp and allow every permission it asks for.",
}

const TEMPLATE_REFUSED = (label: string, hint: string): Entry => ({
  category: "template",
  handling: "stop_campaign",
  fixer: "customer_template",
  label,
  hint,
})

export const META_ERRORS: Readonly<Record<number, Entry>> = {
  // ── Billing ────────────────────────────────────────────────────────────
  131042: {
    category: "billing",
    handling: "hold_account",
    fixer: "customer_meta",
    label: "Meta billing problem",
    hint: "Meta won't send paid messages until this WhatsApp Business account has a working payment method (and tax details). Add one in Meta's Billing & payments for this exact account, then send again. Only a full admin of the Meta business can.",
    fixUrl: META_BILLING_URL,
  },
  141006: {
    category: "billing",
    handling: "hold_account",
    fixer: "customer_meta",
    label: "No working payment method",
    hint: "Meta has blocked business-initiated messages: this WhatsApp Business account has no working payment method (none added, or the card was declined). Add a card in Meta's Billing & payments for this exact account. Only a full admin of the Meta business can.",
    fixUrl: META_BILLING_URL,
  },

  // ── Account ────────────────────────────────────────────────────────────
  131031: {
    category: "account",
    handling: "hold_account",
    fixer: "customer_meta",
    label: "Account locked by Meta",
    hint: "Meta has locked this WhatsApp Business account, usually for a policy or verification issue. Check WhatsApp Manager for the reason and appeal there.",
    fixUrl: META_WHATSAPP_MANAGER_URL,
  },
  141010: {
    category: "account",
    handling: "retry",
    fixer: "customer_meta",
    label: "Business not verified",
    hint: "The business hasn't passed Meta's business verification, which keeps sending limited. A full admin of the Meta business can start or finish it in Security Center.",
    fixUrl: META_SECURITY_CENTER_URL,
  },
  368: {
    category: "account",
    handling: "retry",
    fixer: "time",
    label: "Temporarily blocked by Meta",
    hint: "Meta has temporarily blocked this account for a policy violation. If it lasts, check WhatsApp Manager for the reason.",
    fixUrl: META_WHATSAPP_MANAGER_URL,
  },

  // ── Template ───────────────────────────────────────────────────────────
  132000: TEMPLATE_REFUSED(
    "Template values missing",
    "The number of values sent doesn't match the template's variables. Fill every variable (header, body and buttons), then send again.",
  ),
  132001: TEMPLATE_REFUSED(
    "Template not found",
    "Meta has no approved template with this name in this language. Check the template's name, language and approval status.",
  ),
  132007: TEMPLATE_REFUSED(
    "Template breaks Meta policy",
    "Meta refused the template's content for its policy. Edit the template and resubmit it.",
  ),
  132012: TEMPLATE_REFUSED(
    "Template value has the wrong format",
    "A value doesn't match the format the template expects (for example text where an image is expected). Check the header and button values.",
  ),
  132016: TEMPLATE_REFUSED(
    "Template disabled",
    "Meta has disabled this template after repeated quality pauses. Create a new template.",
  ),
  132015: {
    category: "template",
    handling: "wait_template",
    fixer: "time",
    label: "Template paused",
    hint: "Meta paused this template for low quality. It comes back by itself: after 3 hours the first time, 6 the second.",
    fixUrl: META_TEMPLATES_URL,
  },
  132005: {
    category: "template",
    handling: "fail",
    fixer: "customer_template",
    label: "Message too long",
    hint: "With this contact's values filled in, the message is longer than Meta allows. Shorten the template or the value.",
  },

  // ── Recipient ──────────────────────────────────────────────────────────
  131026: {
    category: "recipient",
    handling: "fail",
    fixer: "nobody",
    label: "Not reachable on WhatsApp",
    hint: "Meta couldn't deliver to this number: it isn't on WhatsApp, has blocked you, runs an old WhatsApp version, or hasn't accepted WhatsApp's latest terms. Meta doesn't say which.",
  },
  130472: {
    category: "recipient",
    handling: "fail",
    fixer: "nobody",
    label: "In a Meta experiment",
    hint: "Meta is running an experiment on this number that stops it receiving marketing messages. Nothing can be done from our side; utility messages still go through.",
  },

  // ── Marketing limit ────────────────────────────────────────────────────
  // Retryable at send time to keep long-standing behaviour; it mostly
  // arrives later in the status webhook, where it is final.
  131049: {
    category: "marketing_limit",
    handling: "retry",
    fixer: "time",
    label: "Meta's marketing limit",
    hint: "Meta caps how many marketing messages one person gets from all businesses, and this person reached it. Try again after at least 24 hours, or reach them with a reply they start.",
  },

  // ── 24-hour window ─────────────────────────────────────────────────────
  131047: {
    category: "window_closed",
    handling: "fail",
    fixer: "nobody",
    label: "24-hour window closed",
    hint: "The 24-hour window has closed. An approved template is the only way to reach them now.",
  },

  // ── Connection (mapGraphError: TOKEN_INVALID_CODES, PERMISSION_CODES) ──
  102: CONNECTION_EXPIRED,
  190: CONNECTION_EXPIRED,
  463: CONNECTION_EXPIRED,
  467: CONNECTION_EXPIRED,
  3: PERMISSION_MISSING,
  10: PERMISSION_MISSING,
  200: PERMISSION_MISSING,
  299: PERMISSION_MISSING,

  // ── Throttling (mapGraphError: RATE_LIMIT_CODES) ───────────────────────
  4: RATE_LIMIT,
  17: RATE_LIMIT,
  32: RATE_LIMIT,
  613: RATE_LIMIT,
  80007: RATE_LIMIT,
  130429: RATE_LIMIT,
  131048: {
    ...RATE_LIMIT,
    label: "Spam rate limit",
    hint: "Meta limited sending from this number because many recent messages were blocked or reported. Send only to people who expect your messages.",
  },
  131056: {
    ...RATE_LIMIT,
    label: "Too many messages to one person",
    hint: "Too many messages went to this person in a short time. It clears within minutes.",
  },

  // ── Transient ──────────────────────────────────────────────────────────
  1: TRANSIENT,
  2: TRANSIENT,
  131000: TRANSIENT,
}

/** Everything known about a Meta code, or a generic `unknown` entry. */
export function metaErrorInfo(code: number): MetaErrorInfo {
  const entry = META_ERRORS[code]
  if (entry) return { code, ...entry }
  return {
    code,
    category: "unknown",
    handling: "fail",
    fixer: "nobody",
    label: `Meta error ${code}`,
    hint: "Meta refused this message. Meta's own message is shown alongside.",
  }
}

export function isKnownMetaCode(code: number): boolean {
  return code in META_ERRORS
}

/** Whether a sender should try the same recipient again. */
export function isRetryableHandling(handling: MetaErrorHandling): boolean {
  return (
    handling === "retry" ||
    handling === "hold_account" ||
    handling === "wait_template"
  )
}

/**
 * The code at the start of a stored error string ("131026 Message
 * undeliverable", "132000: (#132000) ..."). Used to classify rows written
 * before the code had its own column.
 */
export function metaCodeFromText(
  text: string | null | undefined,
): number | null {
  const m = text?.match(/^\s*(\d{1,7})\b/)
  return m ? Number(m[1]) : null
}
