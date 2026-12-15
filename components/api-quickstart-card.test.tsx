// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

const numbers = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock("@/hooks/use-queries", () => ({
  useWhatsappPhoneNumbers: () => ({ data: numbers.data, isLoading: false }),
}))

import { ApiQuickstartCard } from "./api-quickstart-card"

afterEach(() => {
  cleanup()
  numbers.data = []
})

describe("ApiQuickstartCard", () => {
  it("shows only the contact and sale examples while no number is registered", () => {
    render(<ApiQuickstartCard accountId="acc-1" />)
    expect(screen.getByText("Create or update a contact")).toBeTruthy()
    expect(screen.getByText("Report a sale")).toBeTruthy()
    expect(screen.queryByText("Send a message")).toBeNull()
  })

  it("adds the send examples for a registered number, with its display spacing removed", () => {
    numbers.data = [{ phoneNumberId: "998877", status: "registered", displayPhoneNumber: "+91 70147 97914" }]
    const { container } = render(<ApiQuickstartCard accountId="acc-1" />)
    expect(screen.getByText("Send a message")).toBeTruthy()
    expect(screen.getByText("Send an approved template")).toBeTruthy()
    const text = container.textContent ?? ""
    expect(text).toContain("+917014797914")
    expect(text).not.toContain("+91 70147 97914")
  })

  it("renders nothing without an account", () => {
    const { container } = render(<ApiQuickstartCard accountId={null} />)
    expect(container.textContent).toBe("")
  })
})
