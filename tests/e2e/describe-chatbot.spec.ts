import { expect, test, type Page, type Route } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** "Describe your chatbot": the AI writes one, the builder opens it, and nothing is saved until the owner does. */

const answer = (route: Route, json: unknown, status = 200) =>
  route.fulfill({
    status,
    headers: {
      "access-control-allow-origin": route.request().headers()["origin"] ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST",
    },
    json,
  })

const ASK = "Ask for the date and number of people, then hand over to my team"
const drafted = (name = "Sample booking") => ({
  flow: {
    name,
    description: "Takes a booking.",
    triggerMatchType: "contains",
    triggerKeywords: ["book", "booking"],
    definition: {
      entryNodeId: "welcome",
      nodes: [
        { id: "welcome", type: "buttons", text: "Hi {{name}}, what would you like?", buttons: [{ id: "welcome-0", title: "Book", next: "ask-date" }], fallbackNext: "team" },
        { id: "ask-date", type: "question", text: "Which date?", variable: "date", next: "team" },
        { id: "team", type: "handoff", text: "Thanks. My team will reply soon." },
      ],
    },
  },
  notes: ['Step "ask-date" uses the answer "date", which can be empty there.', "Add your address."],
  used: 4,
  limit: 100,
})

/** Answers each draft call with the next reply; the last one repeats. */
async function aiSays(page: Page, ...replies: { json: unknown; status?: number; after?: number }[]) {
  const asked: unknown[] = []
  await page.route(/localhost:3000\/ai-flows\/draft$/, async (route) => {
    if (route.request().method() !== "POST") return answer(route, {})
    asked.push(route.request().postDataJSON())
    const { json, status, after = 0 } = replies[Math.min(asked.length, replies.length) - 1]
    if (after) await new Promise((done) => setTimeout(done, after))
    await answer(route, json, status)
  })
  return asked
}
const box = (page: Page) => page.getByRole("textbox", { name: "Describe your chatbot" })
const build = (page: Page) => page.getByRole("button", { name: "Build it with AI" })
const name = (page: Page) => page.getByLabel("Name", { exact: true })
const describeIt = async (page: Page, text = ASK) => {
  await box(page).fill(text, { timeout: 20_000 })
  await build(page).click()
}

test.beforeEach(({ page }) => useSampleApi(page))

test("the draft opens in the builder, off, with its notes, and is saved only by the owner", async ({ page }) => {
  const asked = await aiSays(page, { json: drafted() })
  const saves: Record<string, unknown>[] = []
  await page.route(
    (url) => url.port === "3000" && url.pathname === "/flows",
    (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      saves.push(route.request().postDataJSON())
      return answer(route, { ...saves[0], id: "f1" })
    },
  )
  await page.goto("/dashboard/flows")
  await expect(page.getByText("3 of 100 used this month")).toBeVisible({ timeout: 20_000 })
  await describeIt(page, `  ${ASK}  `)
  await expect(name(page)).toHaveValue("Sample booking", { timeout: 20_000 })
  expect(asked).toEqual([{ accountId: "a1", prompt: ASK }])
  await expect(page.getByText("Read every message before you save.")).toBeVisible()
  await expect(page.getByLabel(/^Keywords/)).toHaveValue("book, booking")
  await expect(page.getByRole("switch", { name: "On", exact: true })).not.toBeChecked()

  // A step a note names opens, and keeps its link under another name.
  await page.getByRole("button", { name: 'Step "ask-date"' }).click()
  await expect(page.getByRole("heading", { name: "This step" })).toBeInViewport()
  await expect(page.getByText("Which date?").last()).toBeVisible()

  await page.getByRole("button", { name: "Hide these notes" }).click()
  await expect(page.getByText("Add your address.")).toHaveCount(0)
  await expect(page.getByText("Read every message before you save.")).toBeVisible()

  expect(saves).toHaveLength(0)
  await page.getByRole("button", { name: "Create chatbot" }).click()
  await expect(page).toHaveURL(/flows\/f1$/)
  expect(saves).toHaveLength(1)
  expect(saves[0]).toMatchObject({ name: "Sample booking", isActive: false, triggerKeywords: ["book", "booking"] })
  expect(saves[0]).not.toHaveProperty("aiNotes")

  // Saved, so Back doesn't bring it up again, and the description is gone too.
  await page.waitForTimeout(500)
  await page.goBack()
  await expect(page).toHaveURL(/flows\/new/)
  await expect(name(page)).toHaveValue("")
  await expect(page.getByRole("link", { name: "Unfinished chatbot" })).toHaveCount(0)
  await page.goto("/dashboard/flows")
  await expect(box(page)).toHaveValue("", { timeout: 20_000 })
})

test("left without saving it is still there, and deleting it leaves a blank chatbot", async ({ page }) => {
  await aiSays(page, { json: drafted() })
  await page.goto("/dashboard/flows")
  await describeIt(page)
  await expect(name(page)).toHaveValue("Sample booking", { timeout: 20_000 })
  await page.reload()
  await expect(name(page)).toHaveValue("Sample booking", { timeout: 20_000 })
  await page.goto("/dashboard/flows")
  await expect(page.getByText("It takes the place of your unfinished chatbot.")).toBeVisible({ timeout: 20_000 })
  await page.getByRole("link", { name: "Unfinished chatbot" }).click()
  await expect(name(page)).toHaveValue("Sample booking")
  await expect(page.getByText("Add your address.")).toBeVisible()

  await page.goBack()
  await page.goBack()
  await expect(page).toHaveURL(/ai=/)
  await page.getByRole("button", { name: "Delete draft" }).click({ timeout: 20_000 })
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
  await expect(name(page)).toHaveValue("")
  await expect(page.getByText("Written by AI")).toHaveCount(0)
  await page.reload()
  await expect(name(page)).toHaveValue("", { timeout: 20_000 })
})

test("describing again opens the new one, not the one before", async ({ page }) => {
  await aiSays(page, { json: drafted("First sample") }, { json: drafted("Second sample") })
  for (const made of ["First sample", "Second sample"]) {
    await page.goto("/dashboard/flows")
    await describeIt(page)
    await expect(name(page)).toHaveValue(made, { timeout: 20_000 })
  }
})

test("when it doesn't work, it says why and the description stays", async ({ page }) => {
  await aiSays(
    page,
    { json: { message: "ThrottlerException: Too Many Requests" }, status: 429 },
    { json: { message: "Gemini returned malformed JSON" }, status: 502 },
    { json: { flow: null, notes: ["This describes a poster, not a chat."], used: 3, limit: 100 } },
    { json: { message: "Your plan includes 20 AI chatbot drafts a month", code: "PLAN_LIMIT_REACHED" }, status: 403 },
  )
  await page.goto("/dashboard/flows")
  await describeIt(page)
  await expect(page.getByText("The AI is busy. Try again in a minute.")).toBeVisible()
  await build(page).click()
  await expect(page.getByText("The AI couldn't build a working chatbot from this.")).toBeVisible()
  await build(page).click()
  await expect(page.getByText("This describes a poster, not a chat.")).toBeVisible()
  await build(page).click()
  await expect(page.getByText("Your plan includes 20 AI chatbot drafts a month")).toBeVisible()
  await expect(page.getByRole("link", { name: "View plans" })).toHaveAttribute("href", "/dashboard/settings/plan")
  await expect(box(page)).toHaveValue(ASK)
  await expect(page).toHaveURL(/flows$/)
  await page.reload()
  await expect(box(page)).toHaveValue(ASK, { timeout: 20_000 })
})

test("leaving while it builds: it is offered when it is ready", async ({ page }) => {
  await aiSays(page, { json: drafted(), after: 2500 })
  await page.goto("/dashboard/flows")
  await describeIt(page)
  await expect(page.getByText("Writing your chatbot.")).toBeVisible()
  await page.getByRole("list", { name: "Your chatbots" }).getByRole("link").first().click()
  await expect(box(page)).toHaveCount(0)
  await page.getByRole("link", { name: "Open it" }).click()
  await expect(name(page)).toHaveValue("Sample booking", { timeout: 20_000 })
})

test("a browser that stores nothing still opens the draft", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError")
    }
  })
  await aiSays(page, { json: drafted() })
  await page.goto("/dashboard/flows")
  await describeIt(page)
  await expect(name(page)).toHaveValue("Sample booking", { timeout: 20_000 })
  await expect(page.getByText("Add your address.")).toBeVisible()
})

for (const [what, limits, used] of [
  ["used up", { aiFlowDraftsPerMonth: 20 }, 20],
  ["not on this backend yet", {}, undefined],
] as const) {
  test(`drafts ${what}`, async ({ page }) => {
    await page.route(/localhost:3000\/entitlements\/usage/, (route) =>
      answer(route, { plan: "starter", trialEndsAt: null, limits: { chatbotJourneys: 10, ...limits }, usage: { chatbotJourneys: 1, aiFlowDraftsThisMonth: used } }),
    )
    await page.goto("/dashboard/flows")
    await expect(page.getByText("on your plan switched on")).toBeVisible({ timeout: 20_000 })
    if (used === undefined) return expect(box(page)).toHaveCount(0)
    await box(page).fill(ASK)
    await expect(build(page)).toBeDisabled()
    await expect(page.getByRole("link", { name: "View plans" })).toBeVisible()
  })
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })

  test("an example is tapped, built and its step opened", async ({ page }) => {
    await aiSays(page, { json: drafted("Sample_name_with_no_spaces_that_goes_on_and_on_and_on") })
    await page.goto("/dashboard/flows")
    await page.getByRole("link", { name: "Describe one, or pick a ready-made one" }).click({ timeout: 20_000 })
    await expect(page).toHaveURL(/flows\/start$/)
    await expect(build(page)).toBeDisabled()
    await page.getByRole("button", { name: "Shop orders" }).click()
    await expect(box(page)).toHaveValue(/track an order/)
    await build(page).click()
    await page.getByRole("button", { name: 'Step "ask-date"' }).click({ timeout: 20_000 })
    await expect(page.getByRole("heading", { name: "This step" })).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
})
