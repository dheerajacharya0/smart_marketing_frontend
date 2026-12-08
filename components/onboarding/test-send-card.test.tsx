// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createElement, type ReactNode } from "react"

const listWhatsappTemplates = vi.fn()
const getWabaHealth = vi.fn()
const sendWhatsappTemplate = vi.fn()
const { ApiError } = vi.hoisted(() => ({ ApiError: class ApiError extends Error {} }))
vi.mock("@/services/api", () => ({
  ApiError,
  listWhatsappTemplates: (...a: unknown[]) => listWhatsappTemplates(...a),
  getWabaHealth: (...a: unknown[]) => getWabaHealth(...a),
  sendWhatsappTemplate: (...a: unknown[]) => sendWhatsappTemplate(...a),
}))

import { TestSendCard } from "./test-send-card"

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return createElement(QueryClientProvider, { client }, node)
}

const helloWorld = {
  name: "hello_world",
  status: "APPROVED",
  language: "en_US",
  category: "UTILITY",
  components: [{ type: "BODY", text: "Welcome and congratulations!!" }],
}

const healthRow = (status: string | null) => ({
  phoneNumberId: "pn1",
  displayPhoneNumber: "+91 63512 71292",
  wabaId: "w1",
  status,
  problems: [],
  notes: [],
  checkedAt: null,
  changedAt: null,
})

function renderCard() {
  return render(
    wrap(
      createElement(TestSendCard, {
        accountId: "acc1",
        wabaId: "w1",
        phoneNumberId: "pn1",
        businessNumber: "+91 63512 71292",
      }),
    ),
  )
}

async function typeNumber(national: string) {
  const input = await screen.findByLabelText("Your WhatsApp number")
  fireEvent.change(input, { target: { value: national } })
}

beforeEach(() => {
  listWhatsappTemplates.mockResolvedValue([helloWorld])
  getWabaHealth.mockResolvedValue([healthRow("AVAILABLE")])
  sendWhatsappTemplate.mockResolvedValue({ messages: [{ id: "wamid.1" }] })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("TestSendCard", () => {
  it("sends hello_world to the number typed, with no components", async () => {
    renderCard()
    await typeNumber("9828636666")
    fireEvent.click(screen.getByRole("button", { name: /send test message/i }))

    await waitFor(() => expect(sendWhatsappTemplate).toHaveBeenCalledTimes(1))
    expect(sendWhatsappTemplate).toHaveBeenCalledWith({
      accountId: "acc1",
      phoneNumberId: "pn1",
      to: "919828636666",
      templateName: "hello_world",
      languageCode: "en_US",
    })
    expect(await screen.findByText("Sent")).toBeTruthy()
    expect(screen.getByRole("button", { name: /send again/i })).toBeTruthy()
  })

  it("refuses to send to the number being connected", async () => {
    renderCard()
    await typeNumber("6351271292")
    fireEvent.click(screen.getByRole("button", { name: /send test message/i }))

    expect(await screen.findByText(/can't message itself/i)).toBeTruthy()
    expect(sendWhatsappTemplate).not.toHaveBeenCalled()
  })

  it("disables sending while Meta blocks the number", async () => {
    getWabaHealth.mockResolvedValue([healthRow("BLOCKED")])
    renderCard()
    await typeNumber("9828636666")

    expect(await screen.findByText("Fix the Meta problem above first")).toBeTruthy()
    const button = screen.getByRole("button", { name: /send test message/i }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })

  it("shows the refusal and asks Meta for fresh health when the send fails", async () => {
    sendWhatsappTemplate.mockRejectedValue(new Error("Meta refused the message"))
    renderCard()
    await typeNumber("9828636666")
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalledWith("acc1"))
    getWabaHealth.mockResolvedValue([healthRow("BLOCKED")])
    fireEvent.click(screen.getByRole("button", { name: /send test message/i }))

    expect(await screen.findByText("Test message not sent")).toBeTruthy()
    expect(screen.queryByText("Sent")).toBeNull()
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalledWith("acc1", true))
    // The fresh read lands in the shared cache, so the block shows at once.
    expect(await screen.findByText("Fix the Meta problem above first")).toBeTruthy()
  })

  it("keeps the error when the fresh health read fails too", async () => {
    sendWhatsappTemplate.mockRejectedValue(new Error("Meta refused the message"))
    renderCard()
    await typeNumber("9828636666")
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalledWith("acc1"))
    getWabaHealth.mockRejectedValue(new Error("network"))
    fireEvent.click(screen.getByRole("button", { name: /send test message/i }))

    expect(await screen.findByText("Test message not sent")).toBeTruthy()
    await waitFor(() => expect(getWabaHealth).toHaveBeenCalledWith("acc1", true))
  })

  it("sends once when the button is clicked twice quickly", async () => {
    let finish: (v: unknown) => void = () => {}
    sendWhatsappTemplate.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    renderCard()
    await typeNumber("9828636666")
    const button = screen.getByRole("button", { name: /send test message/i })
    fireEvent.click(button)
    fireEvent.click(button)
    finish({ messages: [{ id: "wamid.1" }] })

    expect(await screen.findByText("Sent")).toBeTruthy()
    expect(sendWhatsappTemplate).toHaveBeenCalledTimes(1)
  })

  it("clears an old error when the number is edited", async () => {
    sendWhatsappTemplate.mockRejectedValue(new Error("Meta refused the message"))
    renderCard()
    await typeNumber("9828636666")
    fireEvent.click(screen.getByRole("button", { name: /send test message/i }))
    expect(await screen.findByText("Test message not sent")).toBeTruthy()

    await typeNumber("9828636667")
    expect(screen.queryByText("Test message not sent")).toBeNull()
  })

  it("shows the message that will arrive, and picks utility over marketing", async () => {
    listWhatsappTemplates.mockResolvedValue([
      { ...helloWorld, name: "real_estate_campaign_1o1", category: "MARKETING", components: [{ type: "BODY", text: "Flats from 40L" }] },
      { ...helloWorld, name: "order_ready", components: [{ type: "BODY", text: "Your order is ready" }] },
    ])
    renderCard()

    expect(await screen.findByText("Your order is ready")).toBeTruthy()
    expect(screen.getByText("order_ready")).toBeTruthy()
    expect(screen.queryByText("Flats from 40L")).toBeNull()
  })

  it("points to template creation when no template can be sent as is", async () => {
    listWhatsappTemplates.mockResolvedValue([
      { ...helloWorld, name: "order_update", components: [{ type: "BODY", text: "Hi {{1}}" }] },
    ])
    renderCard()

    expect(await screen.findByText("No template ready to send yet")).toBeTruthy()
    const link = screen.getByRole("link", { name: /create a template/i })
    expect(link.getAttribute("href")).toBe("/dashboard/whatsapp/acc1/templates?wabaId=w1")
  })
})
