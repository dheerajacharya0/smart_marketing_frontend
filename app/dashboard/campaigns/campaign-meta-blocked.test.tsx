// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

vi.mock("@/services/api", () => ({ getWabaHealth: vi.fn().mockResolvedValue([]) }))

import { CampaignDeferredBanner } from "./campaign-deferred-banner"
import { CampaignStatusBadge } from "./campaign-badges"

function wrap(node: ReactNode) {
  return createElement(QueryClientProvider, { client: new QueryClient() }, node)
}
afterEach(cleanup)

describe("campaign held because Meta blocks the number", () => {
  const held = { status: "running" as const, deferredReason: "meta_blocked" as const, phoneNumberId: "pn-1" }

  it("says it's held, nothing is lost, and it resumes by itself", () => {
    render(wrap(<CampaignDeferredBanner campaign={held} accountId="acc-1" />))
    expect(screen.getByText("Held: Meta is blocking this number")).toBeTruthy()
    expect(screen.getByText(/nobody has been dropped/)).toBeTruthy()
    expect(screen.getByText(/resumes by itself/)).toBeTruthy()
    expect(screen.queryByText(/daily limit/)).toBeNull()
  })

  it("badges it as held, not running", () => {
    render(<CampaignStatusBadge status="running" deferredReason="meta_blocked" />)
    expect(screen.getByText("Held: Meta blocking")).toBeTruthy()
  })
})
