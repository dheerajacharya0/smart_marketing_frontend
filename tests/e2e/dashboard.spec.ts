import { test, expect, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/**
 * Signed-in pages against the pretend backend in support/sample-api.ts: the
 * six-section menu reaches everything, and no page scrolls sideways on a phone.
 */

const PHONE = { width: 360, height: 740 }

const PAGES = [
  "/dashboard", "/dashboard/chat", "/dashboard/chat/c1", "/dashboard/contacts", "/dashboard/contacts/k1",
  "/dashboard/segments", "/dashboard/calls", "/dashboard/campaigns", "/dashboard/whatsapp/a1/templates?wabaId=w1", "/dashboard/links", "/dashboard/ai",
  "/dashboard/automation", "/dashboard/flows", "/dashboard/flows/f1", "/dashboard/drips", "/dashboard/drips/d1", "/dashboard/whatsapp-flows",
  "/dashboard/results", "/dashboard/ads", "/dashboard/more", "/dashboard/whatsapp", "/dashboard/whatsapp/a1", "/dashboard/settings",
  "/dashboard/notifications", "/dashboard/integrations", "/dashboard/api-usage", "/dashboard/docs",
]

/** Anything sticking out past the right edge that isn't inside its own sideways scroller. */
async function overflowing(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const scrolls = (el: Element | null): boolean => {
      for (let e = el?.parentElement; e; e = e.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(e).overflowX) && e.tagName !== "MAIN" && e.scrollWidth > e.clientWidth) return true
        if (e.tagName === "svg") return true
      }
      return false
    }
    const main = document.querySelector("main")
    const wide = main ? main.scrollWidth > main.clientWidth + 1 : false
    return {
      wide: wide || document.documentElement.scrollWidth > width,
      who: [...document.querySelectorAll("main *")]
        .filter((el) => el.getBoundingClientRect().right > width + 1 && !scrolls(el) && !el.closest("svg, .stage"))
        .slice(0, 3)
        .map((el) => `${el.tagName}.${String(el.className).slice(0, 80)}`),
    }
  })
}

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })

  for (const path of PAGES) {
    test(`${path} fits`, async ({ page }) => {
      const errors: string[] = []
      page.on("pageerror", (e) => errors.push(e.message))
      await useSampleApi(page)
      await page.goto(path)
      await expect(page.locator("main").first()).toBeVisible()
      await page.waitForLoadState("networkidle")
      await expect(page.getByText("Something went wrong")).toHaveCount(0)
      const result = await overflowing(page)
      expect(result.wide, `sideways scroll from ${result.who.join(", ")}`).toBe(false)
      expect(errors).toEqual([])
    })
  }

  test("Revenue fits, for the staff who can see it", async ({ page }) => {
    await useSampleApi(page, { platformAdmin: true })
    await page.goto("/dashboard/revenue")
    await expect(page.getByRole("heading", { name: "Day by day" })).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    expect((await overflowing(page)).wide).toBe(false)
  })

  test("More lists every section and setup page", async ({ page }) => {
    await useSampleApi(page)
    await page.goto("/dashboard")
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "More" }).click()
    await expect(page.getByRole("heading", { name: "More", level: 1 })).toBeVisible({ timeout: 20_000 })
    const main = page.locator("main").last()
    for (const name of [/^Customers/, /^Templates/, /^AI assistant/, /^Chatbots/, /^Drip follow-ups/, /^WhatsApp numbers/, /^Settings/]) {
      await expect(main.getByRole("link", { name })).toBeVisible()
    }
    await expect(main.getByRole("link", { name: /^Admin/ })).toHaveCount(0)
  })
})

test("the menu lists every page by name, and tabs take over when it is closed", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/contacts")
  const menu = page.locator('[data-sidebar="menu"]')
  for (const name of ["Customers", "Templates", "Rules", "Chatbots", "Drip follow-ups", "Forms", "Ads"]) {
    await expect(menu.getByRole("link", { name, exact: true })).toBeVisible({ timeout: 20_000 })
  }
  await expect(menu.getByRole("link", { name: "Customers" })).toHaveAttribute("aria-current", "page")
  const tabs = page.getByRole("navigation", { name: "Inbox" })
  await expect(tabs).toBeHidden()
  await page.keyboard.press("Control+b")
  await expect(tabs.getByRole("link")).toHaveCount(4)
  await expect(tabs.getByRole("link", { name: "Customers" })).toHaveAttribute("aria-current", "page")
  await expect(page.locator('[data-sidebar="menu"] [data-sidebar="menu-item"]')).toHaveCount(6)
})

test("an agent isn't offered pages they can't open", async ({ page }) => {
  await useSampleApi(page, { role: "agent" })
  await page.goto("/dashboard/flows")
  const menu = page.locator('[data-sidebar="menu"]')
  await expect(menu.getByRole("link", { name: "Chatbots" })).toBeVisible({ timeout: 20_000 })
  await expect(menu.getByRole("link", { name: "Rules" })).toHaveCount(0)
  await expect(page.locator('[data-sidebar="menu"]').getByRole("link", { name: /AI assistant/ })).toHaveCount(0)
})

test("waiting customers are cleared one by one on Home", async ({ page }) => {
  const sent: string[] = []
  await useSampleApi(page)
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/whatsapp/send")) sent.push(r.postDataJSON().message)
  })
  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("3 customers are waiting for you.", { timeout: 20_000 })

  // Least time left comes first.
  await page.getByRole("button", { name: "Reply", exact: true }).click()
  await page.getByRole("textbox", { name: "Reply to Sample Meera" }).fill("Yes, it is in stock.")
  await page.getByRole("button", { name: "Send reply" }).click()
  await expect(page.getByRole("heading", { level: 1 })).toContainText("2 customers are waiting for you.")
  expect(sent).toEqual(["Yes, it is in stock."])

  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Skip", exact: true }).click()
  await expect(page.getByRole("heading", { level: 1 })).toContainText("You're done for now.")
  await expect(page.getByText("You replied to 1 customer and skipped 3.")).toBeVisible()

  // Skips survive a reload; they can be brought back.
  await page.reload()
  await page.getByRole("button", { name: "Show the 3 you skipped" }).click({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toBeVisible()
})

test("a chat shows who is answering and hides the rest behind the customer's name", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat/c1")
  // During the sample shop's hours the AI lets the team go first, so the words depend on the time.
  await expect(page.getByText(/^AI (is answering|answers if nobody replies in 5 min)$/)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Take over" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Suggest replies" })).toBeVisible()

  await page.getByRole("textbox", { name: "Message" }).fill("Hello")
  await expect(page.getByRole("button", { name: "Suggest replies" })).toBeHidden()

  await page.getByRole("button", { name: /Sample Meera.*left to reply/ }).click()
  const panel = page.getByRole("complementary", { name: "About Sample Meera" })
  await expect(panel.getByText("Prefers calls after 6 pm.").first()).toBeVisible()
  await expect(panel.getByText("Added to your customers").or(panel.getByRole("button", { name: /Show \d+ more/ }))).toBeVisible()
  await expect(panel.getByRole("link", { name: "Open full profile" })).toHaveAttribute("href", "/dashboard/contacts/k1")
})

test("a chat past its 24 hours offers only a template", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat/c4")
  await expect(page.getByRole("button", { name: "Send a template" })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveCount(0)
  await expect(page.getByText("AI is answering")).toHaveCount(0)
})

test("old number links lead to the number's page", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/whatsapp/a1/details")
  await expect(page).toHaveURL(/\/dashboard\/whatsapp\/a1$/)
  await expect(page.getByRole("heading", { name: "+91 98000 00000" })).toBeVisible({ timeout: 20_000 })
  await page.goto("/dashboard/whatsapp/a1/edit")
  await expect(page).toHaveURL(/\/dashboard\/whatsapp\/a1$/)
})

test("readers who didn't reply become an audience", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/campaigns")
  await page.getByRole("link", { name: "Reach those who read it but didn't reply" }).click({ timeout: 20_000 })
  await expect(page).toHaveURL(/segments\/new\?readNoReply=g2/)
  await expect(page.getByRole("textbox", { name: /name/i }).first()).toHaveValue("Read it, didn't reply", { timeout: 20_000 })
})

test("a chat shows its customer's labels once, and a new one appears in the list", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat/c1")
  await page.getByRole("button", { name: /Sample Meera/ }).first().click()
  const panel = page.getByRole("complementary", { name: "About Sample Meera" })
  await expect(panel.getByRole("heading", { name: "Labels" })).toHaveCount(1)
  await expect(panel.getByRole("button", { name: "Remove wholesale label" })).toHaveCount(1)
  await panel.getByRole("button", { name: "Add label" }).click()
  await page.getByPlaceholder("Add a label…").fill("New-Lead")
  await page.getByPlaceholder("Add a label…").press("Enter")
  await expect(panel.getByRole("button", { name: "Remove new-lead label" })).toBeVisible()
})

test("the inbox can show only chats that need a person", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat")
  await expect(page.getByText("Needs a person")).toHaveCount(1)
  await page.getByRole("combobox", { name: "Whose chats" }).click()
  await page.getByRole("option", { name: "Needs a person" }).click()
  await expect(page.getByRole("heading", { name: "Sample Arjun" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Sample Kabir" })).toHaveCount(0)
})
