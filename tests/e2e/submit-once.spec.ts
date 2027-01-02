import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/**
 * On a slow line the next page takes seconds to come after something is saved.
 * The button stays off until it does: a second tap would make a second one, or
 * send and bill a message twice.
 */

const name = (page: Page) => page.getByLabel("Name", { exact: true })

const SCREENS: { what: string; path: string; api: RegExp; button: string | RegExp; said: string; fill?: (page: Page) => Promise<void> }[] = [
  { what: "a chatbot", path: "/dashboard/flows/new?starter=welcome-menu", api: /\/flows$/, button: "Create chatbot", said: "Chatbot created" },
  {
    what: "a chatbot the AI writes",
    path: "/dashboard/flows",
    api: /\/ai-flows\/draft$/,
    button: /Build/,
    said: "Writing your chatbot.",
    fill: (page) => page.getByLabel("Describe your chatbot").fill("Ask for the date, then hand over"),
  },
  {
    what: "a rule",
    path: "/dashboard/automation/new",
    api: /\/automation\/rules$/,
    button: "Create rule",
    said: "Rule created",
    fill: async (page) => {
      await name(page).fill("Sample hours")
      await page.getByLabel(/^Keywords/).fill("hours")
      await page.getByPlaceholder(/Thanks for reaching out/).fill("We open at 9.")
    },
  },
  { what: "a drip follow-up", path: "/dashboard/drips/d1/edit", api: /\/drips\/d1$/, button: "Save changes", said: "Follow-up updated" },
  { what: "a segment", path: "/dashboard/segments/new?starter=gone-quiet", api: /\/segments$/, button: "Create segment", said: "Segment created" },
  {
    what: "a form",
    path: "/dashboard/whatsapp-flows/new",
    api: /\/whatsapp-flows$/,
    button: /^Create/,
    said: "Form created as a draft",
    fill: async (page) => {
      await name(page).fill("Sample form")
      await page.getByRole("checkbox").first().click()
    },
  },
  {
    what: "a template",
    path: "/dashboard/whatsapp/a1/templates/new?wabaId=w1",
    api: /\/whatsapp\/templates$/,
    button: "Submit",
    said: "Template submitted for review",
    fill: async (page) => {
      await page.getByRole("button", { name: "Order confirmation" }).click()
      await name(page).fill("sample_order")
    },
  },
  {
    what: "a first message",
    path: "/dashboard/chat/new",
    api: /\/whatsapp\/send-template$/,
    button: /^(Start|Send)/,
    said: "Template sent",
    fill: async (page) => {
      await page.getByRole("combobox").filter({ hasText: "Select a template" }).click()
      await page.getByRole("option", { name: /sample_reminder/ }).click()
      await page.locator("#new-chat-phone").fill("9800000003")
    },
  },
]

for (const { what, path, api, button, said, fill } of SCREENS) {
  test(`${what} is sent once, however long the next page takes`, async ({ page }) => {
    await useSampleApi(page)
    let sent = 0
    let refuse = true
    await page.route(
      (url) => url.port === "3000" && api.test(url.pathname),
      async (route) => {
        if (!["POST", "PATCH", "PUT"].includes(route.request().method())) return route.fallback()
        sent++
        // Long enough to see it at work.
        await page.waitForTimeout(400)
        return route.fulfill({
          status: refuse ? 400 : 200,
          headers: { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" },
          json: refuse ? { message: "Sample refusal" } : { id: "x1", flow: { name: "S", description: "", triggerMatchType: "any", triggerKeywords: [], definition: { entryNodeId: "", nodes: [] } }, notes: [], used: 1, limit: 9 },
        })
      },
    )
    await page.goto(path)
    const save = page.getByRole("button", { name: button }).last()
    await expect(save).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    await fill?.(page)
    await expect(save).toBeEnabled()

    // Refused, it can be tried again.
    await save.click()
    await expect(page.getByText("Sample refusal").first()).toBeVisible()
    await expect(save).toBeEnabled()
    refuse = false
    sent = 0

    // From here no further page arrives.
    await page.route((url) => url.port !== "3000" && url.searchParams.has("_rsc"), () => {})
    await save.click()
    await expect(page.getByText(said).first()).toBeVisible()
    // Off, or gone with its page when the next one was already here.
    const live = page.getByRole("button", { name: button, disabled: false })
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(200)
      expect(await live.count()).toBe(0)
    }
    expect(sent).toBe(1)
  })
}

test("a dialog fading out takes no second tap", async ({ page }) => {
  await useSampleApi(page)
  let sent = 0
  await page.route(
    (url) => url.port === "3000" && url.pathname === "/contacts",
    (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      sent++
      return route.fulfill({
        headers: { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" },
        json: { id: "k9" },
      })
    },
  )
  await page.goto("/dashboard/contacts")
  await page.getByRole("button", { name: /New customer|Add/ }).first().click({ timeout: 20_000 })
  const item = page.getByRole("menuitem").first()
  const dialog = page.getByRole("dialog")
  await expect(item.or(dialog).first()).toBeVisible()
  if (await item.isVisible()) await item.click()
  await dialog.locator("input[type=tel]").first().fill("9800000003")
  await page.waitForTimeout(400)
  const box = (await dialog.getByRole("button", { name: /^(Add|Save|Create)/ }).last().boundingBox())!
  // Taps the same spot over and over, hitting only what a finger would.
  await page.evaluate(
    ([x, y]) => {
      const timer = setInterval(() => document.elementFromPoint(x, y)?.closest("button")?.click(), 15)
      setTimeout(() => clearInterval(timer), 1200)
    },
    [box.x + box.width / 2, box.y + box.height / 2],
  )
  await page.waitForTimeout(1500)
  await expect(dialog).toHaveCount(0)
  expect(sent).toBe(1)
})
