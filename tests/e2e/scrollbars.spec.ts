import { test, expect } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** The dashboard on a computer that shows scrollbars. */

// The test browser hides them otherwise, and with them anything one bar too wide.
test.use({ viewport: { width: 1440, height: 600 }, launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } })

for (const path of ["/dashboard/ai", "/dashboard/results", "/dashboard/docs"]) {
  test(`${path} only scrolls down`, async ({ page }) => {
    await useSampleApi(page)
    await page.goto(path)
    await page.waitForLoadState("networkidle")
    // A two-pane page scrolls its open pane, the rest scroll `main`.
    const main = await page.locator("main").last().evaluate((el: HTMLElement) => {
      const m = el.querySelector<HTMLElement>("[data-detail-scroll]") ?? el
      return ({ bar: m.offsetWidth - m.clientWidth, extra: m.scrollWidth - m.clientWidth })
    })
    expect(main.bar, "the page is tall enough to show a scrollbar").toBeGreaterThan(0)
    expect(main.extra).toBe(0)
  })
}

for (const width of [390, 820]) {
  test(`the AI page doesn't slide sideways at ${width}px`, async ({ page }) => {
    await useSampleApi(page)
    await page.setViewportSize({ width, height: 800 })
    await page.goto("/dashboard/ai")
    const main = page.locator("main").last()
    await expect(main.getByText("answers this month", { exact: true })).toBeVisible({ timeout: 20_000 })
    expect(await main.evaluate((m) => m.scrollWidth - m.clientWidth)).toBe(0)
  })
}

test("Results shows each number with a plain bar, none longer than its track", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/results")
  const main = page.locator("main").last()
  const rows = main.locator("dl > div").filter({ has: page.locator("dt", { hasText: /^(Sent|Delivered|Read|Replied)$/ }) })
  await expect(rows).toHaveCount(4, { timeout: 20_000 })
  const shares = await rows.evaluateAll((all) =>
    all.map((row) => {
      const track = row.querySelector<HTMLElement>("[aria-hidden].bg-muted")!
      return Math.round(((track.firstElementChild as HTMLElement).offsetWidth / track.offsetWidth) * 100)
    }),
  )
  expect(shares).toEqual([100, 97, 61, 5])
})

test("a campaign's Hour and Day switch shows no scrollbars", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/campaigns/g2")
  const strip = page.getByRole("tablist").filter({ hasText: "Hour" })
  await expect(strip).toBeVisible({ timeout: 20_000 })
  // Two bars in a strip this small keep each other there, so ask what they take, not whether it overflows.
  const bars = () => strip.evaluate((el: HTMLElement) => {
    el.style.height = "30px" // As when the page first lays out, before the font is in.
    void el.offsetHeight
    el.style.height = ""
    return [el.offsetHeight - el.clientHeight, el.offsetWidth - el.clientWidth]
  })
  expect(await bars()).toEqual([0, 0])
})

test("Home is marked in the menu like any other page", async ({ page }) => {
  await useSampleApi(page)
  const fill = () => page.locator('[data-sidebar="menu"] .here').evaluate((el) => getComputedStyle(el).backgroundColor)
  await page.goto("/dashboard/links")
  const elsewhere = await fill()
  await page.goto("/dashboard")
  await expect.poll(fill).toBe(elsewhere)
})
