// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { StrictMode } from "react"

/**
 * The result of a connect round trip (Google Sheets, Shopify, WooCommerce)
 * arrives on the URL and must toast exactly once. It toasted twice live:
 * accountId loads after the first render, re-running the effect before
 * router.replace had cleared the query string.
 */

const state = vi.hoisted(() => ({
  search: "",
  accountId: null as string | null,
  replace: vi.fn(),
  invalidate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ replace: state.replace }),
}))
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}))
vi.mock("react-hot-toast", () => ({
  toast: { success: state.success, error: state.error },
}))
vi.mock("@/hooks/use-account-id", () => ({
  useAccountId: () => ({ accountId: state.accountId }),
}))
vi.mock("@/hooks/use-queries", () => ({
  queryKeys: {
    googleSheets: (id: string) => ["google-sheets", id],
    stores: (id: string) => ["stores", id],
  },
}))

import { ConnectResult } from "./connect-result"

beforeEach(() => {
  state.search = ""
  state.accountId = null
  vi.clearAllMocks()
})
afterEach(cleanup)

describe("ConnectResult", () => {
  it("toasts a Sheets success once when the account loads after the first render", () => {
    state.search = "sheets=connected"
    const view = render(<ConnectResult />)
    state.accountId = "acc-1"
    view.rerender(<ConnectResult />)
    view.rerender(<ConnectResult />)

    expect(state.success).toHaveBeenCalledTimes(1)
    expect(state.error).not.toHaveBeenCalled()
    expect(state.replace).toHaveBeenCalledWith("/dashboard/integrations")
  })

  it("toasts once under StrictMode, which runs effects twice in development", () => {
    state.search = "sheets=connected"
    state.accountId = "acc-1"
    render(
      <StrictMode>
        <ConnectResult />
      </StrictMode>
    )

    expect(state.success).toHaveBeenCalledTimes(1)
  })

  it("toasts a Sheets error once", () => {
    state.search = "sheets=error&error=denied"
    const view = render(<ConnectResult />)
    state.accountId = "acc-1"
    view.rerender(<ConnectResult />)

    expect(state.error).toHaveBeenCalledTimes(1)
    expect(state.success).not.toHaveBeenCalled()
  })

  it("toasts a store result once", () => {
    state.search = "shopify=connected"
    const view = render(<ConnectResult />)
    state.accountId = "acc-1"
    view.rerender(<ConnectResult />)

    expect(state.success).toHaveBeenCalledTimes(1)
    expect(state.success.mock.calls[0][0]).toMatch(/^Shopify connected/)
  })

  it("refreshes the Sheets status when the account is already known", () => {
    state.search = "sheets=connected"
    state.accountId = "acc-1"
    render(<ConnectResult />)

    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["google-sheets", "acc-1"] })
  })

  it("says nothing with no result on the URL, or an unrelated one", () => {
    const view = render(<ConnectResult />)
    state.search = "utm_source=mail"
    view.rerender(<ConnectResult />)

    expect(state.success).not.toHaveBeenCalled()
    expect(state.error).not.toHaveBeenCalled()
    expect(state.replace).not.toHaveBeenCalled()
  })

  it("still toasts a later, different result in the same visit", () => {
    state.search = "sheets=connected"
    const view = render(<ConnectResult />)
    state.search = ""
    view.rerender(<ConnectResult />)
    state.search = "woocommerce=error&error=denied"
    view.rerender(<ConnectResult />)

    expect(state.success).toHaveBeenCalledTimes(1)
    expect(state.error).toHaveBeenCalledTimes(1)
  })
})
