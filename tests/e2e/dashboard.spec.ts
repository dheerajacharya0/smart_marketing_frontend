import { test, expect, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/**
 * Signed-in pages against the pretend backend in support/sample-api.ts: the
 * six-section menu reaches everything, and no page scrolls sideways on a phone.
 */

const PHONE = { width: 360, height: 740 }

const PAGES = [
  "/dashboard", "/dashboard/chat", "/dashboard/chat/c1", "/dashboard/contacts", "/dashboard/contacts/k1",
  "/dashboard/segments", "/dashboard/segments/start", "/dashboard/segments/new", "/dashboard/segments/sg1", "/dashboard/segments/sg1/edit", "/dashboard/calls", "/dashboard/calls/cl1", "/dashboard/campaigns", "/dashboard/campaigns/g1", "/dashboard/campaigns/g2", "/dashboard/campaigns/start", "/dashboard/campaigns/repeating", 
  "/dashboard/whatsapp/a1/templates?wabaId=w1", "/dashboard/whatsapp/a1/templates/t1?wabaId=w1", "/dashboard/whatsapp/a1/templates/t1/edit?wabaId=w1",
  "/dashboard/whatsapp/a1/templates/new?wabaId=w1", "/dashboard/links", "/dashboard/links/k1", "/dashboard/links/g1", "/dashboard/links/new", "/dashboard/ai",
  "/dashboard/automation", "/dashboard/automation/r1", "/dashboard/automation/r1/edit", "/dashboard/automation/new",
  "/dashboard/flows", "/dashboard/flows/start", "/dashboard/flows/f1", "/dashboard/flows/f1/sessions", "/dashboard/flows/f1/edit", "/dashboard/flows/new?starter=welcome-menu",
  "/dashboard/drips", "/dashboard/drips/d1", "/dashboard/drips/d2", "/dashboard/drips/d1/enrollments", "/dashboard/drips/d1/edit", "/dashboard/drips/new",
  "/dashboard/whatsapp-flows", "/dashboard/whatsapp-flows/wf1", "/dashboard/whatsapp-flows/wf2", "/dashboard/whatsapp-flows/new",
  "/dashboard/results", "/dashboard/ads", "/dashboard/more", "/dashboard/whatsapp", "/dashboard/whatsapp/a1", "/dashboard/settings",
  "/dashboard/notifications", "/dashboard/integrations", "/dashboard/api-usage", "/dashboard/docs",
  "/dashboard/docs/automation", "/dashboard/glossary", "/dashboard/support", "/dashboard/profile", "/dashboard/users", "/dashboard/settings/team",
  "/dashboard/settings/plan", "/dashboard/settings/pricing", "/dashboard/settings/messages",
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
    await expect(page.getByRole("heading", { name: "Spend and sales over time" })).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    expect((await overflowing(page)).wide).toBe(false)
    const tabs = page.getByRole("tablist").last()
    expect(await tabs.evaluate((el) => el.scrollWidth - el.clientWidth), "no tab is cut off").toBe(0)
    // Two bars a day for a month, wide enough to see on a phone.
    const thinnest = await page.locator(".recharts-bar path").evaluateAll((all) =>
      Math.min(...all.map((p) => (p as SVGGraphicsElement).getBBox()).filter((b) => b.height > 0).map((b) => b.width)),
    )
    expect(thinnest).toBeGreaterThanOrEqual(2)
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
  const opened: string[] = []
  await useSampleApi(page)
  page.on("request", (r) => {
    if (/\/(read|typing)$|\/messages(\?|$)/.test(r.url())) opened.push(r.url())
    if (r.method() === "POST" && r.url().endsWith("/whatsapp/send")) sent.push(r.postDataJSON().message)
  })
  await page.goto("/dashboard")
  const title = page.getByRole("heading", { level: 1 })
  await expect(title).toHaveText("3 customers waiting", { timeout: 20_000 })

  // Least time left is open first. Nothing here may tell the customer it was read.
  const box = (name: string) => page.getByRole("textbox", { name: `Reply to ${name}` })
  await box("Sample Meera").fill("Yes, it is in stock.")
  await page.keyboard.press("Enter")
  await expect(title).toHaveText("2 customers waiting")
  expect(sent).toEqual(["Yes, it is in stock."])
  // Straight on to the next one, which has the newest message.
  await expect(box("Sample Kabir")).toBeFocused()

  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Skip", exact: true }).click()
  await expect(title).toHaveText("You're done for now")
  await expect(page.getByText("You replied to 1 customer and skipped 3.")).toBeVisible()
  // With nobody waiting, the last campaign is open.
  await expect(page.getByRole("link", { name: "Open campaign" })).toBeVisible()

  // Skips survive a reload; they can be brought back.
  await page.reload()
  await page.getByRole("button", { name: "Show the 3 you skipped" }).click({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Skip", exact: true })).toBeVisible()
  expect(opened).toEqual([])
})

test("a reply started on Home waits in the chat itself", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard?open=c3")
  await page.getByRole("textbox", { name: "Reply to Sample Kabir" }).fill("Half a tho", { timeout: 20_000 })
  await page.getByRole("link", { name: "Open full chat" }).click()
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("Half a tho", { timeout: 20_000 })
})

test("Home's campaign opens at the people who read it", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard?open=campaign-g2")
  await page.getByRole("button", { name: /^Read/ }).click({ timeout: 20_000 })
  await expect(page).toHaveURL(/campaigns\/g2\?people=read/)
  await expect(page.getByRole("button", { name: "Read", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 })
})

test("on a phone a chat on Home opens over the list, and back closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await useSampleApi(page)
  await page.goto("/dashboard")
  await page.getByRole("link", { name: "Sample Meera" }).click({ timeout: 20_000 })
  await expect(page.getByRole("textbox", { name: "Reply to Sample Meera" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 1 })).toBeHidden()
  // The chat has the whole screen: no tab bar between its box and the keyboard.
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden()
  await page.goBack()
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible()
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 customers waiting")
})

test("a reply half written on Home stays put when someone more urgent turns up", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard")
  await page.getByRole("button", { name: "Skip", exact: true }).click({ timeout: 20_000 })
  const kabir = page.getByRole("textbox", { name: "Reply to Sample Kabir" })
  await kabir.fill("Glad to hear")
  await page.getByRole("button", { name: "Show the one you skipped" }).click()
  await expect(page.getByRole("list", { name: "Waiting for a reply" }).getByRole("link").first()).toHaveText("Sample Meera")
  await expect(kabir).toHaveValue("Glad to hear")
})

test("a reply Home couldn't send stays in the box", async ({ page }) => {
  await useSampleApi(page, { fail: /\/whatsapp\/send/ })
  await page.goto("/dashboard")
  const box = page.getByRole("textbox", { name: "Reply to Sample Meera" })
  await box.fill("Yes, it is in stock.", { timeout: 20_000 })
  await page.getByRole("button", { name: "Send reply" }).click()
  await expect(page.getByText("Sample failure")).toBeVisible()
  await expect(box).toHaveValue("Yes, it is in stock.")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3 customers waiting")
})

test("Home says what it couldn't load, and never that there is nothing", async ({ page }) => {
  await useSampleApi(page, { fail: /conversations|\/campaigns/ })
  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We couldn't check your inbox", { timeout: 30_000 })
  await expect(page.getByText("Couldn't load your campaigns.")).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/No campaign has gone out|Every customer has a reply|No customer chats/)).toHaveCount(0)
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
  await page.getByRole("button", { name: /Sample Meera.*left to reply/ }).click()
  const panel = page.getByRole("complementary", { name: "About Sample Meera" })
  await expect(panel.getByRole("heading", { name: "Labels" })).toHaveCount(1)
  await expect(panel.getByRole("button", { name: "Remove wholesale label" })).toHaveCount(1)
  await panel.getByRole("button", { name: "Add label" }).click()
  await page.getByPlaceholder("Add a label…").fill("New-Lead")
  await page.getByPlaceholder("Add a label…").press("Enter")
  await expect(panel.getByRole("button", { name: "Remove new-lead label" })).toBeVisible()
})

const chatNames = (page: Page) => page.locator("[data-chat-id] h3").allTextContents()

test("the chat list: pinned first, archived apart, and one tap to a kind of chat", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat")
  await expect(page.getByRole("heading", { name: "Sample Meera" })).toBeVisible({ timeout: 20_000 })
  expect(await chatNames(page)).toEqual([
    "Sample Longname Venkataraghavan Subramaniam", "Sample Kabir", "Sample Arjun", "Sample Ravi", "Sample Meera", "Sample Zoya",
  ])

  const chips = page.getByRole("group", { name: "Which chats" })
  await chips.getByRole("button", { name: /^Unread/ }).click()
  expect(await chatNames(page)).toEqual(["Sample Kabir", "Sample Meera"])
  await chips.getByRole("button", { name: "All" }).click()
  // Waiting customers are said out loud, not only in a menu.
  await page.getByRole("button", { name: "Needs a person 1 waiting" }).click()
  expect(await chatNames(page)).toEqual(["Sample Arjun"])
  await chips.getByRole("button", { name: "Clear filter: Needs a person" }).click()
  expect(await chatNames(page)).toHaveLength(6)
  const more = chips.getByRole("button", { name: "More filters" })
  await more.click()
  await page.getByRole("menuitemradio", { name: "wholesale" }).click()
  expect(await chatNames(page)).toEqual(["Sample Meera"])
  await chips.getByRole("button", { name: "All" }).click()
  await more.click()
  await page.getByRole("menuitemradio", { name: "Unassigned" }).click()
  expect(await chatNames(page)).not.toContain("Sample Ravi")
  await chips.getByRole("button", { name: "Clear filter: Unassigned" }).click()

  await page.getByRole("button", { name: /^Archived/ }).click()
  expect(await chatNames(page)).toEqual(["Sample Archived"])
})

test("the search finds chats by number and messages by their words", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat")
  const search = page.getByRole("searchbox", { name: "Search chats and messages" })
  await search.fill("+91 98000 00007")
  await expect.poll(() => chatNames(page)).toEqual(["Sample Archived"])
  await search.fill("delivered")
  await page.getByRole("link", { name: /Sample Zoya.*You: Your order is delivered/ }).click()
  await expect(page).toHaveURL(/\/chat\/c4$/)
})

test("right-click pins, mutes, marks unread and archives, with a way back", async ({ page }) => {
  await useSampleApi(page)
  const sent: unknown[] = []
  page.on("request", (r) => r.method() === "PATCH" && r.url().includes("/settings") && sent.push(r.postDataJSON()))
  await page.goto("/dashboard/chat")
  const row = page.locator('[data-chat-id="c4"]')
  const menu = async (item: string) => {
    await row.click({ button: "right" })
    await page.getByRole("menuitem", { name: item }).click()
  }
  await menu("Pin chat")
  await expect(row.getByRole("img", { name: "Pinned" })).toBeVisible()
  await menu("Mute notifications")
  await page.getByRole("dialog").getByRole("button", { name: "8 hours" }).click()
  await expect(row.getByRole("img", { name: "Muted" })).toBeVisible()
  await menu("Mark as unread")
  await expect(row.getByText("Marked unread")).toBeAttached()
  await menu("Archive chat")
  await expect(row).toHaveCount(0)
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(row.getByRole("img", { name: "Pinned" })).toBeVisible()
  await expect.poll(() => sent.length).toBe(5)
  expect(sent).toEqual(
    [{ pinned: true }, { mute: "8h" }, { markedUnread: true }, { archived: true }, { pinned: true }].map((c) => ({ accountId: "a1", ...c })),
  )
  // The page still takes clicks after a menu opened a dialog.
  await menu("Labels")
  await expect(page.getByRole("dialog").getByRole("button", { name: "Add label" })).toBeVisible()
  await page.keyboard.press("Escape")
  await row.click()
  await expect(page).toHaveURL(/\/chat\/c4$/)
})

test("a refused change is put back", async ({ page }) => {
  await useSampleApi(page, { fail: /\/settings/ })
  await page.goto("/dashboard/chat")
  const row = page.locator('[data-chat-id="c4"]')
  await row.click({ button: "right" })
  await page.getByRole("menuitem", { name: "Archive chat" }).click()
  await expect(page.getByText(/Couldn't archive the chat/)).toBeVisible()
  await expect(row).toBeVisible()
})

test("a reaction sits on its message, not in the thread as its own", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat/c1")
  const bubble = page.locator(".chat-bubble", { hasText: "We have it in blue and green." })
  await expect(bubble.getByRole("img", { name: "Sample Meera reacted ❤️" })).toBeVisible({ timeout: 20_000 })
  await expect(page.locator(".chat-bubble")).toHaveCount(6)
})

test.describe("the chat list on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })

  const touch = async (page: Page, id: string, moves: number[], hold = 0) => {
    const target = page.locator(`[data-chat-id="${id}"]`)
    // Clear of the tab bar at the bottom.
    await target.evaluate((el) => el.scrollIntoView({ block: "center" }))
    const box = (await target.boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
    if (hold) await page.waitForTimeout(hold)
    for (const dx of moves) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y }] })
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  }

  test("swipes archive and mark unread; press and hold opens the menu, not the chat", async ({ page }) => {
    await useSampleApi(page)
    await page.goto("/dashboard/chat")
    const row = (id: string) => page.locator(`[data-chat-id="${id}"]`)
    await expect(row("c4")).toBeVisible({ timeout: 20_000 })
    await touch(page, "c4", [20, 80, 150, 175])
    await expect(row("c4").getByText("Marked unread")).toBeAttached()
    await touch(page, "c4", [-20, -80, -150, -175])
    await expect(row("c4")).toHaveCount(0)
    await touch(page, "c3", [], 900)
    await expect(page.getByRole("menuitem", { name: "Pin chat" })).toBeVisible()
    await expect(page).toHaveURL(/\/dashboard\/chat$/)
    await page.getByRole("menuitem", { name: "Pin chat" }).tap()
    await expect(row("c3").getByRole("img", { name: "Pinned" })).toBeVisible()
    // Holding, then dragging far: the menu only, never an archive as well.
    await touch(page, "c3", [-20, -80, -150, -175], 900)
    await expect(page.getByRole("menuitem", { name: "Unpin chat" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(row("c3")).toBeVisible()
    // A plain tap still opens the chat.
    await row("c3").tap()
    await expect(page).toHaveURL(/\/chat\/c3$/)
  })
})

test("an open chat: unread line, blue ticks, typing, and a draft kept until it is sent", async ({ page }) => {
  await useSampleApi(page)
  const asked: string[] = []
  const sent: string[] = []
  page.on("request", (r) => {
    if (r.method() !== "POST") return
    const path = new URL(r.url()).pathname
    if (/\/(read|typing)$/.test(path)) asked.push(path.split("/").slice(-2).join("/"))
    if (path.endsWith("/whatsapp/send")) sent.push(r.postDataJSON().message)
  })
  await page.goto("/dashboard/chat/c1")
  await expect(page.getByText("2 unread messages")).toBeVisible({ timeout: 20_000 })
  expect(asked).toEqual(["c1/read"])

  const box = page.getByRole("textbox", { name: "Message" })
  await expect(box).toBeFocused()
  const oneLine = (await box.boundingBox())!.height
  await page.keyboard.type("Yes, it is")
  await page.keyboard.press("Shift+Enter")
  await page.keyboard.type("in stock.")
  expect((await box.boundingBox())!.height).toBeGreaterThan(oneLine)
  expect(asked).toEqual(["c1/read", "c1/typing"])

  // Leaving keeps what was typed, here and after a reload.
  await page.locator('[data-chat-id="c3"]').click()
  await expect(page).toHaveURL(/\/chat\/c3$/)
  await expect(page.locator('[data-chat-id="c1"]')).toContainText("Draft: Yes, it is in stock.")
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("")
  await page.reload()
  await page.locator('[data-chat-id="c1"]').click({ timeout: 20_000 })
  await expect(box).toHaveValue("Yes, it is\nin stock.")

  await box.press("Enter")
  await expect(box).toHaveValue("")
  await expect.poll(() => sent).toEqual(["Yes, it is\nin stock."])
  await expect(page.getByText("2 unread messages")).toHaveCount(0)
  await page.locator('[data-chat-id="c3"]').click()
  await expect(page.locator('[data-chat-id="c1"]')).not.toContainText("Draft:")
})

/** A chat of `count` messages, the last `unread` of them from the customer since the last visit. */
async function longChat(page: Page, count: number, unread: number, answersLine?: number) {
  await useSampleApi(page)
  const at = (i: number) => new Date(Date.now() - (count - i) * 60_000).toISOString()
  const list = Array.from({ length: count }, (_, i) => {
    const theirs = i >= count - unread || i % 2 === 0
    return { id: `l${i}`, waMessageId: `wl${i}`, direction: theirs ? "inbound" : "outbound", status: theirs ? undefined : "read", receivedAt: at(i), payload: { text: { body: `Line ${i}` } } }
  }).reverse()
  if (answersLine !== undefined) {
    const quoted = list[count - 1 - answersLine]
    Object.assign(list[0], { quoted, payload: { ...list[0].payload, context: { message_id: quoted.waMessageId } } })
  }
  await page.route(/\/conversations\/c1\/messages/, (r) => {
    const query = new URL(r.request().url()).searchParams
    return r.fulfill({ json: list.filter((m) => m.receivedAt < (query.get("before") ?? "9")).slice(0, Number(query.get("limit"))) })
  })
  await page.route(/\/conversations\/c1\/read/, (r) => r.fulfill({ json: { previousReadAt: at(count - unread - 0.5) } }))
}

test("a long chat opens at the first unread message, one tap from the newest", async ({ page }) => {
  await longChat(page, 45, 30)
  await page.goto("/dashboard/chat/c1")
  await expect(page.getByText("30 unread messages")).toBeInViewport({ timeout: 20_000 })
  await expect(page.getByText("Line 15", { exact: true })).toBeInViewport()
  const jump = page.getByRole("button", { name: "Go to the newest message" })
  await jump.click()
  await expect(page.getByText("Line 44", { exact: true })).toBeInViewport()
  await expect(jump).toHaveCount(0)
})

test("messages sent quickly go out one at a time, in order", async ({ page }) => {
  await useSampleApi(page)
  const sent: string[] = []
  let busy = 0
  await page.route("**/whatsapp/send", async (r) => {
    expect(++busy).toBe(1)
    sent.push(r.request().postDataJSON().message)
    await new Promise((done) => setTimeout(done, 200))
    busy--
    await r.fulfill({ json: { messageId: `wq${sent.length}`, deliveryStatus: "accepted" } })
  })
  await page.goto("/dashboard/chat/c1")
  const box = page.getByRole("textbox", { name: "Message" })
  await expect(box).toBeVisible({ timeout: 20_000 })
  for (const text of ["one", "two", "three"]) {
    await box.fill(text)
    await box.press("Enter")
  }
  await expect.poll(() => sent).toEqual(["one", "two", "three"])
})

test.describe("an open chat on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })
  test("Enter starts a new line, and sending keeps the keyboard up", async ({ page }) => {
    await useSampleApi(page)
    await page.goto("/dashboard/chat/c1")
    const box = page.getByRole("textbox", { name: "Message" })
    await expect(box).toBeVisible({ timeout: 20_000 })
    // Opening a chat must not throw the keyboard up.
    await expect(box).not.toBeFocused()
    await box.tap()
    await page.keyboard.type("one")
    await page.keyboard.press("Enter")
    await page.keyboard.type("two")
    await expect(box).toHaveValue("one\ntwo")
    await page.getByRole("button", { name: "Send message" }).tap()
    await expect(box).toHaveValue("")
    await expect(box).toBeFocused()
    expect(await page.locator('meta[name="viewport"]').getAttribute("content")).toContain("interactive-widget=resizes-content")
  })
})

for (const [hour, words] of [["08", "Good morning"], ["14", "Good afternoon"], ["21", "Good evening"]]) {
  test(`at ${hour}:00 the home page says ${words}, whenever it was built`, async ({ page }) => {
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.clock.setFixedTime(new Date(`2026-12-15T${hour}:00:00`))
    await useSampleApi(page)
    await page.goto("/dashboard")
    await expect(page.getByText(words).first()).toBeVisible({ timeout: 20_000 })
    expect(errors).toEqual([])
  })
}

test("after picking an emoji the keyboard is back in the message", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat/c1")
  const box = page.getByRole("textbox", { name: "Message" })
  await expect(box).toBeFocused({ timeout: 20_000 })
  await page.keyboard.type("Thanks")
  await page.getByRole("button", { name: "Insert emoji" }).click()
  await page.getByRole("button", { name: /^grinning happy/ }).click()
  await page.keyboard.press("Escape")
  await expect(box).toBeFocused()
  await expect(box).toHaveValue(/^Thanks.+/)
  await page.keyboard.press("Enter")
  await expect(box).toHaveValue("")
})

test("the message box refits when the screen turns or narrows", async ({ page }) => {
  await useSampleApi(page)
  await page.goto("/dashboard/chat/c1")
  const box = page.getByRole("textbox", { name: "Message" })
  await expect(box).toBeVisible({ timeout: 20_000 })
  await box.fill("word ".repeat(16))
  const height = async () => (await box.boundingBox())!.height
  const wide = await height()
  await page.setViewportSize(PHONE)
  await expect.poll(height).toBeGreaterThan(wide)
  expect(await box.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect.poll(height).toBe(wide)
})

/** What went to the backend, as "path body". */
const posts = (page: Page) => {
  const seen: { path: string; body: Record<string, unknown> }[] = []
  page.on("request", (r) => {
    if (!["POST", "PATCH"].includes(r.method()) || !r.url().startsWith("http://localhost:3000/") || !r.postData()) return
    seen.push({ path: new URL(r.url()).pathname.split("/").slice(-2).join("/"), body: r.postDataJSON() })
  })
  return seen
}
const bubbleOf = (page: Page, text: string) => page.locator(".chat-message", { has: page.locator(".wa-text", { hasText: text }) })

test("a message can be answered, reacted to, copied, starred, and looked into", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await useSampleApi(page)
  const sent = posts(page)
  await page.goto("/dashboard/chat/c1")
  const theirs = bubbleOf(page, "Do you have this in blue?")
  await expect(theirs).toBeVisible({ timeout: 20_000 })
  // Their own answer shows what it answers.
  await expect(bubbleOf(page, "I need it by Saturday").getByText("We have it in blue and green.")).toBeVisible()

  await theirs.locator(".chat-bubble").click({ button: "right" })
  await expect(page.getByRole("menuitem", { name: "Message info" })).toHaveCount(0)
  await page.getByRole("menuitem", { name: "Reply" }).click()
  const box = page.getByRole("textbox", { name: "Message" })
  await expect(box).toBeFocused()
  const bar = page.getByRole("group", { name: "Replying to Sample Meera" })
  await expect(bar).toContainText("Do you have this in blue?")
  await page.keyboard.press("Escape")
  await expect(bar).toHaveCount(0)

  // The arrow a mouse sees, and the keyboard.
  await theirs.hover()
  await theirs.getByRole("button", { name: "Message options" }).click()
  await page.getByRole("menuitem", { name: "Reply" }).click()
  await expect(box).toBeFocused()
  await page.keyboard.type("Yes we do")
  await page.keyboard.press("Enter")
  await expect(bar).toHaveCount(0)
  await expect.poll(() => sent.find((p) => p.path === "whatsapp/send")?.body).toMatchObject({ message: "Yes we do", replyTo: "wa-m4" })

  await theirs.locator(".chat-bubble").click({ button: "right" })
  await page.getByRole("menuitem", { name: "React 👍" }).click()
  await expect.poll(() => sent.find((p) => p.path === "m4/reaction")?.body).toEqual({ accountId: "a1", emoji: "👍" })

  await theirs.locator(".chat-bubble").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Copy" }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("Do you have this in blue?")

  await theirs.locator(".chat-bubble").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Star" }).click()
  await expect(theirs.getByRole("img", { name: "Starred" })).toBeVisible()
  expect(sent.find((p) => p.path === "m4/star")?.body).toEqual({ accountId: "a1", starred: true })

  const ours = bubbleOf(page, "Your order is delivered.")
  await ours.locator(".chat-bubble").click({ button: "right" })
  await expect(page.getByRole("menuitem", { name: "React 👍" })).toHaveCount(0)
  await page.getByRole("menuitem", { name: "Message info" }).click()
  await expect(page.getByRole("dialog", { name: "Message info" })).toContainText(/Read\s*Not yet/)
})

test("a refused reaction goes away again, and says so", async ({ page }) => {
  await useSampleApi(page, { fail: /reaction$/ })
  await page.goto("/dashboard/chat/c1")
  const theirs = bubbleOf(page, "Do you have this in blue?")
  await theirs.locator(".chat-bubble").click({ button: "right", timeout: 20_000 })
  await page.getByRole("menuitem", { name: "React ❤️" }).click()
  await expect(page.getByText("Sample failure")).toBeVisible()
  await expect(theirs.getByRole("img", { name: /reacted/ })).toHaveCount(0)
})

test("forwarding: closed chats can't be picked, and the one that failed says why", async ({ page }) => {
  await useSampleApi(page)
  await page.route(/\/m6\/forward$/, async (r) => {
    if (r.request().method() === "OPTIONS") return r.fallback()
    expect(r.request().postDataJSON().conversationIds).toEqual(["c3", "c5"])
    await r.fulfill({
      headers: { "access-control-allow-origin": r.request().headers()["origin"], "access-control-allow-credentials": "true" },
      json: [{ conversationId: "c3", sent: true }, { conversationId: "c5", sent: false, code: "OUTSIDE_24H_WINDOW" }],
    })
  })
  await page.goto("/dashboard/chat/c1")
  await bubbleOf(page, "I need it by Saturday").locator(".chat-bubble").click({ button: "right", timeout: 20_000 })
  await page.getByRole("menuitem", { name: "Forward" }).click()
  const dialog = page.getByRole("dialog", { name: "Forward to" })
  await expect(dialog.getByRole("checkbox", { name: "Sample Zoya" })).toBeDisabled()
  await dialog.getByRole("checkbox", { name: "Sample Kabir" }).click()
  await dialog.getByRole("checkbox", { name: "Sample Ravi" }).click()
  await dialog.getByRole("button", { name: "Forward to 2" }).click()
  await expect(page.getByText("Forwarded to 1 chat")).toBeVisible()
  await expect(dialog.getByText("Not sent: their 24-hour reply time is over")).toBeVisible()
})

test("a quote, a search result and a star open the chat at that message", async ({ page }) => {
  await longChat(page, 400, 0, 200)
  await page.route(/\/conversations\/search/, (r) =>
    r.fulfill({ json: [{ id: "l5", conversationId: "c1", direction: "outbound", text: "Line 5", receivedAt: new Date(Date.now() - 395 * 60_000).toISOString() }] }),
  )
  await page.goto("/dashboard/chat/c1")
  const line = (n: number) => page.locator('[data-message-id="l' + n + '"]')
  const newest = page.getByRole("button", { name: "Go to the newest message" })
  await expect(line(399)).toBeInViewport({ timeout: 20_000 })
  // Neither is on the first page of messages.
  await expect(line(200)).toHaveCount(0)
  await line(399).getByRole("button", { name: /Line 200/ }).click()
  await expect(line(200)).toBeInViewport()
  await expect(line(5)).toHaveCount(0)

  await page.getByRole("searchbox", { name: "Search chats and messages" }).fill("line")
  const hit = page.getByRole("link", { name: /Line 5$/ })
  await hit.click()
  await expect(line(5)).toBeInViewport()
  // The same one again, after going elsewhere in the chat.
  await newest.click()
  await expect(line(5)).not.toBeInViewport()
  await hit.click()
  await expect(line(5)).toBeInViewport()

  await page.getByRole("button", { name: "Clear search" }).click()
  await page.getByRole("button", { name: "More filters" }).click()
  await page.getByRole("menuitem", { name: "Starred messages" }).click()
  await expect(page.getByRole("link", { name: /Sample Meera.*Photo/ })).toBeVisible()
  await page.getByRole("button", { name: "Back to all chats" }).click()
  await expect(page.getByRole("heading", { name: "Sample Kabir" })).toBeVisible()
})

test("a search result wins over the unread line, even near the end of the chat", async ({ page }) => {
  await longChat(page, 45, 30)
  await page.route(/\/conversations\/search/, (r) =>
    r.fulfill({ json: [{ id: "l43", conversationId: "c1", direction: "inbound", text: "Line 43", receivedAt: new Date().toISOString() }] }),
  )
  // Slow, so the line is placed after the jump.
  await page.route(/\/conversations\/c1\/read/, async (r) => {
    await new Promise((done) => setTimeout(done, 1500))
    await r.fulfill({ json: { previousReadAt: new Date(Date.now() - 30.5 * 60_000).toISOString() } })
  })
  await page.goto("/dashboard/chat")
  await page.getByRole("searchbox", { name: "Search chats and messages" }).fill("line")
  await page.getByRole("link", { name: /Line 43$/ }).click({ timeout: 20_000 })
  await expect(page.getByText("30 unread messages")).toBeAttached({ timeout: 10_000 })
  await page.waitForTimeout(300)
  await expect(page.locator('[data-message-id="l43"]')).toBeInViewport()
})

test.describe("messages on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })
  test("swipe right to reply; press and hold opens the menu", async ({ page }) => {
    await useSampleApi(page)
    await page.goto("/dashboard/chat/c1")
    const theirs = bubbleOf(page, "Do you have this in blue?")
    await expect(theirs).toBeVisible({ timeout: 20_000 })
    const cdp = await page.context().newCDPSession(page)
    const touch = async (moves: [number, number][], hold = 0) => {
      const at = (await theirs.locator(".wa-text").boundingBox())!
      const [x, y] = [at.x + 40, at.y + at.height / 2]
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
      if (hold) await page.waitForTimeout(hold)
      for (const [dx, dy] of moves) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + dx, y: y + dy }] })
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    }
    const bar = page.getByRole("group", { name: "Replying to Sample Meera" })
    // Too short, and up and down, do nothing.
    await touch([[12, 0], [40, 0]])
    await touch([[2, -15], [80, -40]])
    await expect(bar).toHaveCount(0)
    await touch([[15, 0], [50, 0], [90, 0]])
    await expect(bar).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Message" })).toBeFocused()
    await page.getByRole("button", { name: "Cancel reply" }).tap()

    await touch([], 900)
    await expect(page.getByRole("menuitem", { name: "React 👍" })).toBeVisible()
    await page.getByRole("menuitem", { name: "Forward" }).tap()
    await expect(page.getByRole("dialog", { name: "Forward to" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  })
})
