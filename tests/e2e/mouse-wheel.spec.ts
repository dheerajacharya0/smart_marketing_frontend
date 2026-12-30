import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** The inbox with an ordinary mouse: a wheel that only turns up and down. */

const now = Date.now()
const chats = Array.from({ length: 300 }, (_, i) => ({
  id: `x${i}`, wabaId: "w1", phoneNumberId: "p1", contactWaId: `9198${10000000 + i}`, contactName: `Sample Person ${i}`,
  lastMessagePreview: `sample words ${i}`, lastMessageAt: new Date(now - i * 1_200_000).toISOString(), lastMessageDirection: "inbound",
  unreadCount: i % 2, labels: i % 3 ? ["vip"] : [], assigneeId: null,
}))
const row = (page: Page) => page.getByRole("group", { name: "Which chats" })
const starred = (page: Page) => row(page).getByRole("button", { name: "Starred" })
const arrow = (page: Page, side: "left" | "right") => page.locator(`[data-scroll="${side}"]`)
const left = (page: Page) => row(page).evaluate((el) => el.scrollLeft)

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

  test("the wheel reaches the last filter and comes back", async ({ page }) => {
    await expect(starred(page)).not.toBeInViewport({ ratio: 1 })
    await row(page).hover()
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 100)
    await expect(starred(page)).toBeInViewport({ ratio: 1 })
    await expect(arrow(page, "right")).toHaveCount(0)
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -100)
    await expect.poll(() => left(page)).toBe(0)
    await expect(arrow(page, "left")).toHaveCount(0)
  })

  test("the arrow reaches the last filter, and clicking on at the end picks nothing", async ({ page }) => {
    await expect(arrow(page, "left")).toHaveCount(0)
    await arrow(page, "right").hover()
    for (let i = 0; i < 4; i++) {
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForTimeout(500)
    }
    await expect(page.getByRole("heading", { name: "Starred messages" })).toHaveCount(0)
    await page.mouse.move(900, 400)
    await expect(arrow(page, "right")).toHaveCount(0)
    await starred(page).click()
    await expect(page.getByRole("heading", { name: "Starred messages" })).toBeVisible()
  })

  test("a filter reached with the keyboard is not under an arrow", async ({ page }) => {
    await row(page).getByRole("button", { name: "All", exact: true }).focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press("Tab")
    const chip = (await page.locator(":focus").boundingBox())!
    const right = await arrow(page, "right").count() ? (await arrow(page, "right").boundingBox())!.x : Infinity
    expect(chip.x + chip.width).toBeLessThanOrEqual(right)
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

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

  test("the filters swipe, with no arrows over them", async ({ page }) => {
    await open(page)
    await expect(arrow(page, "right")).toBeHidden()
    expect(await row(page).evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  })
})
