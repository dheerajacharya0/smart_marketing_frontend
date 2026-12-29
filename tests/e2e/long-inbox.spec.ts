import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

const COUNT = 600
const now = Date.now()
const chats = Array.from({ length: COUNT }, (_, i) => ({
  id: `x${i}`, wabaId: "w1", phoneNumberId: "p1", contactWaId: `9198${10000000 + i}`, contactName: `Sample Person ${i}`,
  lastMessagePreview: `sample words ${i}`, lastMessageAt: new Date(now - i * 1_200_000).toISOString(), lastMessageDirection: "inbound",
  unreadCount: i % 2, labels: i % 3 ? ["vip"] : [], assigneeId: null,
}))
const rows = (page: Page) => page.locator("[data-chat-id]")
const person = (page: Page, i: number) => page.getByRole("heading", { name: `Sample Person ${i}`, exact: true })
const scroller = (page: Page) => page.locator("aside [data-radix-scroll-area-viewport]").first()
const scrollTo = (page: Page, top: number) => scroller(page).evaluate((el, y) => void (el.scrollTop = y), top)

test.use({ viewport: { width: 412, height: 780 }, hasTouch: true, isMobile: true })
test.beforeEach(async ({ page }) => {
  await useSampleApi(page)
  await page.route(/localhost:3000\/chat\/conversations\?/, (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" },
      json: chats,
    }),
  )
  await page.goto("/dashboard/chat")
  await expect(person(page, 0)).toBeVisible({ timeout: 20_000 })
})

test("a long inbox draws only the chats near the screen, and reaches the last one", async ({ page }) => {
  expect(await rows(page).count()).toBeLessThan(80)
  await scrollTo(page, 1e7)
  await expect(person(page, COUNT - 1)).toBeInViewport()
  await expect.poll(() => rows(page).count()).toBeLessThan(80)
  await scrollTo(page, 0)
  await expect(person(page, 0)).toBeInViewport()
})

test("putting a finger on the list redraws nothing", async ({ page }) => {
  await page.waitForTimeout(500)
  const changes = await scroller(page).evaluate(async (el) => {
    let seen = 0
    const watch = new MutationObserver((list) => (seen += list.length))
    watch.observe(el, { subtree: true, childList: true, attributes: true, characterData: true })
    const row = el.querySelectorAll("[data-chat-id] a")[3]
    row.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 5, clientX: 100, clientY: 400 }))
    await new Promise((r) => setTimeout(r, 200))
    row.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerType: "touch", pointerId: 5 }))
    await new Promise((r) => setTimeout(r, 200))
    watch.disconnect()
    return seen
  })
  expect(changes).toBe(0)
})

test("a chat opened from far down leads back to the same place, and its menu is its own", async ({ page }) => {
  await scrollTo(page, 20_000)
  await page.waitForTimeout(600)
  const middle = await rows(page).evaluateAll((all) => all.find((el) => el.getBoundingClientRect().top > 350)!.getAttribute("data-chat-id")!)
  const row = page.locator(`[data-chat-id="${middle}"]`)
  const name = (await row.getByRole("heading").textContent())!

  await row.locator("a").dispatchEvent("contextmenu", { clientX: 100, clientY: 400, button: 2 })
  await page.getByRole("menuitem", { name: "Mute notifications" }).click()
  await expect(page.getByRole("dialog", { name: `Mute ${name}` })).toBeVisible()
  await page.keyboard.press("Escape")

  const before = (await row.boundingBox())!.y
  await row.locator("a").click()
  await page.waitForURL(`**/chat/${middle}`)
  await page.goBack()
  await expect(row).toBeInViewport()
  expect(Math.abs((await row.boundingBox())!.y - before)).toBeLessThan(5)
})

test("searching finds a chat that was never drawn", async ({ page }) => {
  await page.getByRole("searchbox", { name: "Search chats and messages" }).fill("Person 577")
  await expect(person(page, 577)).toBeVisible()
  await expect(rows(page)).toHaveCount(1)
})
