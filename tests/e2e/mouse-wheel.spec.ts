import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** The inbox with an ordinary mouse: a wheel that only turns up and down. */

const now = Date.now()
const chats = Array.from({ length: 300 }, (_, i) => ({
  id: `x${i}`, wabaId: "w1", phoneNumberId: "p1", contactWaId: `9198${10000000 + i}`, contactName: `Sample Person ${i}`,
  lastMessagePreview: `sample words ${i}`, lastMessageAt: new Date(now - i * 1_200_000).toISOString(), lastMessageDirection: "inbound",
  unreadCount: i % 2, labels: i % 3 ? ["vip"] : [], assigneeId: null,
}))
const filters = (page: Page) => page.getByRole("group", { name: "Which chats" })

/** Every filter whole and inside its row: none cut off, none to scroll to. */
async function allInside(page: Page) {
  const row = filters(page)
  expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const box = (await row.boundingBox())!
  for (const chip of await row.getByRole("button").all()) {
    const b = (await chip.boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(box.x - 0.5)
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5)
  }
}

const open = async (page: Page) => {
  await useSampleApi(page)
  await page.route(/localhost:3000\/chat\/conversations\?/, (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" },
      json: chats,
    }),
  )
  await page.goto("/dashboard/chat")
  await expect(page.getByRole("heading", { name: "Sample Person 0", exact: true })).toBeVisible({ timeout: 20_000 })
}

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 640 } })
  test.beforeEach(async ({ page }) => open(page))

  test("every filter is in view, and one from the menu joins them", async ({ page }) => {
    await allInside(page)
    const oneLine = (await filters(page).boundingBox())!.height
    expect(oneLine).toBeLessThan(40)
    await filters(page).getByRole("button", { name: "More filters" }).click()
    await page.getByRole("menuitemradio", { name: "vip" }).click()
    await expect(filters(page).getByRole("button", { name: "Clear filter: vip" })).toBeInViewport({ ratio: 1 })
    await allInside(page)
  })

  test("the wheel scrolls the chat list all the way down and up", async ({ page }) => {
    const list = page.locator("aside [data-radix-scroll-area-viewport]").first()
    const top = () => list.evaluate((el) => el.scrollTop)
    await list.hover()
    let last = 0
    for (let i = 0; i < 15; i++) {
      await page.mouse.wheel(0, 300)
      await expect.poll(top).toBeGreaterThan(last)
      last = await top()
    }
    await page.mouse.wheel(0, 1e6)
    await expect(page.getByRole("heading", { name: "Sample Person 299", exact: true })).toBeInViewport()
    await page.mouse.wheel(0, -1e6)
    await expect.poll(top).toBe(0)
  })
})

for (const width of [320, 360, 414, 1024]) {
  test(`the filters fit a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await open(page)
    await allInside(page)
  })
}

test("tabs too long for the window start at the first one, and the wheel reaches the last", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/campaigns/g2")
  const strip = page.getByRole("tablist").filter({ hasText: "Hour" })
  await expect(strip).toBeVisible({ timeout: 20_000 })
  // No strip is that long today, so this one gets too little room.
  await strip.evaluate((el) => (el.style.width = "70px"))
  const inside = (which: "first" | "last") =>
    strip.evaluate((el, end) => {
      const tabs = el.querySelectorAll('[role="tab"]')
      const [tab, box] = [tabs[end === "first" ? 0 : tabs.length - 1].getBoundingClientRect(), el.getBoundingClientRect()]
      return tab.left >= box.left - 0.5 && tab.right <= box.right + 0.5
    }, which)
  expect(await inside("first")).toBe(true)
  expect(await inside("last"), "the strip is too long for this window").toBe(false)
  await strip.hover()
  await page.mouse.wheel(0, 600)
  await expect.poll(() => inside("last")).toBe(true)
})
