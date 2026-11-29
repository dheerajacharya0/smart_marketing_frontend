// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { ApiError, type AdminDirectory } from "@/services/api"

/** The admin directory: who owns each account, what's connected, who never got further. */

const state: { data?: AdminDirectory; error: unknown; isLoading: boolean } = {
  data: undefined,
  error: null,
  isLoading: false,
}

vi.mock("@/hooks/use-queries", () => ({
  useAdminDirectory: () => ({ ...state, isFetching: false, refetch: vi.fn() }),
}))
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/accounts" }))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import AdminAccountsPage from "./page"

const DIRECTORY: AdminDirectory = {
  accounts: [
    {
      accountId: "acc-1",
      accountName: "Far Out Field Resort",
      type: "business",
      plan: "growth",
      needsReauth: false,
      facebookConnected: true,
      owner: { userId: "u1", email: "stay@faroutfield.test", name: "Owner", emailVerified: true },
      members: [
        { email: "frontdesk@faroutfield.test", name: "Front Desk", role: "agent" },
        { email: "manager@faroutfield.test", name: null, role: "admin" },
      ],
      numbers: [
        {
          phoneNumberId: "p1",
          wabaId: "1810499930303363",
          displayPhoneNumber: "+91 93511 26718",
          verifiedName: "Far Out",
          status: "registered",
          coexistence: true,
          qualityRating: "GREEN",
          messagingTier: null,
          connectedAt: "2026-11-29T10:00:00.000Z",
        },
        {
          phoneNumberId: "p2",
          wabaId: "w2",
          displayPhoneNumber: "+91 70000 00000",
          verifiedName: "Old",
          status: "disconnected",
          coexistence: false,
          qualityRating: "UNKNOWN",
          messagingTier: null,
          connectedAt: null,
        },
      ],
    },
    {
      accountId: "acc-2",
      accountName: null,
      type: "business",
      plan: "starter",
      needsReauth: true,
      facebookConnected: false,
      owner: { userId: "u2", email: "idle@x.test", name: null, emailVerified: false },
      members: [],
      numbers: [
        {
          phoneNumberId: "p3",
          wabaId: "w3",
          displayPhoneNumber: "+91 80000 00000",
          verifiedName: "Pending Co",
          status: "verified",
          coexistence: false,
          qualityRating: null,
          messagingTier: null,
          connectedAt: null,
        },
      ],
    },
  ],
  usersWithoutAccount: [{ userId: "u9", email: "new@signup.test", name: "New Person", emailVerified: false }],
  truncated: false,
}

beforeEach(() => {
  state.data = DIRECTORY
  state.error = null
  state.isLoading = false
})
afterEach(cleanup)

describe("AdminAccountsPage", () => {
  it("shows each account's owner, flags and numbers", () => {
    render(<AdminAccountsPage />)
    expect(screen.getByText("Far Out Field Resort")).toBeTruthy()
    expect(screen.getByText("stay@faroutfield.test").getAttribute("href")).toBe("mailto:stay@faroutfield.test")
    expect(screen.getByText("+91 93511 26718")).toBeTruthy()
    expect(screen.getByText("Business app too")).toBeTruthy()
    expect(screen.getByText("Disconnected")).toBeTruthy()
    expect(screen.getByText("2 teammates")).toBeTruthy()
    // The account that never connected says so.
    expect(screen.getByText("Unnamed account")).toBeTruthy()
    expect(screen.getByText("Facebook not connected")).toBeTruthy()
    expect(screen.getByText("Needs reconnect")).toBeTruthy()
    expect(screen.getByText("Verified, not registered")).toBeTruthy()
    expect(screen.getByText("Teammates: frontdesk@faroutfield.test (agent), manager@faroutfield.test (admin)")).toBeTruthy()
  })

  it("counts connected numbers without the disconnected one", () => {
    render(<AdminAccountsPage />)
    const tile = screen.getByText("Connected numbers").parentElement!
    expect(tile.textContent).toContain("1")
    // The verified-not-registered number is not counted as connected.
    expect(screen.getByText("Connected numbers").parentElement!.textContent).toBe("Connected numbers1")
    expect(screen.getByText("Accounts with no number").parentElement!.textContent).toBe("Accounts with no number0")
  })

  it("lists signups that never got an account", () => {
    render(<AdminAccountsPage />)
    expect(screen.getByText("Signed up, no account (1)")).toBeTruthy()
    expect(screen.getByText("new@signup.test")).toBeTruthy()
  })

  it("finds an account by its number typed without spaces", () => {
    render(<AdminAccountsPage />)
    fireEvent.change(screen.getByLabelText("Search accounts"), { target: { value: "9351126718" } })
    expect(screen.getByText("Accounts (1)")).toBeTruthy()
    expect(screen.queryByText("Unnamed account")).toBeNull()
    expect(screen.getByText("Signed up, no account (0)")).toBeTruthy()
  })

  it("finds an account by a teammate email", () => {
    render(<AdminAccountsPage />)
    fireEvent.change(screen.getByLabelText("Search accounts"), { target: { value: "frontdesk@" } })
    expect(screen.getByText("Accounts (1)")).toBeTruthy()
    expect(screen.getByText("Far Out Field Resort")).toBeTruthy()
  })

  it("says when nothing matches", () => {
    render(<AdminAccountsPage />)
    fireEvent.change(screen.getByLabelText("Search accounts"), { target: { value: "nobody-here" } })
    expect(screen.getByText("No account or connected number matches.")).toBeTruthy()
  })

  it("shows the admin gate on 403 and the error otherwise", () => {
    state.data = undefined
    state.error = new ApiError("Admin role required", 403)
    const { rerender } = render(<AdminAccountsPage />)
    expect(screen.getByText(/isn't a platform admin/)).toBeTruthy()
    state.error = new Error("boom")
    rerender(<AdminAccountsPage />)
    expect(screen.getByText("boom")).toBeTruthy()
  })

  it("warns when the list was cut off", () => {
    state.data = { ...DIRECTORY, truncated: true }
    render(<AdminAccountsPage />)
    expect(screen.getByText(/hit its size limit/)).toBeTruthy()
  })

  it("links between the admin pages", () => {
    render(<AdminAccountsPage />)
    expect(screen.getByText("Number recovery").getAttribute("href")).toBe("/admin/number-recovery")
    expect(screen.getByText("Accounts & numbers").getAttribute("aria-current")).toBe("page")
    expect(screen.getByText("← Dashboard").getAttribute("href")).toBe("/dashboard")
  })
})
