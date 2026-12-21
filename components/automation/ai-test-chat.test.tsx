// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

/** The test chat on the AI auto-reply card, API mocked. */

const api = vi.hoisted(() => {
  class ApiError extends Error {
    constructor(
      message: string,
      public status: number,
    ) {
      super(message)
    }
  }
  return { ApiError, testAiAutoReply: vi.fn() }
})
vi.mock("@/services/api", () => api)
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))

import { AiTestChat } from "./ai-test-chat"

const day = [{ start: "09:00", end: "18:00" }]
const hours = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: [] }

function renderChat(props: Partial<Parameters<typeof AiTestChat>[0]> = {}) {
  render(
    <AiTestChat
      accountId="acc"
      phoneNumberId="pn1"
      businessInfo="We sell sarees"
      timeZone="Asia/Kolkata"
      hours={hours}
      handoffMessage=""
      {...props}
    />,
  )
}

const box = () => screen.getByLabelText("Try it as a customer") as HTMLInputElement
const ask = (text: string) => {
  fireEvent.change(box(), { target: { value: text } })
  fireEvent.click(screen.getByRole("button", { name: "Send test message" }))
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AiTestChat", () => {
  it("sends the chat so far with the form values and shows the reply", async () => {
    api.testAiAutoReply
      .mockResolvedValueOnce({ action: "reply", text: "Hello! How can we help?", aiAnswersNow: true })
      .mockResolvedValueOnce({ action: "reply", text: "Yes, to Pune too.", aiAnswersNow: true })
    renderChat()
    ask("Hi")
    await waitFor(() => expect(screen.getByText("Hello! How can we help?")).toBeTruthy())
    expect(box().value).toBe("")
    // The box was disabled while waiting: it gets the focus back for the next message.
    await waitFor(() => expect(document.activeElement).toBe(box()))
    ask("Do you deliver to Pune?")
    await waitFor(() => expect(screen.getByText("Yes, to Pune too.")).toBeTruthy())
    const [phoneNumberId, accountId, input] = api.testAiAutoReply.mock.calls[1]
    expect(phoneNumberId).toBe("pn1")
    expect(accountId).toBe("acc")
    expect(input).toEqual({
      messages: [
        { from: "customer", text: "Hi" },
        { from: "business", text: "Hello! How can we help?" },
        { from: "customer", text: "Do you deliver to Pune?" },
      ],
      businessInfo: "We sell sarees",
      timeZone: "Asia/Kolkata",
      hours,
      handoffMessage: "",
    })
    expect(screen.getAllByText("AI reply")).toHaveLength(2)
  })

  it("marks a handoff and says when the AI wouldn't answer real customers now", async () => {
    api.testAiAutoReply.mockResolvedValue({
      action: "handoff",
      text: "A member of our team will get back to you.",
      aiAnswersNow: false,
    })
    renderChat()
    ask("I want a refund")
    await waitFor(() => expect(screen.getByText(/Handed to your team/)).toBeTruthy())
    expect(screen.getByText("A member of our team will get back to you.")).toBeTruthy()
    expect(screen.getByText(/within your business hours now/)).toBeTruthy()
  })

  it("shows the website photos the AI would send after its reply", async () => {
    api.testAiAutoReply.mockResolvedValue({
      action: "reply",
      text: "Sending photos of the deluxe room.",
      aiAnswersNow: true,
      photos: [
        { url: "https://hotel.example.com/media/bed.jpg", alt: "Carved king bed" },
        { url: "https://hotel.example.com/media/bath.jpg", alt: "Marble bathroom" },
      ],
    })
    renderChat()
    ask("deluxe room photos?")
    await waitFor(() => expect(screen.getByText("AI reply, then 2 photos from your website")).toBeTruthy())
    const bed = screen.getByAltText("Carved king bed") as HTMLImageElement
    expect(bed.src).toBe("https://hotel.example.com/media/bed.jpg")
    expect(bed.closest("a")?.getAttribute("rel")).toBe("noopener noreferrer nofollow")
    expect(screen.getByAltText("Marble bathroom")).toBeTruthy()
    // Each photo shows the caption the customer gets with it.
    expect(screen.getByText("Carved king bed", { selector: "figcaption" })).toBeTruthy()

    // The next message tells the AI which photos it already sent.
    ask("any more?")
    await waitFor(() => expect(api.testAiAutoReply).toHaveBeenCalledTimes(2))
    expect(api.testAiAutoReply.mock.calls[1][2].messages).toEqual([
      { from: "customer", text: "deluxe room photos?" },
      { from: "business", text: "Sending photos of the deluxe room." },
      { from: "business", text: "[Sent a photo: Carved king bed]" },
      { from: "business", text: "[Sent a photo: Marble bathroom]" },
      { from: "customer", text: "any more?" },
    ])
  })

  it("shows the PDFs the AI would send, and tells it next time which it sent", async () => {
    api.testAiAutoReply.mockResolvedValue({
      action: "reply",
      text: "Sending our rate card.",
      aiAnswersNow: true,
      photos: [{ url: "https://hotel.example.com/media/bed.jpg", alt: "Carved king bed" }],
      files: [{ name: "Rate card.pdf" }],
    })
    renderChat()
    ask("rate card please")
    await waitFor(() =>
      expect(screen.getByText("AI reply, then 1 photo from your website and 1 file")).toBeTruthy(),
    )
    expect(screen.getByRole("list", { name: "Files the AI sends" }).textContent).toContain("Rate card.pdf")

    ask("thanks")
    await waitFor(() => expect(api.testAiAutoReply).toHaveBeenCalledTimes(2))
    expect(api.testAiAutoReply.mock.calls[1][2].messages).toEqual([
      { from: "customer", text: "rate card please" },
      { from: "business", text: "Sending our rate card." },
      { from: "business", text: "[Sent a photo: Carved king bed]" },
      { from: "business", text: "[Sent a file: Rate card.pdf]" },
      { from: "customer", text: "thanks" },
    ])
  })

  it("puts the message back when the AI couldn't answer", async () => {
    const err = new Error("The AI couldn't answer just now. Try again in a minute.")
    api.testAiAutoReply.mockRejectedValue(err)
    renderChat()
    ask("Hello?")
    await waitFor(() => expect(toastActionError).toHaveBeenCalledWith(err, "Couldn't get an answer from the AI"))
    expect(box().value).toBe("Hello?")
    expect(screen.queryByText("Hello?", { selector: "p" })).toBeNull()
  })

  it("leaves the hours out when the form's aren't valid, and clears the chat", async () => {
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: true })
    renderChat({ hours: undefined })
    ask("Hi")
    await waitFor(() => expect(screen.getByText("Hi!")).toBeTruthy())
    expect(api.testAiAutoReply.mock.calls[0][2]).not.toHaveProperty("hours")
    fireEvent.click(screen.getByRole("button", { name: "Clear chat" }))
    expect(screen.queryByText("Hi!")).toBeNull()
  })

  it("says which value the AI couldn't back up when it held its answer back", async () => {
    api.testAiAutoReply.mockResolvedValue({
      action: "handoff",
      text: "We'll get back to you.",
      aiAnswersNow: true,
      heldBack: { kind: "number", value: "1299" },
    })
    renderChat()
    ask("Price?")
    await waitFor(() => expect(screen.getByText(/The AI's answer had “1299”/)).toBeTruthy())
    expect(screen.getByText(/Handed to your team/)).toBeTruthy()
  })

  it("adds no held-back note to a plain handoff or an older backend's answer", async () => {
    api.testAiAutoReply.mockResolvedValue({ action: "handoff", text: "We'll get back to you.", aiAnswersNow: true })
    renderChat()
    ask("Refund?")
    await waitFor(() => expect(screen.getByText(/Handed to your team/)).toBeTruthy())
    expect(screen.queryByText(/The AI's answer had/)).toBeNull()
    expect(screen.queryByText(/Your team would see/)).toBeNull()
  })

  it("shows the summary the team would get with a handoff, never with a reply", async () => {
    api.testAiAutoReply.mockResolvedValueOnce({
      action: "handoff",
      text: "We'll get back to you.",
      summary: "Wants a refund for a broken parcel.",
      aiAnswersNow: true,
    })
    renderChat()
    ask("My parcel came broken, refund please")
    await waitFor(() =>
      expect(screen.getByText(/Your team would see: .Wants a refund for a broken parcel../)).toBeTruthy(),
    )
  })

  it("sends the wait and says a real customer waits for the team first", async () => {
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: true, waitMinutes: 10 })
    renderChat({ duringHoursWaitMinutes: 10 })
    ask("Hi")
    await waitFor(() => expect(screen.getByText(/doesn't reply within 10 minutes/)).toBeTruthy())
    expect(api.testAiAutoReply.mock.calls[0][2]).toMatchObject({ duringHoursWaitMinutes: 10 })
    fireEvent.click(screen.getByRole("button", { name: "Clear chat" }))
    expect(screen.queryByText(/doesn't reply within/)).toBeNull()
  })

  it("adds no wait note when the AI answers right away or outside hours", async () => {
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: true, waitMinutes: 0 })
    renderChat({ duringHoursWaitMinutes: 0 })
    ask("Hi")
    await waitFor(() => expect(screen.getByText("Hi!")).toBeTruthy())
    expect(screen.queryByText(/within your business hours now/)).toBeNull()
  })

  it("says customers get none of it while the AI is switched off", async () => {
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: false })
    renderChat({ aiOn: false })
    expect(screen.queryByText(/AI auto-reply is off/)).toBeNull()
    ask("Hi")
    await waitFor(() => expect(screen.getByText(/AI auto-reply is off/)).toBeTruthy())
    // One note at a time: off says more than "within your hours".
    expect(screen.queryByText(/within your business hours now/)).toBeNull()
  })

  it("words the per-minute limit plainly, and keeps the daily cap's own message", async () => {
    const { ApiError } = api
    api.testAiAutoReply.mockRejectedValueOnce(new ApiError("ThrottlerException: Too Many Requests", 429))
    renderChat()
    ask("Hi")
    await waitFor(() => expect(toastActionError).toHaveBeenCalled())
    expect((toastActionError.mock.calls[0][0] as Error).message).toMatch(/Wait a minute and send it again/)
    const daily = new ApiError("You've used all 100 test messages for the last 24 hours. Try again in a few hours.", 429)
    api.testAiAutoReply.mockRejectedValueOnce(daily)
    fireEvent.click(screen.getByRole("button", { name: "Send test message" }))
    await waitFor(() => expect(toastActionError).toHaveBeenCalledTimes(2))
    expect(toastActionError.mock.calls[1][0]).toBe(daily)
  })

  it("sends once when Enter is pressed twice quickly", async () => {
    let answer: (v: unknown) => void = () => {}
    api.testAiAutoReply.mockReturnValue(new Promise((r) => (answer = r)))
    renderChat()
    fireEvent.change(box(), { target: { value: "Hi" } })
    const form = box().closest("form")!
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(api.testAiAutoReply).toHaveBeenCalledTimes(1)
    answer({ action: "reply", text: "Hello", aiAnswersNow: true })
    await waitFor(() => expect(screen.getByText("Hello")).toBeTruthy())
  })

  it("gives the box its focus back when the first message fails", async () => {
    api.testAiAutoReply.mockRejectedValueOnce(new Error("down"))
    renderChat()
    ask("Hi")
    await waitFor(() => expect(box().value).toBe("Hi"))
    await waitFor(() => expect(document.activeElement).toBe(box()))
  })

  it("can't send while there is nothing to answer from", () => {
    renderChat({ blocked: "Add your business info, a website or a PDF first." })
    expect(box().disabled).toBe(true)
    expect(screen.getByText("Add your business info, a website or a PDF first.")).toBeTruthy()
    expect(api.testAiAutoReply).not.toHaveBeenCalled()
  })

  it("sends the live availability switch and says the page was checked", async () => {
    api.testAiAutoReply.mockResolvedValue({
      action: "reply",
      text: "Retro is free at ₹10,290 for 2 nights.",
      aiAnswersNow: true,
      liveAvailability: "found",
    })
    renderChat({ bookingUrl: "https://letsbook.me/booking/nest", bookingLookup: true })
    ask("10 to 12 Jan?")
    await waitFor(() => expect(screen.getByText("Checked live on your booking page for these dates.")).toBeTruthy())
    expect(api.testAiAutoReply.mock.calls[0][2]).toMatchObject({ bookingLookup: true })
  })

  it("says when the booking page couldn't be read, and nothing when it wasn't asked", async () => {
    api.testAiAutoReply.mockResolvedValueOnce({
      action: "reply",
      text: "See the link below.",
      aiAnswersNow: true,
      liveAvailability: "blocked",
    })
    renderChat({ bookingLookup: true })
    ask("10 to 12 Jan?")
    await waitFor(() =>
      expect(screen.getByText(/Your booking page didn't let the AI read it/)).toBeTruthy(),
    )
    api.testAiAutoReply.mockResolvedValueOnce({ action: "reply", text: "Hello!", aiAnswersNow: true, liveAvailability: "off" })
    ask("Hi")
    await waitFor(() => expect(screen.getByText("Hello!")).toBeTruthy())
    expect(screen.getAllByText(/booking page/).length).toBe(1)
  })

  it("shows the checking line before the answer, and sends both as context", async () => {
    api.testAiAutoReply.mockResolvedValueOnce({
      action: "reply",
      text: "Retro is free at ₹10,290.",
      aiAnswersNow: true,
      liveAvailability: "found",
      checking: "One moment, checking 10 to 12 Jan 🙏",
    })
    renderChat({ bookingLookup: true })
    ask("10 to 12 Jan?")
    await waitFor(() => expect(screen.getByText("Retro is free at ₹10,290.")).toBeTruthy())
    expect(screen.getByText("One moment, checking 10 to 12 Jan 🙏")).toBeTruthy()
    expect(screen.getByText("AI reply, sent while it reads your booking page")).toBeTruthy()
    api.testAiAutoReply.mockResolvedValueOnce({ action: "reply", text: "Ok!", aiAnswersNow: true })
    ask("Thanks")
    await waitFor(() => expect(screen.getByText("Ok!")).toBeTruthy())
    const sent = api.testAiAutoReply.mock.calls[1][2].messages.map((m: { text: string }) => m.text)
    expect(sent).toEqual(["10 to 12 Jan?", "One moment, checking 10 to 12 Jan 🙏", "Retro is free at ₹10,290.", "Thanks"])
  })

  it("leaves the switch out for an older backend", async () => {
    api.testAiAutoReply.mockResolvedValue({ action: "reply", text: "Hi!", aiAnswersNow: true })
    renderChat()
    ask("Hi")
    await waitFor(() => expect(screen.getByText("Hi!")).toBeTruthy())
    expect(api.testAiAutoReply.mock.calls[0][2]).not.toHaveProperty("bookingLookup")
  })
})
