// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

/** The booking link and live availability settings, API mocked. */

const api = vi.hoisted(() => ({ testAiBookingLookup: vi.fn() }))
vi.mock("@/services/api", () => api)

import type { AiAutoReplySettings } from "@/services/api"
import { AiBookingSettings } from "./ai-booking-settings"

const link = "https://letsbook.me/booking/nest"
const settings = {
  phoneNumberId: "pn1",
  enabled: true,
  businessInfo: "Info",
  timeZone: "Asia/Kolkata",
  hours: {} as never,
  handoffMessage: "",
  defaultHandoffMessage: "",
  planAllows: true,
  bookingUrl: link,
  bookingLookup: false,
  bookingLookupAvailable: true,
  bookingLinkExample: null as AiAutoReplySettings["bookingLinkExample"],
}

function renderSettings(over: Partial<typeof settings> & Record<string, unknown> = {}, props = {}) {
  const onLookupChange = vi.fn()
  const onBookingUrlChange = vi.fn()
  const s = { ...settings, ...over }
  render(
    <AiBookingSettings
      accountId="acc"
      phoneNumberId="pn1"
      settings={s}
      bookingUrl={s.bookingUrl ?? ""}
      onBookingUrlChange={onBookingUrlChange}
      lookup={s.bookingLookup ?? false}
      onLookupChange={onLookupChange}
      {...props}
    />,
  )
  return { onLookupChange, onBookingUrlChange }
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AiBookingSettings", () => {
  it("shows a one-date example for an appointment or table link", () => {
    renderSettings({
      bookingUrl: "https://salon.example.com/book?date=2027-01-06",
      bookingLinkExample: {
        url: "https://salon.example.com/book?date=2027-01-06",
        filled: true,
        checkin: "2027-01-06",
        adults: 2,
      },
    })
    expect(screen.getByText(/A customer asking about 6 Jan, 2 people, gets:/)).toBeTruthy()
  })

  it("turns live availability on, and tests what the AI reads", async () => {
    api.testAiBookingLookup.mockResolvedValue({
      url: `${link}?checkin=2027-01-06`,
      checkin: "2027-01-06",
      checkout: "2027-01-08",
      adults: 2,
      ok: true,
      reason: null,
      text: "Retro\n₹10,290.00\nTotal for 2 Nights",
    })
    const { onLookupChange } = renderSettings()
    fireEvent.click(screen.getByLabelText("Check live availability on this page"))
    expect(onLookupChange).toHaveBeenCalledWith(true)
    fireEvent.click(screen.getByRole("button", { name: "Test lookup" }))
    await waitFor(() => expect(screen.getByLabelText("What the AI read").textContent).toContain("₹10,290.00"))
    expect(screen.getByText(/The AI read your page for 6 Jan to 8 Jan, 2 people/)).toBeTruthy()
    expect(api.testAiBookingLookup).toHaveBeenCalledWith("pn1", "acc", link)
  })

  it("explains a page that refused the AI", async () => {
    api.testAiBookingLookup.mockResolvedValue({
      url: link,
      checkin: "2027-01-06",
      checkout: null,
      adults: 2,
      ok: false,
      reason: "blocked",
      text: null,
    })
    renderSettings()
    fireEvent.click(screen.getByRole("button", { name: "Test lookup" }))
    await waitFor(() => expect(screen.getByText(/didn't let the AI read it/)).toBeTruthy())
  })

  it("shows the backend's message when the test can't run", async () => {
    api.testAiBookingLookup.mockRejectedValue(new Error("Add your booking link first"))
    renderSettings()
    fireEvent.click(screen.getByRole("button", { name: "Test lookup" }))
    await waitFor(() => expect(screen.getByText("Add your booking link first")).toBeTruthy())
  })

  it("hides live availability where the server can't look up, or the backend is older", () => {
    renderSettings({ bookingLookupAvailable: false })
    expect(screen.queryByLabelText("Check live availability on this page")).toBeNull()
    cleanup()
    renderSettings({ bookingLookup: undefined, bookingLookupAvailable: undefined } as never)
    expect(screen.queryByLabelText("Check live availability on this page")).toBeNull()
  })

  it("can't be switched on or tested without a link", () => {
    renderSettings({ bookingUrl: "" })
    expect((screen.getByLabelText("Check live availability on this page") as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole("button", { name: "Test lookup" }) as HTMLButtonElement).disabled).toBe(true)
  })
})
