import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

const now = Date.now()
const all = Array.from({ length: 170 }, (_, i) => ({
  id: `h${i}`, waMessageId: `wh${i}`, direction: i % 3 ? "inbound" : "outbound", status: i % 3 ? undefined : "read",
  payload: { type: "text", text: { body: `sample line ${i} ${"and more ".repeat(i % 7)}` } }, receivedAt: new Date(now - i * 600_000).toISOString(),
}))
const row = (page: Page, i: number) => page.locator(`[data-message-id="h${i}"]`)
const top = (page: Page, i: number) => row(page, i).evaluate((el) => el.getBoundingClientRect().top)

test.use({ viewport: { width: 412, height: 780 }, hasTouch: true, isMobile: true })

/** Opens the long chat; older pages wait for `gate`. */
async function open(page: Page, gate: () => Promise<boolean>) {
  await useSampleApi(page)
  const asked: string[] = []
  await page.route(/conversations\/c1\/messages/, async (route) => {
    const before = new URL(route.request().url()).searchParams.get("before")
    const headers = { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" }
    if (before) {
      asked.push(before)
      if (!(await gate())) return route.fulfill({ status: 500, headers, json: { message: "Sample failure" } })
    }
    return route.fulfill({ headers, json: all.filter((e) => !before || e.receivedAt < before).slice(0, 50) })
  })
  await page.goto("/dashboard/chat/c1")
  await expect(row(page, 0)).toBeVisible({ timeout: 20_000 })
  return asked
}
const scroller = (page: Page) => page.locator("main div:has(> div > .chat-messages)").last()

test("older messages come by themselves, and the reader stays where they are", async ({ page }) => {
  let release = () => {}
  const asked = await open(page, () => new Promise((done) => (release = () => done(true))))
  await page.waitForTimeout(300)
  const box = scroller(page)
  await box.evaluate((el) => (el.scrollTop = 900))
  await expect.poll(() => asked.length).toBe(1)
  // Reading on while they load.
  await box.evaluate((el) => (el.scrollTop = 500))
  await page.waitForTimeout(150)
  const seen = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-message-id]")].find((el) => el.getBoundingClientRect().top > 300)!.dataset.messageId!)
  const i = Number(seen.slice(1))
  const before = await top(page, i)
  release()
  await expect(row(page, 60)).toBeAttached()
  await page.waitForTimeout(200)
  expect(Math.abs((await top(page, i)) - before)).toBeLessThan(2)
  expect(asked).toHaveLength(1)
})

test("going up reaches the first message, each page asked for once", async ({ page }) => {
  const asked = await open(page, async () => true)
  await expect(async () => {
    await scroller(page).evaluate((el) => (el.scrollTop = 0))
    await expect(row(page, 169)).toBeVisible({ timeout: 300 })
  }).toPass({ timeout: 15_000 })
  expect(new Set(asked).size).toBe(asked.length)
  expect(await page.locator("[data-message-id]").count()).toBe(170)
})

test("a failure is said once, with a way to try again", async ({ page }) => {
  let works = false
  const asked = await open(page, async () => works)
  await scroller(page).evaluate((el) => (el.scrollTop = 0))
  const again = page.getByRole("button", { name: /Couldn't load older messages/ })
  await expect(again).toBeVisible()
  await page.waitForTimeout(500)
  expect(asked).toHaveLength(1)
  works = true
  await again.click()
  await expect(row(page, 60)).toBeAttached()
})
