import { describe, expect, it } from "vitest"
import { firstPlaceholder, toComposerText } from "./reply-draft"

describe("toComposerText", () => {
  it("joins lines with a space, since the composer input drops line breaks", () => {
    expect(toComposerText("Thanks!\nYour order ships [date].")).toBe("Thanks! Your order ships [date].")
    expect(toComposerText("  a \r\n\n  b  ")).toBe("a b")
  })

  it("leaves a one-line draft alone", () => {
    expect(toComposerText("Sure, it's ₹[price].")).toBe("Sure, it's ₹[price].")
  })
})

describe("firstPlaceholder", () => {
  it("finds the first bracketed slot", () => {
    const text = "It costs [price] and ships by [date]."
    const slot = firstPlaceholder(text)
    expect(slot && text.slice(slot.start, slot.end)).toBe("[price]")
  })

  it("returns null without one, and ignores empty or overlong brackets", () => {
    expect(firstPlaceholder("No slots here")).toBeNull()
    expect(firstPlaceholder("[]")).toBeNull()
    expect(firstPlaceholder(`[${"x".repeat(60)}]`)).toBeNull()
  })
})
