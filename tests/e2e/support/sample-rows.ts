/** Invented rows for the automation, link, call, ad and revenue pages. Used by sample-api.ts. */

const HOUR = 3_600_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()
const own = { accountId: "a1", wabaId: "w1", phoneNumberId: "p1" }
const waId = (n: number) => `91980000000${n}`

const tagged = (name: string) => ({ triggerType: "tag", triggerTag: name })
export const moreDrips = [
  {
    ...own, id: "d2", name: "Sample come back offer", description: null, triggerType: "manual", triggerTag: null, isActive: true, exitConditions: [],
    steps: [[0, "sample_hello"], [3, "sample_offer"], [69, "sample_tips"], [96, "sample_last_call"]].map(([delayHours, templateName]) => ({ delayHours, templateName, templateLanguage: "en" })),
    enrollments: { active: 9, completed: 118 }, createdAt: ago(1500), updatedAt: ago(40),
  },
  {
    ...own, id: "d3", name: "Sample review request", description: "Asks for a review after delivery", ...tagged("delivered"), isActive: false, exitConditions: [],
    steps: [{ delayHours: 72, templateName: "sample_review", templateLanguage: "en" }],
    enrollments: { active: 0, completed: 31 }, createdAt: ago(1800), updatedAt: ago(400),
  },
]

/** People still in a series: how many wait for each of its messages. */
const PEOPLE: Record<string, number[]> = { d1: [5, 9], d2: [0, 1, 6, 2] }
export const onTheWay = (dripId: string) =>
  (PEOPLE[dripId] ?? []).flatMap((n, step) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${dripId}-${step}-${i}`, contactId: "k1", waId: waId(1), currentStepIndex: step, nextStepAt: ago(-20), status: "active", sentCount: step, lastError: null, createdAt: ago(60), updatedAt: ago(10),
    })),
  )

export const moreFlows = [
  {
    id: "f2", name: "Sample visit booking", description: null, phoneNumberId: "p1", triggerMatchType: "any", triggerKeywords: [], isActive: false, priority: 5, createdAt: ago(1200), updatedAt: ago(300),
    definition: {
      entryNodeId: "n1",
      nodes: [
        { id: "n1", type: "question", text: "Hello! Which day would you like to visit us?", variable: "day", next: "n2" },
        { id: "n2", type: "handoff", text: "Thank you. Our team will confirm your visit." },
      ],
    },
  },
]

const text = (type: string, value: string, more = {}) => ({ type, text: value, ...more })
export const moreTemplates = [
  {
    id: "t3", name: "sample_festival_sale", language: "en", category: "MARKETING", status: "PENDING",
    components: [
      { type: "HEADER", format: "IMAGE" },
      text("BODY", "Hi {{1}}, the festival sale is on.\n\nTake {{2}} off lamps, lights and gifts until Sunday.", { example: { body_text: [["Meera", "20%"]] } }),
      text("FOOTER", "Reply STOP to opt out"),
      { type: "BUTTONS", buttons: [{ type: "URL", text: "See the sale", url: "https://example.com" }, { type: "PHONE_NUMBER", text: "Call us", phone_number: "+919800000000" }] },
    ],
  },
  {
    id: "t4", name: "sample_appointment", language: "en", category: "UTILITY", status: "APPROVED",
    components: [text("HEADER", "See you soon", { format: "TEXT" }), text("BODY", "Hi {{1}}, your visit is on {{2}} at {{3}}. Tell us if you need another time.", { example: { body_text: [["Arjun", "Monday", "3 PM"]] } })],
  },
  {
    id: "t5", name: "sample_win_back", language: "en", category: "MARKETING", status: "REJECTED", rejectedReason: "TAG_CONTENT_MISMATCH",
    components: [text("BODY", "We miss you! Come back for a gift.")],
  },
]

const rule = (id: string, name: string, priority: number, trigger: { type: string } & Record<string, unknown>, actions: unknown[], isActive = true) => ({
  ...own, id, name, triggerType: trigger.type, trigger, conditions: null, actions, isActive, priority, createdAt: ago(800), updatedAt: ago(90),
})
export const rules = [
  rule("r1", "Sample opening hours", 0, { type: "keyword", matchType: "contains", keywords: ["hours", "open"] }, [
    { type: "send_text", text: "We are open 9 am to 6 pm, Monday to Saturday." },
    { type: "add_tag", tag: "asked-hours" },
  ]),
  rule("r2", "Sample welcome", 1, { type: "new_contact" }, [{ type: "send_template", templateName: "sample_offer", templateLanguage: "en" }]),
  rule("r3", "Sample wholesale", 2, { type: "tag_added", tag: "wholesale" }, [{ type: "assign_agent", agentUserId: "u2", agentName: "Sample Agent" }], false),
  rule("r4", "Sample catch the rest", 9, { type: "keyword", matchType: "any", keywords: [] }, [{ type: "send_text", text: "Thank you for writing. We will reply soon." }]),
]

const field = (type: string, label: string) => ({ type, label, name: label.toLowerCase() })
export const forms = [
  {
    ...own, id: "wf1", metaFlowId: "m1", name: "Sample visit form", categories: ["APPOINTMENT_BOOKING"], status: "PUBLISHED",
    definition: {
      screens: [
        { id: "A", title: "Book a visit", layout: { type: "SingleColumnLayout", children: [{ type: "Form", children: [field("TextInput", "Your name"), field("DatePicker", "Day"), field("Dropdown", "Time"), { type: "Footer", label: "Book my visit" }] }] } },
      ],
    },
    publishedAt: ago(500), lastSyncedAt: ago(3), createdAt: ago(700), updatedAt: ago(3),
  },
  { ...own, id: "wf2", metaFlowId: "m2", name: "Sample feedback", categories: ["SURVEY", "OTHER"], status: "DRAFT", definition: null, publishedAt: null, lastSyncedAt: null, createdAt: ago(90), updatedAt: ago(80) },
]

const link = (id: string, destination: string, clickCount: number, campaignId: string | null, last: number | null) => ({
  id, url: `https://example.com/l/${id}`, destination, campaignId, contactWaId: campaignId ? waId(1) : null, clickCount,
  firstClickedAt: last === null ? null : ago(last + 50), lastClickedAt: last === null ? null : ago(last), expiresAt: null, createdAt: ago(300),
})
export const links = [
  link("k1", "https://wa.me/919800000000?text=START", 143, null, 2),
  link("k2", "https://example.com/catalogue", 38, null, 30),
  ...Array.from({ length: 6 }, (_, i) => link(`g${i}`, "https://example.com/offer", i % 2, "g2", i % 2 ? 20 + i : null)),
]

const call = (id: string, who: number, customerName: string | null, hours: number, direction: string, status: string, durationSeconds: number | null) => ({
  id, accountId: "a1", phoneNumberId: "p1", metaCallId: id, direction, customerWaId: waId(who), customerName, conversationId: `c${who}`, status, durationSeconds, endReason: null, createdAt: ago(hours),
})
export const calls = [
  call("cl1", 1, "Sample Meera", 1, "inbound", "missed", null),
  call("cl2", 2, "Sample Arjun", 3, "inbound", "ended", 214),
  call("cl3", 3, "Sample Kabir", 5, "outbound", "ended", 42),
  call("cl4", 5, null, 27, "outbound", "missed", null),
  call("cl5", 1, "Sample Meera", 29, "inbound", "ended", 610),
  call("cl6", 6, "Sample Longname Venkataraghavan Subramaniam", 52, "inbound", "missed", null),
]

const ad = (id: string, headline: string, sourceType: string, clicks: number, people: number, last: number) => ({
  adKey: id, sourceType, sourceId: id, sourceUrl: null, headline, body: "Tap to chat with us", mediaType: "image", thumbnailUrl: null, clicks, contacts: people, firstClickAt: ago(600), lastClickAt: ago(last),
})
export const ads = [ad("ad1", "Sample festival lamps", "ad", 86, 79, 2), ad("ad2", "Sample free delivery week", "ad", 31, 30, 26), ad("ad3", "Sample new shop tour", "post", 7, 7, 90)]

const money = (units: number) => ({ units, micros: String(units * 1e6) })
const totals = (spend: number, messages: number, credited: number, attributedOrders: number, other: number, orders: number) => ({
  spend: money(spend), messages, revenue: money(credited + other), orders, attributedRevenue: money(credited), attributedOrders, unattributedRevenue: money(other), averageOrderValue: money((credited + other) / orders), returnOnSpend: credited / spend,
})
const figures = (spend: number, messages: number, revenue: number, orders: number) => ({ spend: money(spend), messages, revenue: money(revenue), orders, returnOnSpend: spend ? revenue / spend : null })
const range = { from: ago(720), to: ago(0) }

export function ledger(path: string, by: string | null): unknown {
  if (path.endsWith("/summary")) return { currency: "INR", attributionWindowDays: 7, range, previousRange: range, current: totals(1840, 1942, 23450, 19, 6100, 25), previous: totals(1500, 1600, 14100, 12, 5200, 18) }
  if (path.endsWith("/settings")) return { attributionWindowDays: 7, customWindow: null, defaultWindowDays: 7, windowChoices: [1, 7, 14, 30], creditInboxSales: true }
  if (path.endsWith("/timeseries")) {
    return { range, timeZone: "Asia/Kolkata", points: Array.from({ length: 30 }, (_, i) => ({ day: ago((29 - i) * 24).slice(0, 10), spend: money(20 + ((i * 37) % 90)), revenue: money((i * 211) % 1900), attributedRevenue: money((i * 151) % 1500) })) }
  }
  const rows =
    by === "customer"
      ? [{ waId: waId(1), name: "Sample Meera", attributedOrders: 2, lastOrderAt: ago(30), ...figures(12, 14, 5400, 3) }, { waId: waId(5), name: null, attributedOrders: 1, lastOrderAt: ago(200), ...figures(4, 5, 1499, 1) }]
      : by === "sender"
        ? [{ sourceType: "campaign", sourceRefId: "g2", name: "Sample winter sale", ...figures(900, 900, 12200, 9) }, { sourceType: "manual", sourceRefId: null, name: null, ...figures(100, 62, 2000, 2) }]
        : [{ source: "campaign", ...figures(1500, 1700, 16200, 12) }, { source: "drip", ...figures(240, 180, 5250, 5) }, { source: "manual", ...figures(100, 62, 2000, 2) }]
  return { by, range, rows }
}
