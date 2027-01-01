// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import AutomationGuidePage from "./page"
import { WEBHOOK_EVENT_NAMES } from "@/services/api"
import { AUTOMATION_ACTIONS } from "@/lib/automation-guide"

afterEach(cleanup)

describe("automation guide page", () => {
  it("lists every webhook event the backend publishes", () => {
    const { container } = render(<AutomationGuidePage />)
    const text = container.textContent ?? ""
    for (const event of WEBHOOK_EVENT_NAMES) expect(text).toContain(event)
  })

  it("shows each action's full URL and the key header", () => {
    const { container } = render(<AutomationGuidePage />)
    const text = container.textContent ?? ""
    for (const action of AUTOMATION_ACTIONS) expect(text).toContain(action.url)
    expect(text).toContain("x-api-key")
  })

  it("links back to the docs and to API usage, where keys and endpoints are made", () => {
    render(<AutomationGuidePage />)
    expect(screen.getByRole("link", { name: /back to help and guides/i }).getAttribute("href")).toBe("/dashboard/docs")
    const apiLinks = screen.getAllByRole("link", { name: "API usage" })
    expect(apiLinks.length).toBeGreaterThan(0)
    for (const link of apiLinks) expect(link.getAttribute("href")).toBe("/dashboard/api-usage")
  })
})
