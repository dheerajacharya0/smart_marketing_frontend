import { describe, expect, it } from "vitest"

import { splitLinks } from "./links"

describe("splitLinks", () => {
  it("keeps text with no link as one part", () => {
    expect(splitLinks("Hello, room for 2?")).toEqual([{ kind: "text", text: "Hello, room for 2?" }])
  })

  it("splits out a link, leaving the full stop after it as text", () => {
    expect(splitLinks("Map: https://maps.google.com/?cid=172 for directions.")).toEqual([
      { kind: "text", text: "Map: " },
      { kind: "link", text: "https://maps.google.com/?cid=172", href: "https://maps.google.com/?cid=172" },
      { kind: "text", text: " for directions." },
    ])
    expect(splitLinks("See https://shop.in/x.")).toEqual([
      { kind: "text", text: "See " },
      { kind: "link", text: "https://shop.in/x", href: "https://shop.in/x" },
      { kind: "text", text: "." },
    ])
  })

  it("finds several links and a link in brackets", () => {
    const parts = splitLinks("(https://a.in) and http://b.in/p")
    expect(parts.filter((p) => p.kind === "link").map((p) => p.text)).toEqual(["https://a.in", "http://b.in/p"])
    expect(parts.map((p) => p.text).join("")).toBe("(https://a.in) and http://b.in/p")
  })

  it("takes a www. link as https, the way WhatsApp does", () => {
    expect(splitLinks("Visit www.faroutfieldresort.com, thanks")).toEqual([
      { kind: "text", text: "Visit " },
      { kind: "link", text: "www.faroutfieldresort.com", href: "https://www.faroutfieldresort.com/" },
      { kind: "text", text: ", thanks" },
    ])
    expect(splitLinks("https://www.a.in").filter((p) => p.kind === "link")).toHaveLength(1)
    expect(splitLinks("me@www.a.in")).toEqual([{ kind: "text", text: "me@www.a.in" }])
  })

  it("keeps a bracket the link opened and drops one the sentence did", () => {
    const wiki = "https://en.wikipedia.org/wiki/Mount_Abu_(city)"
    expect(splitLinks(`See ${wiki}.`).find((p) => p.kind === "link")?.text).toBe(wiki)
    expect(splitLinks(`(see ${wiki})`).find((p) => p.kind === "link")?.text).toBe(wiki)
    expect(splitLinks("(map: https://maps.google.com/?cid=1)")).toEqual([
      { kind: "text", text: "(map: " },
      { kind: "link", text: "https://maps.google.com/?cid=1", href: "https://maps.google.com/?cid=1" },
      { kind: "text", text: ")" },
    ])
  })

  it("never loses or changes the text, and links only http(s)", () => {
    const bits = ["https://", "http://", "www.", "a.in", "(", ")", ".", ",", " ", "\n", "javascript:", "ftp://x", "/p?q=1", "_", "*", "।", "€", "@", "👋"]
    let seed = 7
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (let i = 0; i < 3000; i++) {
      const text = Array.from({ length: Math.floor(next() * 12) }, () => bits[Math.floor(next() * bits.length)]).join("")
      const parts = splitLinks(text)
      expect(parts.map((part) => part.text).join("")).toBe(text)
      for (const part of parts) {
        if (part.kind === "link") expect(part.href).toMatch(/^https?:\/\//)
      }
    }
  })

  it("needs a name after www.", () => {
    expect(splitLinks("www...")).toEqual([{ kind: "text", text: "www..." }])
    expect(splitLinks("www.x")).toEqual([{ kind: "text", text: "www.x" }])
    expect(splitLinks("www.a.in").filter((p) => p.kind === "link")).toHaveLength(1)
  })

  it("leaves other schemes and broken links as plain text", () => {
    expect(splitLinks("javascript:alert(1) or https://")).toEqual([
      { kind: "text", text: "javascript:alert(1) or https://" },
    ])
  })
})
