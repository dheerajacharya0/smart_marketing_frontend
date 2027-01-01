import { describe, expect, it } from "vitest"
import { isOpenItem, isTwoPane, isWideItem } from "./two-pane-routes"

describe("two-pane routes", () => {
  it("knows the pages with a list beside what is open", () => {
    for (const path of ["/dashboard/chat", "/dashboard/contacts/k1", "/dashboard/whatsapp/a1/templates", "/dashboard/templates", "/dashboard/automation", "/dashboard/whatsapp-flows/wf1"]) {
      expect(isTwoPane(path), path).toBe(true)
    }
    for (const path of ["/dashboard", "/dashboard/whatsapp", "/dashboard/whatsapp/a1", "/dashboard/linkspage", null]) {
      expect(isTwoPane(path), String(path)).toBe(false)
    }
  })

  it("tells an open item from the list alone", () => {
    for (const path of ["/dashboard/chat/c1", "/dashboard/segments/new", "/dashboard/whatsapp/a1/templates/t1/edit", "/dashboard/drips/d1/enrollments"]) {
      expect(isOpenItem(path), path).toBe(true)
    }
    for (const path of ["/dashboard/chat", "/dashboard/chat/", "/dashboard/whatsapp/a1/templates", "/dashboard/drips", "/dashboard/settings/team", null]) {
      expect(isOpenItem(path), String(path)).toBe(false)
    }
  })

  it("gives only the chatbot and follow-up builders the whole width", () => {
    for (const path of ["/dashboard/flows/new", "/dashboard/flows/f1/edit", "/dashboard/drips/new", "/dashboard/drips/d1/edit"]) {
      expect(isWideItem(path), path).toBe(true)
    }
    for (const path of ["/dashboard/flows", "/dashboard/flows/f1", "/dashboard/flows/start", "/dashboard/automation/r1/edit", null]) {
      expect(isWideItem(path), String(path)).toBe(false)
    }
  })
})
