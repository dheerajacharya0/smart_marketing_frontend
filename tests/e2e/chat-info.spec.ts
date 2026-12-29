import { expect, test, type Page } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const text = (i: number, body: string) => ({ id: `t${i}`, waMessageId: `wt${i}`, direction: i % 3 ? "inbound" : "outbound", status: "read", payload: { type: "text", text: { body } }, receivedAt: ago(i * 5) })
const all = Array.from({ length: 150 }, (_, i) => text(i, i === 20 || i === 120 ? `blue lamp ${i}` : `sample line ${i}`))
const card = {
  id: "card", waMessageId: "wcard", direction: "inbound", receivedAt: ago(1),
  payload: { type: "contacts", contacts: [
    { name: { formatted_name: "Sample New" }, phones: [{ phone: "+91 98000 00077", wa_id: "919800000077" }] },
    { name: { formatted_name: "Sample Landline" }, phones: [{ phone: "022 5550 0000" }] },
  ] },
}
const photos = Array.from({ length: 70 }, (_, i) => ({ id: `p${i}`, waMessageId: `wp${i}`, direction: "inbound", messageType: "image", payload: { type: "image", image: { id: `media${i}`, caption: i === 1 ? "Second one" : undefined } }, receivedAt: ago(10 + i) }))

/** A second of 440 Hz, loud at the end only. */
function tone(): Buffer {
  const samples = 8000
  const wav = Buffer.alloc(44 + samples * 2)
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40)
  for (let i = samples / 2; i < samples; i++) wav.writeInt16LE(Math.round(Math.sin((i * 440 * 2 * Math.PI) / 8000) * 20000), 44 + i * 2)
  return wav
}

async function open(page: Page, extra: object[] = []) {
  await useSampleApi(page)
  const asked: { method: string; url: URL; body: string }[] = []
  let uploads = 0
  await page.route(/localhost:3000\/(chat\/conversations\/(c1\/(messages|shared|block)|search)|whatsapp\/(media|send|session-window)|contacts$)/, async (route) => {
    const request = route.request()
    if (request.method() === "OPTIONS") return route.fallback()
    const url = new URL(request.url())
    const headers = { "access-control-allow-origin": request.headers()["origin"] ?? "*", "access-control-allow-credentials": "true" }
    asked.push({ method: request.method(), url, body: request.postDataBuffer()?.toString("latin1") ?? "" })
    if (url.pathname.startsWith("/whatsapp/media/")) return route.fulfill({ headers, contentType: url.pathname.includes("voice") ? "audio/wav" : "image/png", body: url.pathname.includes("voice") ? tone() : PIXEL })
    if (url.pathname === "/whatsapp/media") return route.fulfill({ headers, json: { id: `up${++uploads}` } })
    if (url.pathname.endsWith("/session-window")) return route.fulfill({ headers, json: { open: true, lastInboundAt: ago(5), expiresAt: new Date(Date.now() + 36e6).toISOString() } })
    if (url.pathname.endsWith("/block")) return route.fulfill({ headers, json: { id: "c1", blockedAt: JSON.parse(request.postData()!).blocked ? ago(0) : null } })
    if (url.pathname === "/contacts") return route.fulfill({ headers, status: 201, json: { id: "new" } })
    if (url.pathname.endsWith("/search")) {
      const hits = all.filter((e) => e.payload.text.body.includes(url.searchParams.get("q")!))
      return route.fulfill({ headers, json: hits.map((e) => ({ id: e.id, conversationId: "c1", direction: e.direction, text: e.payload.text.body, receivedAt: e.receivedAt })) })
    }
    if (url.pathname.endsWith("/shared")) {
      const kind = url.searchParams.get("kind")
      const from = photos.findIndex((p) => p.id === url.searchParams.get("before")) + 1
      return route.fulfill({ headers, json: kind === "media" ? photos.slice(from, from + 60) : kind === "links" ? [text(20, "see https://example.com/lamps, please")] : [] })
    }
    if (request.method() === "POST") return route.fulfill({ headers, json: { messageId: `wa-new${asked.length}`, deliveryStatus: "accepted" } })
    const before = url.searchParams.get("before")
    const limit = Number(url.searchParams.get("limit")) || 50
    return route.fulfill({ headers, json: [...(before ? [] : extra), ...all.filter((e) => !before || e.receivedAt < before)].slice(0, limit) })
  })
  await page.goto("/dashboard/chat/c1")
  await expect(page.getByText("sample line 1", { exact: true })).toBeVisible({ timeout: 20_000 })
  return (method: string, path: RegExp) => asked.filter((a) => a.method === method && path.test(a.url.pathname))
}
const menu = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Chat options" }).click()
  await page.getByRole("menuitem", { name, exact: true }).click()
}
const row = (page: Page, id: string) => page.locator(`[data-message-id="${id}"]`)

test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })

test("searching one chat steps back through what it finds", async ({ page }) => {
  const asked = await open(page)
  await menu(page, "Search")
  await page.getByRole("searchbox", { name: "Search this chat" }).fill("lamp")
  const bar = page.getByRole("search")
  await expect(bar.getByText("1 of 2")).toBeVisible()
  await expect(row(page, "t20")).toBeInViewport()
  expect(asked("GET", /search$/)[0].url.searchParams.get("conversationId")).toBe("c1")
  // Not loaded yet: fetched, then shown.
  await bar.getByRole("button", { name: "Earlier match" }).click()
  await expect(row(page, "t120")).toBeInViewport()
  await expect(bar.getByRole("button", { name: "Earlier match" })).toBeDisabled()
  await bar.getByRole("button", { name: "Later match" }).click()
  await expect(row(page, "t20")).toBeInViewport()
  await page.getByRole("searchbox", { name: "Search this chat" }).fill("nothing like it")
  await expect(bar.getByText("Not found")).toBeVisible()
  await bar.getByRole("button", { name: "Close search" }).click()
  await expect(page.getByRole("button", { name: "Chat options" })).toBeVisible()
})

test("photos, documents and links shared in the chat", async ({ page }) => {
  const asked = await open(page)
  await menu(page, "Contact info")
  await page.getByRole("button", { name: "Media, links and docs" }).click()
  const panel = page.getByRole("complementary", { name: "Media, links and docs" })
  await expect(panel.getByRole("button", { name: /^Photo/ }).first()).toBeVisible()
  // Only what is near the screen is fetched.
  await page.waitForTimeout(500)
  expect(asked("GET", /whatsapp\/media\//).length).toBeLessThan(45)
  await panel.getByRole("button", { name: /^Photo/ }).last().scrollIntoViewIfNeeded()
  await expect(panel.getByRole("button", { name: /^Photo/ })).toHaveCount(70)
  await panel.getByRole("button", { name: /^Photo/ }).first().click()
  const viewer = page.getByRole("dialog")
  await expect(viewer.getByRole("button", { name: "Newer" })).toBeDisabled()
  await viewer.getByRole("button", { name: "Older" }).click()
  await expect(viewer.getByRole("img", { name: "Second one" })).toBeVisible()
  await page.keyboard.press("Escape")
  await panel.getByRole("button", { name: "Docs", exact: true }).click()
  await expect(panel.getByText("Documents from this chat show here.")).toBeVisible()
  await panel.getByRole("button", { name: "Links", exact: true }).click()
  await expect(panel.getByRole("link", { name: "https://example.com/lamps" })).toHaveAttribute("href", "https://example.com/lamps")
  await panel.getByRole("button", { name: "Show in chat" }).click()
  await expect(panel).toHaveCount(0)
  await expect(row(page, "t20")).toBeInViewport()
})

test("blocking asks first, then closes the message box until unblocked", async ({ page }) => {
  const asked = await open(page)
  await menu(page, "Block")
  await expect(page.getByRole("alertdialog")).toContainText("Block Sample Meera?")
  await page.getByRole("button", { name: "Cancel" }).click()
  expect(asked("POST", /block$/)).toHaveLength(0)
  await menu(page, "Block")
  await page.getByRole("alertdialog").getByRole("button", { name: "Block", exact: true }).click()
  const blocked = page.getByRole("button", { name: /You blocked Sample Meera/ })
  await expect(blocked).toBeVisible()
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveCount(0)
  await blocked.click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Unblock", exact: true }).click()
  await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible()
  expect(asked("POST", /block$/).map((a) => JSON.parse(a.body))).toEqual([{ accountId: "a1", blocked: true }, { accountId: "a1", blocked: false }])
})

test("several photos go in order, each with its own words", async ({ page }) => {
  const asked = await open(page)
  const file = (name: string) => ({ name, mimeType: "image/png", buffer: PIXEL })
  await page.getByLabel("File to send").setInputFiles([file("a.png"), file("b.png"), file("c.png"), { name: "d.exe", mimeType: "application/x-msdownload", buffer: PIXEL }])
  const dialog = page.getByRole("dialog", { name: "Send 3 files" })
  await dialog.getByLabel("Caption").fill("First")
  await dialog.getByRole("button", { name: "Show b.png" }).click()
  await dialog.getByRole("button", { name: "Remove b.png" }).click()
  await page.getByLabel("Add more").setInputFiles([file("e.png")])
  await dialog.getByRole("button", { name: "Show e.png" }).click()
  await dialog.getByLabel("Caption").fill("Last")
  await dialog.getByRole("button", { name: "Send", exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(asked("POST", /send-media/).map((a) => JSON.parse(a.body)).map((b) => [b.mediaId, b.caption])).toEqual([["up1", "First"], ["up2", undefined], ["up3", "Last"]])
})

test("a contact card: write to them, or keep their number", async ({ page }) => {
  const asked = await open(page, [card])
  // Not on WhatsApp: nothing to press.
  await expect(page.getByRole("button", { name: /Sample Landline/ })).toHaveCount(0)
  await page.getByRole("button", { name: "Save contact: Sample New" }).click()
  await expect(page.getByText("Sample New is in your contacts")).toBeVisible()
  expect(JSON.parse(asked("POST", /contacts$/)[0].body)).toEqual({ accountId: "a1", waId: "919800000077", name: "Sample New" })
  await page.getByRole("button", { name: "Message: Sample New" }).click()
  await expect(page).toHaveURL(/chat\/new$/)
  await expect(page.getByLabel("Phone Number")).toHaveValue(/98000\s?00077/)
})

test("a voice message shows its sound", async ({ page }) => {
  await open(page, [{ id: "v1", waMessageId: "wv1", direction: "inbound", payload: { type: "audio", audio: { id: "voice1", voice: true } }, receivedAt: ago(1) }])
  await page.getByRole("group", { name: "Voice message" }).scrollIntoViewIfNeeded()
  const bars = await page.locator("[data-wave] path").first().getAttribute("d", { timeout: 10_000 })
  const heights = [...bars!.matchAll(/v([\d.]+)/g)].map((m) => Number(m[1]))
  expect(heights).toHaveLength(40)
  expect(heights[2]).toBe(2)
  expect(heights[35]).toBeGreaterThan(18)
  await expect(page.getByRole("slider", { name: "Position" })).toBeEnabled()
})

test("the search box is ready to type in, and quick steps end on the last one", async ({ page }) => {
  await open(page)
  await menu(page, "Search")
  await page.waitForTimeout(400)
  await expect(page.getByRole("searchbox", { name: "Search this chat" })).toBeFocused()
  await page.keyboard.type("lamp")
  await expect(page.getByRole("search").getByText("1 of 2")).toBeVisible()
  // Up, and down again before the older messages are here.
  await page.evaluate(() => {
    const press = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!.click()
    press("Earlier match")
    setTimeout(() => press("Later match"), 5)
  })
  await expect(page.getByRole("search").getByText("1 of 2")).toBeVisible()
  await page.waitForTimeout(800)
  await expect(row(page, "t20")).toBeInViewport()
})

test("one file that can't go is named, and the rest go without it", async ({ page }) => {
  const asked = await open(page)
  const file = (name: string, buffer = PIXEL) => ({ name, mimeType: "image/png", buffer })
  await page.getByLabel("File to send").setInputFiles([file("a.png"), file("empty.png", Buffer.alloc(0)), file("c.png")])
  const dialog = page.getByRole("dialog", { name: "Send 3 files" })
  await expect(dialog.getByRole("alert")).toContainText("empty.png: That file is empty.")
  await expect(dialog.getByRole("button", { name: "Send", exact: true })).toBeDisabled()
  await dialog.getByRole("button", { name: "Show empty.png" }).click()
  await dialog.getByRole("button", { name: "Remove empty.png" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(asked("POST", /send-media/)).toHaveLength(2)
})

test("a send that fails halfway keeps what hasn't gone, and never sends twice", async ({ page }) => {
  const asked = await open(page)
  let uploads = 0
  await page.route(/localhost:3000\/whatsapp\/media$/, (route) => {
    if (route.request().method() !== "POST" || ++uploads !== 2) return route.fallback()
    return route.fulfill({ status: 500, headers: { "access-control-allow-origin": route.request().headers()["origin"], "access-control-allow-credentials": "true" }, json: { message: "Sample failure" } })
  })
  const file = (name: string) => ({ name, mimeType: "image/png", buffer: PIXEL })
  await page.getByLabel("File to send").setInputFiles([file("a.png"), file("b.png"), file("c.png")])
  await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click()
  const rest = page.getByRole("dialog", { name: "Send 2 files" })
  await expect(rest.getByRole("alert")).toBeVisible()
  expect(asked("POST", /send-media/)).toHaveLength(1)
  await rest.getByRole("button", { name: "Send", exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(asked("POST", /send-media/)).toHaveLength(3)
})

test("more than thirty files: thirty are kept", async ({ page }) => {
  await open(page)
  await page.getByLabel("File to send").setInputFiles(Array.from({ length: 33 }, (_, i) => ({ name: `s${i}.png`, mimeType: "image/png", buffer: PIXEL })))
  await expect(page.getByText(/Only 30 files can go at once/)).toBeVisible()
  await expect(page.getByRole("dialog", { name: "Send 30 files" })).toBeVisible()
})

test("a refused block says why and changes nothing", async ({ page }) => {
  await open(page)
  await page.route(/conversations\/c1\/block/, (route) =>
    route.request().method() === "OPTIONS" ? route.fallback() : route.fulfill({ status: 400, headers: { "access-control-allow-origin": route.request().headers()["origin"], "access-control-allow-credentials": "true" }, json: { message: "WhatsApp didn't block them: sample reason" } }),
  )
  await menu(page, "Block")
  await page.getByRole("alertdialog").getByRole("button", { name: "Block", exact: true }).click()
  await expect(page.getByText(/sample reason/)).toBeVisible()
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible()
})

test("a part that can't be fetched says so, and opens on the next tap", async ({ page }) => {
  let broken = true
  await open(page)
  await page.reload()
  // Everything that isn't needed to show the chat comes after it.
  await page.route(/_next\/static\/chunks\/[^/]+\.js/, (route) => (broken ? route.abort() : route.fallback()))
  await expect(page.getByRole("button", { name: "Chat options" })).toBeVisible({ timeout: 20_000 })
  await menu(page, "Contact info")
  await expect(page.getByText(/Couldn't open this/).first()).toBeVisible()
  await expect(page.getByText("sample line 1", { exact: true })).toBeVisible()
  broken = false
  await menu(page, "Contact info")
  await expect(page.getByRole("complementary", { name: /^About/ })).toBeVisible()
})

test("from the menu, back from shared files is back to the chat", async ({ page }) => {
  await open(page)
  await menu(page, "Media, links and docs")
  await page.getByRole("complementary", { name: "Media, links and docs" }).getByRole("button", { name: "Back", exact: true }).click()
  await expect(page.getByRole("complementary")).toHaveCount(0)
})

test("the same words typed again go to the newest match again", async ({ page }) => {
  await open(page)
  await menu(page, "Search")
  const box = page.getByRole("searchbox", { name: "Search this chat" })
  await box.fill("lamp")
  await expect(row(page, "t20")).toBeInViewport()
  await page.getByRole("button", { name: "Earlier match" }).click()
  await expect(row(page, "t120")).toBeInViewport()
  await box.fill("")
  await page.waitForTimeout(500)
  await box.fill("lamp")
  await expect(page.getByRole("search").getByText("1 of 2")).toBeVisible()
  await expect(row(page, "t20")).toBeInViewport()
})

test("whatever the attach menu opens has the focus, and the page works once it is closed", async ({ page }) => {
  await open(page)
  for (const name of ["Location", "Contact", "Template", "Buttons", "List", "File link"]) {
    await page.getByRole("button", { name: "Add to your message" }).click()
    await page.getByRole("menuitem", { name, exact: true }).click()
    await expect(page.getByRole("dialog"), name).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]")), name).toBe(true)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog"), name).toHaveCount(0)
    await page.getByRole("textbox", { name: "Message" }).click()
    await expect(page.getByRole("textbox", { name: "Message" })).toBeFocused()
  }
})

test("a dialog stays while its message is going out", async ({ page }) => {
  await open(page)
  let go = () => {}
  const held = new Promise<void>((done) => (go = done))
  await page.route(/whatsapp\/send-interactive/, async (route) => {
    if (route.request().method() !== "OPTIONS") await held
    return route.fallback()
  })
  await page.getByRole("button", { name: "Add to your message" }).click()
  await page.getByRole("menuitem", { name: "Buttons", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("textbox").first().fill("Sample question")
  for (const box of await dialog.getByPlaceholder(/button/i).all()) await box.fill("Yes")
  await dialog.getByRole("button", { name: /^Send/ }).click()
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeVisible()
  go()
  await expect(dialog).toHaveCount(0)
})

test("the preview of a picked file has the focus too", async ({ page }) => {
  await open(page)
  await page.getByLabel("File to send").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PIXEL })
  await expect(page.getByRole("dialog")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

test("a window opened from a menu and closed at once leaves the page working", async ({ page }) => {
  await open(page)
  const dead = () => page.evaluate(() => document.body.style.pointerEvents === "none")
  for (const name of ["Contact", "List", "File link", "Location"]) {
    await page.getByRole("button", { name: "Add to your message" }).click()
    await page.getByRole("menuitem", { name, exact: true }).click()
    await page.getByRole("dialog").waitFor()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog"), name).toHaveCount(0)
    await expect.poll(dead, name).toBe(false)
  }
  // The menu of a chat in the list.
  await page.goto("/dashboard/chat")
  for (const name of ["Mute notifications", "Labels"]) {
    await page.locator('a[href="/dashboard/chat/c1"]').first().click({ button: "right" })
    await page.getByRole("menuitem", { name, exact: true }).click()
    await page.getByRole("dialog").waitFor()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog"), name).toHaveCount(0)
    await expect.poll(dead, name).toBe(false)
  }
})

test("a message about a failure doesn't hold up the buttons under it", async ({ page }) => {
  await open(page)
  await page.route(/conversations\/c1\/block/, (route) => route.abort())
  await menu(page, "Block")
  await page.getByRole("alertdialog").getByRole("button", { name: "Block", exact: true }).click()
  await expect(page.locator("#_rht_toaster [role=status]").first()).toBeVisible()
  await page.getByRole("button", { name: "Cancel" }).click()
  // Once it has slid in.
  await page.waitForTimeout(700)
  await page.getByRole("button", { name: "Chat options" }).click({ timeout: 1500 })
  await expect(page.getByRole("menuitem", { name: "Search", exact: true })).toBeVisible()
  // Still there: it was not in the way.
  await expect(page.locator("#_rht_toaster [role=status]").first()).toBeVisible()
})
