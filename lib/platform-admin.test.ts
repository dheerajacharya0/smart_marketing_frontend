import { describe, expect, it } from "vitest"
import { isPlatformAdminOnlyRoute } from "./platform-admin"

describe("isPlatformAdminOnlyRoute", () => {
  it("hides the admin pages' nav entry from everyone but platform admins", () => {
    for (const p of ["/admin", "/admin/accounts", "/admin/number-recovery", "/admin/support"]) {
      expect(isPlatformAdminOnlyRoute(p)).toBe(true)
    }
  })

  it("keeps the mid-build dashboard pages admin-only", () => {
    expect(isPlatformAdminOnlyRoute("/dashboard/revenue")).toBe(true)
  })

  it("shows Integrations to everyone, for Google Sheets", () => {
    for (const p of ["/dashboard/integrations", "/dashboard/integrations/google"]) {
      expect(isPlatformAdminOnlyRoute(p)).toBe(false)
    }
  })

  it("matches whole path segments only", () => {
    for (const p of ["/administrator", "/admins", "/dashboard", "/dashboard/ads", "/dashboard/revenuex"]) {
      expect(isPlatformAdminOnlyRoute(p)).toBe(false)
    }
  })
})
