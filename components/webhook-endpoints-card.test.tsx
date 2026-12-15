// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

const endpoints = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock("@/hooks/use-queries", () => ({
  useWebhookEndpoints: () => ({
    data: endpoints.data,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  useWebhookDeliveries: () => ({ data: undefined, isLoading: false, error: null }),
}))
const createWebhookEndpoint = vi.hoisted(() => vi.fn())
vi.mock("@/services/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/api")>()),
  createWebhookEndpoint,
  deleteWebhookEndpoint: vi.fn(),
  updateWebhookEndpoint: vi.fn(),
}))
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { WebhookEndpointsCard } from "./webhook-endpoints-card"

const row = (over: Record<string, unknown>) => ({
  id: "ep-1",
  accountId: "acc-1",
  createdByUserId: null,
  name: "CRM",
  url: "https://crm.example.com/hook",
  events: ["message.sent", "message.delivered", "message.read", "message.failed"],
  active: true,
  lastSuccessAt: null,
  lastFailureAt: null,
  lastError: null,
  createdAt: "2026-12-15T00:00:00Z",
  updatedAt: "2026-12-15T00:00:00Z",
  ...over,
})

afterEach(() => {
  cleanup()
  endpoints.data = []
  createWebhookEndpoint.mockReset()
})

describe("WebhookEndpointsCard", () => {
  it("labels hooks Zapier made, and only those", () => {
    endpoints.data = [
      row({ id: "a", name: "Zapier: order.placed", source: "zapier", url: "https://hooks.zapier.com/1", events: ["order.placed"] }),
      // An older backend sends no source.
      row({ id: "b", name: "CRM" }),
    ]
    render(<WebhookEndpointsCard accountId="acc-1" />)
    expect(screen.getAllByText("Zapier")).toHaveLength(1)
    expect(screen.getByText("order.placed")).toBeTruthy()
    expect(screen.getByText("messages you send (all)")).toBeTruthy()
  })

  it("survives an endpoint with no events list", () => {
    endpoints.data = [row({ events: undefined })]
    render(<WebhookEndpointsCard accountId="acc-1" />)
    expect(screen.getByText("CRM")).toBeTruthy()
  })

  it("creates with the delivery statuses by default, plus what was ticked", async () => {
    createWebhookEndpoint.mockResolvedValue({ ...row({}), secret: "whsec_x" })
    render(<WebhookEndpointsCard accountId="acc-1" />)
    fireEvent.click(screen.getByRole("button", { name: /new endpoint/i }))
    // Every group is offered.
    for (const title of ["Messages you send", "Messages you receive", "Contacts", "Payments", "Store orders"]) {
      expect(screen.getByText(title)).toBeTruthy()
    }
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Sheet" } })
    fireEvent.change(screen.getByLabelText("URL"), { target: { value: "https://x.example.com/h" } })
    fireEvent.click(screen.getByText("message.received").closest("label")!.querySelector("button")!)
    fireEvent.click(screen.getByRole("button", { name: /^register|^create|^add/i }))
    await waitFor(() => expect(createWebhookEndpoint).toHaveBeenCalled())
    expect(createWebhookEndpoint.mock.calls[0][0].events).toEqual([
      "message.sent",
      "message.delivered",
      "message.read",
      "message.failed",
      "message.received",
    ])
  })
})
