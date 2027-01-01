// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError, getWhatsappMediaMetadata } from "@/services/api"
import { TemplateHeaderMediaField } from "./template-header-media-field"

vi.mock("@/services/api", async (original) => ({
  ...(await original<typeof import("@/services/api")>()),
  getWhatsappMediaMetadata: vi.fn(),
}))
const lookup = vi.mocked(getWhatsappMediaMetadata)

const show = (props: { clearWhenGone?: boolean; link?: boolean } = {}) => {
  const onChange = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TemplateHeaderMediaField
        format="image"
        value={props.link ? { type: "image", link: "https://files.example.com/a.png" } : { type: "image", mediaId: "m1" }}
        onChange={onChange}
        accountId="a1"
        phoneNumberId="p1"
        clearWhenGone={props.clearWhenGone}
      />
    </QueryClientProvider>,
  )
  return onChange
}
const missing = () => new ApiError("Unsupported get request", 400, "META_ERROR", 100)

describe("a file uploaded earlier", () => {
  beforeEach(() => {
    // Braces matter: a function returned from here is run as the clean-up.
    lookup.mockReset()
  })
  afterEach(cleanup)

  it("says nothing while our server or Meta has it", async () => {
    lookup.mockResolvedValue({ id: "m1" } as never)
    const onChange = show({ clearWhenGone: true })
    await waitFor(() => expect(lookup).toHaveBeenCalledWith("m1", "a1"))
    expect(screen.queryByRole("alert")).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it("asks for it again once it is gone", async () => {
    lookup.mockRejectedValue(missing())
    const onChange = show()
    expect((await screen.findByRole("alert")).textContent).toBe("WhatsApp no longer has this image. Choose it again.")
    expect(onChange).not.toHaveBeenCalled()
  })

  it("is dropped where a form can't be sent without one", async () => {
    lookup.mockRejectedValue(missing())
    const onChange = show({ clearWhenGone: true })
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(undefined))
  })

  it("isn't called gone for another failure, and a link isn't looked up", async () => {
    lookup.mockRejectedValue(new ApiError("Too many requests", 429))
    show({ clearWhenGone: true })
    await waitFor(() => expect(lookup).toHaveBeenCalled())
    expect(screen.queryByRole("alert")).toBeNull()
    lookup.mockClear()
    show({ link: true })
    expect(lookup).not.toHaveBeenCalled()
  })
})
