import { expect, test } from "@playwright/test"
import { useSampleApi } from "./support/sample-api"

// A menu that was still fading out when its dialog closed left the whole page
// dead to taps. Pages outside the inbox that have such a menu.
const pages: [path: string, trigger: RegExp, item: RegExp][] = [
  ["/dashboard/contacts", /^Actions for/, /^Edit/],
  ["/dashboard/contacts", /^Actions for/, /^Delete/],
  ["/dashboard/drips", /^(Actions|More|Options)/, /^Add people/],
  ["/dashboard/drips", /^(Actions|More|Options)/, /^Delete/],
  ["/dashboard/automation", /^Actions for/, /^Delete/],
  ["/dashboard/whatsapp-flows", /^Actions for Sample feedback/, /^Delete/],
  ["/dashboard/flows", /^(Actions|More|Options)/, /^Delete/],
  ["/dashboard/segments", /^(Actions|More|Options)/, /^Delete/],
  ["/dashboard/campaigns", /^Actions for/, /^Cancel campaign/],
  ["/dashboard/whatsapp", /^Actions for/, /^Disconnect number/],
  ["/dashboard/whatsapp/a1/templates?wabaId=w1", /^Actions for/, /^Delete/],
]
for (const [path, trigger, item] of pages) {
  test(`${path}: closing ${item.source.slice(1)} at once leaves the page working`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await useSampleApi(page)
    await page.goto(path)
    for (let round = 0; round < 3; round++) {
      await page.getByRole("button", { name: trigger }).first().click()
      await page.getByRole("menuitem", { name: item }).click()
      const dialog = page.locator("[role=dialog], [role=alertdialog]")
      await dialog.waitFor()
      await page.keyboard.press("Escape")
      await expect(dialog).toHaveCount(0)
      await expect.poll(() => page.evaluate(() => document.body.style.pointerEvents)).not.toBe("none")
    }
  })
}
