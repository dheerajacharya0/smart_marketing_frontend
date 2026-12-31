import { expect, test, type Page } from "@playwright/test"
import { campaigns, useSampleApi } from "./support/sample-api"

/** Campaigns, laid out as the inbox is: the list, and the open one beside it. */

const names = (page: Page) => page.locator("aside li h3").allTextContents()
const list = (page: Page) => page.locator("aside")
const filters = (page: Page) => page.getByRole("group", { name: "Which campaigns" })

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  test.beforeEach(async ({ page }) => {
    await useSampleApi(page)
    await page.goto("/dashboard/campaigns")
    await expect(page.getByRole("link", { name: "Sample winter sale" })).toBeVisible({ timeout: 20_000 })
  })

  test("search, filters and sorting narrow the list, and stay while a campaign opens", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Who do you want to reach?" })).toBeVisible()
    expect(await names(page)).toHaveLength(4)

    await page.getByRole("searchbox", { name: "Search campaigns" }).fill("arriv")
    expect(await names(page)).toEqual(["Sample new arrivals"])
    await page.getByRole("button", { name: "Clear search" }).click()

    await filters(page).getByRole("button", { name: "More filters" }).click()
    await page.getByRole("menuitemradio", { name: "Paused 1" }).click()
    expect(await names(page)).toEqual(["Sample festival greeting"])
    await filters(page).getByRole("button", { name: "Clear filter: Paused" }).click()

    await filters(page).getByRole("button", { name: "Done" }).click()
    await filters(page).getByRole("button", { name: "More filters" }).click()
    await page.getByRole("menuitemradio", { name: "Best read rate" }).click()
    const sorted = ["Sample new arrivals", "Sample winter sale"]
    expect(await names(page)).toEqual(sorted)

    await page.getByRole("link", { name: "Sample winter sale" }).click()
    await expect(page.getByRole("heading", { name: "Sample winter sale", level: 1 })).toBeVisible()
    expect(await names(page)).toEqual(sorted)
    await expect(list(page).getByRole("link", { name: "Sample winter sale" })).toHaveAttribute("aria-current", "page")
  })

  test("a link that asks for one status gets it, and All undoes it", async ({ page }) => {
    await page.goto("/dashboard/campaigns?status=paused")
    await expect.poll(() => names(page)).toEqual(["Sample festival greeting"])
    await filters(page).getByRole("button", { name: "All" }).click()
    await expect.poll(() => names(page)).toHaveLength(4)
    await expect(page).toHaveURL(/\/campaigns$/)
  })

  test("an open campaign shows its message, and a result leads to its people", async ({ page }) => {
    await page.getByRole("link", { name: "Sample winter sale" }).click()
    await expect(page.locator(".chat-bubble-out")).toContainText("our weekend offer is live.")
    await expect(page.locator(".chat-bubble-out")).toContainText("Show me")

    await page.getByRole("button", { name: /^Failed.*12$/ }).click()
    const people = page.locator("#campaign-people")
    await expect(people).toBeInViewport()
    await expect(people.getByRole("button", { name: /Sample Longname/ })).toBeVisible()
    await expect(people.getByRole("button", { name: /Sample Meera/ })).toHaveCount(0)

    await people.getByRole("button", { name: "All" }).click()
    await people.getByRole("button", { name: /Sample Meera/ }).click()
    await expect(people.getByRole("definition")).toHaveCount(4)
  })

  test("sent and delivered don't lead to a list of only the people who stopped there", async ({ page }) => {
    await page.getByRole("link", { name: "Sample winter sale" }).click()
    await expect(page.getByRole("button", { name: /^Read.*of sent/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /^(Sent|Delivered).*\d+$/ })).toHaveCount(0)
    const people = page.locator("#campaign-people")
    await people.getByRole("button", { name: "More filters" }).click()
    await page.getByRole("menuitemradio", { name: "Delivered, not read" }).click()
    await expect(people.getByRole("button", { name: "Clear filter: Delivered, not read" })).toBeVisible()
  })

  test("the list's menu cancels a campaign, and the page still answers clicks after", async ({ page }) => {
    await list(page).getByRole("button", { name: "Actions for Sample festival greeting" }).click()
    await page.getByRole("menuitem", { name: "Cancel campaign" }).click()
    await page.getByRole("button", { name: "Keep campaign" }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none")
    await list(page).getByRole("link", { name: "Sample winter sale" }).click({ timeout: 5_000 })
    await expect(page.getByRole("heading", { name: "Sample winter sale", level: 1 })).toBeVisible()
  })

  for (const from of ["open campaign", "list"] as const) {
    test(`resuming from the ${from} updates both sides`, async ({ page }) => {
      // The only campaign, and paused: nothing here refreshes by itself.
      const row = campaigns[3]
      let status = "paused"
      await page.route(
        (url) => /^\/campaigns(\/g4(\/resume)?)?$/.test(url.pathname),
        (route) => {
          if (route.request().method() === "OPTIONS") return route.fallback()
          const { pathname } = new URL(route.request().url())
          if (pathname.endsWith("/resume")) status = "completed"
          const now = { ...row, status }
          return route.fulfill({
            headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
            json: pathname === "/campaigns" ? [now] : now,
          })
        },
      )
      await page.goto("/dashboard/campaigns/g4")
      const resume = page.getByRole("button", { name: "Resume", exact: true })
      await expect(resume).toBeVisible({ timeout: 20_000 })
      await expect(list(page).getByText(/^Paused/)).toBeVisible()
      if (from === "open campaign") await resume.click()
      else {
        await list(page).getByRole("button", { name: "Actions for Sample festival greeting" }).click()
        await page.getByRole("menuitem", { name: "Resume" }).click()
      }
      await expect(list(page).getByText(/^Paused/)).toHaveCount(0)
      await expect(resume).toHaveCount(0)
    })
  }

  test("one failed refresh keeps the campaigns already on screen", async ({ page }) => {
    // Still to go out, so the list and the open campaign are both read again on their own.
    await page.getByRole("link", { name: "Sample weekend offer" }).click()
    await expect(page.getByRole("heading", { name: "Sample weekend offer", level: 1 })).toBeVisible()
    const refused = { list: 0, open: 0 }
    await page.route(
      (url) => /^\/campaigns(\/g1)?$/.test(url.pathname),
      (route) => {
        if (route.request().method() === "OPTIONS") return route.fallback()
        refused[new URL(route.request().url()).pathname === "/campaigns" ? "list" : "open"]++
        return route.fulfill({ status: 400, json: { message: "Sample failure" } })
      },
    )
    // Asked twice each, so the first refusal has been given up on.
    await expect.poll(() => Math.min(refused.list, refused.open), { timeout: 25_000 }).toBeGreaterThan(2)
    expect(await names(page)).toHaveLength(4)
    await expect(page.getByRole("heading", { name: "Sample weekend offer", level: 1 })).toBeVisible()
  })

  test("the campaign's own menu cancels it, after asking", async ({ page }) => {
    const sent: string[] = []
    page.on("request", (r) => {
      const { pathname } = new URL(r.url())
      if (r.method() === "POST" && pathname.startsWith("/campaigns")) sent.push(pathname)
    })
    await page.getByRole("link", { name: "Sample festival greeting" }).click()
    await expect(page.getByRole("button", { name: "Resume" })).toBeVisible()
    const cancel = async () => {
      await page.getByRole("button", { name: "More for this campaign" }).click()
      await page.getByRole("menuitem", { name: "Cancel campaign" }).click()
    }
    await cancel()
    await page.getByRole("button", { name: "Keep campaign" }).click()
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    expect(sent).toEqual([])
    await cancel()
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel campaign" }).click()
    await expect.poll(() => sent).toEqual(["/campaigns/g4/cancel"])
  })

  test("repeating broadcasts open beside the list", async ({ page }) => {
    await list(page).getByRole("link", { name: /^Repeating broadcasts/ }).click()
    await expect(page.getByText("Sample Friday reminder")).toBeVisible()
    await page.getByRole("button", { name: "Show planned sends" }).click()
    await expect(page.getByRole("link", { name: "View campaign" })).toHaveAttribute("href", "/dashboard/campaigns/g3")
  })
})

test("a campaign that can't be loaded says so and doesn't claim it is gone", async ({ page }) => {
  await useSampleApi(page, { fail: /^\/campaigns\/g2$/ })
  await page.goto("/dashboard/campaigns/g2")
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Campaign not found.")).toHaveCount(0)
})

test("everyone who replied is listed, page by page, and a shorter list goes back a page", async ({ page }) => {
  await useSampleApi(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  // 45 replies in a campaign of 912: more than one page, and the page asks for only them.
  let replies = 45
  await page.route(
    (url) => url.pathname === "/campaigns/g2/recipients" && url.searchParams.get("replied") === "true",
    (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      const query = new URL(route.request().url()).searchParams
      const [limit, offset] = [Number(query.get("limit")), Number(query.get("offset"))]
      const at = new Date().toISOString()
      const items = Array.from({ length: Math.max(0, Math.min(limit, replies - offset)) }, (_, i) => ({
        id: `y${offset + i}`, contactId: `y${offset + i}`, waId: `9198000${10000 + offset + i}`, contactName: `Sample reply ${offset + i + 1}`,
        status: "read", sentAt: at, deliveredAt: at, readAt: at, repliedAt: at, attempts: 1, createdAt: at,
      }))
      return route.fulfill({
        headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
        json: { items, total: replies, limit, offset },
      })
    },
  )
  await page.goto("/dashboard/campaigns/g2")
  await page.getByRole("group", { name: "Which people" }).getByRole("button", { name: "Replied" }).click()
  const pages = page.getByRole("navigation", { name: "Pages of people" })
  await expect(pages).toContainText("1 to 20 of 45")
  await pages.getByRole("button", { name: "Next" }).click()
  await expect(pages).toContainText("21 to 40 of 45")
  replies = 25
  await pages.getByRole("button", { name: "Next" }).click()
  await expect(pages).toContainText("21 to 25 of 25")
  await expect(page.getByText("Sample reply 25", { exact: true })).toBeVisible()
})

test("a campaign that isn't there says so, with nothing to try again", async ({ page }) => {
  await useSampleApi(page)
  await page.route(
    (url) => url.port === "3000" && url.pathname === "/campaigns/gone",
    (route) =>
      route.request().method() === "OPTIONS"
        ? route.fallback()
        : route.fulfill({
            status: 404,
            headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
            json: { message: "Not found" },
          }),
  )
  await page.goto("/dashboard/campaigns/gone")
  await expect(page.getByText("Campaign not found.")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0)
})

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

  test("one screen at a time, with a way back", async ({ page }) => {
    await useSampleApi(page)
    await page.goto("/dashboard/campaigns")
    await page.getByRole("link", { name: "Sample winter sale" }).tap({ timeout: 20_000 })
    await expect(page.getByRole("heading", { name: "Sample winter sale", level: 1 })).toBeVisible()
    await expect(list(page)).toBeHidden()
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0)
    await page.getByRole("link", { name: "Back to campaigns" }).tap()
    await expect(list(page)).toBeVisible()

    await page.getByRole("link", { name: "Find people to message" }).tap()
    await page.getByRole("link", { name: "Bring back quiet customers" }).or(page.locator('a[href*="starter="]').first()).first().tap()
    await expect(page.getByRole("dialog")).toBeVisible()
  })
})
