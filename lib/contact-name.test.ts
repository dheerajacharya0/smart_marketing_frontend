import { describe, expect, it } from "vitest"
import { contactLabel } from "./contact-name"

describe("contactLabel", () => {
  it("shows the number when the name is missing or only punctuation", () => {
    for (const name of [null, "", " ", ",", "..", "-_-"]) expect(contactLabel(name, "919800000001")).toBe("+919800000001")
    expect(contactLabel(null, "+919800000001")).toBe("+919800000001")
  })

  it("keeps real names in any script, and emoji", () => {
    for (const name of ["Sample", "नमूना", "🌸", "A."]) expect(contactLabel(name, "91")).toBe(name)
  })
})
