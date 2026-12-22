// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

/** The weekly summary email switch on the Automation page, API mocked. */

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message)
    }
  }
  return { ApiError, saveAiWeeklySummary: vi.fn() }
})
vi.mock("@/services/api", () => api)
const query = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock("@/hooks/use-queries", () => ({
  useAiWeeklySummary: () => query.current,
  queryKeys: { aiWeeklySummary: (a: string) => ["ai-weekly-summary", a] },
}))
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast }))

import { AiWeeklySummaryCard } from "./ai-weekly-summary-card"

function renderCard(client = new QueryClient()) {
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <AiWeeklySummaryCard accountId="acc" />
      </QueryClientProvider>,
    ),
  }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AiWeeklySummaryCard", () => {
  it("shows nothing to an agent (403) or on a backend without it (404)", () => {
    query.current = { isError: true, error: new api.ApiError("Forbidden", 403) }
    const { container, unmount } = renderCard()
    expect(container.innerHTML).toBe("")
    unmount()
    query.current = { isError: true, error: new api.ApiError("Not Found", 404) }
    expect(renderCard().container.innerHTML).toBe("")
  })

  it("offers a retry when loading fails", () => {
    const refetch = vi.fn()
    query.current = { isError: true, error: new api.ApiError("Down", 500), refetch }
    renderCard()
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(refetch).toHaveBeenCalled()
  })

  it("shows the saved state", () => {
    query.current = { data: { enabled: true } }
    renderCard()
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true")
    expect(screen.getByText("On")).toBeTruthy()
    expect(screen.getByText(/only in a week the AI did something/)).toBeTruthy()
  })

  it("saves as soon as it is turned off, and keeps the saved value", async () => {
    query.current = { data: { enabled: true } }
    api.saveAiWeeklySummary.mockResolvedValue({ enabled: false })
    const { client } = renderCard()
    fireEvent.click(screen.getByRole("switch"))
    await waitFor(() => expect(api.saveAiWeeklySummary).toHaveBeenCalledWith("acc", false))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Weekly summary email is off"))
    expect(client.getQueryData(["ai-weekly-summary", "acc"])).toEqual({ enabled: false })
  })

  it("reports a failed save and leaves the switch as it was", async () => {
    query.current = { data: { enabled: true } }
    const err = new api.ApiError("Down", 500)
    api.saveAiWeeklySummary.mockRejectedValue(err)
    renderCard()
    fireEvent.click(screen.getByRole("switch"))
    await waitFor(() => expect(toastActionError).toHaveBeenCalledWith(err, "Couldn't change the weekly summary email"))
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true")
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(false)
  })
})
