import { describe, expect, it } from "vitest"
import type { WhatsappTemplate } from "@/services/api"
import { findTemplate, templateKey, templateOfKey } from "./template-choice"

const list = [
  { name: "offer", language: "en" },
  { name: "offer", language: "hi" },
  { name: "tips", language: "en" },
] as WhatsappTemplate[]

describe("a template in two languages", () => {
  it("has a key of its own for each", () => {
    expect(new Set(list.map(templateKey)).size).toBe(3)
    expect(templateOfKey(list, templateKey(list[1]))).toBe(list[1])
  })
  it("is found by its language, and by name alone only when none was said", () => {
    expect(findTemplate(list, "offer", "hi")).toBe(list[1])
    expect(findTemplate(list, "offer")).toBe(list[0])
    expect(findTemplate(list, "offer", "fr")).toBeUndefined()
    expect(findTemplate(list, "gone", "en")).toBeUndefined()
  })
})
