import { describe, expect, it } from "vitest"
import { readablePreview } from "./message-preview"

describe("readablePreview", () => {
  it("says what a message is instead of showing its code", () => {
    expect(readablePreview("[image]")).toBe("Photo")
    expect(readablePreview("[revoke]")).toBe("This message was deleted")
    expect(readablePreview("[document] Bill.pdf")).toBe("Document: Bill.pdf")
  })

  it("leaves a customer's own words alone", () => {
    expect(readablePreview("Is [image] ok?")).toBe("Is [image] ok?")
    expect(readablePreview("[urgent] call me")).toBe("[urgent] call me")
    expect(readablePreview("[constructor]")).toBe("[constructor]")
    expect(readablePreview(null)).toBe("")
  })

  it("shows an AI reply's bold words without the asterisks", () => {
    expect(readablePreview("*Our plans* • *Basic*: ₹499")).toBe("Our plans • Basic: ₹499")
    expect(readablePreview("[image] *New* menu")).toBe("Photo: New menu")
  })
})
