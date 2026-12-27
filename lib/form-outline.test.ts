import { describe, expect, it } from "vitest"
import { formOutline } from "./form-outline"

const screen = (children: unknown[], title: unknown = "Book a visit") => ({ id: "A", title, layout: { type: "SingleColumnLayout", children } })

describe("formOutline", () => {
  it("lists the questions in order, inside a Form and across screens", () => {
    const outline = formOutline({
      screens: [
        screen([{ type: "Form", children: [{ type: "TextInput", label: "Name" }, { type: "DatePicker", label: "Day" }, { type: "Footer", label: "Next" }] }]),
        screen([{ type: "Dropdown", label: "Time" }, { type: "Footer", label: "Book" }]),
      ],
    })
    expect(outline).toEqual({
      title: "Book a visit",
      fields: [{ kind: "text", label: "Name" }, { kind: "date", label: "Day" }, { kind: "choice", label: "Time" }],
      button: "Next",
      screens: 2,
    })
  })

  it("leaves out labels only WhatsApp can fill in, and finds fields behind a condition", () => {
    const outline = formOutline({ screens: [screen([{ type: "TextInput", label: "${data.label}" }, { type: "If", then: [{ type: "OptIn", label: "I agree" }] }], "${data.t}")] })
    expect(outline).toMatchObject({ title: null, fields: [{ kind: "tick", label: "I agree" }] })
  })

  it("gives nothing for a missing or odd definition", () => {
    for (const odd of [null, undefined, {}, { screens: [] }, { screens: "x" }, []]) expect(formOutline(odd)).toBeNull()
  })
})
