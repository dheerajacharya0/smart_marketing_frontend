import { describe, expect, it } from "vitest"
import { isBusinessNumber, pickTestTemplate } from "@/lib/test-send"
import type { WhatsappTemplate } from "@/services/api"

const plain = (name: string, status = "APPROVED"): WhatsappTemplate => ({
  name,
  status,
  language: "en_US",
  category: "UTILITY",
  components: [{ type: "BODY", text: "Hello there" }],
})

const withVariable: WhatsappTemplate = {
  name: "order_update",
  status: "APPROVED",
  language: "en_US",
  components: [{ type: "BODY", text: "Hi {{1}}, your order shipped" }],
}

const withImageHeader: WhatsappTemplate = {
  name: "promo",
  status: "APPROVED",
  language: "en_US",
  components: [
    { type: "HEADER", format: "IMAGE" },
    { type: "BODY", text: "New stock" },
  ],
}

describe("pickTestTemplate", () => {
  it("prefers Meta's hello_world", () => {
    expect(pickTestTemplate([plain("welcome"), plain("hello_world")])?.name).toBe("hello_world")
  })

  it("falls back to another approved template that needs no values", () => {
    expect(pickTestTemplate([withVariable, withImageHeader, plain("welcome")])?.name).toBe("welcome")
  })

  it("skips templates that are not approved", () => {
    expect(pickTestTemplate([plain("hello_world", "PENDING"), plain("welcome", "REJECTED")])).toBeNull()
  })

  it("skips templates that need a value or header media", () => {
    expect(pickTestTemplate([withVariable, withImageHeader])).toBeNull()
  })

  it("handles a missing list", () => {
    expect(pickTestTemplate(undefined)).toBeNull()
    expect(pickTestTemplate(null)).toBeNull()
    expect(pickTestTemplate([])).toBeNull()
  })
})

describe("isBusinessNumber", () => {
  it("matches the business number whatever its formatting", () => {
    expect(isBusinessNumber("+916351271292", "+91 63512 71292")).toBe(true)
    expect(isBusinessNumber("916351271292", "+91 63512-71292")).toBe(true)
  })

  it("does not match a different number", () => {
    expect(isBusinessNumber("+919828636666", "+91 63512 71292")).toBe(false)
  })

  it("is false when the business number is unknown", () => {
    expect(isBusinessNumber("+916351271292", null)).toBe(false)
    expect(isBusinessNumber("+916351271292", "")).toBe(false)
    expect(isBusinessNumber("+916351271292", "-")).toBe(false)
  })
})
