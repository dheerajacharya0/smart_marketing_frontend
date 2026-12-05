// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { SendFailureCell } from "./send-failure-cell"

afterEach(cleanup)

describe("SendFailureCell", () => {
  it("shows a dash when there is no error", () => {
    render(<SendFailureCell error={null} />)
    expect(screen.getByText("-")).toBeTruthy()
  })

  it("explains a Meta billing failure with a safe link to fix it", () => {
    const { container } = render(
      <SendFailureCell error="131042 Business eligibility payment issue" errorCode={131042} errorCategory="billing" />
    )
    expect(screen.getByText("Meta billing problem")).toBeTruthy()
    expect(screen.getByText("(131042)")).toBeTruthy()
    expect(screen.getByText(/working payment method/)).toBeTruthy()
    const link = screen.getByRole("link", { name: /Fix in Meta/ })
    expect(link.getAttribute("href")).toMatch(/^https:\/\/business\.facebook\.com\//)
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toContain("noopener")
    // Meta's own words stay on hover.
    expect(container.firstElementChild?.getAttribute("title")).toBe(
      "Meta says: 131042 Business eligibility payment issue"
    )
  })

  it("shows our own skip reason as it is, muted, without a link", () => {
    render(<SendFailureCell error="Contact opted out before send" errorCode={130429} muted />)
    const label = screen.getByText("Contact opted out before send")
    expect(label.className).toContain("text-muted-foreground")
    expect(screen.queryByRole("link")).toBeNull()
  })

  it("keeps Meta's text for a code it doesn't know", () => {
    render(<SendFailureCell error="987654 Brand new Meta error" />)
    expect(screen.getByText("987654 Brand new Meta error")).toBeTruthy()
  })
})
