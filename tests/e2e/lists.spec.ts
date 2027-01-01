import { expect, test, type Page, type Route } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** Every section made of a list like the inbox's, with what is open beside it. */

const PHONE = { width: 390, height: 844 }
const T = "/dashboard/whatsapp/a1/templates"

const reply = (route: Route, json: unknown) =>
  route.fulfill({
    headers: {
      "access-control-allow-origin": route.request().headers()["origin"] ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE",
    },
    json,
  })
const list = (page: Page, name: string) => page.getByRole("list", { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await useSampleApi(page)
})

const sections: [path: string, list: string, row: string | RegExp, heading: string | RegExp][] = [
  ["/dashboard/contacts", "Customers", "Sample Meera", "Sample Meera"],
  ["/dashboard/segments", "Your segments", "Sample regulars", "Sample regulars"],
  [`${T}?wabaId=w1`, "Templates", "sample_offer", "sample_offer"],
  ["/dashboard/links", "Your links", "Opt-in link, START", "Opt-in link, START"],
  ["/dashboard/calls", "Calls", "Sample Kabir", "Sample Kabir"],
  ["/dashboard/automation", "Your rules, in the order they are tried", "Sample opening hours", "Sample opening hours"],
  ["/dashboard/flows", "Your chatbots", "Sample visit booking", "Sample visit booking"],
  ["/dashboard/drips", "Your follow-ups", "Sample come back offer", "Sample come back offer"],
  ["/dashboard/whatsapp-flows", "Your forms", "Sample feedback", "Sample feedback"],
]
for (const [path, name, row, heading] of sections) {
  test(`${name}: a row opens beside the list`, async ({ page }) => {
    await page.goto(path)
    await list(page, name).getByRole("link", { name: row }).first().click()
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
    await expect(list(page, name)).toBeVisible()
    await expect(list(page, name).locator("[aria-current=page]")).toHaveCount(1)
  })

  test(`${name}: on a phone a row fills the screen, and back returns to the list`, async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto(path)
    await list(page, name).getByRole("link", { name: row }).first().click()
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible()
    await expect(list(page, name)).toBeHidden()
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden()
    await page.getByRole("link", { name: /^Back to/ }).click()
    await expect(list(page, name)).toBeVisible()
  })
}

// The dialog closes as the page under it goes: a page left ignoring taps looks the same.
for (const [path, more, rest, asked] of [
  ["/dashboard/contacts/k1", "More for this customer", /contacts$/, /contacts\/k1/],
  ["/dashboard/segments/sg1", "More for this segment", /segments$/, /segments\/sg1/],
  [`${T}/t1?wabaId=w1`, "More for this template", /templates\?wabaId=w1$/, /whatsapp\/templates/],
  ["/dashboard/automation/r1", "More for this rule", /automation$/, /rules\/r1/],
  ["/dashboard/flows/f1", "More for this chatbot", /flows$/, /flows\/f1/],
  ["/dashboard/drips/d1", "More for this follow-up", /drips$/, /drips\/d1/],
  ["/dashboard/whatsapp-flows/wf2", "More for this form", /whatsapp-flows$/, /whatsapp-flows\/wf2/],
] as const) {
  test(`deleting what is open at ${path} returns to a working list`, async ({ page }) => {
    await page.goto(path)
    await page.getByRole("button", { name: more }).click()
    await page.getByRole("menuitem", { name: "Delete" }).click()
    const gone = page.waitForRequest((r) => r.method() === "DELETE" && asked.test(r.url()))
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
    await gone
    await expect(page).toHaveURL(rest)
    await expect(page.getByRole("alertdialog")).toHaveCount(0)
    await page.getByRole("searchbox").fill("sample")
    await expect.poll(() => page.evaluate(() => document.body.style.pointerEvents)).not.toBe("none")
  })
}

// The delete ends after another one was opened: it must not send anyone back to the list.
for (const [path, more, name, other, asked] of [
  ["/dashboard/contacts/k1", "More for this customer", "Customers", "Sample Zoya", /contacts\/k1/],
  ["/dashboard/segments/sg1", "More for this segment", "Your segments", null, /segments\/sg1/],
  [`${T}/t1?wabaId=w1`, "More for this template", "Templates", "sample_reminder", /whatsapp\/templates/],
  ["/dashboard/automation/r1", "More for this rule", "Your rules, in the order they are tried", "Sample welcome", /rules\/r1/],
  ["/dashboard/flows/f1", "More for this chatbot", "Your chatbots", "Sample visit booking", /flows\/f1/],
  ["/dashboard/drips/d1", "More for this follow-up", "Your follow-ups", "Sample come back offer", /drips\/d1/],
  ["/dashboard/whatsapp-flows/wf2", "More for this form", "Your forms", "Sample visit form", /whatsapp-flows\/wf2/],
] as const) {
  test(`a slow delete at ${path} leaves alone someone who moved on`, async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route(
      (url) => url.port === "3000" && asked.test(url.pathname),
      async (route) => {
        if (route.request().method() !== "DELETE") return route.fallback()
        await held
        return reply(route, {})
      },
    )
    await page.goto(path)
    await page.getByRole("button", { name: more }).click()
    await page.getByRole("menuitem", { name: "Delete" }).click()
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
    const links = list(page, name).getByRole("link")
    const next = other ? links.filter({ hasText: other }) : links.nth(1)
    const title = (await next.textContent()) ?? ""
    await next.click()
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible()
    const there = page.url()
    release()
    await expect(page.getByText(/deleted$/)).toBeVisible()
    await page.waitForTimeout(500)
    expect(page.url()).toBe(there)
  })
}

test("on a phone the list is where it was left after looking at a customer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 })
  await page.goto("/dashboard/contacts")
  const view = page.locator("aside [data-radix-scroll-area-viewport]").first()
  await expect(list(page, "Customers")).toBeVisible()
  await view.evaluate((el) => (el.scrollTop = 250))
  await list(page, "Customers").getByRole("link", { name: "Sample Zoya" }).click()
  await page.getByRole("link", { name: "Back to customers" }).click()
  await expect(list(page, "Customers")).toBeVisible()
  expect(await view.evaluate((el) => el.scrollTop)).toBeGreaterThan(200)
})

test("a customer whose own attribute is called Added, with no labels at all", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  const odd = { id: "k1", waId: "919800000001", name: null, tags: null, attributes: { Added: "by hand" }, optedIn: true, optedInAt: null, optedOutAt: null, optInSource: null, createdAt: new Date().toISOString() }
  await page.route(/localhost:3000\/contacts(\/k1)?\?/, (route) => reply(route, /k1/.test(route.request().url()) ? odd : { items: [odd], total: 1, limit: 40, offset: 0 }))
  await page.goto("/dashboard/contacts/k1")
  await expect(page.getByText("by hand")).toBeVisible()
  await expect(list(page, "Customers").getByText("No name yet")).toBeVisible()
  expect(errors).toEqual([])
})

test("a very long label stays inside a small screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`/dashboard/contacts?tag=${"sample-very-long-label-".repeat(4)}&opted=in`)
  const chip = page.getByRole("button", { name: /^Clear filter: sample/ })
  await expect(chip).toBeVisible()
  const box = (await chip.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(320)
})

test.describe("Customers", () => {
  const many = Array.from({ length: 300 }, (_, i) => ({
    id: `k${i}`, waId: `9198${10000000 + i}`, name: `Sample Person ${i}`, tags: [], attributes: {}, optedIn: true, optedInAt: null, optedOutAt: null, optInSource: null, createdAt: new Date().toISOString(),
  }))
  const serveMany = (page: Page, failFrom = Infinity) =>
    page.route(/localhost:3000\/contacts\?/, (route) => {
      const q = new URL(route.request().url()).searchParams
      const [offset, limit] = [Number(q.get("offset") ?? 0), Number(q.get("limit") ?? 50)]
      if (offset >= failFrom) return route.fulfill({ status: 500, headers: { "access-control-allow-origin": "http://localhost:3001", "access-control-allow-credentials": "true" }, json: {} })
      return reply(route, { items: many.slice(offset, offset + limit), total: many.length, limit, offset })
    })

  test("more come as the list is scrolled, and stay while one is open", async ({ page }) => {
    await serveMany(page)
    await page.goto("/dashboard/contacts")
    const rows = list(page, "Customers").getByRole("listitem")
    await expect(rows).toHaveCount(40)
    const view = page.locator("aside [data-radix-scroll-area-viewport]").first()
    for (const n of [240, 300]) {
      await view.evaluate((el) => (el.scrollTop = el.scrollHeight))
      await expect(rows).toHaveCount(n)
    }
    await view.evaluate((el) => (el.scrollTop = 3000))
    await page.getByRole("link", { name: "Sample Person 45", exact: true }).click()
    await expect(page).toHaveURL(/contacts\/k45$/)
    expect(await view.evaluate((el) => el.scrollTop)).toBeGreaterThan(2000)
  })

  test("several are picked and labelled together", async ({ page }) => {
    let sent: unknown
    await page.route(/localhost:3000\/contacts\/tags\/bulk/, (route) => {
      if (route.request().method() !== "POST") return reply(route, {})
      sent = route.request().postDataJSON()
      return reply(route, { matched: 2, updated: 2 })
    })
    await page.goto("/dashboard/contacts")
    await page.getByRole("button", { name: "More for customers" }).click()
    await page.getByRole("menuitem", { name: "Select customers" }).click()
    await page.getByRole("checkbox", { name: "Sample Meera" }).click()
    await page.getByRole("checkbox", { name: "Sample Arjun" }).press("Space")
    await expect(page.getByText("2 selected")).toBeVisible()
    await expect(page).toHaveURL(/contacts$/)
    await page.getByRole("button", { name: "Label", exact: true }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("textbox").first().fill("sample-group")
    await dialog.getByRole("button", { name: "Add to 2 contacts" }).click()
    await expect.poll(() => JSON.stringify(sent)).toContain('"contactIds":["k1","k2"]')
    await expect(page.getByText("2 selected")).toHaveCount(0)
  })

  test("a link to a label shows only its people, and one tap shows everyone again", async ({ page }) => {
    await page.goto("/dashboard/contacts?tag=vip")
    await expect(list(page, "Customers").getByRole("listitem")).toHaveCount(1)
    await expect(page).toHaveURL(/contacts$/)
    await page.getByRole("button", { name: "Clear filter: vip" }).click()
    await expect(list(page, "Customers").getByRole("link", { name: "Sample Arjun" })).toBeVisible()
  })

  test("links that open a form open it, again and again", async ({ page }) => {
    await page.goto("/dashboard/contacts")
    for (const [link, title] of [["Add customer", /contact|customer/i], ["Import from CSV", "Upload contacts"], ["Import from CSV", "Upload contacts"]] as const) {
      await page.getByRole("link", { name: link }).click()
      await expect(page.getByRole("dialog", { name: title })).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)
    }
  })

  test("people already listed stay when the next ones fail", async ({ page }) => {
    await serveMany(page, 40)
    await page.goto("/dashboard/contacts")
    const rows = list(page, "Customers").getByRole("listitem")
    await expect(rows).toHaveCount(40)
    await page.locator("aside [data-radix-scroll-area-viewport]").first().evaluate((el) => (el.scrollTop = el.scrollHeight))
    await expect(page.getByRole("button", { name: /Couldn.t load more/ })).toBeVisible({ timeout: 20_000 })
    await expect(rows).toHaveCount(40)
  })
})

test.describe("Templates", () => {
  test("one the AI wrote opens in the editor, and the page still takes clicks", async ({ page }) => {
    await page.route(/localhost:3000\/whatsapp\/templates\/generate/, (route) =>
      reply(route, { templates: [{ name: "sample_ai", category: "MARKETING", language: "en", tone: "professional", body: "Hi {{1}}, sample news.", variables: [{ position: 1, name: "name", example: "Meera" }], compliance: { riskLevel: "low", notes: [] }, components: [{ type: "BODY", text: "Hi {{1}}, sample news.", example: { body_text: [["Meera"]] } }] }] }),
    )
    await page.goto(`${T}?wabaId=w1`)
    await page.getByRole("button", { name: "Generate with AI" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("textbox").first().fill("sample news")
    await dialog.getByRole("button", { name: /^Generate/ }).click()
    await dialog.getByRole("button", { name: /^Use/ }).first().click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect(page.getByRole("region", { name: "Preview" })).toContainText("sample news")
    await page.getByLabel("Name", { exact: true }).click()
    await expect(page.getByLabel("Name", { exact: true })).toBeFocused()
  })

  test("leaving while it is being submitted doesn't pull you back", async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route(/localhost:3000\/whatsapp\/templates$/, async (route) => {
      if (route.request().method() === "POST") await held
      return reply(route, { id: "new1" })
    })
    await page.goto(`${T}?wabaId=w1`)
    await page.getByRole("button", { name: "Promo offer" }).click()
    await page.getByLabel("Name", { exact: true }).fill("sample_promo")
    await page.getByRole("button", { name: "Submit", exact: true }).click()
    await list(page, "Templates").getByRole("link", { name: "sample_reminder" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "sample_reminder" })).toBeVisible()
    release()
    await expect(page.getByText("Template submitted for review")).toBeVisible()
    await page.waitForTimeout(500)
    await expect(page.getByRole("heading", { level: 1, name: "sample_reminder" })).toBeVisible()
  })

  test("a common one fills the editor, and another replaces it", async ({ page }) => {
    await page.goto(`${T}?wabaId=w1`)
    await page.getByRole("button", { name: "Promo offer" }).click()
    await expect(page).toHaveURL(/templates\/new\?wabaId=w1/)
    const preview = page.getByRole("region", { name: "Preview" })
    await expect(preview).toContainText("Hi Alex, enjoy 20% off your next purchase! Use code SAVE20 at checkout.")
    await page.getByRole("button", { name: "Appointment reminder" }).click()
    await expect(preview).toContainText("reminder for your appointment on Monday at 3 PM")
  })

  test("pressing New while writing keeps what is typed", async ({ page }) => {
    await page.goto(`${T}/new?wabaId=w1`)
    await page.getByLabel("Name", { exact: true }).fill("sample note")
    await page.getByRole("button", { name: "New template" }).click()
    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("sample_note")
  })

  test("sent here from another screen, it goes back there once submitted", async ({ page }) => {
    let sent: { template?: { name?: string; components?: unknown[] } } = {}
    await page.route(/localhost:3000\/whatsapp\/templates$/, (route) => {
      if (route.request().method() === "POST") sent = route.request().postDataJSON()
      return reply(route, { id: "new1" })
    })
    await page.goto("/dashboard/templates?new=1&returnTo=%2Fdashboard%2Fsegments")
    await expect(page).toHaveURL(/templates\/new\?wabaId=w1&returnTo/)
    await page.getByRole("button", { name: "Order confirmation" }).click()
    await page.getByLabel("Name", { exact: true }).fill("sample_order")
    await page.getByRole("button", { name: "Submit", exact: true }).click()
    await expect(page).toHaveURL(/dashboard\/segments$/)
    expect(sent.template).toMatchObject({ name: "sample_order", category: "UTILITY", language: "en_US" })
    expect(sent.template?.components).toEqual([
      { type: "BODY", text: "Hi {{1}}, your order #{{2}} is confirmed and will arrive by {{3}}.", example: { body_text: [["Alex", "1234", "Friday"]] } },
    ])
  })

  test("an address without an account says so", async ({ page }) => {
    await page.goto(T)
    await expect(page.getByRole("link", { name: "Open your templates" })).toBeVisible()
  })
})

test("Links: a new link opens as soon as it is made", async ({ page }) => {
  const made = { id: "z1", url: "https://sample.test/z1", destination: "https://example.com/new", campaignId: null, contactWaId: null, clickCount: 0, firstClickedAt: null, lastClickedAt: null, expiresAt: null, createdAt: new Date().toISOString() }
  let exists = false
  await page.route(/localhost:3000\/links/, (route) => {
    if (route.request().method() === "POST") {
      exists = true
      return reply(route, made)
    }
    return reply(route, { links: exists ? [made] : [], total: exists ? 1 : 0 })
  })
  await page.goto("/dashboard/links")
  await page.getByLabel("Page address").fill("https://example.com/new")
  await page.getByRole("button", { name: "Create link" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "example.com/new" })).toBeVisible()
  await expect(page.getByText("Not clicked yet")).toBeVisible()
  await expect(list(page, "Your links").getByRole("listitem")).toHaveCount(1)
})

test("Calls: call info shows every call with that person", async ({ page }) => {
  await page.goto("/dashboard/calls/cl1")
  await expect(page.getByRole("heading", { level: 2, name: "Calls with them" })).toBeVisible()
  await expect(page.getByText("Incoming, 10:10")).toHaveCount(2) // In the list and here.
  await expect(page.getByRole("link", { name: "Open chat" })).toHaveAttribute("href", "/dashboard/chat/c1")
})

test("Segments: saving a change shows it, in the list too", async ({ page }) => {
  let name = "Sample regulars"
  const segment = () => ({ id: "sg1", name, description: null, type: "static", rules: null, memberCount: 4, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })
  await page.route(/localhost:3000\/segments(\/sg1)?(\?|$)/, (route) => {
    const request = route.request()
    if (request.method() === "PATCH") name = request.postDataJSON().name
    return reply(route, /sg1/.test(request.url()) ? segment() : [segment()])
  })
  await page.goto("/dashboard/segments/sg1/edit")
  await page.getByLabel("Name", { exact: true }).fill("Sample best customers")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Sample best customers" })).toBeVisible()
  await expect(list(page, "Your segments").getByRole("link", { name: "Sample best customers" })).toBeVisible()
})

for (const width of [320, 360, 1024]) {
  test(`every filter is whole on a ${width}px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    for (const [path, group] of [["/dashboard/contacts?opted=out", "Which customers"], ["/dashboard/calls", "Which calls"], [`${T}?wabaId=w1`, "Which templates"]]) {
      await page.goto(path)
      const row = page.getByRole("group", { name: group })
      await expect(row).toBeVisible({ timeout: 20_000 })
      const box = (await row.boundingBox())!
      for (const chip of await row.getByRole("button").all()) {
        const b = (await chip.boundingBox())!
        expect(b.x).toBeGreaterThanOrEqual(box.x - 0.5)
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5)
      }
    }
  })
}

for (const moves of [true, false]) {
  test(`starting a chat ${moves ? "leaves alone someone who opened another one meanwhile" : "opens it"}`, async ({ page }) => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route(/localhost:3000\/whatsapp\/send-template$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      await held
      return reply(route, { messages: [{ id: "wa-new" }] })
    })
    await page.goto("/dashboard/chat/new")
    await page.getByRole("combobox").filter({ hasText: "Select a template" }).click()
    await page.getByRole("option", { name: /sample_reminder/ }).click()
    await page.locator("#new-chat-phone").fill("9800000003")
    const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/send-template"))
    await page.getByRole("button", { name: /^(Start|Send)/ }).click()
    await sent
    const open = (id: string) => expect(page).toHaveURL(new RegExp(`/chat/${id}$`))
    if (moves) {
      await page.locator("aside").getByRole("link", { name: /Sample Zoya/ }).click()
      await open("c4")
    }
    release()
    await expect(page.getByText("Template sent")).toBeVisible()
    if (moves) await page.waitForTimeout(1500)
    await open(moves ? "c4" : "c3")
  })
}

test("a segment that shrinks while on a later page goes back to a page with people", async ({ page }) => {
  await useSampleApi(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  let size = 60
  await page.route(
    (url) => url.pathname === "/segments/sg1/contacts",
    (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      const query = new URL(route.request().url()).searchParams
      const [limit, offset] = [Number(query.get("limit")), Number(query.get("offset"))]
      const items = Array.from({ length: Math.max(0, Math.min(limit, size - offset)) }, (_, i) => ({
        id: `y${offset + i}`, waId: `9198000${10000 + offset + i}`, name: `Sample person ${offset + i + 1}`,
        tags: [], attributes: {}, optedIn: true, createdAt: new Date().toISOString(),
      }))
      return route.fulfill({
        headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
        json: { items, total: size, limit, offset },
      })
    },
  )
  await page.goto("/dashboard/segments/sg1")
  const people = page.getByRole("list", { name: "People in this segment" })
  await expect(people.getByText("Sample person 1", { exact: true })).toBeVisible({ timeout: 20_000 })
  size = 3
  await page.getByRole("button", { name: "Next people" }).click()
  await expect(people.getByRole("listitem")).toHaveCount(3)
})

test("creating a segment with a double click makes one", async ({ page }) => {
  await useSampleApi(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  let made = 0
  await page.route(
    (url) => url.port === "3000" && url.pathname === "/segments",
    async (route) => {
      if (route.request().method() === "POST") {
        made++
        await new Promise((done) => setTimeout(done, 500))
      }
      return route.fallback()
    },
  )
  await page.goto("/dashboard/segments/new")
  await page.getByLabel("Name", { exact: true }).fill("Sample list")
  await page.getByRole("tab", { name: "Fixed list" }).click()
  await page.getByRole("button", { name: "Create segment" }).dblclick()
  await expect(page).not.toHaveURL(/segments\/new/)
  expect(made).toBe(1)
})

test("on the smallest phone every section tab fits, and the inbox has a heading", async ({ page }) => {
  await useSampleApi(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("/dashboard/chat")
  await expect(page.getByRole("heading", { level: 1, name: "Chats" })).toBeAttached({ timeout: 20_000 })
  const tabs = page.getByRole("navigation", { name: "Inbox" }).last().getByRole("list")
  await expect(tabs.getByRole("link", { name: /^Calls/ })).toContainText("2")
  expect(await tabs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
})

test("on a phone an AI draft with a long name stays inside the window", async ({ page }) => {
  await useSampleApi(page)
  await page.setViewportSize({ width: 390, height: 800 })
  const draft = {
    tone: "professional", name: "sample_order_confirmation_with_delivery_details", category: "MARKETING", language: "en",
    body: "Hi there", variables: [], compliance: { passed: true, riskLevel: "low", notes: [] }, components: [{ type: "BODY", text: "Hi there" }],
  }
  await page.route(
    (url) => url.port === "3000" && /generat/.test(url.pathname),
    (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
            json: { providers: { draft: "sample", review: "sample" }, templates: [draft] },
          })
        : route.fallback(),
  )
  await page.goto("/dashboard/whatsapp/a1/templates/new?wabaId=w1")
  await page.getByRole("button", { name: "Generate with AI" }).click({ timeout: 20_000 })
  await page.getByLabel("What do you want to tell your customers?").fill("sample news")
  await page.getByRole("button", { name: "Generate", exact: true }).click()
  const use = page.getByRole("button", { name: "Use this template" })
  await expect(use).toBeVisible()
  const box = (await use.boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(390)
})
