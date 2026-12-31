import { existsSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { NAV_SECTIONS, SETUP_LINKS, sectionFor, showsSectionTabs } from "./nav"

const all = [...NAV_SECTIONS.flatMap((s) => s.pages), ...SETUP_LINKS].map((p) => p.href)

describe("navigation", () => {
  it("keeps every page the old 19-item menu had", () => {
    const before = [
      "/dashboard", "/dashboard/chat", "/dashboard/calls", "/dashboard/contacts", "/dashboard/segments",
      "/dashboard/links", "/dashboard/campaigns", "/dashboard/templates", "/dashboard/drips",
      "/dashboard/automation", "/dashboard/flows", "/dashboard/whatsapp-flows", "/dashboard/revenue",
      "/dashboard/ads", "/dashboard/integrations", "/dashboard/api-usage", "/dashboard/notifications",
      "/dashboard/whatsapp", "/admin/accounts", "/dashboard/docs",
    ]
    expect(before.filter((href) => !all.includes(href))).toEqual([])
  })

  it("links only to pages that exist, each once", () => {
    expect(all.filter((href) => !existsSync(join(process.cwd(), "app", href, "page.tsx")))).toEqual([])
    expect(new Set(all).size).toBe(all.length)
  })

  it("puts deep pages in their section", () => {
    expect(sectionFor("/dashboard/contacts/123")?.id).toBe("inbox")
    expect(sectionFor("/dashboard/flows/1/edit")?.id).toBe("automate")
    expect(sectionFor("/dashboard/whatsapp/acc/templates")?.id).toBe("campaigns")
    expect(sectionFor("/dashboard/whatsapp/acc/templates/t1")?.id).toBe("campaigns")
    expect(sectionFor("/dashboard/whatsapp")).toBeNull()
    expect(sectionFor("/dashboard")?.id).toBe("home")
  })

  it("shows tabs on a section's own pages only", () => {
    expect(showsSectionTabs("/dashboard/contacts")).toBe(true)
    expect(showsSectionTabs("/dashboard/whatsapp/acc/templates")).toBe(true)
    expect(showsSectionTabs("/dashboard/whatsapp/acc/templates/t1/edit")).toBe(false)
    expect(showsSectionTabs("/dashboard/contacts/123")).toBe(false)
    expect(showsSectionTabs("/dashboard/ai")).toBe(false)
    expect(showsSectionTabs("/dashboard/settings")).toBe(false)
  })
})
