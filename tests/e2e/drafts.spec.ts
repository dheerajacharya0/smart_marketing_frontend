import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** What is typed into a template or a segment is kept until it is submitted or thrown away. */

const T = "/dashboard/whatsapp/a1/templates"
const body = (page: Page) => page.getByRole("textbox", { name: "Body" })
const deleteDraft = async (page: Page) => {
  await page.getByRole("button", { name: "Delete draft" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
}

for (const phone of [false, true]) {
  test.describe(phone ? "on a phone" : "on a computer", () => {
    test.use(phone ? { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } })
    test.beforeEach(({ page }) => useSampleApi(page))

    test("a new template", async ({ page }) => {
      await page.goto(`${T}?wabaId=w1`)
      const unfinished = page.getByRole("button", { name: "Unfinished template" })
      await page.getByRole("button", { name: "New template" }).click({ timeout: 20_000 })
      await expect(body(page)).toBeVisible()
      await expect(page.getByText("You didn't finish this last time.")).toHaveCount(0)
      await page.getByLabel("Name", { exact: true }).fill("sample_draft")
      await body(page).fill("Hi {{1}}, sample words")
      await page.getByRole("button", { name: "Add button" }).click()
      await page.getByRole("textbox", { name: "Text on button 1" }).fill("Sample tap")

      // Away, by the list on a computer and by Back on a phone.
      if (phone) await page.getByRole("link", { name: "Back to templates" }).click()
      else await page.getByRole("list", { name: "Templates" }).getByRole("link").first().click()
      await expect(body(page)).toHaveCount(0)
      await page.reload()
      if (phone) await page.goto(`${T}?wabaId=w1`)
      await unfinished.click({ timeout: 20_000 })
      await expect(body(page)).toHaveValue("Hi {{1}}, sample words")
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue("sample_draft")
      await expect(page.getByRole("textbox", { name: "Text on button 1" })).toHaveValue("Sample tap")
      await expect(page.getByText("You didn't finish this last time.")).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      await deleteDraft(page)
      await expect(body(page)).toHaveValue("")
      await expect(unfinished).toHaveCount(0)
      await body(page).fill("Still answers")
      await expect(body(page)).toHaveValue("Still answers")
    })

    test("a new segment", async ({ page }) => {
      await page.goto("/dashboard/segments/new")
      await page.getByLabel("Name", { exact: true }).fill("Sample people", { timeout: 20_000 })
      await page.getByRole("tab", { name: "Fixed list" }).click()
      await page.goto("/dashboard/segments")
      await page.getByRole("link", { name: "Unfinished segment" }).click({ timeout: 20_000 })
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Sample people")
      await expect(page.getByRole("tab", { name: "Fixed list" })).toHaveAttribute("aria-selected", "true")
      await deleteDraft(page)
      await expect(page.getByLabel("Name", { exact: true })).toHaveValue("")
      await expect(page.getByRole("tab", { name: "Rules-based" })).toHaveAttribute("aria-selected", "true")
    })
  })
}

test("a submitted template leaves no draft, and one Meta refuses stays", async ({ page }) => {
  await useSampleApi(page)
  let refuse = true
  await page.route(/localhost:3000\/whatsapp\/templates$/, (route) => {
    if (route.request().method() !== "POST" || !refuse) return route.fallback()
    return route.fulfill({
      status: 400,
      headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
      json: { message: "Sample refusal" },
    })
  })
  await page.goto(`${T}/new?wabaId=w1`)
  await page.getByLabel("Name", { exact: true }).fill("sample_sent", { timeout: 20_000 })
  await body(page).fill("Sample words")
  await page.getByRole("button", { name: "Submit" }).click()
  await expect(page.getByText("Sample refusal")).toBeVisible()
  await page.reload()
  await expect(body(page)).toHaveValue("Sample words", { timeout: 20_000 })
  refuse = false
  await page.getByRole("button", { name: "Submit" }).click()
  await expect(page).not.toHaveURL(/templates\/new/)
  await expect(page.getByRole("button", { name: "Unfinished template" })).toHaveCount(0)
})

test("a starter is taken over the last draft, each time it is picked", async ({ page }) => {
  await useSampleApi(page)
  await page.goto(`${T}/new?wabaId=w1`)
  await body(page).fill("My own words", { timeout: 20_000 })
  await page.getByRole("button", { name: "Order confirmation" }).click()
  await expect(body(page)).toHaveValue(/is confirmed and will arrive/)
  await body(page).fill("Changed")
  await page.getByRole("button", { name: "Order confirmation" }).click()
  await expect(body(page)).toHaveValue(/is confirmed and will arrive/)
  await page.reload()
  await expect(body(page)).toHaveValue(/is confirmed and will arrive/, { timeout: 20_000 })
})

test("an edit is kept with its own template, and marked in the list", async ({ page }) => {
  await useSampleApi(page)
  await page.goto(`${T}/t1/edit?wabaId=w1`)
  const before = await body(page).inputValue({ timeout: 20_000 })
  await body(page).fill(`${before} Sample more`)
  const list = page.getByRole("list", { name: "Templates" })
  await expect(list.getByText("Draft, ")).toHaveCount(1)
  await page.goto(`${T}/new?wabaId=w1`)
  await expect(body(page)).toHaveValue("", { timeout: 20_000 })
  await page.goto(`${T}/t1/edit?wabaId=w1`)
  await expect(body(page)).toHaveValue(`${before} Sample more`, { timeout: 20_000 })
  await expect(page.getByText("It was changed since then.")).toHaveCount(0)
  await body(page).fill(before)
  await expect(list.getByText("Draft, ")).toHaveCount(0)
})

test("going back after submitting a starter doesn't bring it up as unfinished", async ({ page }) => {
  await useSampleApi(page)
  await page.goto(`${T}?wabaId=w1`)
  await page.getByRole("button", { name: "New template" }).click({ timeout: 20_000 })
  await page.getByRole("button", { name: "Order confirmation" }).click()
  await page.getByLabel("Name", { exact: true }).fill("sample_order")
  await page.getByRole("button", { name: "Submit" }).click()
  await expect(page).not.toHaveURL(/templates\/new/)
  await expect(page.getByRole("heading", { name: "Messages Meta has approved" })).toBeVisible()
  // As a person would: Back in the same tenth of a second as the page change can be dropped by the router.
  await page.waitForTimeout(500)
  await page.goBack()
  await expect(page).toHaveURL(/templates\/new/)
  await expect(body(page)).toHaveValue("")
  await expect(page.getByRole("button", { name: "Unfinished template" })).toHaveCount(0)
})

test("an AI text looked at and left is still there", async ({ page }) => {
  await useSampleApi(page)
  await page.goto(`${T}/new?wabaId=w1`)
  await page.getByRole("button", { name: "Promo offer" }).click({ timeout: 20_000 })
  await page.getByRole("list", { name: "Templates" }).getByRole("link").first().click()
  await expect(body(page)).toHaveCount(0)
  await page.getByRole("button", { name: "Unfinished template" }).click()
  await expect(body(page)).toHaveValue(/off your next purchase/)
})

test("describing new people starts clean, and the last draft stays if the AI can't answer", async ({ page }) => {
  await useSampleApi(page)
  let works = false
  await page.route(/localhost:3000\/ai-segments\/draft/, (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const headers = { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" }
    if (!works) return route.fulfill({ status: 400, headers, json: { message: "Sample refusal" } })
    const rules = { combinator: "and", conditions: [{ type: "tag", operator: "has", value: "vip" }] }
    return route.fulfill({ headers, json: { rules, name: "Sample from AI", notes: [], used: 1, limit: 50 } })
  })
  const name = page.getByLabel("Name", { exact: true })
  const ask = async () => {
    await page.goto("/dashboard/segments")
    await page.getByRole("textbox", { name: "Describe who you want to reach" }).fill("sample regulars", { timeout: 20_000 })
    await page.getByRole("button", { name: "Build this audience with AI" }).click()
  }
  await page.goto("/dashboard/segments/new")
  await name.fill("My own draft", { timeout: 20_000 })

  await ask()
  await expect(page.getByText("Sample refusal").first()).toBeVisible({ timeout: 20_000 })
  await expect(name).toHaveValue("")
  await page.goto("/dashboard/segments/new")
  await expect(name).toHaveValue("My own draft", { timeout: 20_000 })

  works = true
  await ask()
  await expect(name).toHaveValue("Sample from AI", { timeout: 20_000 })
  await page.reload()
  await expect(name).toHaveValue("Sample from AI", { timeout: 20_000 })
})
