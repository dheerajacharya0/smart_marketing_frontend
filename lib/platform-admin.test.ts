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
    expect(isPlatformAdminOnlyRoute("/dashboard/integrations/shopify")).toBe(true)
  })

  it("matches whole path segments only", () => {
    for (const p of ["/administrator", "/admins", "/dashboard", "/dashboard/ads", "/dashboard/revenuex"]) {
      expect(isPlatformAdminOnlyRoute(p)).toBe(false)
    }
  })
})
