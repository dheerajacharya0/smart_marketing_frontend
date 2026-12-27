import { test, expect } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** The dashboard on a computer that shows scrollbars. */

// The test browser hides them otherwise, and with them anything one bar too wide.
test.use({ viewport: { width: 1440, height: 600 }, launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } })

for (const path of ["/dashboard", "/dashboard/campaigns", "/dashboard/links", "/dashboard/whatsapp/a1/templates?wabaId=w1"]) {
  test(`${path} only scrolls down`, async ({ page }) => {
    await useSampleApi(page)
    await page.goto(path)
    await page.waitForLoadState("networkidle")
    const main = await page.locator("main").last().evaluate((m: HTMLElement) => ({ bar: m.offsetWidth - m.clientWidth, extra: m.scrollWidth - m.clientWidth }))
    expect(main.bar, "the page is tall enough to show a scrollbar").toBeGreaterThan(0)
    expect(main.extra).toBe(0)
  })
}

test("Home is marked in the menu like any other page", async ({ page }) => {
  await useSampleApi(page)
  const fill = () => page.locator('[data-sidebar="menu"] .here').evaluate((el) => getComputedStyle(el).backgroundColor)
  await page.goto("/dashboard/links")
  const elsewhere = await fill()
  await page.goto("/dashboard")
  await expect.poll(fill).toBe(elsewhere)
})
