import { expect, test, type Page, type WebSocketRoute } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

const row = (id: string, body: string, secondsAgo = 0) => ({
  id, waMessageId: `wa-${id}`, direction: "outbound", status: "accepted", payload: { body }, receivedAt: new Date(Date.now() - secondsAgo * 1000).toISOString(),
})

/** Opens the chat; the test decides when a send is answered and what comes over the socket. */
async function openChat(page: Page) {
  await useSampleApi(page)
  const stored: object[] = [row("old", "Hello there", 120)]
  const answers: ((id: string) => void)[] = []
  let socket: WebSocketRoute | undefined
  await page.routeWebSocket(/\/ws\?/, (ws) => void (socket = ws))
  await page.route(/localhost:3000\/(chat\/conversations\/c1\/messages|whatsapp\/send)/, async (route) => {
    const request = route.request()
    if (request.method() === "OPTIONS") return route.fallback()
    const headers = { "access-control-allow-origin": request.headers()["origin"] ?? "*", "access-control-allow-credentials": "true" }
    if (request.method() !== "POST") return route.fulfill({ headers, json: [...stored].reverse() })
    const id = await new Promise<string>((done) => answers.push(done))
    return route.fulfill({ headers, json: { messageId: `wa-${id}`, deliveryStatus: "accepted" } })
  })
  await page.goto("/dashboard/chat/c1")
  await expect(page.getByText("Hello there")).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => !!socket).toBe(true)
  return {
    type: async (text: string) => {
      await page.getByRole("textbox", { name: /message/i }).last().fill(text)
      await page.keyboard.press("Enter")
    },
    /** The backend saves it and tells every open screen, before it answers the send. */
    saved: (id: string, body: string) => {
      const event = row(id, body)
      stored.push(event)
      socket!.send(JSON.stringify({ type: "message", conversation: { id: "c1", phoneNumberId: "pn1" }, event }))
    },
    answer: async (id: string) => {
      await expect.poll(() => answers.length).toBeGreaterThan(0)
      answers.shift()!(id)
    },
    waiting: () => expect.poll(() => answers.length).toBe(1),
    bubbles: (text: string) => page.locator(".chat-message").filter({ hasText: text }),
  }
}

test("a sent message is there once, all the way", async ({ page }) => {
  const chat = await openChat(page)
  await chat.type("On its way")
  await expect(chat.bubbles("On its way")).toHaveCount(1)
  await chat.bubbles("On its way").evaluate((el) => ((el as HTMLElement).dataset.first = "yes"))
  // Counts at every change on screen, however short.
  await page.evaluate(() => {
    const count = () => {
      const now = [...document.querySelectorAll(".chat-message")].filter((el) => el.textContent?.includes("On its way")).length
      const w = window as unknown as { most: number; least: number }
      w.most = Math.max(w.most ?? now, now)
      w.least = Math.min(w.least ?? now, now)
    }
    count()
    new MutationObserver(count).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  await chat.waiting()
  chat.saved("new", "On its way")
  await expect(page.locator('[data-message-id="new"]')).toHaveCount(1)
  await page.waitForTimeout(200)
  await chat.answer("new")
  await page.waitForTimeout(500)
  await expect(chat.bubbles("On its way")).toHaveCount(1)
  expect(await page.evaluate(() => { const w = window as unknown as { most: number; least: number }; return [w.least, w.most] })).toEqual([1, 1])
  // The same bubble, not a new one that fades in again.
  await expect(chat.bubbles("On its way")).toHaveAttribute("data-first", "yes")
})

test("the same words sent twice stay two messages", async ({ page }) => {
  const chat = await openChat(page)
  await chat.type("ok")
  await chat.type("ok")
  const both = page.locator(".chat-message").filter({ hasText: /^ok/ })
  await expect(both).toHaveCount(2)
  await chat.waiting()
  // This time the answer comes first.
  await chat.answer("a")
  await chat.waiting()
  chat.saved("a", "ok")
  await page.waitForTimeout(200)
  await expect(both).toHaveCount(2)
  chat.saved("b", "ok")
  await page.waitForTimeout(200)
  await expect(both).toHaveCount(2)
  await chat.answer("b")
  await page.waitForTimeout(400)
  await expect(both).toHaveCount(2)
  await expect(page.locator('[data-message-id="a"], [data-message-id="b"]')).toHaveCount(2)
})

test("a teammate's other words don't take the place of ours", async ({ page }) => {
  const chat = await openChat(page)
  await chat.type("From me")
  await chat.waiting()
  chat.saved("mate", "From a teammate")
  await expect(chat.bubbles("From a teammate")).toHaveCount(1)
  await expect(chat.bubbles("From me")).toHaveCount(1)
})
