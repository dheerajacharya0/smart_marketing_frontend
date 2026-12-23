// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

/**
 * Integrations is open to every owner and admin for Google Sheets. Store sync
 * and Razorpay are still mid-build, so only platform admins see those cards,
 * and nobody else even asks the backend for stores.
 */

const state = vi.hoisted(() => ({ isPlatformAdmin: false, accountId: "acc-1" as string | null }))
const useStores = vi.hoisted(() => vi.fn())

vi.mock("@/hooks/use-account-id", () => ({
  useAccountId: () => ({ accountId: state.accountId, resolved: true }),
}))
vi.mock("@/hooks/use-queries", () => ({
  queryKeys: { stores: (id: string) => ["stores", id] },
  useIsPlatformAdmin: () => ({ isPlatformAdmin: state.isPlatformAdmin, resolved: true }),
  useStores,
}))
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }))
vi.mock("@/components/integrations/connect-result", () => ({
  ConnectResult: () => null,
  PLATFORM_NAME: { shopify: "Shopify", woocommerce: "WooCommerce" },
}))
vi.mock("@/components/integrations/google-sheets-card", () => ({
  GoogleSheetsCard: ({ accountId }: { accountId: string | null }) => <p>sheets card {accountId}</p>,
}))
vi.mock("@/components/integrations/razorpay-card", () => ({
  RazorpayCard: () => <p>razorpay card</p>,
}))

import IntegrationsPage from "./page"

beforeEach(() => {
  vi.clearAllMocks()
  state.isPlatformAdmin = false
  state.accountId = "acc-1"
  useStores.mockReturnValue({
    data: { stores: [], platforms: { shopify: { available: true }, woocommerce: { available: true } } },
    isLoading: false,
  })
})
afterEach(cleanup)

describe("IntegrationsPage", () => {
  it("shows a customer only the Google Sheets card", () => {
    render(<IntegrationsPage />)
    expect(screen.getByText("sheets card acc-1")).toBeTruthy()
    expect(screen.queryByText("razorpay card")).toBeNull()
    expect(screen.queryByText("Shopify")).toBeNull()
    expect(screen.queryByText("WooCommerce")).toBeNull()
    expect(screen.queryByText("Payments")).toBeNull()
    expect(screen.getByText(/Connect Google Sheets to keep/)).toBeTruthy()
  })

  it("doesn't ask for stores for a customer", () => {
    render(<IntegrationsPage />)
    expect(useStores).toHaveBeenCalled()
    for (const [arg] of useStores.mock.calls) expect(arg).toBeNull()
  })

  it("shows a platform admin every card", () => {
    state.isPlatformAdmin = true
    render(<IntegrationsPage />)
    expect(screen.getByText("sheets card acc-1")).toBeTruthy()
    expect(screen.getByText("razorpay card")).toBeTruthy()
    expect(screen.getByText("Shopify")).toBeTruthy()
    expect(screen.getByText("WooCommerce")).toBeTruthy()
    expect(useStores).toHaveBeenCalledWith("acc-1")
  })

  it("still says to link an account first when there is none", () => {
    state.accountId = null
    render(<IntegrationsPage />)
    expect(screen.getByText(/No connected account yet/)).toBeTruthy()
    expect(screen.queryByText(/sheets card/)).toBeNull()
  })
})
