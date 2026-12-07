// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

const getScopes = vi.fn()
vi.mock("@/services/api", async (orig) => ({
  ...(await orig<typeof import("@/services/api")>()),
  getAdminTokenScopes: (...a: unknown[]) => getScopes(...a),
}))

import { TokenCheck } from "./token-check"
import { ApiError, isBusinessListingRefused, isFacebookReconnectError } from "@/services/api"

afterEach(() => {
  cleanup()
  getScopes.mockReset()
})

describe("TokenCheck", () => {
  it("shows each permission, flagging the missing one", async () => {
    getScopes.mockResolvedValue({
      accountId: "acc-1",
      accountName: "Converszio System User",
      needsReauth: false,
      checked: true,
      valid: true,
      appMatches: true,
      tokenType: "SYSTEM_USER",
      expiresAt: null,
      allScopes: ["whatsapp_business_management", "whatsapp_business_messaging"],
      permissions: [
        { scope: "whatsapp_business_management", usedFor: "Numbers", granted: true, targetIds: ["4518"] },
        { scope: "whatsapp_business_messaging", usedFor: "Sending", granted: true, targetIds: [] },
        { scope: "business_management", usedFor: "Listing businesses", granted: false, targetIds: [] },
      ],
    })
    render(<TokenCheck accountId="acc-1" />)
    fireEvent.click(screen.getByRole("button", { name: /Check Facebook token/ }))

    expect(await screen.findByText("SYSTEM_USER")).toBeTruthy()
    expect(getScopes).toHaveBeenCalledWith("acc-1")
    expect(screen.getByText("Never expires")).toBeTruthy()
    expect(screen.getAllByLabelText("granted")).toHaveLength(2)
    expect(screen.getAllByLabelText("missing")).toHaveLength(1)
    expect(screen.getByText(/limited to 4518/)).toBeTruthy()
  })

  it("says why when it couldn't check", async () => {
    getScopes.mockResolvedValue({ accountId: "acc-1", accountName: null, needsReauth: false, checked: false, reason: "no_token" })
    render(<TokenCheck accountId="acc-1" />)
    fireEvent.click(screen.getByRole("button", { name: /Check Facebook token/ }))
    expect(await screen.findByText(/no saved Facebook token/)).toBeTruthy()
  })

  it("flags a revoked token from another app", async () => {
    getScopes.mockResolvedValue({
      accountId: "acc-1",
      accountName: null,
      needsReauth: true,
      checked: true,
      valid: false,
      appMatches: false,
      tokenType: "USER",
      expiresAt: "2026-12-01T00:00:00.000Z",
      allScopes: [],
      permissions: [],
    })
    render(<TokenCheck accountId="acc-1" />)
    fireEvent.click(screen.getByRole("button", { name: /Check Facebook token/ }))
    expect(await screen.findByText("Invalid or revoked")).toBeTruthy()
    expect(screen.getByText("Issued to another app")).toBeTruthy()
  })
})

describe("business listing refused vs reconnect", () => {
  it("code 100 on the business list is not a reconnect case", () => {
    const err = new ApiError("(#100) Missing Permission", 403, "FACEBOOK_PERMISSION_MISSING", 100)
    expect(isBusinessListingRefused(err)).toBe(true)
    expect(isFacebookReconnectError(err)).toBe(false)
  })

  it("other permission and login errors still ask to reconnect", () => {
    expect(isFacebookReconnectError(new ApiError("x", 403, "FACEBOOK_PERMISSION_MISSING", 200))).toBe(true)
    expect(isFacebookReconnectError(new ApiError("x", 401, "FACEBOOK_NOT_LINKED", 190))).toBe(true)
    expect(isBusinessListingRefused(new ApiError("x", 403, "FACEBOOK_PERMISSION_MISSING", 200))).toBe(false)
  })
})
