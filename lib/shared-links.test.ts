import { expect, it } from "vitest"
import { linksIn } from "@/lib/shared-links"

it("finds links, each once, without the sentence around them", () => {
  expect(linksIn("See https://example.com/a?b=1, or (www.example.org). Again: https://example.com/a?b=1!")).toEqual([
    "https://example.com/a?b=1",
    "https://www.example.org",
  ])
  expect(linksIn("https://example.org/Lamp_(blue)")).toEqual(["https://example.org/Lamp_(blue)"])
  expect(linksIn("no links, only www. and http://")).toEqual([])
})
