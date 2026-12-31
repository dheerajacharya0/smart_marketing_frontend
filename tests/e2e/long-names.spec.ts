import { expect, test, type Locator, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** A name with no spaces, as every template name is, on a phone. */

const WIDTH = 360
const LONG = "sample_order_confirmation_with_every_delivery_detail_included"

/** Every sample row under `path` gets `value` as its `key`. */
async function change(page: Page, path: RegExp, key: string, value: unknown) {
  await page.addInitScript(
    ({ source, key, value }) => {
      const real = window.fetch
      window.fetch = async (input, init) => {
        const res = await real(input, init)
        const url = new URL(input instanceof Request ? input.url : String(input), location.href)
        if (!new RegExp(source).test(url.pathname) || !res.ok) return res
        const swap = (row: Record<string, unknown>) => (row && key in row ? { ...row, [key]: value } : row)
        const body = await res.json()
        const next = Array.isArray(body) ? body.map(swap) : Array.isArray(body?.items) ? { ...body, items: body.items.map(swap) } : swap(body)
        return new Response(JSON.stringify(next), { status: res.status, headers: res.headers })
      }
    },
    { source: path.source, key, value },
  )
}
const fits = async (el: Locator) => {
  await expect(el).toBeVisible({ timeout: 20_000 })
  // Pop-ups slide in: wait for the place they stop.
  await expect.poll(async () => { const b = (await el.boundingBox())!; return b.x >= 0 && b.x + b.width <= WIDTH }).toBe(true)
}

test.beforeEach(async ({ page }) => {
  await useSampleApi(page)
  await page.setViewportSize({ width: WIDTH, height: 760 })
})

test("the delete question keeps its buttons on the screen", async ({ page }) => {
  await change(page, /^\/whatsapp\/templates/, "name", LONG)
  await page.goto("/dashboard/whatsapp/a1/templates/t1?wabaId=w1")
  await page.getByRole("button", { name: "More for this template" }).click({ timeout: 20_000 })
  await page.getByRole("menuitem", { name: /delete/i }).click()
  const ask = page.getByRole("alertdialog")
  await fits(ask.getByRole("heading"))
  await fits(ask.getByRole("button", { name: "Delete" }))
  await fits(ask.getByRole("button", { name: "Keep it" }))
})

test("picking a template shows the names inside the list", async ({ page }) => {
  await change(page, /^\/whatsapp\/templates/, "name", LONG)
  await page.goto("/dashboard/chat/new")
  await page.getByRole("combobox").filter({ hasText: "Select a template" }).click({ timeout: 20_000 })
  await fits(page.getByRole("option").first())
})

test("a long label can still be removed", async ({ page }) => {
  await change(page, /^\/contacts(\/|$)/, "tags", [LONG])
  await page.goto("/dashboard/contacts/k1")
  await page.getByRole("button", { name: "More for this customer" }).click({ timeout: 20_000 })
  await page.getByRole("menuitem", { name: /edit/i }).click()
  await fits(page.getByRole("button", { name: `Remove label ${LONG}` }))
})

test("the date picker fits", async ({ page }) => {
  await page.goto("/dashboard/results")
  await page.getByRole("button", { name: "Last 30 days" }).first().click({ timeout: 20_000 })
  await fits(page.getByRole("button", { name: "Go to the Next Month" }))
  await fits(page.getByRole("button", { name: "Last 90 days" }))
})

test("the date picker's Apply button can be reached on a short screen", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: 600 })
  await page.goto("/dashboard/results")
  await page.getByRole("button", { name: "Last 30 days" }).first().click({ timeout: 20_000 })
  const box = page.getByRole("dialog")
  await box.hover()
  await page.mouse.wheel(0, 1000)
  await expect(box.getByRole("button", { name: "Apply" })).toBeInViewport({ ratio: 1 })
})

test("a drop-down stays on a phone held sideways", async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 360 })
  await page.goto("/dashboard/ai")
  await page.getByRole("button", { name: /When it answers/ }).click({ timeout: 20_000 })
  await page.getByRole("combobox", { name: "Time zone" }).click({ timeout: 20_000 })
  await expect.poll(async () => { const b = (await page.getByRole("listbox").boundingBox())!; return b.y >= 0 && b.y + b.height <= 360 }).toBe(true)
})

test("the country search box stays put while the list scrolls on a short screen", async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: 420 })
  await page.goto("/dashboard/chat/new")
  await page.getByRole("combobox", { name: /Country code/ }).click({ timeout: 20_000 })
  const search = page.getByPlaceholder("Search country or code")
  const last = page.getByRole("option").last()
  await expect(search).toBeInViewport({ ratio: 1 })
  await last.hover()
  await page.mouse.wheel(0, 1000)
  await expect(last).toBeInViewport({ ratio: 1 })
  await expect(search).toBeInViewport({ ratio: 1 })
})
