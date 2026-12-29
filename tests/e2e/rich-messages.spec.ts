import { expect, test, type Page, type WebSocketRoute } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

// A made-up microphone and camera, and a place to be.
test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone", "camera", "geolocation"],
  geolocation: { latitude: 24.5926, longitude: 72.7156 },
})

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")
const row = (id: string, minutes: number, direction: string, payload: object, more = {}) => ({
  id, waMessageId: `wa-${id}`, direction, status: direction === "outbound" ? "read" : undefined, payload, receivedAt: ago(minutes), ...more,
})
const thread = [
  row("r8", 1, "outbound", { contacts: [{ name: { formatted_name: "Sample Ravi" }, phones: [{ phone: "+919800000009" }] }] }),
  row("r7", 2, "outbound", { location: { latitude: "24.5926", longitude: "72.7156", name: "Sample Shop", address: "1 Lake Road" } }),
  row("r6", 3, "inbound", { type: "sticker", sticker: { id: "st1" } }),
  row("r5", 4, "outbound", { revoked: true }, { messageType: "revoke" }),
  row("r4", 5, "inbound", { revoked: true }, { messageType: "revoke" }),
  row("r3", 6, "inbound", { type: "text", text: { body: "three blue lamps" }, editedAt: ago(5) }),
  row("r2", 7, "inbound", { type: "text", text: { body: "Where are you?" } }),
]

/** Opens the chat; gives what is posted to the backend. */
async function openChat(page: Page, fail?: { once: RegExp }, onSocket?: (ws: WebSocketRoute) => void) {
  await useSampleApi(page)
  if (onSocket) await page.routeWebSocket(/\/ws\?/, onSocket)
  const sent: { path: string; body: Record<string, unknown>; raw: string }[] = []
  let failed = false
  await page.route(/localhost:3000\/(chat\/conversations\/c1\/messages|chat\/reusable|whatsapp\/media|whatsapp\/send|contacts\?)/, async (route) => {
    const request = route.request()
    const { pathname, searchParams } = new URL(request.url())
    const headers = {
      "access-control-allow-origin": request.headers()["origin"] ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
    }
    if (request.method() === "OPTIONS") return route.fallback()
    if (request.method() === "POST") {
      const raw = request.postDataBuffer()?.toString("latin1") ?? ""
      if (fail?.once.test(pathname) && !failed) {
        failed = true
        return route.fulfill({ status: 500, headers, json: { message: "Sample failure" } })
      }
      sent.push({ path: pathname, raw, body: raw.startsWith("{") ? JSON.parse(raw) : {} })
      if (pathname === "/whatsapp/media") return route.fulfill({ headers, json: { id: "up1" } })
      if (pathname.endsWith("/forward")) return route.fulfill({ headers, json: [{ conversationId: "c1", sent: true }] })
      return route.fulfill({ headers, json: { messageId: `wa-new${sent.length}`, deliveryStatus: "accepted" } })
    }
    if (pathname.startsWith("/whatsapp/media/")) return route.fulfill({ headers, contentType: "image/png", body: PIXEL })
    if (pathname === "/chat/reusable") {
      return route.fulfill({
        headers,
        json: searchParams.get("type") === "sticker"
          ? [{ id: "r6", conversationId: "c1", content: { id: "st1" } }]
          : [{ id: "r7", conversationId: "c1", content: { latitude: "24.5926", longitude: "72.7156", name: "Sample Shop", address: "1 Lake Road" } }],
      })
    }
    if (pathname.endsWith("/messages")) return route.fulfill({ headers, json: thread })
    return route.fallback()
  })
  await page.goto("/dashboard/chat/c1")
  await expect(page.getByText("Where are you?")).toBeVisible({ timeout: 20_000 })
  return (path: RegExp) => sent.filter((s) => path.test(s.path))
}
const mic = (page: Page) => page.getByRole("button", { name: "Record a voice message" })
const bar = (page: Page) => page.getByRole("group", { name: "Recording a voice message" })
const attach = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Add to your message" }).click()
  await page.getByRole("menuitem", { name, exact: true }).click()
}

test("a click records hands-free: pause, go on, send", async ({ page }) => {
  const sent = await openChat(page)
  await mic(page).click()
  await expect(bar(page).getByRole("timer")).toHaveText("0:01")
  // The bars move with the sound.
  await expect.poll(() => bar(page).locator("[style*=height]").evaluateAll((bars) => bars.some((b) => parseFloat((b as HTMLElement).style.height) > 30))).toBe(true)
  await bar(page).getByRole("button", { name: "Pause recording" }).click()
  await bar(page).getByRole("button", { name: "Go on recording" }).click()
  await page.getByRole("button", { name: "Send voice message" }).click()
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(() => sent(/send-media/)[0]?.body).toMatchObject({ type: "audio", mediaId: "up1", voice: true })
  const [upload] = sent(/whatsapp\/media$/)
  expect(upload.raw).toContain("audio/ogg")
  expect(upload.raw).toContain("OpusHead\x01\x01")
  const player = page.getByRole("group", { name: "Voice message", exact: true })
  // It plays here too.
  await player.getByRole("button", { name: "Play" }).click()
  await expect(player.getByRole("button", { name: /Speed 1/ })).toBeVisible()
  await expect(page.getByText("This browser can't play it")).toHaveCount(0)
})

test("holding records until let go, and sliding left drops it", async ({ page }) => {
  const sent = await openChat(page)
  const at = (await mic(page).boundingBox())!
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await expect(bar(page)).toContainText("Slide to cancel")
  await expect(bar(page).getByRole("timer")).toHaveText("0:01")
  await page.mouse.move(x - 120, y, { steps: 4 })
  await expect(bar(page)).toHaveCount(0)
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expect(bar(page)).toHaveCount(0)
  expect(sent(/whatsapp/)).toHaveLength(0)

  await page.mouse.move(x, y)
  await page.mouse.down()
  await expect(bar(page).getByRole("timer")).toHaveText("0:01")
  await page.mouse.up()
  await expect.poll(() => sent(/send-media/).length).toBe(1)

  // Up lets go of it: it goes on by itself.
  await page.mouse.move(x, y)
  await page.mouse.down()
  await expect(bar(page).getByRole("timer")).toHaveText("0:01")
  await page.mouse.move(x, y - 100, { steps: 4 })
  await page.mouse.up()
  await bar(page).getByRole("button", { name: "Discard recording" }).click()
  await expect(bar(page)).toHaveCount(0)
  expect(sent(/send-media/)).toHaveLength(1)
})

test("a microphone that goes away stops the recording, and what was said can be sent", async ({ page }) => {
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      const stream = await open(wanted)
      const pullOut = () => stream.getTracks().forEach((track) => track.dispatchEvent(new Event("ended")))
      window.addEventListener("pull-out", pullOut, { once: true })
      return stream
    }
  })
  const sent = await openChat(page)
  await mic(page).click()
  await expect(bar(page).getByRole("timer")).toHaveText("0:01")
  await page.evaluate(() => window.dispatchEvent(new Event("pull-out")))
  await expect(bar(page)).toContainText("Microphone lost")
  await expect(bar(page).getByRole("button", { name: "Pause recording" })).toBeDisabled()
  await page.getByRole("button", { name: "Send voice message" }).click()
  await expect.poll(() => sent(/send-media/).length).toBe(1)
  await expect(bar(page)).toHaveCount(0)
})

test("a voice message that fails is kept, and can be sent again", async ({ page }) => {
  const sent = await openChat(page, { once: /whatsapp\/media$/ })
  await mic(page).focus()
  await page.keyboard.press("Enter")
  await expect(bar(page).getByRole("timer")).toHaveText("0:01")
  await page.getByRole("button", { name: "Send voice message" }).click()
  await expect(page.getByText("Voice message not sent")).toBeVisible()
  await page.getByRole("button", { name: "Send again" }).click()
  await expect(page.getByText("Voice message not sent")).toHaveCount(0)
  await expect.poll(() => sent(/send-media/).length).toBe(1)
})

test("stickers: one from the tray, and one made from a photo", async ({ page }) => {
  const sent = await openChat(page)
  await page.getByRole("button", { name: "Insert emoji" }).click()
  await page.getByRole("tab", { name: "Stickers" }).click()
  await page.getByRole("button", { name: "Send sticker" }).click()
  await expect.poll(() => sent(/r6\/forward/)[0]?.body).toEqual({ accountId: "a1", conversationIds: ["c1"] })
  await expect(page.getByRole("tab", { name: "Stickers" })).toHaveCount(0)

  await page.getByRole("button", { name: "Insert emoji" }).click()
  await page.getByRole("tab", { name: "Stickers" }).click()
  await page.getByLabel("Photo for a sticker").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PIXEL })
  await expect.poll(() => sent(/send-media/)[0]?.body).toMatchObject({ type: "sticker", mediaId: "up1" })
  expect(sent(/whatsapp\/media$/)[0].raw).toContain("WEBP")
})

test("a location: from a link, from here, and one sent before", async ({ page }) => {
  const sent = await openChat(page)
  await attach(page, "Location")
  const where = page.getByLabel("Google Maps link, or latitude and longitude")
  await where.fill("https://maps.app.goo.gl/abc")
  await expect(page.getByText("A short link hides the place")).toBeVisible()
  await expect(page.getByRole("button", { name: "Send location" })).toBeDisabled()
  await page.getByRole("button", { name: "Use where I am now" }).click()
  await expect(where).toHaveValue("24.592600, 72.715600")
  await page.getByRole("button", { name: "Sample Shop" }).click()
  await page.getByRole("button", { name: "Send location" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(sent(/send-location/)[0].body).toMatchObject({ latitude: 24.5926, longitude: 72.7156, name: "Sample Shop", address: "1 Lake Road" })
})

test("a contact card: picked from the contacts, or refused with the reason", async ({ page }) => {
  const sent = await openChat(page, { once: /send-contact/ })
  await attach(page, "Contact")
  const dialog = page.getByRole("dialog", { name: "Send a contact" })
  await expect(dialog.getByRole("button", { name: "Send contact" })).toBeDisabled()
  await dialog.getByRole("button", { name: /Sample Meera/ }).click()
  await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Sample Meera")
  await dialog.getByRole("button", { name: "Send contact" }).click()
  await expect(dialog.getByRole("alert")).toContainText("Sample failure")
  await dialog.getByRole("button", { name: "Send contact" }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent(/send-contact/)[0].body).toMatchObject({ name: "Sample Meera", phone: expect.stringMatching(/^\d+$/), onWhatsapp: true })
})

test("a photo from the computer's camera gets a caption first", async ({ page }) => {
  const sent = await openChat(page)
  await attach(page, "Camera")
  await page.getByRole("button", { name: "Take photo" }).click()
  await expect(page.getByAltText("The photo to send")).toBeVisible()
  await page.getByLabel("Caption (optional)").fill("The blue one")
  await page.getByRole("button", { name: "Send", exact: true }).click()
  await expect.poll(() => sent(/send-media/)[0]?.body).toMatchObject({ type: "image", caption: "The blue one" })
})

test("a camera that goes away says so", async ({ page }) => {
  await page.addInitScript(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (wanted) => {
      const stream = await open(wanted)
      window.addEventListener("pull-out", () => stream.getTracks().forEach((track) => track.dispatchEvent(new Event("ended"))), { once: true })
      return stream
    }
  })
  await openChat(page)
  await attach(page, "Camera")
  await expect(page.getByRole("button", { name: "Take photo" })).toBeEnabled()
  await page.evaluate(() => window.dispatchEvent(new Event("pull-out")))
  await expect(page.getByRole("dialog")).toContainText("The camera was disconnected")
  await expect(page.getByRole("button", { name: "Take photo" })).toHaveCount(0)
})

test("a window about a message closes when the customer deletes it", async ({ page }) => {
  let socket: WebSocketRoute | undefined
  await openChat(page, undefined, (ws) => (socket = ws))
  await page.locator(".chat-message", { hasText: "Where are you?" }).locator(".chat-bubble").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Forward" }).click()
  const dialog = page.getByRole("dialog", { name: "Forward to" })
  await expect(dialog).toBeVisible()
  socket!.send(JSON.stringify({ type: "message_updated", conversation: { id: "c1", phoneNumberId: "pn1", contactWaId: "919800000001", lastMessagePreview: "[revoke]", lastMessageAt: ago(1) }, event: row("r2", 7, "inbound", { revoked: true }, { messageType: "revoke" }) }))
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText("Where are you?")).toHaveCount(0)
})

test("edited and deleted messages say so, and a deleted one has no menu", async ({ page }) => {
  await openChat(page)
  const bubble = (text: string) => page.locator(".chat-message", { hasText: text })
  await expect(bubble("three blue lamps")).toContainText("Edited")
  await expect(bubble("You deleted this message")).toBeVisible()
  const deleted = bubble("This message was deleted")
  await expect(deleted.getByRole("button", { name: "Message options" })).toHaveCount(0)
  await deleted.locator(".chat-bubble").click({ button: "right" })
  await expect(page.getByRole("menu")).toHaveCount(0)
  await expect(page.getByRole("link", { name: /Open in Google Maps/ })).toHaveAttribute("href", /query=24.5926,72.7156/)
  await expect(page.getByRole("link", { name: "+919800000009" })).toBeVisible()
})

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true })
  test("the bar fits, and the camera makes room for text", async ({ page }) => {
    const sent = await openChat(page)
    await expect(page.getByRole("button", { name: "Stickers" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Camera" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByRole("textbox", { name: "Message" }).fill("hello")
    await expect(page.getByRole("button", { name: "Camera" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Send message" })).toBeVisible()
    await page.getByRole("textbox", { name: "Message" }).fill("")
    await page.getByRole("button", { name: "Add to your message" }).tap()
    await expect(page.getByRole("menuitem", { name: "List to choose from" })).toBeInViewport()
    await page.keyboard.press("Escape")
    await mic(page).tap()
    await expect(bar(page).getByRole("timer")).toHaveText("0:01")
    await bar(page).getByRole("button", { name: "Discard recording" }).tap()
    await expect(bar(page)).toHaveCount(0)
    expect(sent(/whatsapp/)).toHaveLength(0)
  })
})
