// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

/** The AI tags card on the Automation page, API mocked. */

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message)
    }
  }
  return { ApiError, saveAiTags: vi.fn(), testAiTags: vi.fn() }
})
vi.mock("@/services/api", () => api)
const query = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock("@/hooks/use-queries", () => ({
  useAiTags: () => query.current,
  queryKeys: { aiTags: (a: string, p: string) => ["ai-tags", a, p] },
}))
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast }))

import { AiTagsCard } from "./ai-tags-card"

const settings = {
  phoneNumberId: "pn1",
  enabled: false,
  tags: [
    { name: "price-enquiry", meaning: "Asks about a price." },
    { name: "complaint", meaning: "Is unhappy." },
  ],
  suggested: true,
  planAllows: true,
  usage: { used: 120, limit: 2000, resetsOn: "2027-01-01" },
  maxTags: 10,
  maxTagNameChars: 50,
  maxTagMeaningChars: 200,
}

function renderCard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AiTagsCard accountId="acc" phoneNumberId="pn1" />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AiTagsCard", () => {
  it("shows nothing to an agent (403) or on a backend without it (404)", () => {
    query.current = { isError: true, error: new api.ApiError("Forbidden", 403) }
    expect(renderCard().container.textContent).toBe("")
    cleanup()
    query.current = { isError: true, error: new api.ApiError("Not Found", 404) }
    expect(renderCard().container.textContent).toBe("")
  })

  it("offers a retry when loading fails otherwise", () => {
    query.current = { isError: true, error: new api.ApiError("Down", 500), refetch: vi.fn() }
    renderCard()
    expect(screen.getByText(/Couldn't load the AI label settings/)).toBeTruthy()
  })

  it("points a plan without it at the plans page and won't switch on", () => {
    query.current = { data: { ...settings, planAllows: false, usage: null } }
    renderCard()
    expect(screen.getByText(/part of the Growth and Pro plans/)).toBeTruthy()
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true)
    expect(screen.queryByLabelText("Try it")).toBeNull()
  })

  it("shows the suggested tags and this month's checks", () => {
    query.current = { data: settings }
    renderCard()
    expect(screen.getByText(/Suggested to start with/)).toBeTruthy()
    expect((screen.getByLabelText("Label 1 name") as HTMLInputElement).value).toBe("price-enquiry")
    expect(screen.getByTestId("ai-tags-usage").textContent).toContain("120 of 2,000 checks used this month")
  })

  it("says when the month's checks are used up", () => {
    query.current = { data: { ...settings, usage: { used: 2000, limit: 2000, resetsOn: "2027-01-01" } } }
    renderCard()
    expect(screen.getByTestId("ai-tags-usage").textContent).toContain("None left")
  })

  it("saves the edited list cleaned, and turns it on", async () => {
    query.current = { data: settings }
    api.saveAiTags.mockResolvedValue({ ...settings, enabled: true, suggested: false })
    renderCard()
    fireEvent.click(screen.getByRole("switch"))
    fireEvent.click(screen.getByRole("button", { name: "Add label" }))
    fireEvent.change(screen.getByLabelText("Label 3 name"), { target: { value: " VIP " } })
    fireEvent.change(screen.getByLabelText("Label 3 meaning"), { target: { value: "Orders 50 or more " } })
    fireEvent.click(screen.getByRole("button", { name: "Remove label complaint" }))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiTags).toHaveBeenCalled())
    expect(api.saveAiTags).toHaveBeenCalledWith("pn1", "acc", {
      enabled: true,
      tags: [
        { name: "price-enquiry", meaning: "Asks about a price." },
        { name: "vip", meaning: "Orders 50 or more" },
      ],
    })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("AI labels are on"))
  })

  it("won't save a tag without a meaning, a duplicate, or on with no tags", () => {
    query.current = { data: settings }
    renderCard()
    const save = () => screen.getByRole("button", { name: "Save" })
    fireEvent.change(screen.getByLabelText("Label 2 meaning"), { target: { value: "  " } })
    expect(screen.getByText(/Say what "complaint" means/)).toBeTruthy()
    expect(save().hasAttribute("disabled")).toBe(true)

    fireEvent.change(screen.getByLabelText("Label 2 meaning"), { target: { value: "Unhappy" } })
    fireEvent.change(screen.getByLabelText("Label 2 name"), { target: { value: "Price-Enquiry" } })
    expect(screen.getByText(/is in the list twice/)).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "Remove label Price-Enquiry" }))
    fireEvent.click(screen.getByRole("button", { name: "Remove label price-enquiry" }))
    fireEvent.click(screen.getByRole("switch"))
    expect(screen.getByText("Add at least one label to turn this on.")).toBeTruthy()
    expect(save().hasAttribute("disabled")).toBe(true)
  })

  it("stops adding rows at the limit", () => {
    query.current = { data: { ...settings, maxTags: 2 } }
    renderCard()
    expect(screen.getByRole("button", { name: "Add label" }).hasAttribute("disabled")).toBe(true)
  })

  it("tries a message with the form's tags and shows what it would add", async () => {
    query.current = { data: settings }
    api.testAiTags.mockResolvedValue({ tags: ["complaint"] })
    renderCard()
    fireEvent.change(screen.getByLabelText("Try it"), { target: { value: "my order is late" } })
    fireEvent.click(screen.getByRole("button", { name: "Try" }))
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("complaint"))
    expect(api.testAiTags).toHaveBeenCalledWith("pn1", "acc", {
      text: "my order is late",
      tags: settings.tags,
    })

    api.testAiTags.mockResolvedValue({ tags: [] })
    fireEvent.click(screen.getByRole("button", { name: "Try" }))
    await waitFor(() => expect(screen.getByText("No label fits this message.")).toBeTruthy())
  })

  it("sends one try at a time, however often Enter is pressed", async () => {
    query.current = { data: settings }
    let finish: (v: { tags: string[] }) => void = () => {}
    api.testAiTags.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    renderCard()
    const box = screen.getByLabelText("Try it")
    fireEvent.change(box, { target: { value: "refund" } })
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.keyDown(box, { key: "Enter" })
    fireEvent.keyDown(box, { key: "Enter" })
    expect(api.testAiTags).toHaveBeenCalledTimes(1)
    finish({ tags: [] })
    await waitFor(() => expect(screen.getByText("No label fits this message.")).toBeTruthy())
  })

  it("shows the error when trying fails", async () => {
    query.current = { data: settings }
    api.testAiTags.mockRejectedValue(new Error("That is enough tries for today. Try again tomorrow."))
    renderCard()
    fireEvent.change(screen.getByLabelText("Try it"), { target: { value: "hi" } })
    fireEvent.click(screen.getByRole("button", { name: "Try" }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That is enough tries for today. Try again tomorrow."),
    )
  })

  it("keeps unsaved edits when the same settings load again", () => {
    query.current = { data: settings }
    const { rerender } = renderCard()
    fireEvent.change(screen.getByLabelText("Label 1 meaning"), { target: { value: "Asks the rate" } })
    query.current = { data: { ...settings } }
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <AiTagsCard accountId="acc" phoneNumberId="pn1" />
      </QueryClientProvider>,
    )
    expect((screen.getByLabelText("Label 1 meaning") as HTMLInputElement).value).toBe("Asks the rate")
  })
})
