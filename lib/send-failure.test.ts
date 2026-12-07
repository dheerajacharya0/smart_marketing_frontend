import { describe, expect, it } from "vitest"
import { sendFailureView } from "@/lib/send-failure"

describe("sendFailureView", () => {
  it("is null when there is nothing to explain", () => {
    expect(sendFailureView(null)).toBeNull()
    expect(sendFailureView("  ")).toBeNull()
  })

  it("explains a stored code in plain words, keeping Meta's text", () => {
    const v = sendFailureView("131042 Business eligibility payment issue", 131042, "billing")!
    expect(v.category).toBe("billing")
    expect(v.label).toBe("Meta billing problem")
    expect(v.hint).toMatch(/payment method/)
    expect(v.raw).toBe("131042 Business eligibility payment issue")
    expect(v.fixUrl).toMatch(/^https:\/\/business\.facebook\.com\//)
  })

  // Rows failed before the backend stored the code.
  it("reads the code off the text when the column is empty", () => {
    const v = sendFailureView("132000: (#132000) Number of parameters does not match")!
    expect(v.code).toBe(132000)
    expect(v.category).toBe("template")
    expect(v.label).toBe("Template values missing")
  })

  it("shows our own reasons as they are", () => {
    const v = sendFailureView("Contact opted out before send")!
    expect(v.code).toBeNull()
    expect(v.label).toBe("Contact opted out before send")
    expect(v.hint).toBeNull()
  })

  it("keeps Meta's words for a code the catalogue doesn't know", () => {
    const v = sendFailureView("987654 Something new from Meta")!
    expect(v.category).toBe("unknown")
    expect(v.label).toBe("987654 Something new from Meta")
    expect(v.hint).toBeNull()
  })

  it("trusts the stored category over the catalogue", () => {
    expect(sendFailureView("131026 x", 131026, "recipient")!.category).toBe("recipient")
  })

  // A code left over from an earlier attempt must not relabel our own reason.
  it("ignores a stored code that doesn't match the text", () => {
    const v = sendFailureView("Contact opted out before send", 131056, "rate_limit")!
    expect(v.code).toBeNull()
    expect(v.category).toBeNull()
    expect(v.label).toBe("Contact opted out before send")

    const w = sendFailureView("131026 Message undeliverable", 131056, "rate_limit")!
    expect(w.code).toBe(131026)
    expect(w.category).toBe("recipient")
  })

  it("explains a held billing send (pending row)", () => {
    const v = sendFailureView(
      "131042: held until the WhatsApp Business account's billing is fixed in Meta",
      131042,
      "billing"
    )!
    expect(v.label).toBe("Meta billing problem")
  })

  it("doesn't treat a long number as a Meta code", () => {
    expect(sendFailureView("919876543210 is not valid")!.code).toBeNull()
  })
})
