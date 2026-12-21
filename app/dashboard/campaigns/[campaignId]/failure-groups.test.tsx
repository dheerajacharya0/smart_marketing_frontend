// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

const resend = vi.fn()
vi.mock("@/services/api", () => ({
  resendCampaignFailures: (...args: unknown[]) => resend(...args),
}))
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { CampaignFailureGroups, FailurePauseBanner } from "./failure-groups"
import { CampaignStatusBadge } from "../campaign-badges"
import type { CampaignFailureGroup } from "@/services/api"

afterEach(() => {
  cleanup()
  resend.mockReset()
})

const billing: CampaignFailureGroup = {
  code: 131042,
  category: "billing",
  label: "Meta billing problem",
  hint: "Add a payment method.",
  fixUrl: "https://business.facebook.com/billing_hub/",
  count: 100,
  resendable: true,
  readyCount: 100,
  readyAt: null,
}
const unreachable: CampaignFailureGroup = {
  code: 131026,
  category: "recipient",
  label: "Not reachable on WhatsApp",
  hint: "Not on WhatsApp.",
  fixUrl: null,
  count: 5,
  resendable: false,
  readyCount: 0,
  readyAt: null,
}

describe("CampaignFailureGroups", () => {
  it("lists each reason, offering resend only where it can work", () => {
    render(
      <CampaignFailureGroups
        campaign={{ id: "c1", status: "completed" }}
        accountId="acc-1"
        groups={[billing, unreachable]}
        onResent={() => {}}
      />
    )
    expect(screen.getByText("Meta billing problem")).toBeTruthy()
    expect(screen.getByText("Not reachable on WhatsApp")).toBeTruthy()
    expect(screen.getAllByRole("button")).toHaveLength(1)
    expect(screen.getByRole("button", { name: /Resend to 100 people/ })).toBeTruthy()
    expect(screen.getByRole("link", { name: /Open on Meta/ }).getAttribute("href")).toContain("billing_hub")
  })

  it("offers no resend on a cancelled campaign", () => {
    render(
      <CampaignFailureGroups
        campaign={{ id: "c1", status: "cancelled" }}
        accountId="acc-1"
        groups={[billing]}
        onResent={() => {}}
      />
    )
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("renders nothing with no groups", () => {
    const { container } = render(
      <CampaignFailureGroups campaign={{ id: "c1", status: "completed" }} accountId="acc-1" groups={[]} onResent={() => {}} />
    )
    expect(container.textContent).toBe("")
  })

  it("asks first, then resends that code and refreshes", async () => {
    resend.mockResolvedValue({ resent: 100, campaign: {} })
    const onResent = vi.fn()
    render(
      <CampaignFailureGroups
        campaign={{ id: "c1", status: "completed" }}
        accountId="acc-1"
        groups={[billing]}
        onResent={onResent}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: /Resend to 100 people/ }))
    expect(resend).not.toHaveBeenCalled()
    expect(screen.getByText(/Fix the problem in Meta first/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Send again/ }))
    await waitFor(() => expect(onResent).toHaveBeenCalled())
    expect(resend).toHaveBeenCalledWith("c1", "acc-1", 131042)
  })
})

describe("repeat failures", () => {
  it("warns beside the retry when some already failed again", () => {
    render(
      <CampaignFailureGroups
        campaign={{ id: "c1", status: "completed" }}
        accountId="acc-1"
        groups={[
          {
            ...billing,
            code: 131049,
            category: "marketing_limit",
            label: "Meta's marketing limit",
            fixUrl: null,
            count: 18,
            readyCount: 18,
            repeatCount: 10,
          },
        ]}
        onResent={() => {}}
      />
    )
    expect(screen.getByText(/10 of these were already retried and Meta refused again/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Retry 18 people anyway/ }))
    expect(screen.getByRole("alertdialog").textContent).toMatch(/Meta refused again/)
  })
})

describe("failure-rate pause", () => {
  const paused = {
    status: "paused" as const,
    pauseReason: "high_failure_rate" as const,
    failedCount: 30,
    deliveredCount: 10,
  }

  it("explains the automatic pause", () => {
    render(<FailurePauseBanner campaign={paused} />)
    expect(screen.getByText(/Paused automatically/)).toBeTruthy()
    expect(screen.getByText(/30 of 40/)).toBeTruthy()
  })

  it("stays quiet for a human pause", () => {
    const { container } = render(<FailurePauseBanner campaign={{ ...paused, pauseReason: null }} />)
    expect(container.textContent).toBe("")
  })

  it("badges it apart from a human pause", () => {
    render(<CampaignStatusBadge status="paused" pauseReason="high_failure_rate" />)
    expect(screen.getByText("Paused: most failing")).toBeTruthy()
    cleanup()
    render(<CampaignStatusBadge status="paused" />)
    expect(screen.getByText("Paused")).toBeTruthy()
  })
})
