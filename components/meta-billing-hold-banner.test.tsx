// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

const getWabaHealth = vi.fn()
vi.mock("@/services/api", () => ({ getWabaHealth: (...a: unknown[]) => getWabaHealth(...a) }))
vi.mock("@/lib/meta-payment-check", () => ({ checkMetaPaymentNow: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { MetaBillingHoldBanner } from "./meta-billing-hold-banner"

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return createElement(QueryClientProvider, { client }, node)
}

const health = {
  phoneNumberId: "1514207785103600",
  displayPhoneNumber: "+91 63512 71292",
  wabaId: "4518286741721149",
  wabaName: "DieVision - The Dievision Infotech",
  businessId: "375823601592104",
  businessName: "DieVision",
  status: "BLOCKED",
  problems: [],
  notes: [],
  checkedAt: null,
  changedAt: null,
}

beforeEach(() => {
  getWabaHealth.mockReset()
})
afterEach(cleanup)

describe("MetaBillingHoldBanner", () => {
  it("opens and names the sender's own WhatsApp Business account", async () => {
    getWabaHealth.mockResolvedValue([health])
    render(wrap(<MetaBillingHoldBanner subject="campaign" accountId="acc-1" wabaId="4518286741721149" />))

    expect(await screen.findByText("DieVision - The Dievision Infotech (ID 4518286741721149)")).toBeTruthy()
    const text = screen.getByText(/Complete them in Meta/).textContent
    expect(text).toMatch(
      /billing settings for WhatsApp Business account DieVision - The Dievision Infotech \(ID 4518286741721149\)\. Only a full admin/
    )
    expect(screen.getByRole("link", { name: /Open Meta billing/ }).getAttribute("href")).toBe(
      "https://business.facebook.com/billing_hub/payment_settings/?asset_id=4518286741721149&business_id=375823601592104&placement=standalone"
    )
  })

  it("links by id alone before the names are known", () => {
    getWabaHealth.mockReturnValue(new Promise(() => {}))
    render(wrap(<MetaBillingHoldBanner subject="drip" accountId="acc-1" wabaId="4518286741721149" />))
    expect(screen.getByText("ID 4518286741721149")).toBeTruthy()
    expect(screen.getByRole("link", { name: /Open Meta billing/ }).getAttribute("href")).toBe(
      "https://business.facebook.com/billing_hub/payment_settings/?asset_id=4518286741721149&placement=standalone"
    )
  })

  it("falls back to Meta's account list without a WABA", () => {
    render(wrap(<MetaBillingHoldBanner subject="drip" />))
    expect(screen.getByText(/billing settings\. Only a full admin/)).toBeTruthy()
    expect(screen.getByRole("link", { name: /Open Meta billing/ }).getAttribute("href")).toBe(
      "https://business.facebook.com/billing_hub/accounts"
    )
    expect(getWabaHealth).not.toHaveBeenCalled()
  })
})

describe("MetaBillingHoldBanner admin help", () => {
  it("offers a message for the admin with the account's billing link", async () => {
    getWabaHealth.mockResolvedValue([health])
    render(
      wrap(
        <MetaBillingHoldBanner subject="campaign" accountId="acc-1" wabaId="4518286741721149" phoneNumberId="1514207785103600" />
      )
    )
    await screen.findByText("DieVision - The Dievision Infotech (ID 4518286741721149)")
    const wa = screen.getByRole("link", { name: /Send on WhatsApp/ }).getAttribute("href") ?? ""
    const text = decodeURIComponent(wa.replace("https://wa.me/?text=", ""))
    expect(text).toContain("from +91 63512 71292")
    expect(text).toContain(
      "1. Add a working payment method (and tax details): https://business.facebook.com/billing_hub/payment_settings/?asset_id=4518286741721149&business_id=375823601592104&placement=standalone"
    )
  })

  it("doesn't name another number on the same account", async () => {
    getWabaHealth.mockResolvedValue([health])
    render(wrap(<MetaBillingHoldBanner subject="drip" accountId="acc-1" wabaId="4518286741721149" phoneNumberId="other" />))
    await screen.findByText("DieVision - The Dievision Infotech (ID 4518286741721149)")
    const wa = screen.getByRole("link", { name: /Send on WhatsApp/ }).getAttribute("href") ?? ""
    const text = decodeURIComponent(wa.replace("https://wa.me/?text=", ""))
    expect(text).toContain("from our WhatsApp number")
    expect(text).not.toContain("63512")
  })
})
