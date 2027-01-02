import { expect, test, type Page, type Route } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** Rules, Chatbots, Drip follow-ups and Forms: what is open beside their lists. */

const PHONE = { width: 360, height: 740 }
const LONG = "sample_order_confirmation_with_every_delivery_detail_included"

const answer = (route: Route, json: unknown, status = 200) =>
  route.fulfill({
    status,
    headers: {
      "access-control-allow-origin": route.request().headers()["origin"] ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE",
    },
    json,
  })
const api = (path: RegExp) => (url: URL) => url.port === "3000" && path.test(url.pathname)
const noSideways = async (page: Page) => {
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll("main, main [data-detail-scroll], aside [data-radix-scroll-area-viewport]")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.className),
  )
  expect(wide).toEqual([])
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await useSampleApi(page)
})

test("a rule reads as the chat it makes, and says when it can never run", async ({ page }) => {
  await page.goto("/dashboard/automation/r1")
  const scene = page.getByRole("region", { name: "What it does" })
  await expect(scene).toContainText("hours or open")
  await expect(scene).toContainText("We are open 9 am to 6 pm, Monday to Saturday.")
  await expect(scene).toContainText("asked-hours")
  await expect(page.getByText(/^Never runs/)).toHaveCount(0)
})

test("a switch waits for the server, and a refusal leaves it as it was", async ({ page }) => {
  for (const [path, asked] of [
    ["/dashboard/automation/r1", /rules\/r1$/],
    ["/dashboard/flows/f1", /flows\/f1$/],
    ["/dashboard/drips/d1", /drips\/d1$/],
  ] as const) {
    await page.route(api(asked), (route) =>
      route.request().method() === "PATCH" ? answer(route, { message: "Sample refusal" }, 400) : route.fallback(),
    )
    await page.goto(path)
    const on = page.getByRole("switch", { name: "On" })
    await expect(on).toBeChecked()
    const sent = page.waitForRequest((r) => r.method() === "PATCH" && asked.test(new URL(r.url()).pathname))
    await on.click()
    expect((await sent).postDataJSON().isActive).toBe(false)
    await expect(page.getByText("Sample refusal").first()).toBeVisible()
    await expect(on).toBeChecked()
    await expect(on).toBeEnabled()
  }
})

for (const [path, asked, thing, back] of [
  ["/dashboard/automation/gone", null, "rule", "Back to rules"],
  ["/dashboard/automation/gone/edit", null, "rule", "Back to rules"],
  ["/dashboard/flows/gone", /flows\/gone$/, "chatbot", "Back to chatbots"],
  ["/dashboard/flows/gone/edit", /flows\/gone$/, "chatbot", "Back to chatbots"],
  ["/dashboard/flows/gone/sessions", /flows\/gone/, "chatbot", "Back to the chatbot"],
  ["/dashboard/drips/gone", /drips\/gone/, "series", "Back to follow-ups"],
  ["/dashboard/drips/gone/edit", /drips\/gone/, "series", "Back to follow-ups"],
  ["/dashboard/drips/gone/enrollments", /drips\/gone/, "series", "Back to the follow-up"],
  ["/dashboard/whatsapp-flows/gone", /whatsapp-flows\/gone/, "form", "Back to forms"],
] as const) {
  test(`${path}: a deleted one is said to be gone, with no useless retry`, async ({ page }) => {
    await page.setViewportSize(PHONE)
    if (asked) await page.route(api(asked), (route) => answer(route, { message: "Not found" }, 404))
    await page.goto(path)
    await expect(page.getByText(`This ${thing} isn't here any more.`)).toBeVisible({ timeout: 20_000 })
    await expect(page.locator("main").last().getByRole("button", { name: "Try again" })).toHaveCount(0)
    await expect(page.getByRole("link", { name: back })).toBeVisible()
  })

  if (asked) {
    test(`${path}: a failed read offers a retry that works`, async ({ page }) => {
      let broken = true
      await page.route(api(asked), (route) => (broken ? answer(route, { message: "Sample outage" }, 500) : answer(route, { message: "Not found" }, 404)))
      await page.goto(path)
      const retry = page.locator("main").last().getByRole("button", { name: "Try again" })
      await expect(retry).toBeVisible({ timeout: 20_000 })
      broken = false
      await retry.click()
      await expect(page.getByText(`This ${thing} isn't here any more.`)).toBeVisible({ timeout: 20_000 })
    })
  }
}

// Someone leaves the last page while it is open: the page before it has the rest.
for (const [path, asked, row] of [
  ["/dashboard/flows/f1/sessions", /flows\/f1\/sessions/, (i: number) => ({ id: `s${i}`, contactWaId: `9198${10000000 + i}`, conversationId: null, currentNodeId: "n2", variables: {}, status: "active" })],
  ["/dashboard/drips/d1/enrollments", /drips\/d1\/enrollments/, (i: number) => ({ id: `e${i}`, contactId: "k1", waId: `9198${10000000 + i}`, currentStepIndex: 0, nextStepAt: null, status: "active", sentCount: 0, lastError: null })],
  ["/dashboard/whatsapp-flows/wf1", /whatsapp-flows\/.*responses/, (i: number) => ({ id: `r${i}`, metaFlowId: "m1", contactWaId: `9198${10000000 + i}`, status: "sent", responseJson: null })],
] as const) {
  test(`${path}: a later page that emptied falls back to the one before`, async ({ page }) => {
    let total = 21
    await page.route(api(asked), (route) => {
      const q = new URL(route.request().url()).searchParams
      const [offset, limit] = [Number(q.get("offset") ?? 0), Number(q.get("limit") ?? 20)]
      const at = new Date().toISOString()
      const items = Array.from({ length: total }, (_, i) => ({ ...row(i), createdAt: at, updatedAt: at })).slice(offset, offset + limit)
      return answer(route, { items, total, limit, offset })
    })
    await page.goto(path)
    const next = page.getByRole("button", { name: "Next" })
    await expect(next).toBeEnabled({ timeout: 20_000 })
    total = 20
    await next.click()
    await expect(page.getByText("+919810000019")).toBeVisible()
    await expect(next).toHaveCount(0)
  })
}

test("everyone in a series: why they stopped, and taking someone out asks first", async ({ page }) => {
  await page.goto("/dashboard/drips/d2/enrollments")
  const people = page.getByRole("list", { name: "People in this series" })
  await expect(people.getByRole("listitem").first()).toBeVisible({ timeout: 20_000 })
  await people.getByRole("button", { name: /^Take \+.* out$/ }).first().click()
  const ask = page.getByRole("alertdialog")
  const gone = page.waitForRequest((r) => r.method() !== "GET" && r.method() !== "OPTIONS" && /enrollments/.test(r.url()))
  await ask.getByRole("button", { name: "Take out" }).click()
  await gone
  await expect(page.getByText("Taken out of the series")).toBeVisible()
  const chips = page.getByRole("group", { name: "Which people" })
  await chips.getByRole("button", { name: "More filters" }).click()
  await page.getByRole("menuitemradio", { name: "Stopped early" }).click()
  await chips.getByRole("button", { name: "Clear filter: Stopped early" }).click()
  await expect(chips.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
})

test("the builders take the whole width and give the list back as it was", async ({ page }) => {
  await page.goto("/dashboard/flows")
  const search = page.getByRole("searchbox", { name: "Search chatbots" })
  await search.fill("sample")
  await page.getByRole("list", { name: "Your chatbots" }).getByRole("link").first().click()
  await page.locator("main").last().getByRole("link", { name: "Edit" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Edit chatbot" })).toBeVisible({ timeout: 20_000 })
  await expect(search).toBeHidden()
  await page.getByRole("link", { name: "Back to the chatbot" }).click()
  await expect(search).toHaveValue("sample")
})

test("a ready-made chatbot opens in the builder, for the kind of business picked", async ({ page }) => {
  await page.goto("/dashboard/flows")
  await page.getByRole("combobox", { name: "Your business" }).click({ timeout: 20_000 })
  const kind = page.getByRole("option").nth(3)
  const label = (await kind.textContent())!
  await kind.click()
  await page.reload()
  await expect(page.getByRole("combobox", { name: "Your business" })).toHaveText(label, { timeout: 20_000 })
  await page.getByRole("list", { name: "Ready-made chatbots" }).getByRole("link").first().click()
  await expect(page.getByLabel("Name", { exact: true })).not.toHaveValue("", { timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Create chatbot" })).toBeEnabled()
})

test("a new rule is saved, opened, and its draft goes", async ({ page }) => {
  await page.goto("/dashboard/automation/new")
  await page.getByLabel("Name", { exact: true }).fill("Sample hours")
  await page.getByLabel(/^Keywords/).fill("hours, open")
  const words = page.getByPlaceholder(/Thanks for reaching out/)
  await words.fill("We open at 9.")
  await page.goto("/dashboard/automation")
  await page.getByRole("link", { name: "Unfinished rule" }).click({ timeout: 20_000 })
  await expect(words).toHaveValue("We open at 9.")
  await expect(page.getByLabel(/^Keywords/)).toHaveValue("hours, open")
  await page.route(api(/automation\/rules$/), (route) =>
    route.request().method() === "POST" ? answer(route, { ...route.request().postDataJSON(), id: "r1" }) : route.fallback(),
  )
  const sent = page.waitForRequest((r) => r.method() === "POST" && /automation\/rules$/.test(r.url()))
  await page.getByRole("button", { name: "Create rule" }).click()
  expect((await sent).postDataJSON()).toMatchObject({
    name: "Sample hours",
    trigger: { type: "keyword", keywords: ["hours", "open"] },
    actions: [{ type: "send_text", text: "We open at 9." }],
  })
  await expect(page).toHaveURL(/automation\/r1$/)
  await expect(page.getByRole("link", { name: "Unfinished rule" })).toHaveCount(0)
})

for (const [path, name, shortcut] of [
  ["/dashboard/flows/new", "Name", "Unfinished chatbot"],
  ["/dashboard/drips/new", "Name", "Unfinished follow-up"],
  ["/dashboard/whatsapp-flows/new", "Name", "Unfinished form"],
] as const) {
  test(`${path}: what was typed is still there, until the draft is deleted`, async ({ page }) => {
    await page.goto(path)
    const field = page.getByLabel(name, { exact: true })
    // Opened and left untouched, there is nothing to keep.
    await expect(field).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    await page.goto(path.replace("/new", ""))
    await expect(page.getByRole("searchbox")).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole("link", { name: shortcut })).toHaveCount(0)
    await page.goto(path)
    await field.fill("Sample draft")
    await page.goto(path.replace("/new", ""))
    await page.getByRole("link", { name: shortcut }).click({ timeout: 20_000 })
    await expect(field).toHaveValue("Sample draft")
    await page.getByRole("button", { name: "Delete draft" }).click()
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
    await expect(field).toHaveValue("")
  })
}

for (const path of ["/dashboard/automation/r1/edit", "/dashboard/flows/f1/edit", "/dashboard/drips/d1/edit"]) {
  test(`${path}: only looking leaves no draft`, async ({ page }) => {
    await page.goto(path)
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    await page.waitForTimeout(500)
    await page.reload()
    await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText("You didn't finish this last time.")).toHaveCount(0)
  })
}

test("a step dragged in a chatbot stays where it was put, in the draft too", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto("/dashboard/flows/f1/edit")
  const card = page.locator(".react-flow__node").first()
  await expect(card).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(400)
  const place = () => card.evaluate((el: HTMLElement) => el.style.transform)
  const was = await place()
  const box = (await card.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 45)
  await page.mouse.down()
  await page.mouse.move(box.x + 120, box.y + 145, { steps: 8 })
  await page.mouse.up()
  const moved = await place()
  expect(moved).not.toBe(was)
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.getByText("You didn't finish this last time.")).toBeVisible({ timeout: 20_000 })
  await expect.poll(place).toBe(moved)
})

test("a form's design typed over survives checking with Meta, and waits to be uploaded before publishing", async ({ page }) => {
  await page.goto("/dashboard/whatsapp-flows/wf2")
  const design = page.getByRole("textbox", { name: "Design as Flow JSON" })
  await design.fill('{"version": "7.0", "screens": []}', { timeout: 20_000 })
  await page.getByRole("button", { name: "More for this form" }).click()
  await page.getByRole("menuitem", { name: /Check its status/ }).click()
  await expect(page.getByText(/^Meta says/)).toBeVisible()
  await expect(design).toHaveValue('{"version": "7.0", "screens": []}')
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled()
  await design.fill("{oops")
  await page.getByRole("button", { name: "Upload design" }).click()
  await expect(page.getByText(/^That JSON doesn't parse/)).toBeVisible()
})

test("long names stay inside a phone, open and in the list", async ({ page }) => {
  // Fourteen pages, one after another.
  test.setTimeout(90_000)
  await page.setViewportSize(PHONE)
  await page.addInitScript((long) => {
    const real = window.fetch
    window.fetch = async (input, init) => {
      const res = await real(input, init)
      if (!/\/(drips|flows|whatsapp-flows|automation|whatsapp\/templates)(\/|\?|$)/.test(input instanceof Request ? input.url : String(input)) || !res.ok) return res
      const text = (await res.text())
        .replace(/"(name|templateName|triggerTag|text|label|tag)":"[^"]*"/g, `"$1":"${long}"`)
        .replace(/"triggerKeywords":\[[^\]]+\]/g, `"triggerKeywords":["${long}","${long}"]`)
        .replace(/"keywords":\[[^\]]+\]/g, `"keywords":["${long}"]`)
      return new Response(text, { status: res.status, headers: res.headers })
    }
  }, LONG)
  for (const path of [
    "automation", "automation/r1", "automation/r3", "automation/r1/edit", "flows", "flows/f1", "flows/f1/sessions", "flows/f1/edit",
    "drips", "drips/d1", "drips/d1/enrollments", "drips/d1/edit", "whatsapp-flows", "whatsapp-flows/wf1",
  ]) {
    await page.goto(`/dashboard/${path}`)
    await expect(page.getByText(LONG).or(page.locator(`input[value="${LONG}"]`)).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 })
    await noSideways(page)
  }
})

for (const [path, one] of [
  ["/dashboard/flows/f1/edit", /flows\/f1$/],
  ["/dashboard/drips/d1/edit", /drips\/d1$/],
] as const) {
  test(`${path}: opened from another number it stays on its own, and a cleared description is cleared`, async ({ page }) => {
    let own: Record<string, unknown> = {}
    await page.route(api(one), async (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      return Object.keys(own).length ? answer(route, own) : route.fallback()
    })
    const first = page.waitForResponse((r) => one.test(new URL(r.url()).pathname) && r.request().method() === "GET")
    await page.goto(path)
    own = { ...(await (await first).json()), phoneNumberId: "p2", wabaId: "w2", description: "Sample words" }
    const templates = page.waitForRequest((r) => /whatsapp\/templates/.test(r.url()) && r.url().includes("w2"), { timeout: 20_000 }).catch(() => null)
    await page.reload()
    const about = page.getByLabel("Description (optional)")
    await expect(about).toHaveValue("Sample words", { timeout: 20_000 })
    if (path.includes("drips")) expect(await templates).not.toBeNull()
    await about.fill("")
    const sent = page.waitForRequest((r) => r.method() === "PATCH" && one.test(new URL(r.url()).pathname))
    await page.getByRole("button", { name: "Save changes" }).click()
    expect((await sent).postDataJSON()).toMatchObject({ phoneNumberId: "p2", description: "" })
  })
}

for (const [path, more, asked, gone] of [
  ["/dashboard/flows/f1", "More for this chatbot", /flows\/f1$/, "This chatbot isn't here any more."],
  ["/dashboard/drips/d1", "More for this follow-up", /drips\/d1$/, "This series isn't here any more."],
  ["/dashboard/whatsapp-flows/wf2", "More for this form", /whatsapp-flows\/wf2$/, "This form isn't here any more."],
  ["/dashboard/segments/sg1", "More for this segment", /segments\/sg1$/, "Segment not found."],
  ["/dashboard/contacts/k1", "More for this customer", /contacts\/k1$/, /doesn't exist/],
] as const) {
  test(`${path}: going back to it after deleting it says it is gone`, async ({ page }) => {
    let deleted = false
    await page.route(api(asked), (route) => {
      if (route.request().method() === "DELETE") deleted = true
      return deleted && route.request().method() === "GET" ? answer(route, { message: "Not found" }, 404) : route.fallback()
    })
    await page.goto(path)
    await page.getByRole("button", { name: more }).click({ timeout: 20_000 })
    await page.getByRole("menuitem", { name: "Delete" }).click()
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
    await expect(page).toHaveURL(new RegExp(`${path.split("/").slice(0, 3).join("/")}$`))
    await page.goBack()
    await expect(page.getByText(gone)).toBeVisible({ timeout: 15_000 })
  })
}

test("a refusal that isn't about the address doesn't call a form gone", async ({ page }) => {
  await page.route(api(/whatsapp-flows\/wf1$/), (route) => answer(route, { message: "Account is not linked to Facebook" }, 400))
  await page.goto("/dashboard/whatsapp-flows/wf1")
  await expect(page.getByText(/Couldn't load this form/)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("isn't here any more")).toHaveCount(0)
})

test("editing a rule starts from how it is now, not from the list read earlier", async ({ page }) => {
  await page.goto("/dashboard/automation/r1")
  await expect(page.getByRole("heading", { level: 1, name: "Sample opening hours" })).toBeVisible({ timeout: 20_000 })
  const now = await page.evaluate(() => fetch("http://localhost:3000/automation/rules?accountId=a1", { credentials: "include" }).then((r) => r.json()))
  now[0].name = "Sample renamed elsewhere"
  await page.route(api(/automation\/rules$/), (route) => answer(route, now))
  await page.getByRole("link", { name: "Edit" }).first().click()
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Sample renamed elsewhere")
})

test("a live form offers no delete, which Meta refuses", async ({ page }) => {
  await page.goto("/dashboard/whatsapp-flows/wf1")
  await page.getByRole("button", { name: "More for this form" }).click({ timeout: 20_000 })
  await expect(page.getByRole("menuitem", { name: /Check its status/ })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0)
})

test("a form's design typed and left is still there, until undone or uploaded", async ({ page }) => {
  await page.goto("/dashboard/whatsapp-flows/wf2")
  const design = page.getByRole("textbox", { name: "Design as Flow JSON" })
  await design.fill('{"version": "7.0", "screens": []}', { timeout: 20_000 })
  await page.getByRole("link", { name: "Sample visit form" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Sample visit form" })).toBeVisible()
  await expect(page.getByText(/^Design not uploaded/)).toBeVisible()
  await page.getByRole("link", { name: "Sample feedback" }).click()
  await expect(design).toHaveValue('{"version": "7.0", "screens": []}')
  await page.getByRole("button", { name: "Undo my change" }).click()
  await expect(design).toHaveValue("")
  await expect(page.getByText(/^Design not uploaded/)).toHaveCount(0)

  await design.fill('{"version": "7.0", "screens": []}')
  await page.route(api(/whatsapp-flows\/wf2\/.+/), async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback()
    return answer(route, { id: "wf2", accountId: "a1", wabaId: "w1", metaFlowId: "mf2", name: "Sample feedback", categories: ["SURVEY"], status: "DRAFT", definition: { version: "7.0", screens: [] }, createdAt: new Date().toISOString() })
  })
  await page.getByRole("button", { name: "Upload design" }).click()
  await expect(page.getByText("Design uploaded")).toBeVisible()
  await expect(page.getByRole("button", { name: "Undo my change" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeEnabled()
  await expect(page.getByText(/^Design not uploaded/)).toHaveCount(0)
})

test("a chatbot with a way back to its menu can be opened and edited", async ({ page }) => {
  const at = new Date().toISOString()
  const nodes = [
    { id: "a", type: "buttons", text: "What do you need?", buttons: [{ title: "Prices", next: "b" }, { title: "Again", next: "a" }] },
    { id: "b", type: "question", text: "Which one?", variable: "item", next: "a" },
  ]
  const flow = { id: "f1", name: "Sample round trip", description: null, phoneNumberId: "p1", triggerMatchType: "contains", triggerKeywords: ["menu"], isActive: true, priority: 0, createdAt: at, updatedAt: at, definition: { entryNodeId: "a", nodes } }
  await page.route(api(/^\/flows\/f1$/), (route) => (route.request().method() === "GET" ? answer(route, flow) : route.fallback()))
  await page.goto("/dashboard/flows/f1")
  await page.getByRole("link", { name: "Edit" }).first().click({ timeout: 20_000 })
  await expect(page.locator(".react-flow__node")).toHaveCount(2, { timeout: 20_000 })
  await expect(page.getByText("Nothing is missing.")).toBeVisible()
})

test("while a rule is being edited, its row leaves the switch to the form", async ({ page }) => {
  await page.goto("/dashboard/automation/r1/edit")
  await page.getByRole("button", { name: "Actions for Sample opening hours" }).click({ timeout: 20_000 })
  await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible()
  await expect(page.getByRole("menuitem", { name: /^Turn/ })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Actions for Sample welcome" }).click()
  await expect(page.getByRole("menuitem", { name: "Turn off" })).toBeVisible()
})

test("a segment's cleared description is cleared", async ({ page }) => {
  await page.goto("/dashboard/segments/sg1/edit")
  const about = page.getByLabel(/Description/)
  await about.fill("Sample words", { timeout: 20_000 })
  await about.fill("")
  const sent = page.waitForRequest((r) => r.method() === "PATCH" && /segments\/sg1$/.test(new URL(r.url()).pathname))
  await page.getByRole("button", { name: /^Save/ }).click()
  expect((await sent).postDataJSON().description).toBe("")
})

test("a very long list of follow-ups doesn't use up the request limit", async ({ page }) => {
  let counted = 0
  await page.route(
    (url) => url.port === "3000" && /^\/drips(\/x\d+)?$/.test(url.pathname),
    (route) => {
      const one = new URL(route.request().url()).pathname !== "/drips"
      if (one) counted++
      const drip = (i: number) => ({
        id: `x${i}`, accountId: "a1", wabaId: "w1", phoneNumberId: "p1", name: `Sample ${i}`, description: null, triggerType: "manual", triggerTag: null,
        isActive: i === 149, steps: [{ delayHours: 0, templateName: "sample_offer", templateLanguage: "en" }], exitConditions: [],
        createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
      })
      return route.fulfill({
        headers: { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" },
        json: one ? { ...drip(149), enrollments: { active: 7, completed: 0 } } : Array.from({ length: 150 }, (_, i) => drip(i)),
      })
    },
  )
  await page.goto("/dashboard/drips")
  // The one that is on is counted, though it is last.
  await expect(page.getByRole("listitem").filter({ hasText: /Sample 149/ })).toContainText("7 in it", { timeout: 20_000 })
  await page.waitForLoadState("networkidle")
  expect(counted).toBeLessThanOrEqual(40)
})

test("every dropdown in a rule says what it is", async ({ page }) => {
  for (const id of ["r1", "r2", "r3", "r4"]) {
    await page.goto(`/dashboard/automation/${id}/edit`)
    await expect(page.getByRole("combobox", { name: "When this happens" })).toBeVisible({ timeout: 20_000 })
    const nameless = await page.locator("main button[role=combobox]").evaluateAll((all) =>
      all.filter((b) => !b.getAttribute("aria-label") && !(b as HTMLButtonElement).labels?.length).map((b) => b.textContent),
    )
    expect(nameless, id).toEqual([])
  }
})

test("closing a question gives the keyboard back to where it was", async ({ page }) => {
  await page.goto("/dashboard/automation")
  const menu = page.getByRole("button", { name: "Actions for Sample opening hours" })
  await expect(menu).toBeVisible({ timeout: 20_000 })
  await menu.focus()
  await page.keyboard.press("Enter")
  await page.getByRole("menuitem", { name: "Delete" }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(menu).toBeFocused()
})

const twoLanguages = async (page: Page, wait = 0) =>
  page.route(
    (url) => url.port === "3000" && /^\/whatsapp\/templates/.test(url.pathname),
    async (route) => {
      if (wait) await new Promise((done) => setTimeout(done, wait))
      const one = (id: string, language: string, text: string) => ({ id, name: "sample_offer", language, category: "MARKETING", status: "APPROVED", components: [{ type: "BODY", text }] })
      await route.fulfill({
        headers: { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" },
        json: [one("a", "en", "Hello {{1}}"), one("b", "hi", "Namaste {{1}}"), { ...one("c", "en", "Come back"), name: "sample_reminder" }],
      })
    },
  )
const savedDrip = (page: Page) => page.waitForRequest((r) => r.method() === "PATCH" && /\/drips\/d1$/.test(new URL(r.url()).pathname))

test("a follow-up saved before its templates are read keeps what was filled in", async ({ page }) => {
  await twoLanguages(page, 15_000)
  await page.goto("/dashboard/drips/d1/edit")
  const sent = savedDrip(page)
  await page.getByRole("button", { name: "Save changes" }).click({ timeout: 12_000 })
  expect((await sent).postDataJSON().steps[0].templateParameters).toEqual(["{{name}}"])
})

test("a template in two languages can be picked in either", async ({ page }) => {
  await twoLanguages(page)
  await page.goto("/dashboard/drips/d1/edit")
  const picker = page.getByRole("combobox", { name: "Template for message 1" })
  await expect(picker).toHaveText("sample_offer (en)", { timeout: 20_000 })
  await picker.click()
  await page.getByRole("option", { name: "sample_offer (hi)" }).click()
  await expect(picker).toHaveText("sample_offer (hi)")
  await expect(page.getByText("Namaste {{1}}")).toBeVisible()
})

test("a dialog gives the keyboard back to the button that opened it", async ({ page }) => {
  await page.goto("/dashboard/drips/d1/enrollments")
  const add = page.getByRole("button", { name: "Add people" }).first()
  await add.click({ timeout: 20_000 })
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(add).toBeFocused()
})

test("a new chatbot doesn't take over where the last one's steps were", async ({ page }) => {
  await page.goto("/dashboard/flows/new?starter=welcome-menu")
  await expect(page.getByRole("button", { name: "Create chatbot" })).toBeEnabled({ timeout: 20_000 })
  await page.evaluate(() => localStorage.setItem("flow-canvas-layout:new", JSON.stringify({ welcome: { x: 9, y: 9 } })))
  await page.getByRole("button", { name: "Create chatbot" }).click()
  await expect(page).not.toHaveURL(/new/)
  expect(await page.evaluate(() => localStorage.getItem("flow-canvas-layout:new"))).toBeNull()
})

test("a duplicated campaign keeps its template's language", async ({ page }) => {
  await twoLanguages(page)
  await page.route(
    (url) => url.port === "3000" && url.pathname === "/campaigns/g2",
    async (route) => {
      await answer(route, {
        id: "g2", accountId: "a1", wabaId: "w1", phoneNumberId: "p1", name: "Sample offer", templateName: "sample_offer", templateLanguage: "hi",
        templateParameters: ["{{name}}"], status: "completed", totalRecipients: 1, sentCount: 1, deliveredCount: 1, readCount: 0, failedCount: 0,
        createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
      })
    },
  )
  await page.goto("/dashboard/campaigns/g2")
  await page.getByRole("button", { name: "More for this campaign" }).click({ timeout: 20_000 })
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await expect(page.getByRole("dialog").getByRole("combobox").first()).toHaveText("sample_offer (hi)")
  await expect(page.getByRole("dialog").getByText(/Namaste/).first()).toBeVisible()
})

const withHeaders = (page: Page) =>
  page.route(api(/^\/whatsapp\/templates/), (route) => {
    const one = (name: string, format: string) => ({
      id: name, name, language: "en", category: "MARKETING", status: "APPROVED", components: [{ type: "HEADER", format }, { type: "BODY", text: "Hello" }],
    })
    return answer(route, [one("sample_photo", "IMAGE"), one("sample_film", "VIDEO")])
  })
const PHOTO = { name: "sample.png", mimeType: "image/png", buffer: Buffer.from("sample") }

test("a campaign doesn't send an earlier template's photo where a video belongs", async ({ page }) => {
  await withHeaders(page)
  await page.route(api(/^\/whatsapp\/media$/), (route) => answer(route, { id: "up1" }))
  await page.goto("/dashboard/campaigns")
  await page.getByRole("button", { name: "New campaign" }).first().click({ timeout: 20_000 })
  const dialog = page.getByRole("dialog")
  const pick = async (name: string) => {
    await dialog.getByRole("combobox").first().click()
    await page.getByRole("option", { name }).click()
  }
  await pick("sample_photo (en)")
  await dialog.locator("input[type=file]").setInputFiles(PHOTO)
  await expect(dialog.getByText("sample.png")).toBeVisible()
  await pick("sample_film (en)")
  await expect(dialog.getByRole("button", { name: "Choose a video" })).toBeVisible()
  await dialog.getByRole("button", { name: /^(Next|Continue)/ }).click()
  await expect(page.getByText("The template's header is a video; add one.").first()).toBeVisible()
})

test("what is typed in a rule while a photo uploads stays, and a failed photo can be picked again", async ({ page }) => {
  await withHeaders(page)
  let tries = 0
  await page.route(api(/^\/whatsapp\/media$/), async (route) => {
    if (tries++ === 0) return answer(route, { message: "Sample failure" }, 400)
    await new Promise((done) => setTimeout(done, 1500))
    await answer(route, { id: "up1" })
  })
  await page.goto("/dashboard/automation/new")
  await page.getByRole("combobox", { name: "Action 1" }).click({ timeout: 20_000 })
  await page.getByRole("option", { name: "Send a template" }).click()
  await page.getByRole("combobox", { name: "Template" }).click()
  await page.getByRole("option", { name: "sample_photo (en)" }).click()
  await page.getByRole("button", { name: "Add action" }).click()
  const file = page.locator("main input[type=file]")
  await file.setInputFiles(PHOTO)
  await expect(page.getByText("Sample failure")).toBeVisible()
  expect(await file.inputValue()).toBe("")
  await file.setInputFiles(PHOTO)
  await page.getByPlaceholder(/Thanks for reaching out/).fill("Typed meanwhile")
  await expect(page.getByText("sample.png")).toBeVisible()
  await expect(page.getByPlaceholder(/Thanks for reaching out/)).toHaveValue("Typed meanwhile")
})

test("a stop condition is saved as labels are kept, and a button's name may have a space", async ({ page }) => {
  await page.goto("/dashboard/drips/d1/edit")
  const add = page.getByRole("button", { name: "Add a stop condition" })
  await add.click({ timeout: 20_000 })
  const last = page.getByRole("combobox", { name: /^Stop condition/ }).last()
  await last.click()
  await page.getByRole("option", { name: "A label is added" }).click()
  await expect(page.getByText("Pick the label that stops it")).toBeVisible()
  await page.getByRole("combobox", { name: "Label", exact: true }).last().fill("Hot Lead ")
  await add.click()
  await last.click()
  await page.getByRole("option", { name: "They tap a button" }).click()
  await page.getByRole("textbox", { name: "Button id" }).last().pressSequentially("Not now")
  const sent = savedDrip(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  expect((await sent).postDataJSON().exitConditions.slice(-2)).toEqual([
    { type: "tag_added", tag: "hot lead" },
    { type: "button_click", buttonId: "Not now" },
  ])
})

test("a chatbot step can't take another step's name", async ({ page }) => {
  await page.goto("/dashboard/flows/new?starter=welcome-menu")
  await expect(page.getByRole("button", { name: "Create chatbot" })).toBeEnabled({ timeout: 20_000 })
  const cards = page.locator("main .react-flow__node")
  const [first, second] = await cards.evaluateAll((all) => all.slice(0, 2).map((c) => c.getAttribute("data-id")))
  await cards.first().click()
  const name = page.getByRole("textbox", { name: "Step name" })
  await expect(name).toHaveValue(first!)
  await name.fill(second!)
  await name.press("Tab")
  await expect(page.getByText(`Another step is called "${second}"`)).toBeVisible()
  await expect(name).toHaveValue(first!)
  await expect(page.getByText(/Duplicate node id/)).toHaveCount(0)
})

test("the chatbot tester asks again after words that fit no button, as the real one does", async ({ page }) => {
  await page.route(api(/^\/flows\/f1$/), (route) =>
    answer(route, {
      id: "f1", accountId: "a1", wabaId: "w1", phoneNumberId: "p1", name: "Sample menu", description: null, triggerMatchType: "any", triggerKeywords: [],
      isActive: true, priority: 0, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
      definition: {
        entryNodeId: "menu",
        nodes: [
          { id: "menu", type: "buttons", text: "Hello {{name}} {{Size}}", buttons: [{ id: "menu-0", title: "Hours", next: "hours" }] },
          { id: "hours", type: "end", text: "Nine to five" },
        ],
      },
    }),
  )
  await page.goto("/dashboard/flows/f1/edit")
  await page.getByRole("button", { name: "Start test" }).click({ timeout: 20_000 })
  const asked = page.getByText("Hello Test Contact", { exact: false })
  await expect(asked).toHaveCount(1)
  const reply = page.getByPlaceholder(/non-button reply/)
  await reply.fill("What?")
  await reply.press("Enter")
  await expect(asked).toHaveCount(2)
  await reply.fill("hours")
  await reply.press("Enter")
  await expect(page.locator(".chat-bubble", { hasText: "Nine to five" })).toBeVisible()

  await page.locator("main .react-flow__node").first().click()
  await expect(page.getByText(/Nothing fills in {{Size}}/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Save changes" })).toBeEnabled()
  await page.getByRole("button", { name: "Add button" }).click()
  await page.getByRole("textbox", { name: "Button 2" }).fill("Later")
  await expect(page.getByText(/Every button needs a step/).first()).toBeVisible()
  await expect(page.getByRole("button", { name: "Save changes" })).toBeDisabled()
})

test("a cleared file name is left out, and adding people to a series that is off warns", async ({ page }) => {
  const drip = {
    id: "d1", accountId: "a1", wabaId: "w1", phoneNumberId: "p1", name: "Sample bill", description: null, triggerType: "manual", triggerTag: null, isActive: false,
    steps: [{ delayHours: 0, templateName: "sample_bill", templateLanguage: "en", templateParameters: [], headerMedia: { type: "document", link: "https://files.example.com/a.pdf", filename: "bill.pdf" } }],
    exitConditions: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", enrollments: { active: 0, completed: 0 },
  }
  await page.route(api(/^\/drips\/d1$/), (route) => answer(route, drip))
  await page.route(api(/^\/whatsapp\/templates/), (route) =>
    answer(route, [{ id: "b", name: "sample_bill", language: "en", category: "UTILITY", status: "APPROVED", components: [{ type: "HEADER", format: "DOCUMENT" }, { type: "BODY", text: "Your bill" }] }]),
  )
  await page.goto("/dashboard/drips/d1")
  await page.getByRole("button", { name: "Add people" }).first().click({ timeout: 20_000 })
  await expect(page.getByRole("dialog").getByText(/This series is off/)).toBeVisible()
  await page.goto("/dashboard/drips/d1/edit")
  const name = page.getByLabel("Filename shown to the recipient")
  await expect(name).toHaveValue("bill.pdf", { timeout: 20_000 })
  await name.fill("")
  const sent = savedDrip(page)
  await page.getByRole("button", { name: "Save changes" }).click()
  expect((await sent).postDataJSON().steps[0].headerMedia).toEqual({ type: "document", link: "https://files.example.com/a.pdf" })
})
