// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

/**
 * Admin-only navigation and the mid-build pages follow the backend role
 * (`role = 'admin'` via GET /auth/me), not an email list in the frontend env.
 */

const api = vi.hoisted(() => ({
  getMe: vi.fn(),
  getUserDataFromCookie: vi.fn(),
}))
vi.mock("@/services/api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), ...api }))

import { useIsPlatformAdmin } from "@/hooks/use-queries"
import RevenueLayout from "./layout"

function Probe() {
  const { isPlatformAdmin, resolved } = useIsPlatformAdmin()
  return <p>{resolved ? (isPlatformAdmin ? "admin" : "not admin") : "pending"}</p>
}

function wrap(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  api.getUserDataFromCookie.mockReturnValue({ id: "u1", email: "a@x.test" })
})
afterEach(cleanup)

describe("useIsPlatformAdmin", () => {
  it("is an admin when the backend says so", async () => {
    api.getMe.mockResolvedValue({ id: "u1", email: "a@x.test", name: "A", isPlatformAdmin: true })
    wrap(<Probe />)
    expect(await screen.findByText("admin")).toBeTruthy()
  })

  it("is not an admin for any other role", async () => {
    api.getMe.mockResolvedValue({ id: "u1", email: "a@x.test", name: "A", isPlatformAdmin: false })
    wrap(<Probe />)
    expect(await screen.findByText("not admin")).toBeTruthy()
  })

  it("treats a failed lookup as not an admin, once settled", async () => {
    api.getMe.mockRejectedValue(new Error("401"))
    wrap(<Probe />)
    expect(await screen.findByText("not admin")).toBeTruthy()
  })

  it("asks nothing when signed out, and settles as not an admin", async () => {
    api.getUserDataFromCookie.mockReturnValue(null)
    wrap(<Probe />)
    expect(await screen.findByText("not admin")).toBeTruthy()
    expect(api.getMe).not.toHaveBeenCalled()
  })
})

describe("Revenue (mid-build) gate", () => {
  it("shows nothing until the role is known, then the page to an admin", async () => {
    let resolve: (v: unknown) => void = () => {}
    api.getMe.mockReturnValue(new Promise((r) => (resolve = r)))
    const { container } = wrap(<RevenueLayout>secret revenue</RevenueLayout>)
    // Neither "Coming soon" nor the page while pending.
    expect(container.textContent).toBe("")
    resolve({ id: "u1", email: "a@x.test", name: "A", isPlatformAdmin: true })
    expect(await screen.findByText("secret revenue")).toBeTruthy()
  })

  it("shows Coming soon to everyone else", async () => {
    api.getMe.mockResolvedValue({ id: "u1", email: "a@x.test", name: "A", isPlatformAdmin: false })
    wrap(<RevenueLayout>secret revenue</RevenueLayout>)
    await waitFor(() => expect(screen.getByText("Coming soon")).toBeTruthy())
    expect(screen.queryByText("secret revenue")).toBeNull()
  })
})
