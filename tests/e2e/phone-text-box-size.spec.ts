import { expect, test } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

/** An iPhone zooms the page when a text box under 16px is tapped, upright or sideways. */

const PAGES = ["/", "/login?mode=signup", "/dashboard/contacts", "/dashboard/segments/new", "/dashboard/chat/c1", "/dashboard/settings/plan", "/dashboard/drips/new"]

for (const [held, viewport] of [["upright", { width: 390, height: 844 }], ["sideways", { width: 844, height: 390 }]] as const) {
  test.describe(`held ${held}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true })
    for (const path of PAGES) {
      test(`${path} has no text box an iPhone would zoom into`, async ({ page }) => {
        await useSampleApi(page)
        await page.goto(path)
        await expect(page.locator("input:visible, textarea:visible").first()).toBeVisible({ timeout: 20_000 })
        await page.waitForLoadState("networkidle")
        expect(await page.evaluate(() =>
          [...document.querySelectorAll("input, textarea, select")]
            .filter((box) => parseFloat(getComputedStyle(box).fontSize) < 16)
            .map((box) => box.outerHTML.slice(0, 120))
        )).toEqual([])
      })
    }
  })
}
