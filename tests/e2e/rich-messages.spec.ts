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
  row("r1", 8, "inbound", { type: "audio", audio: { id: "vo1", voice: true } }, { messageType: "audio" }),
  row("r0", 9, "inbound", { type: "text", text: { body: "Is it this one? https://lamps.example/blue" } }),
]

/** Opens the chat; gives what is posted to the backend. */
async function openChat(page: Page, fail?: { once: RegExp }, onSocket?: (ws: WebSocketRoute) => void) {
  await useSampleApi(page)
  await page.route(/tile\.openstreetmap\.org/, (route) => route.fulfill({ contentType: "image/png", body: PIXEL }))
  await page.route(/photon\.komoot\.io/, (route) => {
    const near = new URL(route.request().url()).pathname === "/reverse"
    const place = (name: string, id: number) => ({
      properties: { osm_type: "N", osm_id: id, osm_key: "amenity", name, housenumber: "4", street: "Lake Road", city: "Sampleton" },
      geometry: { coordinates: [72.716, 24.5931] },
    })
    return route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { features: [near ? place("Sample Cafe", 1) : place("Sample Palace", 2)] } })
  })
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
      if (pathname.endsWith("/r1/transcript")) return route.fulfill({ headers, json: { transcript: "Two blue lamps, please" } })
      sent.push({ path: pathname, raw, body: raw.startsWith("{") ? JSON.parse(raw) : {} })
      if (pathname === "/whatsapp/media") return route.fulfill({ headers, json: { id: "up1" } })
      if (pathname.endsWith("/forward")) return route.fulfill({ headers, json: [{ conversationId: "c1", sent: true }] })
      return route.fulfill({ headers, json: { messageId: `wa-new${sent.length}`, deliveryStatus: "accepted" } })
    }
    if (pathname.endsWith("/r0/link-preview")) {
      return route.fulfill({ headers, json: { preview: { url: "https://lamps.example/blue", title: "The blue lamp", description: "Hand made", site: "lamps.example", image: `data:image/png;base64,${PIXEL.toString("base64")}` } } })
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
  await expect(player.getByText("This browser can't play it")).toHaveCount(0)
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

test("a location: from here, from what is near, and from where the pin was moved", async ({ page }) => {
  const sent = await openChat(page)
  const dialog = page.getByRole("dialog", { name: "Send location" })
  await attach(page, "Location")
  await expect(dialog.getByText("Nearby places")).toBeVisible()
  await dialog.getByRole("button", { name: /Send your current location/ }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => sent(/send-location/)[0]?.body).toMatchObject({ latitude: 24.5926, longitude: 72.7156 })
  expect(sent(/send-location/)[0].body).not.toHaveProperty("name")

  await attach(page, "Location")
  await dialog.getByRole("button", { name: /Sample Cafe/ }).click()
  await expect.poll(() => sent(/send-location/)[1]?.body).toMatchObject({ latitude: 24.5931, longitude: 72.716, name: "Sample Cafe", address: "4 Lake Road, Sampleton" })
  await expect(dialog).toHaveCount(0)

  await attach(page, "Location")
  await expect(dialog.getByRole("button", { name: /Send your current location/ })).toBeVisible()
  await expect(dialog.getByRole("button", { name: /Send this location/ })).toHaveCount(0)
  const map = (await dialog.getByRole("application").boundingBox())!
  await page.mouse.move(map.x + 150, map.y + 90)
  await page.mouse.down()
  await page.mouse.move(map.x + 50, map.y + 90, { steps: 4 })
  await page.mouse.up()
  await dialog.getByRole("button", { name: /Send this location/ }).click()
  await expect.poll(() => sent(/send-location/).length).toBe(3)
  const moved = sent(/send-location/)[2].body as { latitude: number; longitude: number }
  // A hundred pixels east at zoom 16.
  expect(moved.longitude - 72.7156).toBeCloseTo((100 * 360) / (256 * 2 ** 16), 4)
  expect(moved.latitude).toBeCloseTo(24.5926, 4)
})

test("a location: searched for, pasted as a link, one sent before, and a refusal", async ({ page }) => {
  const sent = await openChat(page, { once: /send-location/ })
  const dialog = page.getByRole("dialog", { name: "Send location" })
  await attach(page, "Location")
  const search = dialog.getByRole("searchbox")
  // Shared from a phone: the short link leads to a long one, with numbers or only a name.
  const leads: Record<string, string> = { spot: "https://www.google.com/maps/place/Sample+Fort/@24.7,72.8,17z", name: "https://www.google.com/maps/place/Sample+Palace,+Sampleton/data=!4m2" }
  await page.route(/localhost:3000\/chat\/map-link/, (route) => {
    const url = leads[new URL(route.request().url()).searchParams.get("url")!.split("/").pop()!]
    const headers = { "access-control-allow-origin": route.request().headers()["origin"] ?? "*", "access-control-allow-credentials": "true" }
    return route.fulfill(url ? { headers, json: { url } } : { status: 400, headers, json: { message: "Sample failure" } })
  })
  await search.fill("https://maps.app.goo.gl/gone")
  await expect(dialog.getByText("Couldn't find the place in that link")).toBeVisible()
  await search.fill("https://maps.app.goo.gl/spot")
  await expect(dialog.getByRole("button", { name: /Sample Fort/ })).toBeVisible()
  await search.fill("Sample Palace https://maps.app.goo.gl/name")
  await expect(dialog.getByRole("button", { name: /Sample Palace/ })).toBeVisible()
  await expect(dialog.getByRole("link", { name: /Find it on Google Maps/ })).toHaveAttribute("href", /query=Sample\+Palace/)
  await search.fill("24.6, 72.7")
  await expect(dialog.getByRole("button", { name: /Send this place/ })).toBeVisible()
  await search.fill("palace")
  await dialog.getByRole("button", { name: /Sample Palace/ }).click()
  await expect(dialog.getByRole("alert")).toContainText("Sample failure")
  await dialog.getByRole("button", { name: /Sample Palace/ }).click()
  await expect.poll(() => sent(/send-location/)[0]?.body).toMatchObject({ name: "Sample Palace" })
  await expect(dialog).toHaveCount(0)

  await attach(page, "Location")
  await dialog.getByRole("button", { name: /Sample Shop/ }).click()
  await expect.poll(() => sent(/send-location/)[1]?.body).toMatchObject({ latitude: 24.5926, longitude: 72.7156, name: "Sample Shop", address: "1 Lake Road" })
})

test("a location still goes out when the place service is down", async ({ page }) => {
  const sent = await openChat(page)
  await page.route(/photon\.komoot\.io/, (route) => route.abort())
  await page.route(/tile\.openstreetmap\.org/, (route) => route.abort())
  await attach(page, "Location")
  const dialog = page.getByRole("dialog", { name: "Send location" })
  await expect(dialog.getByText("Couldn't look up places right now")).toBeVisible({ timeout: 10_000 })
  await dialog.getByRole("button", { name: /Send your current location/ }).click()
  await expect.poll(() => sent(/send-location/).length).toBe(1)
})

test("a contact card: picked, looked at, sent, or refused with the reason", async ({ page }) => {
  const sent = await openChat(page, { once: /send-contact/ })
  await attach(page, "Contact")
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Someone not on the list" }).click()
  await expect(dialog.getByRole("button", { name: "Send contact" })).toBeDisabled()
  await dialog.getByRole("button", { name: "Back to the list" }).click()
  await dialog.getByRole("button", { name: /Sample Meera/ }).click()
  await dialog.getByRole("button", { name: "Send contact" }).click()
  await expect(dialog.getByRole("alert")).toContainText("Sample failure")
  await dialog.getByRole("button", { name: "Send contact" }).click()
  await expect(dialog).toHaveCount(0)
  expect(sent(/send-contact/)[0].body).toMatchObject({ name: "Sample Meera", phone: expect.stringMatching(/^\d+$/), onWhatsapp: true })
})

test("a photo opens the device's own window, then a last look with a caption", async ({ page }) => {
  const sent = await openChat(page)
  await page.getByRole("button", { name: "Add to your message" }).click()
  const window = page.waitForEvent("filechooser")
  await page.getByRole("menuitem", { name: "Gallery" }).click()
  await (await window).setFiles({ name: "lamp.png", mimeType: "image/png", buffer: PIXEL })
  const dialog = page.getByRole("dialog", { name: "Send photo" })
  await expect(dialog.getByAltText("The photo to send")).toBeVisible()
  await dialog.getByLabel("Caption").fill("Our blue lamp")
  await dialog.getByLabel("Caption").press("Enter")
  await expect.poll(() => sent(/send-media/)[0]?.body).toMatchObject({ type: "image", mediaId: "up1", caption: "Our blue lamp" })
  await expect(dialog).toHaveCount(0)
})

test("a document keeps its name, and a file can still go from a link", async ({ page }) => {
  const sent = await openChat(page)
  await page.getByLabel("File to send").setInputFiles({ name: "Price list.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") })
  await page.getByRole("dialog", { name: "Send document" }).getByRole("button", { name: "Send", exact: true }).click()
  await expect.poll(() => sent(/send-media/)[0]?.body).toMatchObject({ type: "document", mediaId: "up1", filename: "Price list.pdf" })
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await attach(page, "File link")
  const dialog = page.getByRole("dialog", { name: "Send a file from a link" })
  await expect(dialog.getByRole("button", { name: "Send", exact: true })).toBeDisabled()
  await dialog.getByLabel("Link").fill("https://example.com/files/menu.pdf")
  await dialog.getByRole("button", { name: "Send", exact: true }).click()
  await expect.poll(() => sent(/send-media/)[1]?.body).toMatchObject({ type: "document", link: "https://example.com/files/menu.pdf", filename: "menu.pdf" })
})

test("a photo from the computer's camera gets a caption first", async ({ page }) => {
  const sent = await openChat(page)
  await attach(page, "Camera")
  await page.getByRole("button", { name: "Take photo" }).click()
  await expect(page.getByAltText("The photo to send")).toBeVisible()
  await page.getByLabel("Caption").fill("The blue one")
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
    await expect(page.getByRole("button", { name: "Insert emoji" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Camera" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByRole("textbox", { name: "Message" }).fill("hello")
    await expect(page.getByRole("button", { name: "Camera" })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Send message" })).toBeVisible()
    await page.getByRole("textbox", { name: "Message" }).fill("")
    // Emoji without the keyboard coming up over them.
    await page.getByRole("textbox", { name: "Message" }).blur()
    await page.getByRole("button", { name: "Insert emoji" }).tap()
    const thumb = page.getByRole("button", { name: /^grinning happy/ })
    await expect(thumb).toBeInViewport()
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("INPUT")
    await page.screenshot({ path: test.info().outputPath("emoji-phone.png") })
    await thumb.tap()
    await thumb.tap()
    expect(await page.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? ""))).toBe(false)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("😀😀")
    await page.getByRole("textbox", { name: "Message" }).fill("")
    await page.getByRole("button", { name: "Add to your message" }).tap()
    await expect(page.getByRole("menuitem", { name: "File link" })).toBeInViewport()
    await page.keyboard.press("Escape")
    await mic(page).tap()
    await expect(bar(page).getByRole("timer")).toHaveText("0:01")
    await bar(page).getByRole("button", { name: "Discard recording" }).tap()
    await expect(bar(page)).toHaveCount(0)
    expect(sent(/whatsapp/)).toHaveLength(0)
  })
})

test("when the place search is down, another map can be asked", async ({ page }) => {
  const sent = await openChat(page)
  await page.route(/photon\.komoot\.io/, (route) => route.abort())
  await page.route(/nominatim\.openstreetmap\.org/, (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: [{ osm_type: "node", osm_id: 1, name: "Sample Palace", display_name: "Sample Palace, Sampleton", lat: "24.5", lon: "72.7" }] }),
  )
  await attach(page, "Location")
  const dialog = page.getByRole("dialog", { name: "Send location" })
  await dialog.getByRole("searchbox").fill("sample palace")
  await dialog.getByRole("button", { name: "Search another map" }).click()
  await dialog.getByRole("button", { name: /Sample Palace/ }).click()
  await expect.poll(() => sent(/send-location/)[0]?.body).toMatchObject({ latitude: 24.5, longitude: 72.7, name: "Sample Palace", address: "Sampleton" })
})

test("a shop on no free map: sent once with its numbers, then found by name", async ({ page }) => {
  const sent = await openChat(page)
  const headers = (origin?: string) => ({ "access-control-allow-origin": origin ?? "*", "access-control-allow-credentials": "true" })
  await page.route(/photon\.komoot\.io/, (route) => route.fulfill({ headers: headers(), json: { features: [] } }))
  await page.route(/localhost:3000\/chat\/reusable/, (route) =>
    route.fulfill({ headers: headers(route.request().headers()["origin"]), json: [{ id: "p1", conversationId: "c1", content: { latitude: 24.6, longitude: 72.7, name: "Sample Hill Resort", address: "Sampleton" } }] }),
  )
  await attach(page, "Location")
  const dialog = page.getByRole("dialog", { name: "Send location" })
  const search = dialog.getByRole("searchbox")
  await search.fill("https://www.google.com/maps/place/Other+Resort,+Sampleton/data=!4m2")
  await expect(dialog.getByText("has the name of the place but not the spot")).toBeVisible()
  // The same shop's link again, now that it was sent: here is its spot.
  await search.fill("https://www.google.com/maps/place/Sample+Hill+Resort,+9+Lake+Road,+Sampleton/data=!4m2")
  await expect(dialog.getByRole("button", { name: /Sample Hill Resort/ })).toBeVisible()
  await search.fill("sample hill")
  await expect(dialog.getByRole("button", { name: /Sample Hill Resort/ })).toBeVisible()
  await expect(dialog.getByText("No place found")).toHaveCount(0)
  await search.fill("Other Resort 24.62921, 72.75601")
  await dialog.getByRole("button", { name: /Other Resort/ }).click()
  await expect.poll(() => sent(/send-location/)[0]?.body).toMatchObject({ latitude: 24.62921, longitude: 72.75601, name: "Other Resort" })
})

test("another map can be asked too when the first one doesn't have the place", async ({ page }) => {
  await openChat(page)
  const headers = { "access-control-allow-origin": "*" }
  const place = (name: string) => ({ properties: { osm_type: "N", osm_id: 7, osm_key: "shop", name }, geometry: { coordinates: [72.7, 24.5] } })
  await page.route(/photon\.komoot\.io/, (route) => route.fulfill({ headers, json: { features: [place("First Lamps")] } }))
  let more = [{ osm_type: "node", osm_id: 1, name: "Second Lamps", display_name: "Second Lamps, Sampleton", lat: "24.5", lon: "72.7" }]
  let down = false
  await page.route(/nominatim\.openstreetmap\.org/, (route) => (down ? route.abort() : route.fulfill({ headers, json: more })))
  await attach(page, "Location")
  const dialog = page.getByRole("dialog", { name: "Send location" })
  const again = dialog.getByRole("button", { name: "Search another map" })
  await dialog.getByRole("searchbox").fill("lamps")
  await expect(dialog.getByRole("button", { name: /First Lamps/ })).toBeVisible()
  await again.click()
  await expect(dialog.getByRole("button", { name: /Second Lamps/ })).toBeVisible()
  await expect(again).toHaveCount(0)
  // Nothing there: what was found first is still here to send.
  more = []
  await dialog.getByRole("searchbox").fill("first lamps")
  await again.click()
  await expect(dialog.getByText("The other map has nothing more.")).toBeVisible()
  // It failed: another try is one press away.
  down = true
  await dialog.getByRole("searchbox").fill("lamps two")
  await again.click()
  await expect(dialog.getByText("Couldn't search the other map right now.")).toBeVisible()
  down = false
  await dialog.getByRole("button", { name: "Try again" }).click()
  await expect(dialog.getByText("The other map has nothing more.")).toBeVisible()
  await expect(dialog.getByRole("button", { name: /First Lamps/ })).toBeVisible()
})

test("a voice message as text, a link's card, and any emoji", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  const sent = await openChat(page)
  const card = page.getByRole("link", { name: /The blue lamp/ })
  await expect(card).toHaveAttribute("href", "https://lamps.example/blue")
  await expect(card.locator("img")).toBeVisible()
  await page.getByRole("button", { name: "Show as text" }).click()
  await expect(page.getByText("Two blue lamps, please")).toBeVisible()

  await page.getByRole("textbox", { name: "Message" }).fill("ok!")
  await page.getByRole("textbox", { name: "Message" }).press("ArrowLeft")
  await page.getByRole("button", { name: "Insert emoji" }).click()
  await page.getByRole("searchbox", { name: "Search emoji" }).fill("india")
  await page.getByRole("button", { name: "india flag" }).click()
  await page.getByRole("searchbox", { name: "Search emoji" }).fill("")
  await page.getByRole("button", { name: "Food and drink" }).click()
  await expect(page.getByRole("button", { name: "grapes" })).toBeInViewport()
  await page.getByRole("button", { name: "grapes" }).click()
  await page.screenshot({ path: test.info().outputPath("emoji.png") })
  await page.keyboard.press("Escape")
  await expect(page.getByRole("textbox", { name: "Message" })).toBeFocused()
  await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("ok🇮🇳🍇!")
  await page.keyboard.press("Enter")
  await expect.poll(() => Buffer.from(sent(/whatsapp\/send$/)[0]?.raw ?? "", "latin1").toString()).toContain("ok🇮🇳🍇!")
  expect(errors).toEqual([])
})

test("with the map service down, a location can still go", async ({ page }) => {
  const sent = await openChat(page)
  await page.route(/openstreetmap\.org|photon\.komoot\.io/, (route) => route.abort())
  await attach(page, "Location")
  const dialog = page.getByRole("dialog", { name: "Send location" })
  await dialog.getByRole("button", { name: /Send your current location/ }).click()
  await expect.poll(() => sent(/send-location/)[0]?.body).toMatchObject({ latitude: 24.5926, longitude: 72.7156 })
})

test("with the device's location blocked, a place can still be searched and sent", async ({ page, context }) => {
  await context.clearPermissions()
  const sent = await openChat(page)
  await attach(page, "Location")
  const dialog = page.getByRole("dialog", { name: "Send location" })
  await expect(dialog.getByText(/blocking your location/)).toBeVisible()
  await dialog.getByRole("searchbox").fill("sample palace")
  await dialog.getByRole("button", { name: /Sample Palace/ }).click()
  await expect.poll(() => sent(/send-location/)[0]?.body).toMatchObject({ name: "Sample Palace" })
})
