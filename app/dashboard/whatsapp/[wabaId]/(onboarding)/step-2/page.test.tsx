// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { Suspense } from "react"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }))
vi.mock("@/lib/guided-setup", () => ({ GUIDED_SETUP_ENABLED: true }))
vi.mock("@/components/connect-whatsapp-button", () => ({ ConnectWhatsAppButton: () => null }))

const api = {
  getWhatsappBusinessAccount: vi.fn(),
  getFacebookAccountsCached: vi.fn(),
  listWhatsappPhoneNumbers: vi.fn(),
  linkWhatsappPhone: vi.fn(),
  subscribeWhatsappWaba: vi.fn(),
}
vi.mock("@/services/api", async (orig) => ({
  ...(await orig<typeof import("@/services/api")>()),
  getWhatsappBusinessAccount: (...a: unknown[]) => api.getWhatsappBusinessAccount(...a),
  getFacebookAccountsCached: (...a: unknown[]) => api.getFacebookAccountsCached(...a),
  listWhatsappPhoneNumbers: (...a: unknown[]) => api.listWhatsappPhoneNumbers(...a),
  linkWhatsappPhone: (...a: unknown[]) => api.linkWhatsappPhone(...a),
  subscribeWhatsappWaba: (...a: unknown[]) => api.subscribeWhatsappWaba(...a),
}))

import Page from "./page"

const HERE = "acc-here"
const OTHER = "acc-other"

/** One WABA, one number, live on the Cloud API. */
function wabaWith(numberId: string, platform = "CLOUD_API") {
  return {
    data: [
      {
        id: "waba-1",
        name: "The Business",
        numbers: [
          {
            id: numberId,
            display_phone_number: "+91 63535 72410",
            platform_type: platform,
            code_verification_status: "VERIFIED",
          },
        ],
      },
    ],
  }
}

function setup(opts: { otherRows?: unknown[]; otherFails?: boolean; platform?: string }) {
  api.getWhatsappBusinessAccount.mockResolvedValue(wabaWith("num-1", opts.platform))
  api.getFacebookAccountsCached.mockResolvedValue([
    { id: HERE, name: "System User", type: "facebook" },
    { id: OTHER, name: "Tarun Patel", type: "facebook" },
  ])
  api.listWhatsappPhoneNumbers.mockImplementation(async (id: string) => {
    if (id === HERE) return []
    if (opts.otherFails) throw new Error("boom")
    return opts.otherRows ?? []
  })
  api.linkWhatsappPhone.mockResolvedValue({})
  api.subscribeWhatsappWaba.mockResolvedValue({})
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <Suspense fallback={null}>
        <Page params={Promise.resolve({ wabaId: HERE })} />
      </Suspense>
    </QueryClientProvider>
  )
}

const finish = () => screen.getByRole("button", { name: /Finish setup/ }) as HTMLButtonElement

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("step 2: number connected under another login", () => {
  it("shows it as connected and won't move it here", async () => {
    await act(async () => {
      setup({ otherRows: [{ phoneNumberId: "num-1", status: "registered" }] })
    })
    expect(await screen.findByText("Already connected")).toBeTruthy()
    expect(screen.getByText("Tarun Patel")).toBeTruthy()
    expect(screen.getByText("Connected")).toBeTruthy()
    expect(screen.queryByText(/not connected here yet/)).toBeNull()
    expect(finish().disabled).toBe(true)
    fireEvent.click(finish())
    expect(api.linkWhatsappPhone).not.toHaveBeenCalled()
  })

  it("still connects a live number no login has", async () => {
    await act(async () => {
      setup({ otherRows: [] })
    })
    expect(await screen.findByText(/not connected here yet/)).toBeTruthy()
    await waitFor(() => expect(finish().disabled).toBe(false))
    await act(async () => {
      fireEvent.click(finish())
    })
    expect(api.linkWhatsappPhone).toHaveBeenCalledWith({ accountId: HERE, wabaId: "waba-1", phoneNumberId: "num-1" })
    expect(push).toHaveBeenCalled()
  })

  it("ignores a disconnected row under the other login", async () => {
    await act(async () => {
      setup({ otherRows: [{ phoneNumberId: "num-1", status: "disconnected" }] })
    })
    expect(await screen.findByText(/not connected here yet/)).toBeTruthy()
    await waitFor(() => expect(finish().disabled).toBe(false))
  })

  it("a failed read of the other login doesn't lock the page", async () => {
    await act(async () => {
      setup({ otherFails: true })
    })
    expect(await screen.findByText(/not connected here yet/)).toBeTruthy()
    await waitFor(() => expect(finish().disabled).toBe(false))
  })

  // Meta dropped it: the PIN flow applies whichever login has a stale row,
  // and "Already connected" next to a PIN form would contradict it.
  it("leaves a number Meta no longer has live to the normal flow", async () => {
    await act(async () => {
      setup({ otherRows: [{ phoneNumberId: "num-1", status: "registered" }], platform: "NOT_APPLICABLE" })
    })
    expect(await screen.findByRole("button", { name: /Register & finish/ })).toBeTruthy()
    expect(screen.queryByText("Already connected")).toBeNull()
  })
})
