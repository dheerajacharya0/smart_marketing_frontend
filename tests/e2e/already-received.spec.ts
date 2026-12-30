import { expect, test, type Page, type Route } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** Sending the same template to a list where some people already got it. */

const EVERYONE = 40
const created: Record<string, unknown>[] = []
let received = 28
let wait = 0

const reply = (route: Route, json: unknown) =>
  route.fulfill({
    headers: {
      "access-control-allow-origin": route.request().headers()["origin"] ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
    },
    json,
  })

test.beforeEach(async ({ page }) => {
  created.length = 0
  received = 28
  wait = 0
  await useSampleApi(page)
  await page.route(/localhost:3000\/campaigns\/audience-preview/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const body = route.request().postDataJSON()
    await new Promise((r) => setTimeout(r, wait))
    return reply(route, {
      total: EVERYONE - (body.skipAlreadyReceived ? received : 0), tags: [], missingAttributes: {}, unreachable: 0, alreadyReceived: received,
    })
  })
  await page.route(/localhost:3000\/campaigns$/, (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    created.push(route.request().postDataJSON())
    return reply(route, { id: "g9", name: "Sample", status: "scheduled" })
  })
})

const toAudience = async (page: Page, template: string) => {
  await page.goto("/dashboard/campaigns?new=1")
  const dialog = page.getByRole("dialog", { name: "New campaign" })
  await dialog.getByRole("combobox").first().click()
  await page.getByRole("option", { name: new RegExp(`^${template} `) }).click()
  if (template === "sample_offer") await dialog.getByRole("textbox").first().fill("Meera")
  await dialog.getByRole("button", { name: "Next" }).click()
  return dialog
}

for (const width of [1280, 360]) {
  test(`people who already got it are skipped unless you untick (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    const dialog = await toAudience(page, "sample_reminder")
    await expect(dialog.getByText("28 of 40 already received this template")).toBeVisible()
    await expect(dialog.getByRole("checkbox", { name: "Skip them" })).toBeChecked()
    await expect(dialog.getByText("12 contacts will get this campaign")).toBeVisible()
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)

    await dialog.getByRole("checkbox", { name: "Skip them" }).click()
    // Never a wrong pair of numbers while it recounts.
    await expect(dialog.getByText("28 of 40 already received this template")).toBeVisible()
    await expect(dialog.getByText("40 contacts will get this campaign")).toBeVisible()
    await dialog.getByRole("checkbox", { name: "Skip them" }).click()
    await expect(dialog.getByText("12 contacts will get this campaign")).toBeVisible()

    await dialog.getByRole("button", { name: "Next" }).click()
    await expect(dialog.getByText("28 skipped")).toBeVisible()
    await dialog.getByRole("button", { name: "Send campaign" }).click()
    await expect.poll(() => created.length).toBe(1)
    expect(created[0]).toMatchObject({ templateName: "sample_reminder", skipAlreadyReceived: true })
  })
}

test("a template with something to fill in only points it out", async ({ page }) => {
  const dialog = await toAudience(page, "sample_offer")
  await expect(dialog.getByRole("checkbox", { name: "Skip them" })).not.toBeChecked()
  await expect(dialog.getByText("40 contacts will get this campaign")).toBeVisible()
  await dialog.getByRole("button", { name: "Next" }).click()
  await expect(dialog.getByText("28 will get it again")).toBeVisible()
  await dialog.getByRole("button", { name: "Send campaign" }).click()
  await expect.poll(() => created.length).toBe(1)
  expect(created[0]).not.toHaveProperty("skipAlreadyReceived")
})

test("a template with its own image only points it out: the picture may be new", async ({ page }) => {
  await page.route(/localhost:3000\/whatsapp\/templates/, (route) =>
    reply(route, [{ id: "t9", name: "sample_flyer", language: "en", category: "MARKETING", status: "APPROVED", components: [{ type: "HEADER", format: "IMAGE" }, { type: "BODY", text: "Our latest offer." }] }]),
  )
  await page.goto("/dashboard/campaigns?new=1")
  const dialog = page.getByRole("dialog", { name: "New campaign" })
  await dialog.getByRole("combobox").first().click()
  await page.getByRole("option", { name: /^sample_flyer / }).click()
  await dialog.getByRole("tab", { name: "Use a URL" }).click()
  await dialog.getByPlaceholder(/header\.jpg/).fill("https://example.com/flyer.jpg")
  await dialog.getByRole("button", { name: "Next" }).click()
  await expect(dialog.getByRole("checkbox", { name: "Skip them" })).not.toBeChecked()
  await expect(dialog.getByText("If your message says something new this time")).toBeVisible()
})

test("a repeating broadcast goes to everyone each time", async ({ page }) => {
  const dialog = await toAudience(page, "sample_reminder")
  await expect(dialog.getByText("12 contacts will get this campaign")).toBeVisible()
  await dialog.getByRole("button", { name: "Next" }).click()
  await dialog.getByRole("radio", { name: /^Repeat/ }).click()
  await expect(dialog.getByText("All contacts (40 contacts)")).toBeVisible()
  await expect(dialog.getByText("28 will get it again")).toBeVisible()
})

test("pressing on before the count is back still skips them", async ({ page }) => {
  wait = 2500
  const dialog = await toAudience(page, "sample_reminder")
  await dialog.getByRole("button", { name: "Next" }).click()
  await dialog.getByRole("button", { name: "Send campaign" }).click()
  await expect(page.getByText("Still counting who this reaches")).toBeVisible()
  expect(created).toHaveLength(0)
  await expect(dialog.getByText("28 skipped")).toBeVisible()
  await dialog.getByRole("button", { name: "Send campaign" }).click()
  await expect.poll(() => created.length).toBe(1)
  expect(created[0]).toMatchObject({ skipAlreadyReceived: true })
})

test("people a campaign didn't reach can be sent its message, and a retry leaves out who got it since", async ({ page }) => {
  const campaign = {
    id: "g2", name: "Sample winter sale", status: "completed", wabaId: "w1", phoneNumberId: "p1", templateName: "sample_offer", templateLanguage: "en",
    templateParameters: ["{{name}}"], audienceTag: null, recipientTags: [], totalRecipients: 40, sentCount: 30, deliveredCount: 28, readCount: 9,
    failedCount: 10, skippedCount: 0, repliedCount: 1, skipAlreadyReceived: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  }
  await page.route(/localhost:3000\/campaigns\/g2\?/, (route) => reply(route, campaign))
  await page.route(/localhost:3000\/campaigns\/g2\/recipients/, (route) => reply(route, { items: [], total: 0, limit: 50, offset: 0 }))
  await page.route(/localhost:3000\/campaigns\/g2\/failures/, (route) =>
    reply(route, [{ code: 131049, category: "marketing_limit", label: "Marketing limit", hint: "Sample hint", fixUrl: null, count: 10, resendable: true, readyCount: 6, readyAt: null, repeatCount: 0, readyRepeatCount: 0, receivedCount: 4, autoRetryAt: null }]),
  )
  received = 0
  await page.goto("/dashboard/campaigns/g2")
  await expect(page.getByText("4 people got this template from another campaign since")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Retry 6 people" })).toBeVisible()
  await expect(page.getByText("People who already received this template")).toBeVisible()

  await page.getByRole("button", { name: "Follow up" }).click()
  await page.getByRole("menuitem", { name: /Didn't receive it/ }).click()
  const dialog = page.getByRole("dialog", { name: "Follow-up campaign" })
  await expect(dialog.getByRole("combobox").first()).toContainText("sample_offer")
  await dialog.getByRole("button", { name: "Next" }).click()
  await expect(dialog.getByText("40 contacts will get this campaign")).toBeVisible()
  await dialog.getByRole("button", { name: "Next" }).click()
  await dialog.getByRole("button", { name: "Send campaign" }).click()
  await expect.poll(() => created.length).toBe(1)
  expect(created[0]).toMatchObject({
    templateName: "sample_offer", templateParameters: ["{{name}}"], followUpCampaignId: "g2", followUpFilter: "not_received",
  })
})

test("when everyone already has it, it says why nobody is left", async ({ page }) => {
  received = EVERYONE
  const dialog = await toAudience(page, "sample_reminder")
  await expect(dialog.getByText("Everyone here already received this template.")).toBeVisible()
  await dialog.getByRole("button", { name: "Next" }).click()
  await expect(dialog.getByText("Label everyone this campaign reaches")).toBeVisible()
  await dialog.getByRole("checkbox", { name: "Skip them" }).click()
  await expect(dialog.getByText("40 contacts will get this campaign")).toBeVisible()
})

test("nothing extra is shown when nobody has it yet", async ({ page }) => {
  received = 0
  const dialog = await toAudience(page, "sample_reminder")
  await expect(dialog.getByText("40 contacts will get this campaign")).toBeVisible()
  await expect(dialog.getByRole("checkbox", { name: "Skip them" })).toHaveCount(0)
  await dialog.getByRole("button", { name: "Next" }).click()
  await expect(dialog.getByText("Already received it")).toHaveCount(0)
  await dialog.getByRole("button", { name: "Send campaign" }).click()
  await expect.poll(() => created.length).toBe(1)
  expect(created[0]).not.toHaveProperty("skipAlreadyReceived")
})
