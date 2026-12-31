import { describe, expect, it } from "vitest"
import { bodyWithExamples, exampleValues } from "./whatsapp-template"
import { templateStatus } from "./template-status"

describe("templateStatus", () => {
  it("puts Meta's words plainly, and reads one it doesn't know", () => {
    expect(templateStatus("PENDING").label).toBe("In review")
    expect(templateStatus("LIMIT_EXCEEDED").label).toBe("Limit exceeded")
    expect(templateStatus(undefined).label).toBe("Status unknown")
  })
})

describe("exampleValues", () => {
  it("matches numbered examples to their numbers, whatever order they are used in", () => {
    const body = { type: "BODY", text: "{{2}} for {{1}}", example: { body_text: [["Asha", "20%"]] } }
    expect(exampleValues(body)).toEqual({ "1": "Asha", "2": "20%" })
    expect(bodyWithExamples(body)).toBe("20% for Asha")
  })

  it("reads named examples and a header's own", () => {
    const named = { type: "BODY", text: "Hi {{name}}", example: { body_text_named_params: [{ param_name: "name", example: "Asha" }] } }
    expect(exampleValues(named)).toEqual({ name: "Asha" })
    expect(exampleValues({ type: "HEADER", text: "Order {{1}}", example: { header_text: ["42"] } })).toEqual({ "1": "42" })
  })

  it("leaves a blank without an example as it is", () => {
    expect(bodyWithExamples({ type: "BODY", text: "Hi {{1}}" })).toBe("Hi {{1}}")
    expect(bodyWithExamples(undefined)).toBe("")
  })
})
