// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

const number = { accountId: "a1", phoneNumberId: "p1", wabaId: "w1" }
const api = vi.hoisted(() => ({ active: null as unknown }))
vi.mock("@/services/api", () => ({
  ACTIVE_PHONE_NUMBER_KEY: "activeWhatsappPhoneNumberId",
  NUMBERS_CHANGED_EVENT: "whatsapp-numbers-changed",
  getActiveWhatsappContext: async () => api.active,
  getAvailableWhatsappContexts: async () => (api.active ? [api.active] : []),
  getUserDataFromCookie: () => ({ id: "u1" }),
  invalidateAccountCaches: vi.fn(),
  setActiveWhatsappPhoneNumberId: vi.fn(),
}))

import { useActiveNumber, useNumberEpoch } from "./use-active-number"

afterEach(cleanup)

describe("when the set of numbers changes", () => {
  it("drops the remembered \"no account\", without re-mounting the page a first number arrives on", async () => {
    api.active = null
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 300_000 } } })
    client.setQueryData(["account-id", "u1"], null)
    client.setQueryData(["phone-numbers", "a1"], [])
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => ({ number: useActiveNumber({ followOtherTabs: true }), epoch: useNumberEpoch() }), { wrapper })
    await waitFor(() => expect(result.current.number.hasNoNumber).toBe(true))
    expect(client.getQueryState(["account-id", "u1"])?.isInvalidated).toBe(false)

    api.active = number
    act(() => void window.dispatchEvent(new Event("whatsapp-numbers-changed")))

    await waitFor(() => expect(result.current.number.active?.phoneNumberId).toBe("p1"))
    expect(client.getQueryState(["account-id", "u1"])?.isInvalidated).toBe(true)
    expect(client.getQueryState(["phone-numbers", "a1"])?.isInvalidated).toBe(true)
    expect(result.current.epoch).toBe(0)
  })
})
