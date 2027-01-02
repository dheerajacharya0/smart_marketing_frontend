import type { Page, Route } from "@playwright/test"
import { ads, calls, forms, ledger, links, moreDrips, moreFlows, moreTemplates, onTheWay, rules } from "./sample-rows"

/**
 * A pretend backend for the signed-in pages: every request to the API is
 * answered here from invented data, so these specs need neither a server nor
 * an account. Every name says "Sample" so a screenshot can't pass for a real one.
 */

const HOUR = 3_600_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()

const chat = (id: string, name: string, hours: number, preview: string, more: Record<string, unknown> = {}) => ({
  id,
  wabaId: "w1",
  phoneNumberId: "p1",
  contactWaId: `91980000000${id.slice(1)}`,
  contactName: name,
  lastMessageAt: ago(hours),
  lastMessagePreview: preview,
  lastMessageDirection: "inbound",
  unreadCount: 0,
  assigneeId: null,
  assigneeName: null,
  labels: [],
  createdAt: ago(400),
  ...more,
})

const chats = [
  chat("c1", "Sample Meera", 21.4, "Is the blue one still available? I need it by Saturday.", { unreadCount: 2, labels: ["vip", "wholesale"] }),
  chat("c2", "Sample Arjun", 3, "Someone from our team will reply soon.", {
    lastMessageDirection: "outbound",
    lastMessageId: "wa-x2",
    lastMessageStatus: "delivered",
    aiHandoffAt: ago(3),
    needsPersonAt: ago(3),
    aiHandoffSummary: "Wants a bulk price for 40 pieces and delivery to Pune before the 5th.",
  }),
  chat("c3", "Sample Kabir", 1, "Thanks, that works for me", { unreadCount: 1 }),
  chat("c4", "Sample Zoya", 50, "Any update?"),
  chat("c5", "Sample Ravi", 6, "[image]", {
    lastMessageDirection: "outbound",
    lastMessageId: "wa-x5",
    lastMessageStatus: "read",
    assigneeId: "u1",
    assigneeName: "Sample Owner",
  }),
  chat("c6", "Sample Longname Venkataraghavan Subramaniam", 30, "ok", {
    lastMessageDirection: "outbound",
    lastMessageId: "wa-x6",
    lastMessageStatus: "failed",
    pinnedAt: ago(10),
    mutedUntil: "9999-12-31T00:00:00.000Z",
  }),
  chat("c7", "Sample Archived", 90, "Thank you!", { archivedAt: ago(20), unreadCount: 1 }),
]

const contacts = chats.map((c, i) => ({
  id: `k${i + 1}`,
  waId: c.contactWaId,
  name: c.contactName,
  tags: i === 0 ? ["vip", "wholesale"] : i === 1 ? ["price-enquiry"] : [],
  attributes: i === 0 ? { city: "Pune" } : {},
  optedIn: i !== 3,
  optedInAt: i !== 3 ? ago(300) : null,
  optedOutAt: null,
  optInSource: null,
  createdAt: ago(400 + i),
  updatedAt: ago(1),
}))

const message = (id: string, hours: number, direction: "inbound" | "outbound", payload: unknown, more = {}) => ({
  id,
  waMessageId: `wa-${id}`,
  direction,
  wabaId: "w1",
  phoneNumberId: "p1",
  status: direction === "outbound" ? "read" : undefined,
  payload,
  receivedAt: ago(hours),
  ...more,
})
const said = (text: string) => ({ type: "text", text: { body: text } })

const messages = [
  message("m7", 21.3, "inbound", { type: "reaction", reaction: { message_id: "wa-m5", emoji: "❤️" } }, { messageType: "reaction" }),
  message("m6", 21.4, "inbound", { ...said("Is the blue one still available? I need it by Saturday."), context: { id: "wa-m5" } }),
  message("m5", 22, "outbound", { ...said("We have it in blue and green."), body: "We have it in blue and green." }, { source: "ai" }),
  message("m4", 23, "inbound", said("Do you have this in blue?")),
  message("m3", 70, "outbound", { body: "Your order is delivered. Thank you!" }),
  message("m2", 96, "inbound", said("Yes, please send it")),
  message("m1", 97, "outbound", { body: "Hello! Would you like to see our new catalogue?" }),
]

const campaign = (
  id: string,
  name: string,
  status: string,
  counts: [total: number, sent: number, delivered: number, read: number, replied: number, failed: number],
  start: number | null,
  more: Record<string, unknown> = {},
) => ({
  id,
  name,
  status,
  accountId: "a1",
  wabaId: "w1",
  phoneNumberId: "p1",
  templateName: "sample_offer",
  templateLanguage: "en",
  templateParameters: ["{{name}}"],
  audienceTag: null,
  totalRecipients: counts[0],
  sentCount: counts[1],
  deliveredCount: counts[2],
  readCount: counts[3],
  repliedCount: counts[4],
  failedCount: counts[5],
  skippedCount: 0,
  scheduledAt: null,
  startedAt: start === null ? null : ago(start),
  completedAt: status === "completed" && start !== null ? ago(start - 1) : null,
  createdAt: ago((start ?? 0) + 1),
  updatedAt: ago(1),
  ...more,
})

export const campaigns = [
  campaign("g1", "Sample weekend offer", "scheduled", [0, 0, 0, 0, 0, 0], null, { scheduledAt: ago(-40) }),
  campaign("g2", "Sample winter sale", "completed", [912, 900, 871, 560, 38, 12], 21),
  campaign("g3", "Sample new arrivals", "completed", [640, 632, 610, 431, 52, 8], 190, { audienceTag: "vip" }),
  campaign("g4", "Sample festival greeting", "paused", [1200, 410, 396, 201, 9, 4], 260),
]

const recipient = (i: number, status: string, more: Record<string, unknown> = {}) => ({
  id: `cr${i}`, contactId: `k${i}`, waId: `91980000000${i}`, contactName: chats[i - 1]?.contactName ?? null, status, error: null, attempts: 1,
  sentAt: status === "failed" ? null : ago(21), deliveredAt: ["delivered", "read"].includes(status) ? ago(20.9) : null,
  readAt: status === "read" ? ago(20) : null, repliedAt: null, clickedAt: null, ...more,
})
const recipients = [
  recipient(1, "read", { repliedAt: ago(19) }),
  recipient(2, "read"),
  recipient(3, "delivered"),
  recipient(4, "sent"),
  recipient(6, "failed", { error: "Message undeliverable", errorCode: 131026, errorCategory: "recipient" }),
  recipient(8, "delivered", { waId: "919800000008" }),
]
const failures = [
  { code: 131026, category: "recipient", label: "Not reachable on WhatsApp", hint: "The number isn't on WhatsApp, or can't get this message.", fixUrl: null, count: 8, resendable: false, readyCount: 0, readyAt: null },
  { code: 131049, category: "marketing_limit", label: "Marketing limit", hint: "Meta held it back: this person got enough marketing messages for now.", fixUrl: null, count: 4, resendable: true, readyCount: 4, readyAt: null },
]
/** One campaign and what hangs off it: `/campaigns/g2`, `/campaigns/g2/recipients` and so on. */
function campaignAnswer(path: string, query: URLSearchParams): unknown {
  const [, , id, part] = path.split("/")
  const row = campaigns.find((c) => c.id === id) ?? campaigns[1]
  if (part === "recipients") {
    const wanted = query.get("status")
    const replied = query.get("replied") === "true"
    const items = row.sentCount ? recipients.filter((r) => (!wanted || r.status === wanted) && (!replied || r.repliedAt)) : []
    return { items, total: wanted || replied || !items.length ? items.length : row.totalRecipients, limit: 20, offset: 0 }
  }
  if (part === "failures") return row.failedCount ? failures : []
  if (part === "analytics") {
    const of = (n: number) => (row.sentCount ? Math.round((n / row.sentCount) * 1000) / 10 : 0)
    return {
      campaign: row,
      interval: "hour",
      rates: { deliveryRate: of(row.deliveredCount), readRate: of(row.readCount), replyRate: of(row.repliedCount), clickRate: 0, failureRate: of(row.failedCount) },
      timeline: [21, 20, 19, 18, 17, 16].map((h, i) => ({
        bucket: ago(h), sent: i ? 0 : row.sentCount, delivered: Math.round(row.deliveredCount / 2 ** (i + 1)), read: Math.round((row.readCount * (6 - i)) / 21), replied: Math.round((row.repliedCount * (6 - i)) / 21),
      })),
      revenue: { conversions: 0, revenueMicros: "0", revenue: 0, currency: "INR", costMicros: "0", cost: 0, roas: null, netMicros: "0" },
    }
  }
  return row
}
const series = [
  {
    id: "cs1", name: "Sample Friday reminder", phoneNumberId: "p1", templateName: "sample_reminder", templateLanguage: "en", audienceTag: "vip", segmentId: null, recipientTags: [], timeZone: "Asia/Kolkata",
    status: "active", createdAt: ago(600), nextRunAt: ago(-60), sentCount: 1,
    runs: [
      { id: "r1", runAt: ago(108), status: "sent", campaignId: "g3", error: null },
      { id: "r2", runAt: ago(-60), status: "pending", campaignId: null, error: null },
    ],
  },
]

const segments = [["sg1", "Sample regulars", 214], ["sg2", "Sample gone quiet for 90 days", 87]].map(([id, name, memberCount]) => ({
  id, name, description: null, type: "dynamic", rules: { combinator: "and", conditions: [{ type: "tag", operator: "has", value: "vip" }] }, memberCount, createdAt: ago(700), updatedAt: ago(30),
}))

const templates = [
  {
    id: "t1",
    name: "sample_offer",
    language: "en",
    category: "MARKETING",
    status: "APPROVED",
    components: [
      { type: "BODY", text: "Hi {{1}}, our weekend offer is live.", example: { body_text: [["Meera"]] } },
      { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Show me" }] },
    ],
  },
  { id: "t2", name: "sample_reminder", language: "en", category: "UTILITY", status: "APPROVED", components: [{ type: "BODY", text: "Your order is ready to collect." }] },
  ...moreTemplates,
]

const steps = [
  { delayHours: 0, templateName: "sample_offer", templateLanguage: "en", templateParameters: ["{{name}}"] },
  { delayHours: 48, templateName: "sample_reminder", templateLanguage: "en" },
]
const drips = [
  {
    id: "d1", accountId: "a1", wabaId: "w1", phoneNumberId: "p1", name: "Sample welcome series", description: null,
    triggerType: "tag", triggerTag: "new", isActive: true, steps, exitConditions: [{ type: "reply" }],
    enrollments: { active: 14, completed: 52 }, createdAt: ago(900), updatedAt: ago(20),
  },
  ...moreDrips,
]
const enrollment = (id: string, status: string, step: number, more = {}) => ({
  id, contactId: "k1", waId: contacts[0].waId, conversationId: "c1", currentStepIndex: step, nextStepAt: status === "active" ? ago(-20) : null,
  status, sentCount: step, exitReason: null, exitedAt: null, lastError: null, createdAt: ago(60), updatedAt: ago(10), ...more,
})

const flows = [
  {
    id: "f1", name: "Sample order helper", description: "Sends people to sales or support", phoneNumberId: "p1", triggerMatchType: "contains",
    triggerKeywords: ["order", "help"], isActive: true, priority: 0, createdAt: ago(900), updatedAt: ago(30),
    definition: {
      entryNodeId: "n1",
      nodes: [
        { id: "n1", type: "buttons", text: "What do you need?", buttons: [{ id: "b1", title: "Buy", next: "n2" }, { id: "b2", title: "Support", next: "n3" }] },
        { id: "n2", type: "question", text: "Which product?", variable: "product", next: "n4" },
        { id: "n3", type: "handoff", text: "Connecting you to our team." },
        { id: "n4", type: "end", text: "Thank you!" },
      ],
    },
  },
  ...moreFlows,
]
const session = (id: string, status: string, node: string | null) => ({
  id, contactWaId: contacts[1].waId, conversationId: "c2", currentNodeId: node, variables: { product: "Sample lamp" }, status, createdAt: ago(9), updatedAt: ago(4),
})

const hours = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat"].map((d) => [d, [{ start: "09:00", end: "18:00" }]]))
const ai = {
  phoneNumberId: "p1", enabled: true, businessInfo: "We sell lamps. Delivery across India in 4 days.", timeZone: "Asia/Kolkata", hours: { ...hours, sun: [] },
  handoffMessage: "", defaultHandoffMessage: "Someone from our team will reply soon.", duringHoursWaitMinutes: 5, duringHoursWaitOptions: [0, 2, 5, 15],
  bookingUrl: "", bookingLookup: false, bookingLookupAvailable: true, planAllows: true, sources: [],
  usage: { used: 226, limit: 1000, replies: 214, handoffs: 12, resetsOn: "2027-01-01" },
}

const overview = {
  range: { from: ago(720), to: ago(0) },
  campaigns: { total: 4, byStatus: { scheduled: 1, running: 0, paused: 1, completed: 2, cancelled: 0 } },
  recipients: { totalRecipients: 2752, sentCount: 1942, deliveredCount: 1877, readCount: 1192, failedCount: 24, skippedCount: 0, repliedCount: 99, clickedCount: 0 },
  rates: { deliveryRate: 96.7, readRate: 61.4, replyRate: 5.1, clickRate: 0, failureRate: 1.2 },
  messaging: { inbound: 420, outbound: 2510 },
  revenue: { conversions: 0, revenue: 0, attributedConversions: 0, attributedRevenue: 0 },
}
const messaging = {
  range: overview.range,
  interval: "day",
  points: Array.from({ length: 30 }, (_, i) => ({ bucket: ago((29 - i) * 24), inbound: 8 + ((i * 7) % 13), outbound: 40 + ((i * 31) % 90) })),
}

const page = (items: unknown[]) => ({ items, total: items.length, limit: 50, offset: 0 })

export interface SampleOptions {
  role?: "owner" | "admin" | "agent"
  /** Path fragments that answer 500. */
  fail?: RegExp
  /** Every list comes back empty. */
  empty?: boolean
  razorpay?: boolean
  /** Signed in as our own staff, who see the pages still being built. */
  platformAdmin?: boolean
}

/** From the chat's last message, as the backend works it out from the last inbound one. */
function sessionWindow(to: string | null) {
  const row = chats.find((c) => c.contactWaId === to) ?? chats[0]
  const last = new Date(row.lastMessageAt).getTime()
  return { open: last + 24 * HOUR > Date.now(), lastInboundAt: row.lastMessageAt, expiresAt: new Date(last + 24 * HOUR).toISOString() }
}

function answer(path: string, query: URLSearchParams, options: SampleOptions): unknown {
  const list = <T,>(items: T[]) => (options.empty ? [] : items)
  const one = path.match(/^\/chat\/conversations\/([^/]+)\/([a-z-]+)/)
  if (one && !["unread", "search"].includes(one[1])) {
    const row = chats.find((c) => c.id === one[1]) ?? chats[0]
    if (path.endsWith("/forward")) return []
    if (path.endsWith("/info")) return { sentAt: ago(22), deliveredAt: ago(21.9), readAt: null }
    if (one[2] === "messages") {
      return options.empty ? [] : messages
    }
    if (one[2] === "shared") return []
    if (one[2] === "notes") {
      return [{ id: "o1", conversationId: row.id, authorId: "u1", authorName: "Sample Owner", body: "Prefers calls after 6 pm.", createdAt: ago(40) }]
    }
    if (one[2] === "ai-tags") return row.id === "c1" ? [{ tag: "price-enquiry", createdAt: ago(20) }] : []
    if (one[2] === "reply-suggestions") return { suggestions: ["Yes, it is in stock.", "Which city should we deliver to?"], used: 4, limit: 300 }
    if (one[2] === "assign") return { ...row, assigneeId: "u1", assigneeName: "Sample Owner" }
    if (one[2] === "labels") return { ...row, labels: [...(row.labels as string[]), "new-lead"] }
    if (one[2] === "typing") return { success: true }
    // Two of the customer's messages came in since.
    if (one[2] === "read") return { ...row, previousReadAt: ago(23.5) }
    if (one[2] === "resume-ai") return { ...row, aiHandoffAt: null, aiHandoffSummary: null, needsPersonAt: null }
    return row
  }
  const waiting = path.match(/^\/drips\/([^/]+)\/enrollments/)
  if (waiting && query.get("status") === "active" && Number(query.get("limit")) > 1) return page(onTheWay(waiting[1]))
  if (/^\/campaigns\/g\d/.test(path)) return campaignAnswer(path, query)
  if (/^\/analytics\/campaigns\/g\d/.test(path)) return campaignAnswer(`${path.replace("/analytics", "")}/analytics`, query)
  if (path.startsWith("/ledger/")) return ledger(path, query.get("by"))
  const matches = (key: "status" | "direction") => (c: (typeof calls)[number]) => !query.get(key) || c[key] === query.get(key)
  const routes: [RegExp, unknown][] = [
    [/^\/automation\/rules/, list(rules)],
    [/^\/whatsapp-flows\/wf\d/, forms.find((f) => path.startsWith(`/whatsapp-flows/${f.id}`))],
    [/^\/whatsapp-flows/, list(forms)],
    [/^\/links/, { links: list(links), total: links.length }],
    [/^\/ads$/, list(ads)],
    [/^\/auth\/facebook-accounts/, [{ id: "a1", type: "facebook", name: "Sample Shop", status: "verified", role: options.role ?? "owner" }]],
    [/^\/auth\/me/, { id: "u1", name: "Sample Owner", email: "owner@example.com", isPlatformAdmin: options.platformAdmin ?? false }],
    [/^\/whatsapp\/phone-numbers/, [{ id: "n1", wabaId: "w1", phoneNumberId: "p1", status: "registered", displayPhoneNumber: "+91 98000 00000", verifiedName: "Sample Shop", qualityRating: "GREEN", messagingTier: "TIER_1K", qualityUpdatedAt: ago(5), createdAt: ago(2000) }]],
    [/^\/whatsapp\/health/, []],
    [/^\/whatsapp\/session-window/, sessionWindow(query.get("to"))],
    [/^\/whatsapp\/templates/, templates],
    [/^\/chat\/starred/, list([
      { id: "m3", conversationId: "c4", direction: "outbound", type: "text", text: "Your order is delivered. Thank you!", receivedAt: ago(70) },
      { id: "m0", conversationId: "c1", direction: "inbound", type: "image", text: "", receivedAt: ago(98) },
    ].filter((m) => !query.get("conversationId") || m.conversationId === query.get("conversationId")))],
    [/^\/chat\/conversations\/unread/, { total: 3, conversations: 2, byPhoneNumber: { p1: 3 }, silenced: [{ id: "c6", until: null }] }],
    [/^\/chat\/conversations\/search/, [
      { id: "m3", conversationId: "c4", direction: "outbound", text: "Your order is delivered. Thank you!", receivedAt: ago(70) },
    ]],
    [/^\/chat\/conversations/, list(chats.filter((c) => !query.get("needsPerson") || "needsPersonAt" in c))],
    [/^\/campaigns/, list(campaigns)],
    [/^\/campaign-series/, list(series)],
    [/^\/contacts\/tags/, [{ tag: "vip", count: 1 }]],
    [/^\/contacts\/attribute-keys/, ["city"]],
    [/^\/contacts\/[^/]+\/activity/, page([
      { kind: "campaign", at: ago(21), status: "read", campaignId: "g2", campaignName: "Sample winter sale", error: null },
      { kind: "drip", at: ago(200), status: "completed", dripId: "d1", dripName: "Sample welcome series", stepIndex: 1, error: null },
    ])],
    [/^\/contacts\/k/, contacts.find((c) => path.startsWith(`/contacts/${c.id}`)) ?? contacts[0]],
    [/^\/contacts/, page(list(contacts.filter((c) =>
      (!query.get("search") || `${c.name ?? ""} ${c.waId}`.toLowerCase().includes(query.get("search")!.toLowerCase().replace("+", ""))) &&
      (!query.get("optedIn") || String(c.optedIn) === query.get("optedIn")) &&
      (!query.get("tag") || c.tags.includes(query.get("tag")!)))))],
    [/^\/segments\/sg\d\/contacts/, page(contacts.slice(0, 4))],
    [/^\/segments\/sg/, segments.find((s) => path === `/segments/${s.id}`)],
    [/^\/segments\/preview/, { total: 3, sample: contacts.slice(0, 3) }],
    [/^\/segments/, list(segments)],
    [/^\/drips\/[^/]+\/enrollments/, page([enrollment("e1", "active", 1), enrollment("e2", "completed", 2), enrollment("e3", "stopped", 1, { exitReason: "replied", exitedAt: ago(12) })])],
    [/^\/drips\/d\d/, drips.find((d) => path.startsWith(`/drips/${d.id}`))],
    [/^\/drips/, list(drips)],
    [/^\/flows\/[^/]+\/sessions/, page([session("s1", "active", "n2"), session("s2", "completed", null), session("s3", "handed_off", "n3")])],
    [/^\/flows\/f\d/, flows.find((f) => path.startsWith(`/flows/${f.id}`))],
    [/^\/flows/, list(flows)],
    [/^\/ai-auto-reply/, ai],
    [/^\/ai-tags/, { phoneNumberId: "p1", enabled: true, tags: [{ name: "price-enquiry", meaning: "asks about a price" }], suggested: false, planAllows: true, usage: { used: 80, limit: 3000, resetsOn: "2027-01-01" }, maxTags: 10, maxTagNameChars: 30, maxTagMeaningChars: 200 }],
    [/^\/ai-weekly-summary/, { enabled: true }],
    [/^\/analytics\/overview/, overview],
    [/^\/analytics\/messaging/, messaging],
    [/^\/calls\/permission/, { allowed: false }],
    [/^\/calls\/ringing/, null],
    [/^\/calls\/cl/, calls.find((c) => path === `/calls/${c.id}`)],
    [/^\/calls/, page(list(calls.filter(matches("status")).filter(matches("direction")).filter((c) => !query.get("customerWaId") || c.customerWaId === query.get("customerWaId"))))],
    [/^\/team\/members/, { owner: { userId: "u1", name: "Sample Owner", email: "owner@example.com" }, members: [{ id: "tm2", userId: "u2", name: "Sample Agent", email: "agent@example.com", role: "agent", conversationScope: "all", createdAt: ago(500) }] }],
    [/^\/payments\/razorpay/, options.razorpay ? { connected: true, id: "r1", provider: "razorpay", mode: "test", status: "connected", lastError: null, webhookSeenAt: null, connectedAt: ago(300) } : { connected: false }],
    [/^\/payments\/links\/chat/, options.razorpay ? [{ id: "l1", provider: "razorpay", phoneNumberId: "p1", contactWaId: contacts[0].waId, amountMinor: 149900, amount: "₹1,499.00", currency: "INR", description: "Sample lamp", status: "paid", shortUrl: null, expiresAt: null, source: "manual", paidAt: ago(80), amountRefundedMinor: 0, createdAt: ago(90) }] : []],
    [/^\/api-keys\/usage/, { totalRequests: 0, endpoints: [] }],
    [/^\/integrations\/stores/, { platforms: { shopify: { available: true }, woocommerce: { available: true } }, stores: [] }],
    [/^\/billing\/plans/, (["starter", "growth", "pro"] as const).map((tier, i) => {
      const price = (months: number) => ({ amountUnits: 1000 * (i + 1) * months, taxPercent: 18, grossUnits: 1180 * (i + 1) * months })
      const pricing = { monthly: price(1), quarterly: price(3), yearly: price(12) }
      return {
        tier,
        pricing,
        extraNumberPricing: tier === "pro" ? pricing : null,
        limits: { numbers: [1, 3, 5][i], broadcastsPerMonth: i ? null : 5, activeDrips: 10 * i, chatbotJourneys: 10 * i, publishedFlows: 10 * i, api: i > 0, aiDraftsPerMonth: 100 * (i + 1), aiCalling: i > 0, support: "priority_email" },
      }
    })],
    [/^\/entitlements\/usage/, {
      plan: "growth",
      trialEndsAt: null,
      limits: { numbers: 3, broadcastsPerMonth: null, activeDrips: 10, chatbotJourneys: 10, publishedFlows: 10, api: true, aiDraftsPerMonth: 100, aiFlowDraftsPerMonth: 100, aiCalling: true, support: "priority_email" },
      usage: { numbers: 1, broadcastsThisMonth: 4, activeDrips: 1, chatbotJourneys: 1, publishedFlows: 0, aiDraftsThisMonth: 2, aiFlowDraftsThisMonth: 3 },
    }],
  ]
  return routes.find(([re]) => re.test(path))?.[1] ?? []
}

/** Signs in as a sample user and answers every API call. */
export async function useSampleApi(target: Page, options: SampleOptions = {}) {
  const user = { id: "u1", name: "Sample Owner", email: "owner@example.com" }
  await target.context().addCookies([
    { name: "userData", value: encodeURIComponent(JSON.stringify(user)), domain: "localhost", path: "/" },
  ])
  // Made-up sessions don't belong in the real error reports.
  await target.route("**/monitoring?*", (route) => route.abort())
  await target.route("http://localhost:3000/**", async (route: Route) => {
    const url = new URL(route.request().url())
    const headers = {
      "access-control-allow-origin": route.request().headers()["origin"] ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
    }
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers })
    if (options.fail?.test(url.pathname)) return route.fulfill({ status: 500, headers, json: { message: "Sample failure" } })
    return route.fulfill({ headers, json: answer(url.pathname, url.searchParams, options) })
  })
  await target.routeWebSocket(/\/ws\?/, () => {})
}
