import { expect, test, type Page, type Route } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** Settings as a list with the open page beside it, and the pages of figures. */

const cors = (r: Route) => ({ "access-control-allow-origin": r.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" })
const at = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
const LONG_EMAIL = "sample.agent.with.a.very.long.address.that.never.breaks@example-company-name.test"
const LONG_URL = "https://hooks.example.test/a/very/long/address/that/never/has/a/space/in/it/anywhere/at/all/123456789"
const SETUP = [
  "/dashboard/whatsapp", "/dashboard/whatsapp/a1", "/dashboard/settings/team", "/dashboard/settings/plan", "/dashboard/settings/pricing",
  "/dashboard/settings/messages", "/dashboard/integrations", "/dashboard/notifications", "/dashboard/api-usage", "/dashboard/profile",
  "/dashboard/docs", "/dashboard/docs/automation", "/dashboard/glossary", "/dashboard/support", "/dashboard/users",
]
const FIGURES = ["/dashboard", "/dashboard/results", "/dashboard/ads", "/dashboard/ai", "/dashboard/more"]

/** Every list on these pages filled, with the longest things people type. */
async function fill(page: Page) {
  const rows: [RegExp, unknown][] = [
    [/\/alerts\?/, ["RED", "YELLOW", "GREEN"].map((newRating, i) => ({ id: `al${i}`, accountId: "a1", phoneNumberId: "p1", displayPhoneNumber: "+91 98000 00000", oldRating: "GREEN", newRating, acknowledged: i === 2, createdAt: at(i + 1), reason: "Sample reason_with_no_spaces_in_it_that_goes_on_and_on_for_a_long_while" }))],
    [/\/team\/invites\?/, ["pending", "accepted", "expired", "revoked"].map((status, i) => ({ id: `iv${i}`, email: LONG_EMAIL, role: i ? "agent" : "admin", conversationScope: "assigned", status, expiresAt: at(-100), createdAt: at(20), acceptedAt: null, revokedAt: null }))],
    [/\/team\/members\?/, { owner: { userId: "u1", name: "Sample Owner", email: "owner@example.com" }, members: [
      { id: "tm2", userId: "u2", name: "Sample Venkataraghavan Subramaniam Longname", email: LONG_EMAIL, role: "agent", conversationScope: "all", createdAt: at(500) },
      { id: "tm3", userId: "u3", name: "Sample Admin", email: "admin@example.com", role: "admin", conversationScope: "all", createdAt: at(500) },
    ] }],
    [/\/api-keys\?/, [0, 1].map((i) => ({ id: `ky${i}`, name: "Sample_key_with_a_long_name_and_no_spaces_at_all", prefix: "sample_abcd", tier: "standard", rateLimitPerMin: 60, rateLimitOverride: null, revokedAt: i ? at(3) : null, expiresAt: null, lastUsedAt: at(1), createdAt: at(50) }))],
    [/\/api-keys\/usage/, { totalRequests: 120, endpoints: [{ path: "/v1/messages/with/a/long/path/that/goes/on", method: "POST", requests: 120, errors: 3, rateLimited: 1, avgDurationMs: 80 }] }],
    [/\/webhook-endpoints\?/, [{ id: "wh1", accountId: "a1", createdByUserId: "u1", name: "Sample endpoint", url: LONG_URL, events: ["message.received"], active: true, lastSuccessAt: at(1), lastFailureAt: at(3), lastError: "connect ETIMEDOUT", createdAt: at(50), updatedAt: at(1) }]],
  ]
  for (const [url, json] of rows) await page.route((u) => u.port === "3000" && url.test(u.pathname + u.search), (r) => r.fulfill({ json, headers: cors(r) }))
}

async function sticksOut(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const scrolls = (el: Element) => {
      for (let e = el.parentElement; e && e.tagName !== "MAIN"; e = e.parentElement)
        if (["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && !e.hasAttribute("data-detail-scroll")) return true
      return false
    }
    return [...document.querySelectorAll("main *")]
      .filter((el) => el.checkVisibility() && !el.closest("svg, .sr-only") && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > width + 1 && !scrolls(el))
      .slice(0, 3)
      .map((el) => `${el.tagName}.${String(el.className).slice(0, 80)}`)
  })
}

test.describe("with full lists, nothing leaves the screen", () => {
  for (const [width, height] of [[320, 640], [390, 800], [768, 1024], [1024, 768]]) {
    for (const path of [...SETUP, ...FIGURES]) {
      test(`${path} at ${width}`, async ({ page }) => {
        const errors: string[] = []
        page.on("pageerror", (e) => errors.push(e.message))
        await page.setViewportSize({ width, height })
        await useSampleApi(page)
        await fill(page)
        await page.goto(path)
        await expect(page.getByRole("heading", { level: 1 }).last()).toBeVisible({ timeout: 20_000 })
        await page.waitForLoadState("networkidle")
        expect(await sticksOut(page)).toEqual([])
        // One thing scrolls: the pane, or the page.
        expect(await page.evaluate(() => {
          const pane = document.querySelector("[data-detail-scroll]")
          const main = document.querySelector("main")!
          return pane ? pane.scrollWidth <= pane.clientWidth && main.scrollHeight <= main.clientHeight + 1 : main.scrollWidth <= main.clientWidth
        })).toBe(true)
        expect(errors).toEqual([])
      })
    }
  }
})

test("on a computer the list stays while its pages open beside it", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/settings")
  const list = page.getByRole("list", { name: "Settings" })
  await expect(page.getByText("Pick one from the list")).toBeVisible({ timeout: 20_000 })
  for (const [row, title] of [[/^Team/, "Team"], [/^Plan & billing/, "Plan & billing"], [/^Alerts/, "Alerts"], [/^New messages/, "New messages"], [/^Help & guides/, "Help & guides"]] as const) {
    await list.getByRole("link", { name: row }).click()
    await expect(page.getByRole("heading", { name: title, level: 1, exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(list.getByRole("link", { name: row })).toHaveAttribute("aria-current", /.+/)
  }
  await page.getByRole("link", { name: /Zapier/ }).first().click()
  await expect(page).toHaveURL(/docs\/automation/)
  await page.getByRole("link", { name: "Back to help and guides" }).click()
  await expect(page).toHaveURL(/docs$/)
})

test("on a phone the list opens a page over itself, and back returns to it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await useSampleApi(page)
  await page.goto("/dashboard/settings")
  const list = page.getByRole("list", { name: "Settings" })
  await list.getByRole("link", { name: /^WhatsApp numbers/ }).click({ timeout: 20_000 })
  await expect(page.getByRole("heading", { name: "WhatsApp numbers", level: 1 })).toBeVisible({ timeout: 20_000 })
  await expect(list).toBeHidden()
  await page.getByRole("list", { name: "Your numbers" }).getByRole("link", { name: "+91 98000 00000" }).click()
  await expect(page.getByRole("heading", { name: "Can it send?" })).toBeVisible({ timeout: 20_000 })
  await page.getByRole("link", { name: "Back to numbers" }).click()
  await page.getByRole("link", { name: "Back to settings" }).click()
  await expect(list).toBeVisible()
})

test("an agent sees no page they can't open, and a page opened by its address says so", async ({ page }) => {
  await useSampleApi(page, { role: "agent" })
  await page.goto("/dashboard/settings")
  const list = page.getByRole("list", { name: "Settings" })
  await expect(list.getByRole("link", { name: /^Team/ })).toBeVisible({ timeout: 20_000 })
  await expect(list.getByRole("link", { name: /^(Integrations|API|WhatsApp numbers|Alerts)/ })).toHaveCount(0)
  await page.goto("/dashboard/integrations")
  await expect(page.getByText("This page is for the account's owner and admins")).toBeVisible({ timeout: 20_000 })
  await expect(list).toBeVisible({ timeout: 20_000 })
  // A phone has no list beside it, so the way back is in the page.
  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByRole("link", { name: "Back to settings" }).click()
  await expect(list).toBeVisible()
})

test("someone with no account yet is told so, not left loading", async ({ page }) => {
  await useSampleApi(page)
  await page.route(/localhost:3000\/auth\/facebook-accounts/, (r) => r.fulfill({ json: [], headers: cors(r) }))
  await page.goto("/dashboard/settings/team")
  await expect(page.getByText("No connected account yet")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByLabel("Loading the team")).toHaveCount(0)
})

test("a plan that can't be loaded says so and can be tried again", async ({ page }) => {
  await useSampleApi(page, { fail: /billing\/plans/ })
  await page.goto("/dashboard/settings/plan")
  await expect(page.getByText(/Your current plan is unaffected/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible()
})

test("calling opens the plan that has it", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/settings/plan?reason=calling")
  await expect(page.getByText("Unlock WhatsApp Calling")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Unlocks calling")).toBeVisible()
})

test("a failed load is never shown as an empty list", async ({ page }) => {
  test.setTimeout(120_000)
  await useSampleApi(page, { fail: /team\/members|phone-numbers|\/alerts|support\/tickets/ })
  for (const [path, never] of [["/dashboard/settings/team", "No team members yet"], ["/dashboard/whatsapp", /No number yet|No WhatsApp number connected yet|Check your number/], ["/dashboard/notifications", "All clear"], ["/dashboard/support", "No tickets filed yet."]] as const) {
    await page.goto(path)
    await expect(page.getByText(/couldn.t|failed|sample failure/i).first(), path).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(never), path).toHaveCount(0)
  }
})

test("an account that can't be looked up is never called missing", async ({ page }) => {
  test.setTimeout(120_000)
  await useSampleApi(page, { fail: /facebook-accounts/ })
  for (const path of ["/dashboard/settings/team", "/dashboard/settings/plan", "/dashboard/integrations", "/dashboard/api-usage", "/dashboard/notifications", "/dashboard/support"]) {
    await page.goto(path)
    await expect(page.getByText(/Couldn.t load your account/).first(), path).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/No (connected )?account|No account to file|^Connect WhatsApp$/), path).toHaveCount(0)
  }
})

test("nobody can subscribe twice while their subscription is unknown", async ({ page }) => {
  await useSampleApi(page, { fail: /billing\/subscription$/ })
  await page.goto("/dashboard/settings/plan")
  await expect(page.getByText(/Couldn.t load your subscription/)).toBeVisible({ timeout: 30_000 })
  const buttons = page.getByRole("button", { name: /^(Subscribe|Switch to this plan|Current plan)$/ })
  await expect(buttons).toHaveCount(3)
  for (const button of await buttons.all()) await expect(button).toBeDisabled()
})

test("a slow answer for the old dates does not replace the new ones", async ({ page }) => {
  await useSampleApi(page)
  const numbers = page.getByText(/^(1,111|2,222)$/)
  await page.goto("/dashboard/results")
  await expect(page.getByRole("heading", { name: "Results", level: 1 })).toBeVisible({ timeout: 20_000 })
  await page.waitForLoadState("networkidle")
  let calls = 0
  await page.route(/localhost:3000\/analytics\/messaging/, async (r) => {
    const first = ++calls === 1
    await new Promise((done) => setTimeout(done, first ? 1_500 : 100))
    const sent = first ? 1111 : 2222
    await r.fulfill({ json: { range: { from: at(48), to: at(0) }, interval: "day", points: [{ bucket: at(1), inbound: 0, outbound: sent }] }, headers: cors(r) }).catch(() => {})
  })
  for (const preset of [/Last 7 days/, /Last 90 days/]) {
    await page.getByRole("button", { name: /^Last \d+ days/ }).first().click()
    await page.getByRole("dialog").getByRole("button", { name: preset }).click()
  }
  await expect.poll(() => calls).toBe(2)
  await page.waitForTimeout(2_000)
  await expect(numbers.first()).toHaveText("2,222")
  await expect(page.getByText("1,111", { exact: true })).toHaveCount(0)
})

test("marking all alerts read sends each once, and keeps the ones that worked", async ({ page }) => {
  await useSampleApi(page)
  await fill(page)
  const sent: string[] = []
  await page.route((u) => u.port === "3000" && /\/alerts\/al\d/.test(u.pathname), async (r) => {
    if (r.request().method() === "OPTIONS") return r.fallback()
    const id = new URL(r.request().url()).pathname.match(/al\d/)![0]
    sent.push(id)
    await new Promise((done) => setTimeout(done, 300))
    await r.fulfill(id === "al0" ? { status: 500, json: { message: "Sample failure" }, headers: cors(r) } : { json: {}, headers: cors(r) })
  })
  await page.goto("/dashboard/notifications")
  await page.getByRole("button", { name: "Mark all as read" }).dblclick({ timeout: 20_000 })
  await expect(page.getByText("Sample failure")).toBeVisible()
  await expect(page.getByRole("tab", { name: /Unread \(1\)/ })).toBeVisible()
  expect(sent.sort()).toEqual(["al0", "al1"])
})

test("with the phone's text at its largest, home and the tab bar stay on the screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await useSampleApi(page)
  for (const path of ["/dashboard", "/dashboard/results", "/dashboard/settings", "/dashboard/api-usage"]) {
    await page.goto(path)
    await expect(page.getByRole("heading", { level: 1 }).last()).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    await page.addStyleTag({ content: "html { font-size: 24px !important }" })
    expect(await sticksOut(page), path).toEqual([])
  }
})

test("saved invoice details are still there after leaving and coming back", async ({ page }) => {
  await useSampleApi(page)
  const stored = { taxCountry: "IN", taxState: null, gstin: null, legalName: "Sample Old Name", billingAddress: null, outputTax: null }
  await page.route((u) => u.port === "3000" && u.pathname.includes("tax-profile"), (r) => {
    if (r.request().method() === "OPTIONS") return r.fallback()
    // The stored row changes only for the answer to the save: a reread would hide the fault.
    return r.fulfill({ json: r.request().method() === "GET" ? stored : { ...stored, ...r.request().postDataJSON() }, headers: cors(r) })
  })
  await page.goto("/dashboard/settings/plan")
  await expect(page.locator("#legal-name")).toHaveValue("Sample Old Name", { timeout: 20_000 })
  await page.locator("#legal-name").fill("Sample New Name")
  await page.locator("section").filter({ has: page.locator("#legal-name") }).getByRole("button", { name: /^Save/ }).click()
  await expect(page.getByText("Invoicing details saved")).toBeVisible()
  const list = page.getByRole("list", { name: "Settings" })
  await list.getByRole("link", { name: /^Team/ }).click()
  await expect(page.getByRole("heading", { name: "Team", level: 1 })).toBeVisible()
  await list.getByRole("link", { name: /^Plan & billing/ }).click()
  await expect(page.locator("#legal-name")).toHaveValue("Sample New Name", { timeout: 20_000 })
})

test("ads say a failed account look-up can be tried again", async ({ page }) => {
  await useSampleApi(page, { fail: /facebook-accounts/ })
  await page.goto("/dashboard/ads")
  await expect(page.getByText(/Couldn't load your account/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: "Try again" }).first()).toBeVisible()
})

test("templates that could not be loaded are never told as having none", async ({ page }) => {
  test.setTimeout(90_000)
  await useSampleApi(page, { fail: /\/templates/ })
  for (const path of ["/dashboard/chat/new", "/dashboard/drips/new", "/dashboard/campaigns?new=1"]) {
    await page.goto(path)
    await expect(page.getByText("Couldn't load your templates.").first(), path).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/No approved templates?|create one first/i), path).toHaveCount(0)
  }
})

test("extra numbers can't be changed while today's count is unknown", async ({ page }) => {
  await useSampleApi(page, { fail: /number-addon/ })
  await page.route(/localhost:3000\/billing\/subscription\?/, (r) => r.fulfill({ json: { tier: "pro", status: "active", billingPeriod: "monthly", total: 100, currency: "INR", taxPercent: 0, currentEnd: null }, headers: cors(r) }))
  await page.goto("/dashboard/settings/plan")
  await expect(page.getByText(/how many extra numbers you have/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByLabel("Extra WhatsApp numbers", { exact: true })).toHaveCount(0)
})

const PRO = { tier: "pro", status: "active", billingPeriod: "monthly", total: 100, currency: "INR", taxPercent: 0, currentEnd: null }
for (const [status, owned, button] of [["created", "0", "Add"], ["cancelled", "0", "Add"], ["active", "3", "Update"]]) {
  test(`extra numbers whose purchase is ${status} count as ${owned}`, async ({ page }) => {
    await useSampleApi(page)
    await page.route(/localhost:3000\/billing\/subscription\?/, (r) => r.fulfill({ json: PRO, headers: cors(r) }))
    await page.route(/localhost:3000\/billing\/number-addon\?/, (r) =>
      r.fulfill({ json: { quantity: 3, billingPeriod: "monthly", status, cancelAtCycleEnd: false, currentEnd: null, amountPerUnit: 999, currency: "INR" }, headers: cors(r) }))
    await page.goto("/dashboard/settings/plan")
    const field = page.getByLabel("Extra WhatsApp numbers", { exact: true })
    await expect(field).toHaveValue(owned, { timeout: 30_000 })
    await field.fill(owned === "0" ? "3" : "4")
    await expect(field.locator("..").getByRole("button", { name: button, exact: true })).toBeEnabled()
    await expect(page.getByText(/You opened checkout for 3 extra numbers/)).toHaveCount(status === "created" ? 1 : 0)
  })
}

test("an account with no add-on, answered with an empty body, can buy one", async ({ page }) => {
  await useSampleApi(page)
  await page.route(/localhost:3000\/billing\/subscription\?/, (r) => r.fulfill({ json: PRO, headers: cors(r) }))
  await page.route(/localhost:3000\/billing\/number-addon\?/, (r) => r.fulfill({ status: 200, body: "", headers: cors(r) }))
  await page.goto("/dashboard/settings/plan")
  const field = page.getByLabel("Extra WhatsApp numbers", { exact: true })
  await field.fill("2", { timeout: 30_000 })
  await expect(field.locator("..").getByRole("button", { name: "Add", exact: true })).toBeEnabled()
})

test("chat automation that could not be loaded can't be saved over", async ({ page }) => {
  await useSampleApi(page, { fail: /conversational-automation/ })
  await page.goto("/dashboard/whatsapp/a1/step-4?wabaId=w1&phoneNumberId=p1")
  await expect(page.getByText(/Couldn't load your chat automation/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole("button", { name: "Save chat automation" })).toHaveCount(0)
})

test("a customer whose chats could not be loaded says so", async ({ page }) => {
  await useSampleApi(page, { fail: /^\/chat\/conversations/ })
  await page.goto("/dashboard/contacts")
  await page.locator('a[href^="/dashboard/contacts/"]').first().click({ timeout: 20_000 })
  await expect(page.getByText("Couldn't load their messages and notes.")).toBeVisible({ timeout: 30_000 })
})

test("the rule editor says when templates could not be loaded", async ({ page }) => {
  await useSampleApi(page, { fail: /\/templates/ })
  await page.goto("/dashboard/automation/new")
  await page.getByRole("button", { name: /Add (an )?action|Add another/i }).first().click({ timeout: 20_000 })
  await page.getByRole("combobox").filter({ hasText: /reply|message|label/i }).last().click()
  await page.getByRole("option", { name: /template/i }).click()
  await expect(page.getByText("Couldn't load your templates.")).toBeVisible({ timeout: 20_000 })
})

test("a campaign's audience never calls unread segments and labels missing", async ({ page }) => {
  await useSampleApi(page, { fail: /^\/segments$|contacts\/tags|contact-tags/ })
  await page.goto("/dashboard/campaigns?new=1")
  const wizard = page.getByRole("dialog")
  await wizard.getByRole("combobox").first().click({ timeout: 20_000 })
  await page.getByRole("option").first().click()
  await wizard.getByRole("textbox").first().fill("Meera")
  await wizard.getByRole("button", { name: /^Next/ }).click()
  await expect(wizard.getByText("Couldn't load your segments")).toBeVisible()
  await wizard.getByRole("radio", { name: /^Contacts with labels/ }).click()
  await expect(wizard.getByText("Couldn't load your labels.")).toBeVisible()
  await expect(wizard.getByText(/No segments yet|No labels yet/)).toHaveCount(0)
})

test("an agent sees the plan without the money they may not touch", async ({ page }) => {
  await useSampleApi(page, { role: "agent" })
  await page.route(/localhost:3000\/billing\/(subscription|number-addon|tax-profile)/, (r) => r.fulfill({ status: 403, json: { message: "Not allowed" }, headers: cors(r) }))
  await page.goto("/dashboard/settings/plan?reason=calling")
  await expect(page.getByText(/^Only the owner or an admin/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText("Growth", { exact: true }).first()).toBeVisible()
  await page.waitForTimeout(2500)
  await expect(page.getByRole("button", { name: /Subscribe|Switch to|Try again|^Save/ })).toHaveCount(0)
  await expect(page.getByText(/Couldn't load/)).toHaveCount(0)
})

test("an empty date range is never told as never", async ({ page }) => {
  await useSampleApi(page)
  const nothing = { totalRecipients: 0, sentCount: 0, deliveredCount: 0, readCount: 0, failedCount: 0, skippedCount: 0, repliedCount: 0, clickedCount: 0, optedOutCount: 0 }
  const json = (body: unknown) => (r: Route) => r.fulfill({ json: body, headers: cors(r) })
  await page.route(/localhost:3000\/analytics\/overview/, json({ campaigns: { total: 0, byStatus: { paused: 0 } }, recipients: nothing, rates: { deliveryRate: 0, readRate: 0, replyRate: 0, clickRate: 0, failureRate: 0 } }))
  await page.route(/localhost:3000\/analytics\/messaging/, json({ range: {}, interval: "day", points: [] }))
  await page.route(/localhost:3000\/contacts\?/, json({ items: [], total: 505, limit: 1, offset: 0 }))
  await page.route(/localhost:3000\/ads\b/, json([]))
  await page.goto("/dashboard/results")
  await expect(page.getByText("You have 505 contacts, and no broadcast was made in these dates.")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("No messages in these dates")).toBeVisible()
  await expect(page.locator("main").getByText(/\byet\b|first broadcast/i)).toHaveCount(0)
  await page.goto("/dashboard/ads")
  await expect(page.getByText("No chats from ads in these dates")).toBeVisible({ timeout: 20_000 })
})
