// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

const query = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock("@/hooks/use-queries", () => ({ useConversationAiTags: () => query.current }))

import { AiTagsNote } from "./ai-tags-note"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

describe("AiTagsNote", () => {
  it("shows nothing before the AI tags the chat, or on an error", () => {
    query.current = { data: [] }
    expect(render(<AiTagsNote conversationId="c1" accountId="a1" />).container.textContent).toBe("")
    cleanup()
    query.current = { isError: true }
    expect(render(<AiTagsNote conversationId="c1" accountId="a1" />).container.textContent).toBe("")
  })

  it("lists the newest tags with when they were added", () => {
    query.current = {
      data: [
        { tag: "complaint", createdAt: ago(2) },
        { tag: "price-enquiry", createdAt: ago(180) },
      ],
    }
    render(<AiTagsNote conversationId="c1" accountId="a1" />)
    const text = screen.getByTestId("ai-tags-note").textContent
    expect(text).toContain("AI labelled:")
    expect(text).toContain("complaint · 2 min ago,")
    expect(text).toContain("price-enquiry · 3 h ago")
  })

  it("folds the rest into a count", () => {
    query.current = {
      data: ["a", "b", "c", "d", "e"].map((tag) => ({ tag, createdAt: ago(1) })),
    }
    render(<AiTagsNote conversationId="c1" accountId="a1" />)
    expect(screen.getByText("and 2 more")).toBeTruthy()
    expect(screen.queryByText("d")).toBeNull()
  })
})
