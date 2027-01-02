import { describe, expect, it } from "vitest"
import { isOpenItem, isSettings, isSheet, isTwoPane, isWideItem } from "./two-pane-routes"

describe("two-pane routes", () => {
  it("knows the pages with a list beside what is open", () => {
    for (const path of ["/dashboard", "/dashboard/", "/dashboard/chat", "/dashboard/contacts/k1", "/dashboard/whatsapp/a1/templates", "/dashboard/templates", "/dashboard/automation", "/dashboard/whatsapp-flows/wf1"]) {
      expect(isTwoPane(path), path).toBe(true)
    }
    for (const path of ["/dashboard/whatsapp/new", "/dashboard/whatsapp/a1/step-2", "/dashboard/linkspage", "/dashboard/admin/accounts", null]) {
      expect(isTwoPane(path), String(path)).toBe(false)
    }
  })

  it("tells an open item from the list alone", () => {
    for (const path of ["/dashboard/chat/c1", "/dashboard/segments/new", "/dashboard/whatsapp/a1/templates/t1/edit", "/dashboard/drips/d1/enrollments", "/dashboard/settings/team", "/dashboard/whatsapp", "/dashboard/whatsapp/a1", "/dashboard/docs/automation"]) {
      expect(isOpenItem(path), path).toBe(true)
    }
    for (const path of ["/dashboard/chat", "/dashboard/chat/", "/dashboard/whatsapp/a1/templates", "/dashboard/drips", "/dashboard/settings", "/dashboard/settings/", "/dashboard/whatsapp/new", null]) {
      expect(isOpenItem(path), String(path)).toBe(false)
    }
  })

  it("puts the list of settings beside setup and help, and not beside connecting a number", () => {
    for (const path of ["/dashboard/settings", "/dashboard/settings/plan", "/dashboard/integrations", "/dashboard/notifications", "/dashboard/api-usage", "/dashboard/profile", "/dashboard/docs", "/dashboard/glossary", "/dashboard/support", "/dashboard/users", "/dashboard/whatsapp", "/dashboard/whatsapp/a1/"]) {
      expect(isSettings(path), path).toBe(true)
      expect(isTwoPane(path), path).toBe(true)
      expect(isSheet(path), path).toBe(false)
    }
    for (const path of ["/dashboard/whatsapp/new", "/dashboard/whatsapp/new/", "/dashboard/whatsapp/a1/step-1", "/dashboard/whatsapp/a1/templates", "/dashboard/whatsapp-flows", "/dashboard/supporting", "/dashboard", null]) {
      expect(isSettings(path), String(path)).toBe(false)
    }
  })

  it("knows the pages of figures", () => {
    for (const path of ["/dashboard/results", "/dashboard/ads", "/dashboard/revenue", "/dashboard/ai", "/dashboard/more"]) {
      expect(isSheet(path), path).toBe(true)
    }
    for (const path of ["/dashboard", "/dashboard/chat", "/dashboard/settings", "/dashboard/airy", "/login", null]) {
      expect(isSheet(path), String(path)).toBe(false)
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
