// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

/** The websites-and-PDFs section of the AI auto-reply card, API mocked. */

const api = vi.hoisted(() => ({
  addAiKnowledgeWebsite: vi.fn(),
  addAiKnowledgePdf: vi.fn(),
  refreshAiKnowledgeSource: vi.fn(),
  removeAiKnowledgeSource: vi.fn(),
  setAiKnowledgeSourceSendable: vi.fn(),
}))
vi.mock("@/services/api", () => api)
const toastActionError = vi.hoisted(() => vi.fn())
vi.mock("@/lib/plan-limit-toast", () => ({ toastActionError }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock("react-hot-toast", () => ({ toast }))

import { AiKnowledgeSources } from "./ai-knowledge-sources"
import type { AiAutoReplySettings, AiKnowledgeSource } from "@/services/api"

const day = [{ start: "09:00", end: "18:00" }]
const base: AiAutoReplySettings = {
  phoneNumberId: "pn1",
  enabled: false,
  businessInfo: "",
  timeZone: "Asia/Kolkata",
  hours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: [] },
  handoffMessage: "",
  defaultHandoffMessage: "x",
  planAllows: true,
  sources: [],
  knowledgeChars: 0,
  maxKnowledgeChars: 50_000,
  maxSourceChars: 20_000,
  maxSources: 5,
}
const site: AiKnowledgeSource = {
  id: "k1",
  kind: "website",
  name: "https://www.shop.example.com/",
  pages: 4,
  chars: 12_300,
  truncated: false,
  fetchedAt: "2026-12-16T09:35:00.000Z",
}
const pdf: AiKnowledgeSource = {
  id: "k2",
  kind: "pdf",
  name: "Price list.pdf",
  pages: 1,
  chars: 900,
  truncated: false,
  fetchedAt: "2026-12-16T09:40:00.000Z",
}

function renderSources(settings: Partial<AiAutoReplySettings> = {}) {
  const onChange = vi.fn()
  render(<AiKnowledgeSources accountId="acc" phoneNumberId="pn1" settings={{ ...base, ...settings }} onChange={onChange} />)
  return onChange
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AiKnowledgeSources", () => {
  it("lists websites and PDFs with what was read", () => {
    renderSources({ sources: [site, pdf], knowledgeChars: 13_200 })
    expect(screen.getByText("shop.example.com")).toBeTruthy()
    expect(screen.getByText("Price list.pdf")).toBeTruthy()
    expect(screen.getByText(/^4 pages · 12,300 characters · read 16 Dec/)).toBeTruthy()
    expect(screen.getByText("1 page · 900 characters")).toBeTruthy()
    expect(screen.getByText("13,200 / 50,000 characters · 2 of 5")).toBeTruthy()
    // Only a website can be read again.
    expect(screen.getAllByRole("button", { name: /^Read .* again$/ })).toHaveLength(1)
  })

  it("adds a website and hands the answer up", async () => {
    const answer = { ...base, sources: [site] }
    api.addAiKnowledgeWebsite.mockResolvedValue(answer)
    const onChange = renderSources()
    fireEvent.change(screen.getByLabelText("Websites and PDFs"), { target: { value: " shop.example.com " } })
    fireEvent.click(screen.getByRole("button", { name: "Add website" }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(answer))
    expect(api.addAiKnowledgeWebsite).toHaveBeenCalledWith("pn1", "acc", "shop.example.com")
    expect((screen.getByLabelText("Websites and PDFs") as HTMLInputElement).value).toBe("")
  })

  it("keeps the address and shows the reason when a website can't be read", async () => {
    const err = new Error("That address isn't a public website")
    api.addAiKnowledgeWebsite.mockRejectedValue(err)
    const onChange = renderSources()
    fireEvent.change(screen.getByLabelText("Websites and PDFs"), { target: { value: "intranet.local" } })
    fireEvent.click(screen.getByRole("button", { name: "Add website" }))
    await waitFor(() => expect(toastActionError).toHaveBeenCalledWith(err, "Couldn't read that website"))
    expect(onChange).not.toHaveBeenCalled()
    expect((screen.getByLabelText("Websites and PDFs") as HTMLInputElement).value).toBe("intranet.local")
  })

  it("uploads a PDF, refusing one over 50 MB without sending it", async () => {
    api.addAiKnowledgePdf.mockResolvedValue({ ...base, sources: [pdf] })
    const onChange = renderSources()
    const input = screen.getByLabelText("PDF to upload")
    const big = new File(["x"], "big.pdf", { type: "application/pdf" })
    Object.defineProperty(big, "size", { value: 51 * 1024 * 1024 })
    fireEvent.change(input, { target: { files: [big] } })
    expect(toast.error).toHaveBeenCalledWith("PDFs can be up to 50 MB")
    expect(api.addAiKnowledgePdf).not.toHaveBeenCalled()
    // A small one says nothing about shrinking photos.
    expect(screen.queryByText(/Shrinking the photos/)).toBeNull()

    const file = new File(["%PDF-1.4"], "Price list.pdf", { type: "application/pdf" })
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(api.addAiKnowledgePdf).toHaveBeenCalledWith("pn1", "acc", file)
  })

  it("uploads a 36 MB PDF and says its photos are being shrunk until it's done", async () => {
    let finish: (settings: AiAutoReplySettings) => void = () => {}
    api.addAiKnowledgePdf.mockReturnValue(new Promise<AiAutoReplySettings>((resolve) => (finish = resolve)))
    const onChange = renderSources()
    const brochure = new File(["%PDF-1.4"], "Rate card.pdf", { type: "application/pdf" })
    Object.defineProperty(brochure, "size", { value: 36 * 1024 * 1024 })
    fireEvent.change(screen.getByLabelText("PDF to upload"), { target: { files: [brochure] } })
    expect(toast.error).not.toHaveBeenCalled()
    expect(api.addAiKnowledgePdf).toHaveBeenCalledWith("pn1", "acc", brochure)
    expect(await screen.findByText(/Shrinking the photos in this PDF/)).toBeTruthy()
    finish({ ...base, sources: [pdf] })
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(screen.queryByText(/Shrinking the photos/)).toBeNull()
  })

  it("refreshes and removes a source", async () => {
    api.refreshAiKnowledgeSource.mockResolvedValue(base)
    api.removeAiKnowledgeSource.mockResolvedValue(base)
    renderSources({ sources: [site] })
    fireEvent.click(screen.getByRole("button", { name: "Read shop.example.com again" }))
    await waitFor(() => expect(api.refreshAiKnowledgeSource).toHaveBeenCalledWith("pn1", "acc", "k1"))
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove shop.example.com" }).hasAttribute("disabled")).toBe(false))
    fireEvent.click(screen.getByRole("button", { name: "Remove shop.example.com" }))
    // Asked first; nothing is removed until it's confirmed.
    expect(screen.getByText("Remove shop.example.com?")).toBeTruthy()
    expect(api.removeAiKnowledgeSource).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Remove" }))
    await waitFor(() => expect(api.removeAiKnowledgeSource).toHaveBeenCalledWith("pn1", "acc", "k1"))
  })

  it("keeps a source when the removal is cancelled", async () => {
    renderSources({ sources: [pdf] })
    fireEvent.click(screen.getByRole("button", { name: "Remove Price list.pdf" }))
    expect(screen.getByText(/upload the PDF again/)).toBeTruthy()
    expect(screen.queryByText(/turns off/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }))
    await waitFor(() => expect(screen.queryByText("Remove Price list.pdf?")).toBeNull())
    expect(api.removeAiKnowledgeSource).not.toHaveBeenCalled()
  })

  it("warns that the AI turns off when its only source goes", () => {
    renderSources({ sources: [site], enabled: true, businessInfo: "  " })
    fireEvent.click(screen.getByRole("button", { name: "Remove shop.example.com" }))
    expect(screen.getByText(/AI auto-reply also turns off/)).toBeTruthy()
  })

  it("lets the owner switch on sending a kept PDF", async () => {
    const after = { ...base, sources: [{ ...pdf, canSend: true, sendable: true }] }
    api.setAiKnowledgeSourceSendable.mockResolvedValue(after)
    const onChange = renderSources({ sources: [{ ...pdf, canSend: true, sendable: false }] })
    const toggle = screen.getByRole("switch", { name: "The AI may send this file to customers" })
    expect(toggle.getAttribute("aria-checked")).toBe("false")
    fireEvent.click(toggle)
    await waitFor(() => expect(api.setAiKnowledgeSourceSendable).toHaveBeenCalledWith("pn1", "acc", "k2", true))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(after))
    expect(toast.success).toHaveBeenCalledWith("The AI can send this PDF")
  })

  it("asks for an old PDF again instead of a switch, and shows none for a website or an older backend", () => {
    renderSources({ sources: [{ ...pdf, canSend: false }, { ...site, canSend: false }] })
    expect(screen.queryByRole("switch")).toBeNull()
    expect(screen.getByText(/Remove it and upload it again to let the AI send it/)).toBeTruthy()
    cleanup()
    renderSources({ sources: [pdf] })
    expect(screen.queryByRole("switch")).toBeNull()
    expect(screen.queryByText(/upload it again to let the AI send it/)).toBeNull()
  })

  it("on Starter, lets sending be switched off but not on", () => {
    renderSources({
      planAllows: false,
      sources: [
        { ...pdf, canSend: true, sendable: true },
        { ...pdf, id: "k3", name: "Menu.pdf", canSend: true, sendable: false },
      ],
    })
    const [on, off] = screen.getAllByRole("switch")
    expect(on.hasAttribute("disabled")).toBe(false)
    expect(off.hasAttribute("disabled")).toBe(true)
  })

  it("on Starter, lets sources be removed but not added or read again", () => {
    renderSources({ planAllows: false, sources: [site] })
    expect(screen.queryByRole("button", { name: "Add website" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Upload PDF" })).toBeNull()
    expect(screen.queryByRole("button", { name: /^Read .* again$/ })).toBeNull()
    expect(screen.getByText(/Upgrade to Growth or Pro to add websites/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "Remove shop.example.com" })).toBeTruthy()
  })

  it("hides adding at the limit, and says when text was left out", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ ...pdf, id: `p${i}`, name: `${i}.pdf` }))
    renderSources({ sources: [...many.slice(0, 4), { ...many[4], truncated: true }] })
    expect(screen.queryByRole("button", { name: "Add website" })).toBeNull()
    expect(screen.queryByRole("button", { name: "Upload PDF" })).toBeNull()
    expect(screen.getByText(/the most there can be/)).toBeTruthy()
    expect(screen.getByText(/Some text was left out: the AI reads up to 20,000 characters of each/)).toBeTruthy()
  })

  it("works with a backend that doesn't send sources yet", () => {
    renderSources({ sources: undefined, knowledgeChars: undefined, maxKnowledgeChars: undefined, maxSources: undefined })
    expect(screen.getByText("0 / 50,000 characters · 0 of 5")).toBeTruthy()
  })
})
