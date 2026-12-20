// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

/** The AI auto-reply settings card on the Automation page, API mocked. */

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message)
    }
  }
  return {
    ApiError,
    HOURS_WEEKDAYS: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const,
    saveAiAutoReply: vi.fn(),
    testAiAutoReply: vi.fn(),
  }
})
vi.mock("@/services/api", () => api)
const query = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock("@/hooks/use-queries", () => ({
  useAiAutoReply: () => query.current,
  queryKeys: { aiAutoReply: (a: string, p: string) => ["ai-auto-reply", a, p] },
}))
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { AiAutoReplyCard } from "./ai-auto-reply-card"

const day = [{ start: "09:00", end: "18:00" }]
const settings = {
  phoneNumberId: "pn1",
  enabled: false,
  businessInfo: "",
  timeZone: "Asia/Kolkata",
  hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: [] },
  handoffMessage: "",
  defaultHandoffMessage: "A member of our team will get back to you.",
  planAllows: true,
}

function renderCard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AiAutoReplyCard accountId="acc" phoneNumberId="pn1" />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AiAutoReplyCard", () => {
  it("shows nothing to an agent (403)", () => {
    query.current = { isError: true, error: new api.ApiError("Forbidden", 403) }
    const { container } = renderCard()
    expect(container.textContent).toBe("")
  })

  it("points a plan without it at the plans page and won't switch on", () => {
    query.current = { data: { ...settings, planAllows: false } }
    renderCard()
    expect(screen.getByText(/part of the Growth and Pro plans/)).toBeTruthy()
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true)
  })

  it("shows this month's AI usage", () => {
    query.current = {
      data: { ...settings, usage: { used: 120, limit: 1000, replies: 90, handoffs: 30, resetsOn: "2027-01-01" } },
    }
    renderCard()
    expect(screen.getByText("120 of 1,000 AI messages used this month")).toBeTruthy()
  })

  it("shows no usage from an older backend or on a plan without AI auto-reply", () => {
    query.current = { data: settings }
    renderCard()
    expect(screen.queryByTestId("ai-usage-summary")).toBeNull()
    cleanup()
    query.current = {
      data: {
        ...settings,
        planAllows: false,
        usage: { used: 0, limit: 0, replies: 0, handoffs: 0, resetsOn: "2027-01-01" },
      },
    }
    renderCard()
    expect(screen.queryByTestId("ai-usage-summary")).toBeNull()
  })

  it("won't save switched on without business info", () => {
    query.current = { data: settings }
    renderCard()
    fireEvent.click(screen.getByRole("switch"))
    expect(screen.getByText(/Add your business info/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true)
  })

  it("saves the business info, hours and switch together", async () => {
    query.current = { data: settings }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, enabled: true, businessInfo: "We sell sarees" })
    renderCard()
    fireEvent.click(screen.getByRole("switch"))
    fireEvent.change(screen.getByLabelText("Business info"), { target: { value: "We sell sarees" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    const [phoneNumberId, accountId, input] = api.saveAiAutoReply.mock.calls[0]
    expect(phoneNumberId).toBe("pn1")
    expect(accountId).toBe("acc")
    expect(input).toMatchObject({
      enabled: true,
      businessInfo: "We sell sarees",
      timeZone: "Asia/Kolkata",
      hours: settings.hours,
    })
  })

  it("switches on with only a website or PDF, no business info", () => {
    query.current = {
      data: {
        ...settings,
        sources: [{ id: "k1", kind: "pdf", name: "Menu.pdf", pages: 1, chars: 500, truncated: false, fetchedAt: null }],
      },
    }
    renderCard()
    fireEvent.click(screen.getByRole("switch"))
    expect(screen.queryByText(/Add your business info/)).toBeNull()
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false)
  })

  it("keeps unsaved typing when a website or PDF is added", () => {
    query.current = { data: settings }
    const view = renderCard()
    fireEvent.change(screen.getByLabelText("Business info"), { target: { value: "Typed, not saved" } })
    query.current = {
      data: {
        ...settings,
        sources: [{ id: "k1", kind: "pdf", name: "Menu.pdf", pages: 1, chars: 500, truncated: false, fetchedAt: null }],
      },
    }
    view.rerender(
      <QueryClientProvider client={new QueryClient()}>
        <AiAutoReplyCard accountId="acc" phoneNumberId="pn1" />
      </QueryClientProvider>,
    )
    expect(screen.getByText("Menu.pdf")).toBeTruthy()
    expect((screen.getByLabelText("Business info") as HTMLTextAreaElement).value).toBe("Typed, not saved")
  })

  it("tries the AI with the unsaved form, and not on Starter", async () => {
    query.current = { data: settings }
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Yes, we do.", aiAnswersNow: true })
    renderCard()
    // Nothing to answer from yet.
    expect(screen.getByText("Write some business info, or add a website or PDF, to try it.")).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Business info"), { target: { value: "Typed, not saved" } })
    fireEvent.change(screen.getByLabelText("Monday closes"), { target: { value: "08:00" } })
    fireEvent.change(screen.getByLabelText("Try it as a customer"), { target: { value: "Open now?" } })
    fireEvent.click(screen.getByRole("button", { name: "Send test message" }))
    await waitFor(() => expect(screen.getByText("Yes, we do.")).toBeTruthy())
    const [, , input] = api.testAiAutoReply.mock.calls[0]
    expect(input).toMatchObject({ businessInfo: "Typed, not saved", messages: [{ from: "customer", text: "Open now?" }] })
    // The hours in the form aren't valid: the saved ones are used.
    expect(input).not.toHaveProperty("hours")
    expect(api.saveAiAutoReply).not.toHaveBeenCalled()

    cleanup()
    query.current = { data: { ...settings, planAllows: false, businessInfo: "x" } }
    renderCard()
    expect(screen.queryByLabelText("Try it as a customer")).toBeNull()
  })

  it("blocks a closing time before the opening time", () => {
    query.current = { data: settings }
    renderCard()
    fireEvent.change(screen.getByLabelText("Monday closes"), { target: { value: "08:00" } })
    expect(screen.getByText(/Monday: closing time must be after/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true)
  })

  it("shows and saves the wait during business hours", async () => {
    query.current = {
      data: {
        ...settings,
        businessInfo: "Info",
        duringHoursWaitMinutes: 10,
        duringHoursWaitOptions: [0, 2, 5, 10, 15, 30],
        defaultHandoffMessageDuringHours: "We'll get back to you shortly.",
      },
    }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info" })
    renderCard()
    expect(screen.getByText("Reply with AI")).toBeTruthy()
    expect(screen.getByLabelText("During business hours").textContent).toBe("Reply if no one answers in 10 min")
    expect(screen.getByText(/If nobody from your team replies to a message within 10 minutes/)).toBeTruthy()
    expect(screen.getByText(/During business hours, the AI sends: “We'll get back to you shortly.”/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText("Message when the AI hands over"), { target: { value: "We'll call you." } })
    expect(screen.getByText("Also sent during business hours, so word it to fit both.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).toMatchObject({ duringHoursWaitMinutes: 10 })
  })

  it("says the AI stays out during hours when off, and saves null", async () => {
    query.current = {
      data: { ...settings, businessInfo: "Info", duringHoursWaitMinutes: null, duringHoursWaitOptions: [0, 5] },
    }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info" })
    renderCard()
    expect(screen.getByText("Reply with AI outside business hours")).toBeTruthy()
    expect(screen.getByText("The AI stays out while your team is in.")).toBeTruthy()
    expect(screen.queryByText(/During business hours, the AI sends/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).toMatchObject({ duringHoursWaitMinutes: null })
  })

  it("says the wait changes nothing when every day is closed", () => {
    const closed = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
    query.current = {
      data: { ...settings, hours: closed, duringHoursWaitMinutes: 5, duringHoursWaitOptions: [0, 5] },
    }
    renderCard()
    expect(screen.getByText("Every day is closed above, so the AI already answers all the time.")).toBeTruthy()
  })

  it("leaves the wait out for an older backend", async () => {
    query.current = { data: { ...settings, businessInfo: "Info" } }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info" })
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: true })
    renderCard()
    expect(screen.queryByLabelText("During business hours")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).not.toHaveProperty("duringHoursWaitMinutes")
    fireEvent.change(screen.getByLabelText("Try it as a customer"), { target: { value: "Hi" } })
    fireEvent.click(screen.getByRole("button", { name: "Send test message" }))
    await waitFor(() => expect(screen.getByText("Hi!")).toBeTruthy())
    expect(api.testAiAutoReply.mock.calls[0][2]).not.toHaveProperty("duringHoursWaitMinutes")
  })

  it("saves the booking link, sends it with test messages, and shows how customers get it", async () => {
    const link = "https://letsbook.me/booking/nest"
    query.current = {
      data: {
        ...settings,
        businessInfo: "Info",
        bookingUrl: link,
        bookingLinkExample: {
          url: `${link}?checkin=2027-01-06&checkout=2027-01-07&adults=2&children=0`,
          filled: true,
          checkin: "2027-01-06",
          checkout: "2027-01-07",
          adults: 2,
        },
      },
    }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info", bookingUrl: link })
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: true })
    renderCard()
    const input = screen.getByLabelText("Online booking link (optional)") as HTMLInputElement
    expect(input.value).toBe(link)
    expect(screen.getByText(/A customer asking about 6 Jan to 7 Jan, 2 people, gets:/)).toBeTruthy()

    // Edited and not saved: the example is of the saved link, so it hides.
    fireEvent.change(input, { target: { value: "https://hotel.example.com/book" } })
    expect(screen.queryByText(/A customer asking about/)).toBeNull()
    fireEvent.change(screen.getByLabelText("Try it as a customer"), { target: { value: "Hi" } })
    fireEvent.click(screen.getByRole("button", { name: "Send test message" }))
    await waitFor(() => expect(api.testAiAutoReply).toHaveBeenCalled())
    expect(api.testAiAutoReply.mock.calls[0][2]).toMatchObject({ bookingUrl: "https://hotel.example.com/book" })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).toMatchObject({ bookingUrl: "https://hotel.example.com/book" })
  })

  it("says when a saved booking link has no dates to fill in", () => {
    query.current = {
      data: {
        ...settings,
        bookingUrl: "https://hotel.example.com/book",
        bookingLinkExample: {
          url: "https://hotel.example.com/book",
          filled: false,
          checkin: "2027-01-06",
          checkout: "2027-01-07",
        },
      },
    }
    renderCard()
    expect(screen.getByText(/Customers' dates can't be filled into this link, so they get it as it is/)).toBeTruthy()
  })

  it("saves the live availability switch with the form", async () => {
    query.current = {
      data: {
        ...settings,
        businessInfo: "Info",
        bookingUrl: "https://letsbook.me/booking/nest",
        bookingLookup: false,
        bookingLookupAvailable: true,
      },
    }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info" })
    renderCard()
    fireEvent.click(screen.getByLabelText("Check live availability on this page"))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).toMatchObject({ bookingLookup: true })
  })

  it("leaves the hidden switch out of the save where the server can't look up", async () => {
    query.current = {
      data: { ...settings, businessInfo: "Info", bookingUrl: "", bookingLookup: true, bookingLookupAvailable: false },
    }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info" })
    renderCard()
    expect(screen.queryByLabelText("Check live availability on this page")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).not.toHaveProperty("bookingLookup")
  })

  it("leaves the booking link out for an older backend", async () => {
    query.current = { data: { ...settings, businessInfo: "Info" } }
    api.saveAiAutoReply.mockResolvedValue({ ...settings, businessInfo: "Info" })
    renderCard()
    expect(screen.queryByLabelText("Online booking link (optional)")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(api.saveAiAutoReply).toHaveBeenCalled())
    expect(api.saveAiAutoReply.mock.calls[0][2]).not.toHaveProperty("bookingUrl")
    expect(api.saveAiAutoReply.mock.calls[0][2]).not.toHaveProperty("bookingLookup")
  })

  it("reports a failed save", async () => {
    query.current = { data: { ...settings, businessInfo: "Info" } }
    api.saveAiAutoReply.mockRejectedValue(new Error("boom"))
    renderCard()
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await waitFor(() => expect(toastActionError).toHaveBeenCalled())
  })
})
