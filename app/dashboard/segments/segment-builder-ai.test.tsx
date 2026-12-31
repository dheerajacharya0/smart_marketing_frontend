// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

/** The AI box inside the segment builder: fill, keep a typed name, Undo. */

const api = vi.hoisted(() => ({
  draftSegmentWithAi: vi.fn(),
  previewSegment: vi.fn(),
  createSegment: vi.fn(),
  updateSegment: vi.fn(),
}))
vi.mock("@/services/api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), ...api }))
vi.mock("@/hooks/use-queries", () => ({
  useAds: () => ({ data: [] }),
  useCampaigns: () => ({ data: [] }),
  useContactAttributeKeys: () => ({ data: ["city"] }),
  useContactTags: () => ({ data: [{ tag: "vip", count: 3, optedInCount: 1 }] }),
  useContacts: () => ({ data: { items: [] } }),
}))
vi.mock("@/components/contact-picker", () => ({ ContactPicker: () => null }))
vi.mock("react-hot-toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { SegmentBuilder } from "./segment-builder"

const vipRules = {
  combinator: "and" as const,
  conditions: [{ type: "tag" as const, operator: "has" as const, value: "vip" }],
}

const nameInput = () => screen.getByLabelText("Name") as HTMLInputElement

async function fill(prompt = "my vip customers") {
  fireEvent.change(screen.getByLabelText(/Describe who you want/), { target: { value: prompt } })
  fireEvent.click(screen.getByRole("button", { name: /Fill the rules/ }))
  await screen.findByRole("button", { name: /Undo/ })
}

beforeEach(() => {
  vi.clearAllMocks()
  api.previewSegment.mockResolvedValue({ total: 3, sample: [] })
  api.draftSegmentWithAi.mockResolvedValue({ rules: vipRules, name: "VIP customers", notes: [], used: 1, limit: 50 })
})
afterEach(cleanup)

describe("SegmentBuilder AI fill", () => {
  it("fills the rules and an empty name, then Undo puts both back", async () => {
    render(<SegmentBuilder accountId="acc-1" onSaved={vi.fn()} />)
    expect(screen.getByText("Complete every condition to see who matches.")).toBeTruthy()

    await fill()
    expect(nameInput().value).toBe("VIP customers")
    expect(await screen.findByText(/label has vip/)).toBeTruthy()
    await waitFor(() => expect(api.previewSegment).toHaveBeenCalledWith("acc-1", vipRules, 10))

    fireEvent.click(screen.getByRole("button", { name: /Undo/ }))
    expect(nameInput().value).toBe("")
    expect(screen.getByText("Complete every condition to see who matches.")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull()
  })

  it("keeps a name the owner typed", async () => {
    render(<SegmentBuilder accountId="acc-1" onSaved={vi.fn()} />)
    fireEvent.change(nameInput(), { target: { value: "My list" } })
    await fill()
    expect(nameInput().value).toBe("My list")
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }))
    expect(nameInput().value).toBe("My list")
  })

  it("keeps a name typed while the AI was working", async () => {
    let answer: (v: unknown) => void = () => {}
    api.draftSegmentWithAi.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    render(<SegmentBuilder accountId="acc-1" onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Describe who you want/), { target: { value: "vip customers" } })
    fireEvent.click(screen.getByRole("button", { name: /Fill the rules/ }))
    // Typed after the click, before the answer.
    fireEvent.change(nameInput(), { target: { value: "Typed meanwhile" } })
    answer({ rules: vipRules, name: "VIP customers", notes: [], used: 1, limit: 50 })
    await screen.findByRole("button", { name: /Undo/ })
    expect(nameInput().value).toBe("Typed meanwhile")
    expect(await screen.findByText(/label has vip/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }))
    expect(nameInput().value).toBe("Typed meanwhile")
  })

  it("goes back to the owner's own rules after two fills in a row", async () => {
    render(<SegmentBuilder accountId="acc-1" onSaved={vi.fn()} />)
    await fill()
    api.draftSegmentWithAi.mockResolvedValue({
      rules: { combinator: "and", conditions: [{ type: "field", field: "optedIn", operator: "is_true" }] },
      name: "Opted in",
      notes: [],
      used: 2,
      limit: 50,
    })
    fireEvent.click(screen.getByRole("button", { name: /Fill the rules/ }))
    await waitFor(() => expect(api.draftSegmentWithAi).toHaveBeenCalledTimes(2))
    await screen.findByText(/2 of 50/)
    // The second fill didn't overwrite the first AI name.
    expect(nameInput().value).toBe("VIP customers")
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }))
    expect(nameInput().value).toBe("")
    expect(screen.getByText("Complete every condition to see who matches.")).toBeTruthy()
  })

  it("replaces the rules of a segment being edited, and Undo restores them", async () => {
    render(
      <SegmentBuilder
        accountId="acc-1" onSaved={vi.fn()}
        segment={
          {
            id: "s-1",
            name: "Pune",
            description: null,
            type: "dynamic",
            rules: {
              combinator: "and",
              conditions: [{ type: "attribute", key: "city", operator: "equals", value: "Pune" }],
            },
          } as never
        }
      />
    )
    expect(await screen.findByText(/city/)).toBeTruthy()
    await fill()
    expect(nameInput().value).toBe("Pune")
    expect(await screen.findByText(/label has vip/)).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }))
    await waitFor(() =>
      expect(api.previewSegment).toHaveBeenLastCalledWith(
        "acc-1",
        { combinator: "and", conditions: [{ type: "attribute", key: "city", operator: "equals", value: "Pune" }] },
        10
      )
    )
  })

  it("hides the AI box for a fixed list, which has no rules", () => {
    render(<SegmentBuilder accountId="acc-1" onSaved={vi.fn()} />)
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Fixed list" }))
    fireEvent.click(screen.getByRole("tab", { name: "Fixed list" }))
    expect(screen.getByLabelText(/Describe who you want/).closest(".hidden")).toBeTruthy()
  })
})
