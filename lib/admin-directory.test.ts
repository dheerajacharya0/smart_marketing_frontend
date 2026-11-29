import { describe, expect, it } from "vitest"
import { accountMatches, isLiveNumber } from "./admin-directory"
import type { AdminDirectoryAccount } from "@/services/api"

const ACCOUNT: AdminDirectoryAccount = {
  accountId: "bbbbbbbb-0000-4000-8000-000000000001",
  accountName: "Far Out Field Resort",
  type: "business",
  plan: "growth",
  needsReauth: false,
  facebookConnected: true,
  owner: { userId: "u1", email: "stay@faroutfield.test", name: "Resort Owner", emailVerified: true },
  members: [{ email: "frontdesk@faroutfield.test", name: "Front Desk", role: "agent" }],
  numbers: [
    {
      phoneNumberId: "1327927453737176",
      wabaId: "1810499930303363",
      displayPhoneNumber: "+91 93511 26718",
      verifiedName: "Far Out",
      status: "registered",
      coexistence: true,
      qualityRating: "GREEN",
      messagingTier: null,
      connectedAt: "2026-11-29T10:00:00.000Z",
    },
  ],
}

describe("accountMatches", () => {
  it("matches everything on an empty query", () => {
    expect(accountMatches(ACCOUNT, "  ")).toBe(true)
  })

  it("finds a number however it was typed", () => {
    for (const q of ["9351126718", "+91 93511 26718", "919351126718", "93511-26718", "26718"]) {
      expect(accountMatches(ACCOUNT, q)).toBe(true)
    }
    expect(accountMatches(ACCOUNT, "9351199999")).toBe(false)
  })

  it("needs at least four digits before matching on the number alone", () => {
    expect(accountMatches({ ...ACCOUNT, accountName: "x", owner: null, numbers: ACCOUNT.numbers.map((n) => ({ ...n, verifiedName: null, wabaId: "w", phoneNumberId: "p" })) }, "93")).toBe(false)
  })

  it("matches email, names, business name, WABA and ids, case-insensitively", () => {
    for (const q of ["STAY@faroutfield", "resort owner", "far out field", "1810499930303363", "1327927453737176", ACCOUNT.accountId, "growth"]) {
      expect(accountMatches(ACCOUNT, q)).toBe(true)
    }
  })

  it("finds an account by a teammate, not just the owner", () => {
    expect(accountMatches(ACCOUNT, "frontdesk@")).toBe(true)
    expect(accountMatches(ACCOUNT, "front desk")).toBe(true)
  })

  it("handles an account with no owner, teammates or numbers", () => {
    const bare = { ...ACCOUNT, accountName: null, owner: null, members: [], numbers: [] }
    expect(accountMatches(bare, "anything")).toBe(false)
    expect(accountMatches(bare, ACCOUNT.accountId)).toBe(true)
  })
})

describe("isLiveNumber", () => {
  it("counts registered numbers only", () => {
    expect(isLiveNumber("registered")).toBe(true)
    expect(isLiveNumber("REGISTERED")).toBe(true)
    for (const s of ["verified", "disconnected", "pending", ""]) expect(isLiveNumber(s)).toBe(false)
  })
})
