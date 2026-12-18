// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

import { LinkedText } from "./linked-text"

afterEach(cleanup)

describe("LinkedText", () => {
  it("makes a link in a message clickable, opening in a new tab", () => {
    render(<LinkedText text="Google Maps: https://maps.google.com/?cid=17221193504094640807." />)
    const link = screen.getByRole("link", { name: "https://maps.google.com/?cid=17221193504094640807" })
    expect(link.getAttribute("href")).toBe("https://maps.google.com/?cid=17221193504094640807")
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toContain("noopener")
    expect(document.body.textContent).toBe("Google Maps: https://maps.google.com/?cid=17221193504094640807.")
  })

  it("renders text with no link as plain text", () => {
    render(<LinkedText text="javascript:alert(1)" />)
    expect(screen.queryByRole("link")).toBeNull()
    expect(document.body.textContent).toBe("javascript:alert(1)")
  })
})
