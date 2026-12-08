// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

const getWabaHealth = vi.fn()
vi.mock("@/services/api", () => ({ getWabaHealth: (...a: unknown[]) => getWabaHealth(...a) }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast }))

import { MetaHealthBanner } from "./meta-health-banner"

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return createElement(QueryClientProvider, { client }, node)
}

// What the backend returned for +91 63512 71292 on 2026-12-07.
const blocked = {
  phoneNumberId: "pn-blocked",
  displayPhoneNumber: "+91 63512 71292",
  wabaId: "w1",
  status: "BLOCKED",
  problems: [
    {
      entity: "WABA",
      entityId: "w1",
      code: 141006,
      blocks: true,
      label: "No working payment method",
      hint: "Meta has blocked business-initiated messages.",
      fixUrl: "https://business.facebook.com/billing_hub/",
      category: "billing",
    },
    {
      entity: "BUSINESS",
      entityId: "b1",
      code: 141010,
      blocks: false,
      label: "Business not verified",
      hint: "Start or finish it in Security Center.",
      fixUrl: "https://business.facebook.com/settings/security",
      category: "account",
    },
  ],
  notes: ["Your display name has not been approved yet."],
  checkedAt: "2026-12-07T10:00:00Z",
  changedAt: "2026-12-07T10:00:00Z",
}
const limited = {
  ...blocked,
  phoneNumberId: "pn-limited",
  displayPhoneNumber: "+91 63535 72410",
  status: "LIMITED",
  problems: [blocked.problems[1]],
  notes: [],
}
const healthy = { ...limited, phoneNumberId: "pn-ok", status: "AVAILABLE", problems: [] }
const unread = { ...healthy, phoneNumberId: "pn-new", status: null }

beforeEach(() => {
  getWabaHealth.mockReset()
  toast.success.mockReset()
  toast.error.mockReset()
})
afterEach(cleanup)

describe("MetaHealthBanner", () => {
  it("explains a blocked number with each problem, its fix and Meta's notes", async () => {
    getWabaHealth.mockResolvedValue([blocked, healthy])
    render(wrap(<MetaHealthBanner accountId="acc-1" />))

    expect(await screen.findByText("Meta is blocking messages from +91 63512 71292")).toBeTruthy()
    expect(screen.getByText("No working payment method")).toBeTruthy()
    expect(screen.getByText("Business not verified")).toBeTruthy()
    expect(screen.getByText("Your display name has not been approved yet.")).toBeTruthy()
    const links = screen.getAllByRole("link", { name: /Fix in Meta/ })
    // No usable account id here: Meta's generic list, never the bare hub.
    expect(links[0].getAttribute("href")).toBe("https://business.facebook.com/billing_hub/accounts")
    expect(links[0].getAttribute("rel")).toContain("noopener")
    expect(screen.queryByText(/\+91 63535 72410/)).toBeNull()
  })

  // 2026-12-08: DieVision has two WhatsApp Business accounts and the card
  // went on the other one. Name the account and open its own pages.
  it("names the WhatsApp Business account and links to its own pages", async () => {
    getWabaHealth.mockResolvedValue([
      {
        ...blocked,
        wabaId: "4518286741721149",
        wabaName: "DieVision - The Dievision Infotech",
        businessId: "375823601592104",
        businessName: "DieVision",
      },
    ])
    render(wrap(<MetaHealthBanner accountId="acc-1" />))

    expect(await screen.findByText("DieVision - The Dievision Infotech (ID 4518286741721149)")).toBeTruthy()
    expect(screen.getByText(/in business DieVision/)).toBeTruthy()
    const [billing, security] = screen.getAllByRole("link", { name: /Fix in Meta/ })
    expect(billing.getAttribute("href")).toBe(
      "https://business.facebook.com/billing_hub/payment_settings/?asset_id=4518286741721149&business_id=375823601592104&placement=standalone"
    )
    expect(security.getAttribute("href")).toBe(
      "https://business.facebook.com/latest/settings/security_center/?business_id=375823601592104"
    )
  })

  // An unread or healthy number must never look broken.
  it("renders nothing for healthy, unread or unknown health", async () => {
    getWabaHealth.mockResolvedValue([healthy, unread])
    const { container } = render(wrap(<MetaHealthBanner accountId="acc-1" />))
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalled())
    expect(container.textContent).toBe("")
  })

  // 2026-12-09: the customer's Facebook login had partial access and Meta
  // only said "Access required". Explain it, and let them hand it to an admin.
  it("explains admin access and offers a message for the admin", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    getWabaHealth.mockResolvedValue([
      { ...blocked, wabaId: "4518286741721149", wabaName: "DieVision - The Dievision Infotech", businessId: "375823601592104", businessName: "DieVision" },
    ])
    render(wrap(<MetaHealthBanner accountId="acc-1" />))

    expect(await screen.findByText(/Facebook and Instagram logins count as different people/)).toBeTruthy()
    expect(screen.getByText("How to get access")).toBeTruthy()

    const wa = screen.getByRole("link", { name: /Send on WhatsApp/ }).getAttribute("href") ?? ""
    const text = decodeURIComponent(wa.replace("https://wa.me/?text=", ""))
    expect(text).toContain("Meta is blocking WhatsApp messages from +91 63512 71292")
    expect(text).toContain("DieVision - The Dievision Infotech (ID 4518286741721149)")
    expect(text).toContain("1. No working payment method: https://business.facebook.com/billing_hub/payment_settings/?asset_id=4518286741721149")
    expect(text).toContain("2. Business not verified: https://business.facebook.com/latest/settings/security_center/?business_id=375823601592104")

    fireEvent.click(screen.getByRole("button", { name: /Copy message for my admin/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(text))
  })

  it("offers no admin help when nothing needs an admin", async () => {
    getWabaHealth.mockResolvedValue([
      {
        ...blocked,
        // Clears by itself: no admin to ask, even with a link to WhatsApp Manager.
        problems: [
          {
            ...blocked.problems[0],
            code: 368,
            category: "account",
            fixUrl: "https://business.facebook.com/wa/manage/home/",
          },
        ],
      },
    ])
    render(wrap(<MetaHealthBanner accountId="acc-1" />))
    await screen.findByText("Meta is blocking messages from +91 63512 71292")
    expect(screen.queryByText(/Copy message for my admin/)).toBeNull()
  })

  it("keeps a LIMITED number free of admin help", async () => {
    getWabaHealth.mockResolvedValue([limited])
    render(wrap(<MetaHealthBanner accountId="acc-1" showLimited />))
    await screen.findByText("Meta is limiting messages from +91 63535 72410")
    expect(screen.getByText("Business not verified")).toBeTruthy()
    expect(screen.queryByText(/Copy message for my admin/)).toBeNull()
  })

  it("shows LIMITED numbers only where asked to", async () => {
    getWabaHealth.mockResolvedValue([limited])
    const { container } = render(wrap(<MetaHealthBanner accountId="acc-1" />))
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalled())
    expect(container.textContent).toBe("")
    cleanup()

    render(wrap(<MetaHealthBanner accountId="acc-1" showLimited />))
    expect(await screen.findByText("Meta is limiting messages from +91 63535 72410")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Check again/ })).toBeNull()
  })

  it("only looks at the number it's given", async () => {
    getWabaHealth.mockResolvedValue([blocked, limited])
    const { container } = render(
      wrap(<MetaHealthBanner accountId="acc-1" phoneNumberId="pn-limited" />)
    )
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalled())
    expect(container.textContent).toBe("")
  })

  it("asks Meta again on Check again and says what it found", async () => {
    getWabaHealth.mockResolvedValueOnce([blocked]).mockResolvedValueOnce([{ ...blocked, status: "AVAILABLE", problems: [] }])
    render(wrap(<MetaHealthBanner accountId="acc-1" />))

    fireEvent.click(await screen.findByRole("button", { name: "Check again" }))

    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(getWabaHealth).toHaveBeenLastCalledWith("acc-1", true)
  })

  it("says so when Meta still blocks after Check again", async () => {
    getWabaHealth.mockResolvedValue([blocked])
    render(wrap(<MetaHealthBanner accountId="acc-1" />))
    fireEvent.click(await screen.findByRole("button", { name: "Check again" }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/still reports/)))
  })
})
