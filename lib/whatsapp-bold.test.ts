import { describe, expect, it } from "vitest"

import { splitBold, withoutBold } from "./whatsapp-bold"

describe("WhatsApp bold", () => {
  it("finds what is between asterisks", () => {
    expect(splitBold("• *Basic*: ₹499, *रविवार* (*Pro*)")).toEqual(["• ", "Basic", ": ₹499, ", "रविवार", " (", "Pro", ")"])
  })

  it.each(["2*3*4", "5 * 3 * 2", "* not this *", "**", "***", "*", "*open", "*two\nlines*", "a*b*"])(
    "leaves %j alone",
    (text) => {
      expect(splitBold(text)).toEqual([text])
      expect(withoutBold(text)).toBe(text)
    },
  )

  it("takes the asterisks off a preview", () => {
    expect(withoutBold("*Our plans* • *Basic*: ₹499 • *Pr…")).toBe("Our plans • Basic: ₹499 • *Pr…")
  })

  it("stays fast on a long message full of asterisks", () => {
    const started = Date.now()
    for (const run of ["*", "*a", "* ", "*a ", " "]) withoutBold(run.repeat(20000) + "x")
    expect(Date.now() - started).toBeLessThan(1000)
  })
})
