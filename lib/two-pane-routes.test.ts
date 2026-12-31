import { describe, expect, it } from "vitest"
import { isOpenItem, isTwoPane } from "./two-pane-routes"

describe("two-pane routes", () => {
  it("knows the pages with a list beside what is open", () => {
    for (const path of ["/dashboard/chat", "/dashboard/contacts/k1", "/dashboard/whatsapp/a1/templates", "/dashboard/templates"]) {
      expect(isTwoPane(path), path).toBe(true)
    }
    for (const path of ["/dashboard", "/dashboard/whatsapp", "/dashboard/whatsapp/a1", "/dashboard/linkspage", null]) {
      expect(isTwoPane(path), String(path)).toBe(false)
    }
  })

  it("tells an open item from the list alone", () => {
    for (const path of ["/dashboard/chat/c1", "/dashboard/segments/new", "/dashboard/whatsapp/a1/templates/t1/edit"]) {
      expect(isOpenItem(path), path).toBe(true)
    }
    for (const path of ["/dashboard/chat", "/dashboard/chat/", "/dashboard/whatsapp/a1/templates", "/dashboard/drips/d1", null]) {
      expect(isOpenItem(path), String(path)).toBe(false)
    }
  })
})
