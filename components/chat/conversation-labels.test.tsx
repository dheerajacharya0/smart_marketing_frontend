// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

/** Quick label changes must end on what the server has, whichever ones fail. */

const m = vi.hoisted(() => ({ remove: vi.fn(), publish: vi.fn(), error: vi.fn() }))
vi.mock("@/services/api", () => ({
  addConversationLabel: vi.fn(),
  removeConversationLabel: m.remove,
  assignConversation: vi.fn(),
  unassignConversation: vi.fn(),
}))
vi.mock("@/hooks/use-whatsapp-conversations", () => ({ publishConversationUpdate: m.publish }))
vi.mock("@/hooks/use-team-members", () => ({ useTeamMembers: () => ({ assignees: [] }) }))
vi.mock("@/hooks/use-queries", () => ({ queryKeys: { contactTags: (id: string) => ["contact-tags", id] } }))
vi.mock("react-hot-toast", () => ({ toast: { error: m.error, success: vi.fn() } }))

import { ConversationLabels } from "./conversation-meta"

const row = (labels: string[]) => ({ id: "c1", contactWaId: "911", labels })
const deferred = () => {
  let resolve!: (v: unknown) => void
  let reject!: (e: Error) => void
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
const LABELS = ["a", "b", "c"]
const setup = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConversationLabels conversationId="c1" accountId="a1" labels={LABELS} knownLabels={[]} />
    </QueryClientProvider>,
  )
const removeLabel = (label: string) => fireEvent.click(screen.getByRole("button", { name: `Remove ${label} label` }))

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

describe("ConversationLabels", () => {
  it("sends quick changes in order and publishes only the last answer", async () => {
    const first = deferred()
    m.remove.mockReturnValueOnce(first.promise).mockResolvedValueOnce(row(["c"]))
    setup()
    removeLabel("a")
    removeLabel("b")
    await waitFor(() => expect(m.remove).toHaveBeenCalledTimes(1))

    await act(async () => first.resolve(row(["b", "c"])))
    await waitFor(() => expect(m.publish).toHaveBeenCalledTimes(1))
    expect(m.remove).toHaveBeenCalledTimes(2)
    expect(m.publish).toHaveBeenCalledWith(row(["c"]))
  })

  it("still publishes the change that worked when the later one fails", async () => {
    m.remove.mockResolvedValueOnce(row(["b", "c"])).mockRejectedValueOnce(new Error("offline"))
    setup()
    removeLabel("a")
    removeLabel("b")
    await waitFor(() => expect(m.publish).toHaveBeenCalledWith(row(["b", "c"])))
    expect(m.error).toHaveBeenCalledWith("offline")
    expect(screen.getByRole("button", { name: "Remove b label" })).toBeTruthy()
  })

  it("keeps going after a failure, and publishes nothing when all fail", async () => {
    m.remove.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("offline"))
    setup()
    removeLabel("a")
    removeLabel("b")
    await waitFor(() => expect(m.error).toHaveBeenCalledTimes(2))
    expect(m.publish).not.toHaveBeenCalled()
    for (const l of LABELS) expect(screen.getByRole("button", { name: `Remove ${l} label` })).toBeTruthy()
  })
})
