import { test, expect, type Page } from "@playwright/test"
import { COMPETITORS, CONVERSZIO, formatInr, monthlyTotal } from "../../lib/savings"

/**
 * Public landing page (app/page.tsx). Runs against the frontend alone: the
 * signup CTAs only navigate to /login, nothing is posted.
 */


/**
 * Navigate and wait for hydration: until then React has no handlers attached
 * and clicks are silently lost (flaky under a loaded dev server). The theme
 * toggle flips `data-ready` once mounted, and the page hydrates as one root.
 */
async function gotoReady(page: Page, url: string) {
  await page.goto(url, { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("button", { name: /switch light or dark theme/i })).toHaveAttribute("data-ready", "true", {
    timeout: 20_000,
  })
}

/** Hold the scripts back, as on a slow phone: the HTML is up, React isn't. */
async function holdScripts(page: Page) {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/_next/static/**/*.js", async (route) => {
    await held
    await route.continue()
  })
  return release
}

const VIEWPORTS = [
  { name: "phone", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "laptop", width: 1280, height: 800 },
]

for (const vp of VIEWPORTS) {
  test.describe(`landing @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    test("never scrolls sideways", async ({ page }) => {
      await page.goto("/")
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
    })

    test("phone mockups fit on screen", async ({ page }) => {
      // Regression: the swipeable use-case pills widened the grid track and
      // pushed the phone half off-screen. The page clips sideways overflow, so
      // the scrollWidth check above can't see this — measure the phones.
      await page.goto("/")
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll(".lp-wa-wall")]
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => {
            const r = el.getBoundingClientRect()
            return { left: r.left, right: r.right }
          }),
      )
      expect(boxes.length).toBeGreaterThan(0)
      for (const b of boxes) {
        expect(b.left).toBeGreaterThanOrEqual(0)
        expect(b.right).toBeLessThanOrEqual(vp.width)
      }
    })

    test("email field keeps a usable height", async ({ page }) => {
      // Regression: `flex-1` inside the stacked (column) layout collapsed it to ~21px on phones.
      await page.goto("/")
      const box = await page.getByRole("textbox", { name: "Email address" }).first().boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    })
  })
}

test("defaults to light, even when the system prefers dark", async ({ page }) => {
  // Brand guide: white is the primary canvas, so dark is opt-in only.
  await page.emulateMedia({ colorScheme: "dark" })
  await gotoReady(page, "/")
  expect(await page.evaluate(() => document.documentElement.dataset.lpTheme)).toBe("light")
})

test("theme toggle switches and remembers light/dark", async ({ page }) => {
  await gotoReady(page, "/")
  const theme = () => page.evaluate(() => document.documentElement.dataset.lpTheme)
  const before = await theme()
  await page.getByRole("button", { name: /switch light or dark theme/i }).click()
  // The switch runs inside a view transition, whose update callback is async.
  await expect.poll(theme).not.toBe(before)
  const after = await theme()
  await page.reload({ waitUntil: "domcontentloaded" })
  expect(await page.evaluate(() => document.documentElement.dataset.lpTheme)).toBe(after)
})

test("plan cards show prices and follow the billing period", async ({ page }) => {
  await gotoReady(page, "/#pricing")
  const growth = page.getByRole("article", { name: "Growth", exact: true })
  await expect(growth.getByText("₹2,999", { exact: true })).toBeVisible()
  await page.getByRole("radio", { name: /yearly/i }).check({ force: true })
  await expect(growth.getByText("₹2,399", { exact: true })).toBeVisible()
  await expect(growth.getByText("₹28,788 once a year, before GST")).toBeVisible()
  await growth.getByRole("link", { name: /start free trial/i }).click()
  await expect(page).toHaveURL(/\/login\?mode=signup/)
})

test("what a visitor enters before the page finishes loading still counts", async ({ page }) => {
  const release = await holdScripts(page)
  await page.goto("/", { waitUntil: "commit" })
  await page.locator("#pricing label", { hasText: "Yearly" }).click()
  await page.getByLabel("1 · Your business name").fill("Chai Point")
  await page.getByRole("textbox", { name: "Email address" }).first().fill("founder@example.com")
  release()
  const growth = page.getByRole("article", { name: "Growth", exact: true })
  await expect(growth.getByText("₹2,399", { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByLabel("1 · Your business name")).toHaveValue("Chai Point")
  await page.getByRole("button", { name: /get started/i }).first().click()
  await expect(page).toHaveURL(/email=founder%40example\.com/)
})

test("signup works even when pressed before the page finishes loading", async ({ page }) => {
  await holdScripts(page)
  await page.goto("/", { waitUntil: "commit" })
  await page.getByRole("textbox", { name: "Email address" }).first().fill("founder@example.com")
  await page.getByRole("button", { name: /get started/i }).first().click()
  await expect(page).toHaveURL(/\/login\?mode=signup&email=founder%40example\.com/)
})

test("sign-in details filled before the page finishes loading are sent", async ({ page }) => {
  const sent: unknown[] = []
  await page.route("**/auth/login**", async (route) => {
    const cors = {
      "access-control-allow-origin": new URL(page.url()).origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
    }
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postDataJSON())
    return route.fulfill({ status: 401, headers: cors, json: { message: "Sample refusal" } })
  })
  const release = await holdScripts(page)
  await page.goto("/login", { waitUntil: "commit" })
  await page.locator("#email").fill("founder@example.com")
  await page.locator("#password").fill("sample-value")
  // Enter this early must not reload the page and wipe what was typed.
  await page.locator("#password").press("Enter")
  await expect(page.locator("#password")).toHaveValue("sample-value")
  release()
  await page.locator("form button[type=submit]").click({ timeout: 20_000 })
  await expect.poll(() => sent[0]).toMatchObject({ email: "founder@example.com", password: "sample-value" })
  // Whatever happens this early, the password never reaches the address.
  expect(page.url()).not.toContain("sample-value")
})

test("coming back from signup leaves the billing switch working", async ({ page }) => {
  await gotoReady(page, "/#pricing")
  const growth = page.getByRole("article", { name: "Growth", exact: true })
  const yearly = page.locator("#pricing label", { hasText: "Yearly" })
  await yearly.click()
  await growth.getByRole("link", { name: /start free trial/i }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.goBack()
  await expect(page.getByRole("button", { name: /switch light or dark theme/i })).toHaveAttribute("data-ready", "true")
  await yearly.click()
  await expect(growth.getByText("₹2,399", { exact: true })).toBeVisible()
})

test("compares the cost with other tools, with nothing to fill in", async ({ page }) => {
  await gotoReady(page, "/#pricing")
  const others = COMPETITORS.map((c) => monthlyTotal(c, 10_000))
  const total = page.getByRole("row", { name: /total for 10,000 marketing messages/i })
  await expect(total).toContainText(formatInr(monthlyTotal(CONVERSZIO, 10_000)))
  await expect(total).toContainText(`${formatInr(Math.min(...others))} to ${formatInr(Math.max(...others))}`)
  await expect(page.locator("#pricing input:not([type=radio])")).toHaveCount(0)
})

test("hero signup hands the email to the signup form", async ({ page }) => {
  await gotoReady(page, "/")
  await expect(page.getByText("30-day free trial, no card needed.").first()).toBeVisible()
  await page.getByRole("textbox", { name: "Email address" }).first().fill("founder@example.com")
  await page.getByRole("button", { name: /get started/i }).first().click()
  await expect(page).toHaveURL(/\/login\?mode=signup&email=founder%40example\.com/)
  // Cold dev compile of /login can outlast the default 5s before it hydrates.
  await expect(page.locator("#signup-email")).toHaveValue("founder@example.com", { timeout: 15_000 })
})

test("FAQ answers the markup question", async ({ page }) => {
  await gotoReady(page, "/#faq")
  await page.getByRole("button", { name: "If there's no markup, how does Converszio make money?" }).click()
  await expect(page.getByRole("log").getByText(/We never take a cut of your messages/)).toBeVisible()
})

test("playground sends a campaign as the visitor's business", async ({ page }) => {
  await gotoReady(page, "/#try")
  await page.getByLabel("1 · Your business name").fill("Chai Point")
  await page.getByRole("radio", { name: /cart reminder/i }).click()
  const phone = page.locator("#try .lp-wa-wall")
  await expect(phone.getByText(/you left something at Chai Point/)).toBeVisible()
  // The chat plays to the customer's reply, then the signup offer appears.
  // Hidden with opacity (which Playwright counts as visible) until then, so wait on the state itself.
  await expect(page.locator('#try [data-done="true"]')).toBeAttached({ timeout: 15_000 })
  await page.locator("#try").getByRole("textbox", { name: "Email address" }).fill("owner@example.com")
  await page.getByRole("button", { name: /send this for real/i }).click()
  await expect(page).toHaveURL(/\/login\?mode=signup&email=owner%40example\.com/)
})

test("typing the secret word starts the easter egg", async ({ page }) => {
  await gotoReady(page, "/")
  await page.locator("body").click({ position: { x: 5, y: 300 } })
  await page.keyboard.type("hello")
  await expect(page.getByText(/you found the secret/i)).toBeVisible()
})

test("names no festival, so the page never goes out of date", async ({ page }) => {
  const html = await (await page.request.get("/")).text()
  expect(html).not.toMatch(/diwali|🪔/i)
})

test("privacy notice is public", async ({ page }) => {
  await page.goto("/privacy")
  await expect(page.getByRole("heading", { name: /privacy policy/i })).toBeVisible()
})

test("every word is readable before any script runs", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: test.info().project.use.baseURL })
  const page = await context.newPage()
  await page.goto("/")
  // Past the hero chat's entrance, which is CSS only.
  await page.waitForTimeout(2000)
  const faint = await page.locator("main :is(h1, h2, h3, p, li, dt, dd)").evaluateAll((els) =>
    els
      .filter((el) => (el as HTMLElement).offsetParent && !el.closest("[inert], details:not([open]), [role=tab]"))
      .filter((el) => {
        for (let e: Element | null = el; e; e = e.parentElement) if (Number(getComputedStyle(e).opacity) < 0.99) return true
        return false
      })
      .map((el) => el.textContent?.slice(0, 60)),
  )
  expect(faint).toEqual([])
  await expect(page.locator("#use-cases .lp-wa-wall").getByText(/your appointment with Dr\. Mehta/i)).toBeVisible()
  await context.close()
})

test("nothing on the page keeps moving by itself", async ({ page }) => {
  await gotoReady(page, "/")
  const endless = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().iterations === Infinity)
      .map((a) => (a as CSSAnimation).animationName),
  )
  expect(endless).toEqual([])
})

test("signup says it is opening, and is usable again after going back", async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await gotoReady(page, "/")
  await page.route("**/login?mode=signup*", async (route) => {
    await held
    await route.continue()
  })
  const hero = page.getByRole("button", { name: /get started/i }).first()
  // Playwright can't look at a page that is on its way out, so the page notes
  // what its own button said.
  await hero.evaluate((button) => {
    new MutationObserver(() => sessionStorage.setItem("button-said", button.textContent ?? "")).observe(button, {
      subtree: true,
      childList: true,
      characterData: true,
    })
  })
  await hero.click({ noWaitAfter: true })
  setTimeout(release, 1000)
  await expect(page).toHaveURL(/\/login\?mode=signup/)
  expect(await page.evaluate(() => sessionStorage.getItem("button-said"))).toBe("Opening…")
  await page.goBack()
  await expect(hero).toBeVisible()
})

test.describe("demo on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test("shows the result and the signup box under the chat", async ({ page }) => {
    await gotoReady(page, "/")
    await page.getByRole("link", { name: /try a campaign first/i }).click()
    await expect(page).toHaveURL(/#try$/)
    await page.getByRole("button", { name: /send it to priya/i }).click()
    const result = page.locator('#try [data-done="true"]')
    await expect(result).toBeAttached({ timeout: 15_000 })
    const chat = await page.locator("#try .lp-wa-wall").boundingBox()
    const box = await result.boundingBox()
    expect(box!.y).toBeGreaterThan(chat!.y + chat!.height)
    await expect(result.getByText("Replied")).toBeInViewport()
  })
})
