import type {
  AutomationAction,
  TemplateActionFields,
  AutomationCondition,
  AutomationConditions,
  AutomationRuleDetails,
  AutomationTrigger,
  AutomationTriggerType,
  StoreOrderEvent,
  WhatsappTemplate,
} from "@/services/api"
import {
  fitTemplateInputs,
  templateInputProblems,
  templateSpec,
  type TemplateInputValues,
  type TemplateSpec,
} from "@/lib/template-spec"

/**
 * Mirrors the backend's `src/automation/automation-rules.ts` zod schemas so the
 * rule builder can show inline errors instead of turning every mistake into a
 * 400. The backend stays the source of truth — anything here that disagrees is
 * a bug here, and every limit below is copied from a zod constraint, not
 * invented.
 *
 * Limits are exported rather than inlined so the form inputs (`maxLength`,
 * `max`) and the validator can't drift apart.
 */

export const NAME_MAX = 200
export const KEYWORDS_MAX = 50
export const BUTTON_IDS_MAX = 50
export const TAG_MAX = 100
export const NO_REPLY_HOURS_MIN = 1
/** 30 days. Past that the 24h session window is long shut and only a template can send. */
export const NO_REPLY_HOURS_MAX = 720
export const AD_KEYS_MAX = 50
export const CONDITIONS_MAX = 20
export const ACTIONS_MIN = 1
export const ACTIONS_MAX = 10
export const SEND_TEXT_MAX = 4096
export const ATTRIBUTE_KEY_MAX = 100
export const ATTRIBUTE_VALUE_MAX = 1000
export const TEMPLATE_PARAMETERS_MAX = 20
export const WEBHOOK_URL_MAX = 2000
export const PRIORITY_MIN = 0
export const PRIORITY_MAX = 1000
export const PAYMENT_AMOUNT_MAX = 100
export const PAYMENT_DESCRIPTION_MAX = 255
export const PAYMENT_MESSAGE_MAX = 1024
export const PAYMENT_BUTTON_MAX = 20
export const PAYMENT_EXPIRY_HOURS_MAX = 720

export interface RuleIssue {
  /** Which part of the form to point at. */
  field: "name" | "phoneNumberId" | "trigger" | "conditions" | "actions" | "priority"
  /** Index within `conditions` / `actions`, when the issue is on one row. */
  index?: number
  message: string
}

// ---- Vocabulary ----------------------------------------------------------

export const TRIGGER_TYPES: readonly AutomationTriggerType[] = [
  "keyword",
  "button",
  "new_contact",
  "tag_added",
  "no_reply",
  "ad_click",
  "store_order",
  "payment_received",
]

export type AutomationActionType = AutomationAction["type"]

export const ACTION_TYPES: readonly AutomationActionType[] = [
  "send_text",
  "send_template",
  "add_tag",
  "remove_tag",
  "set_attribute",
  "assign_agent",
  "start_flow",
  "call_webhook",
  "send_payment_link",
]

export type AutomationConditionType = AutomationCondition["type"]

export const CONDITION_TYPES: readonly AutomationConditionType[] = [
  "tag",
  "attribute",
  "opted_in",
  "text",
]

/** Plain-language labels — the builder never shows a raw discriminator. */
export const TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  keyword: "Someone sends a message",
  button: "Someone taps a button",
  new_contact: "A new contact is added",
  tag_added: "A label is added to a contact",
  no_reply: "Nobody replied for a while",
  ad_click: "Someone messages from an ad",
  store_order: "A store order is placed, shipped or cancelled",
  payment_received: "A payment link is paid",
}

export const TRIGGER_HINTS: Record<AutomationTriggerType, string> = {
  keyword: "Fires on inbound text. Use the catch-all match to reply to anything.",
  button: "Fires when someone taps a button in one of your messages.",
  new_contact: "Fires once, when the contact is first created.",
  tag_added:
    "Fires the first time a contact gets this label: added in a chat, on the contact, through the API or Zapier, or by AI labels. Not by bulk labelling, a CSV import or another rule.",
  no_reply: "Fires when your last message has gone unanswered for this long.",
  ad_click:
    "Fires on the first message of a chat started from a Click-to-WhatsApp ad. Checked before your bot flows and your other rules, so the ad's own reply wins.",
  store_order:
    "Fires once per order when something happens to it on your connected store (Integrations). Messages the order's phone number; opted-out contacts are skipped. Past orders never fire.",
  payment_received:
    "Fires once when a buyer pays a payment link sent from this number. The payment itself is already in Revenue; use this to say thanks or label the contact.",
}

export const STORE_ORDER_EVENT_LABELS: Record<StoreOrderEvent, string> = {
  placed: "Order placed",
  fulfilled: "Order shipped",
  cancelled: "Order cancelled",
}

export const STORE_ORDER_EVENT_HINTS: Record<StoreOrderEvent, string> = {
  placed:
    "When the order becomes a sale: at checkout for cash on delivery, once paid for online payments.",
  fulfilled: "Shopify: every item fulfilled. WooCommerce: the order is marked Completed.",
  cancelled:
    "When the store cancels an order that had counted as a sale. Unpaid checkouts the store cancels on its own don't fire.",
}

/** Tokens a store-order rule can use in its template values, with an example each. */
export const ORDER_TOKENS: readonly { token: string; example: string }[] = [
  { token: "{{order.number}}", example: "#1077" },
  { token: "{{order.total}}", example: "₹1,499.00" },
  { token: "{{order.customer_name}}", example: "Asha (WooCommerce only)" },
  { token: "{{order.tracking_number}}", example: "AWB123" },
  { token: "{{order.tracking_url}}", example: "https://…" },
]

/** Tokens a payment-received rule can use, with an example each. */
export const PAYMENT_TOKENS: readonly { token: string; example: string }[] = [
  { token: "{{payment.amount}}", example: "₹1,499.00" },
  { token: "{{payment.description}}", example: "Order #1077" },
]

export const ACTION_LABELS: Record<AutomationActionType, string> = {
  send_text: "Send a text message",
  send_template: "Send a template",
  add_tag: "Add a label",
  remove_tag: "Remove a label",
  set_attribute: "Set a contact field",
  assign_agent: "Assign to a teammate",
  start_flow: "Start a bot flow",
  call_webhook: "Call a webhook",
  send_payment_link: "Send a payment link",
}

export const CONDITION_LABELS: Record<AutomationConditionType, string> = {
  tag: "Contact label",
  attribute: "Contact field",
  opted_in: "Opt-in status",
  text: "Message text",
}

// ---- Defaults ------------------------------------------------------------

export function defaultTrigger(type: AutomationTriggerType): AutomationTrigger {
  switch (type) {
    case "keyword":
      return { type: "keyword", matchType: "contains", keywords: [] }
    case "button":
      return { type: "button", buttonIds: [] }
    case "new_contact":
      return { type: "new_contact" }
    case "tag_added":
      return { type: "tag_added", tag: "" }
    case "no_reply":
      return { type: "no_reply", hours: 24 }
    case "ad_click":
      return { type: "ad_click", adKeys: [] }
    case "store_order":
      return { type: "store_order", event: "placed", platforms: [] }
    case "payment_received":
      return { type: "payment_received" }
  }
}

export function defaultAction(type: AutomationActionType): AutomationAction {
  switch (type) {
    case "send_text":
      return { type: "send_text", text: "" }
    case "send_template":
      return { type: "send_template", templateName: "", templateLanguage: "" }
    case "add_tag":
      return { type: "add_tag", tag: "" }
    case "remove_tag":
      return { type: "remove_tag", tag: "" }
    case "set_attribute":
      return { type: "set_attribute", key: "", value: "" }
    case "assign_agent":
      return { type: "assign_agent", agentUserId: "" }
    case "start_flow":
      return { type: "start_flow", flowId: "" }
    case "call_webhook":
      return { type: "call_webhook", url: "", includeContact: true }
    case "send_payment_link":
      return { type: "send_payment_link", amount: "", description: "" }
  }
}

export function defaultCondition(type: AutomationConditionType): AutomationCondition {
  switch (type) {
    case "tag":
      return { type: "tag", operator: "has", value: "" }
    case "attribute":
      return { type: "attribute", key: "", operator: "equals", value: "" }
    case "opted_in":
      return { type: "opted_in", value: true }
    case "text":
      return { type: "text", operator: "contains", value: "" }
  }
}

/** Attribute operators that take no value — the value input hides for these. */
export function attributeOperatorTakesValue(
  operator: Extract<AutomationCondition, { type: "attribute" }>["operator"]
): boolean {
  return operator !== "exists" && operator !== "not_exists"
}

// ---- Validation ----------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

function validateTrigger(trigger: AutomationTrigger): RuleIssue[] {
  const issues: RuleIssue[] = []
  switch (trigger.type) {
    case "keyword":
      // The one cross-field rule the server enforces separately from the schema:
      // a catch-all needs no keywords, anything else is unreachable without them.
      if (trigger.matchType !== "any" && trigger.keywords.length === 0) {
        issues.push({ field: "trigger", message: "Add at least one keyword" })
      }
      if (trigger.keywords.length > KEYWORDS_MAX) {
        issues.push({ field: "trigger", message: `At most ${KEYWORDS_MAX} keywords` })
      }
      break
    case "button":
      if (trigger.buttonIds.length > BUTTON_IDS_MAX) {
        issues.push({ field: "trigger", message: `At most ${BUTTON_IDS_MAX} button ids` })
      }
      break
    case "tag_added":
      if (!trigger.tag.trim()) {
        issues.push({ field: "trigger", message: "Pick the label that should trigger this" })
      } else if (trigger.tag.length > TAG_MAX) {
        issues.push({ field: "trigger", message: `Label is limited to ${TAG_MAX} characters` })
      }
      break
    case "no_reply":
      if (
        !Number.isInteger(trigger.hours) ||
        trigger.hours < NO_REPLY_HOURS_MIN ||
        trigger.hours > NO_REPLY_HOURS_MAX
      ) {
        issues.push({
          field: "trigger",
          message: `Wait time must be a whole number of hours between ${NO_REPLY_HOURS_MIN} and ${NO_REPLY_HOURS_MAX} (30 days)`,
        })
      }
      break
    case "ad_click":
      if (trigger.adKeys.length > AD_KEYS_MAX) {
        issues.push({ field: "trigger", message: `At most ${AD_KEYS_MAX} ads` })
      }
      break
    case "new_contact":
    case "store_order":
    case "payment_received":
      break
  }
  return issues
}

/**
 * "499", "1,499.50", "₹ 1,499" as paise, or null. Mirrors the backend's
 * `parseAmountToMinor` (src/payments/payment-amount.ts): ₹1 to ₹1 crore, at
 * most two decimals, parsed as text so 0.29 never becomes 28 paise.
 */
export function parseRupeesToPaise(raw: string): number | null {
  const text = String(raw ?? "")
    .replace(/[₹,\s]/g, "")
    .replace(/^(INR|Rs\.?)/i, "")
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text)
  if (!m) return null
  const paise = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"))
  if (paise < 100 || paise > 1_000_000_000) return null
  return paise
}

function validateCondition(condition: AutomationCondition, index: number): RuleIssue[] {
  const issues: RuleIssue[] = []
  const at = (message: string): RuleIssue => ({ field: "conditions", index, message })

  switch (condition.type) {
    case "tag":
      if (!condition.value.trim()) issues.push(at("Pick a label"))
      break
    case "attribute":
      if (!condition.key.trim()) issues.push(at("Pick a contact field"))
      else if (condition.key.length > ATTRIBUTE_KEY_MAX) {
        issues.push(at(`Field name is limited to ${ATTRIBUTE_KEY_MAX} characters`))
      }
      if (attributeOperatorTakesValue(condition.operator) && !condition.value?.trim()) {
        issues.push(at("Enter a value to compare against"))
      }
      break
    case "text":
      if (!condition.value.trim()) issues.push(at("Enter the text to look for"))
      break
    case "opted_in":
      break
  }
  return issues
}

/** A template action's saved values, sized to its template. */
export function templateActionInputs(
  spec: TemplateSpec,
  action: TemplateActionFields
): TemplateInputValues {
  return fitTemplateInputs(spec, {
    bodyParameters: action.parameters,
    headerText: action.headerText,
    buttonParameters: action.buttonParameters,
  })
}

/** What a template send is missing, as the server checks on save. */
function templateFieldIssues(fields: TemplateActionFields, templates?: readonly WhatsappTemplate[]): string[] {
  const issues: string[] = []
  if (!fields.templateName.trim()) issues.push("Pick a template")
  // Language is filled in from the picked template, so an empty one means
  // the template list and the selection have gone out of step.
  else if (!fields.templateLanguage.trim()) issues.push("Template language is missing")
  if ((fields.parameters?.length ?? 0) > TEMPLATE_PARAMETERS_MAX) {
    issues.push(`At most ${TEMPLATE_PARAMETERS_MAX} template values`)
  }
  // Everything the picked template takes (header variable, body variables,
  // URL buttons, media header). Skipped while the template list is loading
  // or the template is unknown.
  const template = templates?.find(
    (t) => t.name === fields.templateName && (!fields.templateLanguage || t.language === fields.templateLanguage)
  )
  if (template) {
    const spec = templateSpec(template)
    const problem = templateInputProblems(spec, templateActionInputs(spec, fields), fields.headerMedia)[0]
    if (problem) issues.push(problem)
  }
  return issues
}

function validateAction(
  action: AutomationAction,
  index: number,
  templates?: readonly WhatsappTemplate[]
): RuleIssue[] {
  const issues: RuleIssue[] = []
  const at = (message: string): RuleIssue => ({ field: "actions", index, message })

  switch (action.type) {
    case "send_text":
      if (!action.text.trim()) issues.push(at("Message text is required"))
      else if (action.text.length > SEND_TEXT_MAX) {
        issues.push(at(`Message is limited to ${SEND_TEXT_MAX} characters`))
      }
      if (action.fallbackTemplate) {
        issues.push(
          ...templateFieldIssues(action.fallbackTemplate, templates).map((m) =>
            at(`Template for a closed window: ${m.charAt(0).toLowerCase()}${m.slice(1)}`)
          )
        )
      }
      break
    case "send_template":
      issues.push(...templateFieldIssues(action, templates).map(at))
      break
    case "add_tag":
    case "remove_tag":
      if (!action.tag.trim()) issues.push(at("Label is required"))
      else if (action.tag.length > TAG_MAX) {
        issues.push(at(`Label is limited to ${TAG_MAX} characters`))
      }
      break
    case "set_attribute":
      if (!action.key.trim()) issues.push(at("Field name is required"))
      else if (action.key.length > ATTRIBUTE_KEY_MAX) {
        issues.push(at(`Field name is limited to ${ATTRIBUTE_KEY_MAX} characters`))
      }
      if (action.value.length > ATTRIBUTE_VALUE_MAX) {
        issues.push(at(`Value is limited to ${ATTRIBUTE_VALUE_MAX} characters`))
      }
      break
    case "assign_agent":
      if (!UUID_RE.test(action.agentUserId)) issues.push(at("Pick a teammate"))
      break
    case "start_flow":
      if (!UUID_RE.test(action.flowId)) issues.push(at("Pick a flow"))
      break
    case "call_webhook":
      if (!isHttpUrl(action.url)) issues.push(at("Enter a full http(s) URL"))
      else if (action.url.length > WEBHOOK_URL_MAX) {
        issues.push(at(`URL is limited to ${WEBHOOK_URL_MAX} characters`))
      }
      break
    case "send_payment_link":
      if (!action.amount.trim()) issues.push(at("Enter an amount"))
      else if (!action.amount.includes("{{") && parseRupeesToPaise(action.amount) == null) {
        issues.push(at("Amount must be from ₹1 to ₹1,00,00,000, with at most two decimals"))
      }
      if (!action.description.trim()) issues.push(at("Description is required"))
      else if (action.description.length > PAYMENT_DESCRIPTION_MAX) {
        issues.push(at(`Description is limited to ${PAYMENT_DESCRIPTION_MAX} characters`))
      }
      if ((action.message?.length ?? 0) > PAYMENT_MESSAGE_MAX) {
        issues.push(at(`Message is limited to ${PAYMENT_MESSAGE_MAX} characters`))
      }
      if ((action.buttonText?.length ?? 0) > PAYMENT_BUTTON_MAX) {
        issues.push(at(`Button text is limited to ${PAYMENT_BUTTON_MAX} characters`))
      }
      if (
        action.expiresInHours != null &&
        (!Number.isInteger(action.expiresInHours) ||
          action.expiresInHours < 1 ||
          action.expiresInHours > PAYMENT_EXPIRY_HOURS_MAX)
      ) {
        issues.push(at(`Expiry must be a whole number of hours from 1 to ${PAYMENT_EXPIRY_HOURS_MAX}`))
      }
      break
  }
  return issues
}

/**
 * Everything the server would reject, checked before we ask it. Returns every
 * issue rather than the first, so the form can mark all the bad rows at once.
 */
export function validateRule(
  rule: Pick<AutomationRuleDetails, "name" | "phoneNumberId" | "trigger" | "actions"> &
    Partial<Pick<AutomationRuleDetails, "conditions" | "priority">>,
  /** Approved templates, to check template actions against; omit to skip that. */
  templates?: readonly WhatsappTemplate[]
): RuleIssue[] {
  const issues: RuleIssue[] = []

  if (!rule.phoneNumberId) {
    issues.push({ field: "phoneNumberId", message: "Pick a phone number" })
  }
  if (!rule.name.trim()) {
    issues.push({ field: "name", message: "Name is required" })
  } else if (rule.name.length > NAME_MAX) {
    issues.push({ field: "name", message: `Name is limited to ${NAME_MAX} characters` })
  }

  issues.push(...validateTrigger(rule.trigger))

  const conditions = rule.conditions
  if (conditions) {
    // `{ combinator, conditions: [] }` is not "no conditions" to the server —
    // it fails `.min(1)`. Send null instead; the builder does that on save.
    if (conditions.conditions.length === 0) {
      issues.push({ field: "conditions", message: "Remove the condition group or add a condition" })
    } else if (conditions.conditions.length > CONDITIONS_MAX) {
      issues.push({ field: "conditions", message: `At most ${CONDITIONS_MAX} conditions` })
    }
    conditions.conditions.forEach((condition, i) => {
      issues.push(...validateCondition(condition, i))
    })
  }

  if (rule.actions.length < ACTIONS_MIN) {
    issues.push({ field: "actions", message: "Add at least one action" })
  } else if (rule.actions.length > ACTIONS_MAX) {
    issues.push({ field: "actions", message: `At most ${ACTIONS_MAX} actions` })
  }
  rule.actions.forEach((action, i) => {
    issues.push(...validateAction(action, i, templates))
    // A shopper usually hasn't messaged the business in the last 24 hours, so
    // WhatsApp refuses free text; the send would fail on every order.
    if (rule.trigger.type === "store_order" && action.type === "send_payment_link") {
      issues.push({
        field: "actions",
        index: i,
        message:
          "Store customers usually haven't messaged you in the last 24 hours, so WhatsApp won't deliver a payment link here.",
      })
    }
    if (rule.trigger.type === "payment_received" && action.type === "send_payment_link") {
      issues.push({ field: "actions", index: i, message: "A paid link can't send another payment link." })
    }
    if (rule.trigger.type === "store_order" && action.type === "send_text" && !action.fallbackTemplate) {
      issues.push({
        field: "actions",
        index: i,
        message:
          "Store customers usually haven't messaged you in the last 24 hours, so WhatsApp only allows a template here. Add a template for a closed window, or use \"Send a template\".",
      })
    }
  })

  const priority = rule.priority
  if (priority != null) {
    if (!Number.isInteger(priority) || priority < PRIORITY_MIN || priority > PRIORITY_MAX) {
      issues.push({
        field: "priority",
        message: `Priority must be a whole number between ${PRIORITY_MIN} and ${PRIORITY_MAX}`,
      })
    }
  }

  return issues
}

// ---- Summaries -----------------------------------------------------------

/** One-line "when this happens" for the rule list. */
export function describeTrigger(trigger: AutomationTrigger): string {
  switch (trigger.type) {
    case "keyword":
      if (trigger.matchType === "any") return "Any inbound message"
      return `Message ${trigger.matchType === "exact" ? "is" : "contains"} ${trigger.keywords.join(", ")}`
    case "button":
      return trigger.buttonIds.length ? `Button: ${trigger.buttonIds.join(", ")}` : "Any button tap"
    case "new_contact":
      return "New contact added"
    case "tag_added":
      return `Label "${trigger.tag}" added`
    case "no_reply":
      return `No reply for ${trigger.hours}h`
    case "ad_click":
      return trigger.adKeys.length === 0
        ? "Message from any ad"
        : trigger.adKeys.length === 1
          ? "Message from 1 ad"
          : `Message from ${trigger.adKeys.length} ads`
    case "store_order": {
      const where =
        trigger.platforms.length === 1
          ? ` on ${trigger.platforms[0] === "shopify" ? "Shopify" : "WooCommerce"}`
          : ""
      return `${STORE_ORDER_EVENT_LABELS[trigger.event]}${where}`
    }
    case "payment_received":
      return "Payment link paid"
  }
}

/**
 * One-line summary of a single action. `names` resolves the ids an action
 * stores — without it a rule reads "Assign to 8f3c…", which tells nobody
 * anything.
 */
export function describeAction(
  action: AutomationAction,
  names?: { flows?: Record<string, string>; agents?: Record<string, string> }
): string {
  switch (action.type) {
    case "send_text":
      return action.fallbackTemplate
        ? `Reply: ${action.text} (or template ${action.fallbackTemplate.templateName} outside 24h)`
        : `Reply: ${action.text}`
    case "send_template":
      return `Send template ${action.templateName}`
    case "add_tag":
      return `Add label "${action.tag}"`
    case "remove_tag":
      return `Remove label "${action.tag}"`
    case "set_attribute":
      return `Set ${action.key} = ${action.value}`
    case "assign_agent":
      return `Assign to ${names?.agents?.[action.agentUserId] ?? action.agentName ?? "a teammate"}`
    case "start_flow":
      return `Start chatbot ${names?.flows?.[action.flowId] ?? "that was deleted"}`
    case "call_webhook":
      return `Call ${action.url}`
    case "send_payment_link": {
      const paise = parseRupeesToPaise(action.amount)
      const amount =
        paise == null
          ? action.amount
          : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100)
      return `Payment link ${amount}: ${action.description}`
    }
  }
}

/** One "only if" of a rule: `city is Mumbai`. */
export function describeRuleCondition(condition: AutomationCondition): string {
  switch (condition.type) {
    case "tag":
      return `${condition.operator === "has" ? "They have" : "They don't have"} the label "${condition.value}"`
    case "attribute": {
      const is = { equals: "is", not_equals: "is not", contains: "contains", exists: "is set", not_exists: "is not set" }[condition.operator]
      return [condition.key, is, attributeOperatorTakesValue(condition.operator) && condition.value].filter(Boolean).join(" ")
    }
    case "opted_in":
      return condition.value ? "They are opted in" : "They are opted out"
    case "text": {
      const does = { contains: "contains", equals: "is exactly", not_contains: "doesn't contain" }[condition.operator]
      return `Their message ${does} "${condition.value}"`
    }
  }
}

/**
 * True when this rule swallows every inbound message on its number, making
 * every lower-priority keyword rule unreachable — only the first match fires.
 * A warning, not an error: the server allows it, and it is the right shape for
 * a last-resort fallback sitting at the highest priority number.
 */
export function isCatchAll(trigger: AutomationTrigger): boolean {
  return trigger.type === "keyword" && trigger.matchType === "any"
}

interface ShadowCandidate {
  id: string
  phoneNumberId: string
  isActive: boolean
  priority: number
  trigger: AutomationTrigger
  conditions?: AutomationConditions | null
}

/**
 * Rules that hide this one: an active, unconditional catch-all on the same
 * number running at the same priority or earlier (lower number). The server
 * fires only the first match and orders by priority alone, so a tie is
 * genuinely ambiguous and counts as shadowing.
 *
 * Scoped to keyword rules on both sides because the engine matches
 * `trigger.type` against the event type first — a keyword catch-all never
 * touches a `button`, `new_contact`, `tag_added` or `no_reply` rule. A catch-all
 * carrying conditions can decline to fire, so it doesn't shadow either.
 */
export function shadowedBy<T extends ShadowCandidate>(rule: T, all: readonly T[]): T[] {
  if (!rule.isActive || rule.trigger.type !== "keyword" || isCatchAll(rule.trigger)) return []
  return all.filter(
    (other) =>
      other.id !== rule.id &&
      other.isActive &&
      other.phoneNumberId === rule.phoneNumberId &&
      isCatchAll(other.trigger) &&
      !other.conditions &&
      other.priority <= rule.priority
  )
}

/**
 * The rule without spaces around what was typed: phone keyboards add one after a word, and then
 * a label, a field name or a compared value matches nothing.
 */
export function tidyRule<T extends Pick<AutomationRuleDetails, "trigger" | "actions"> & { conditions?: AutomationConditions | null }>(
  rule: T,
): T {
  return {
    ...rule,
    trigger: rule.trigger.type === "tag_added" ? { ...rule.trigger, tag: rule.trigger.tag.trim() } : rule.trigger,
    conditions: rule.conditions && {
      ...rule.conditions,
      conditions: rule.conditions.conditions.map((c): AutomationCondition => {
        if (c.type === "attribute") return { ...c, key: c.key.trim(), ...(c.value === undefined ? {} : { value: c.value.trim() }) }
        return c.type === "opted_in" ? c : { ...c, value: c.value.trim() }
      }),
    },
    actions: rule.actions.map((a): AutomationAction => {
      if (a.type === "add_tag" || a.type === "remove_tag") return { ...a, tag: a.tag.trim() }
      if (a.type === "set_attribute") return { ...a, key: a.key.trim(), value: a.value.trim() }
      return a.type === "call_webhook" ? { ...a, url: a.url.trim() } : a
    }),
  }
}

/** `{ combinator, conditions: [] }` is invalid server-side — send null. */
export function normalizeConditions(
  conditions: AutomationConditions | null | undefined
): AutomationConditions | null {
  if (!conditions || conditions.conditions.length === 0) return null
  return conditions
}
