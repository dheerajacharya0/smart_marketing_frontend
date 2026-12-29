import { describe, expect, it } from "vitest"
import { isShortMapLink, mapUrl, parseSpot } from "./map-link"

describe("parseSpot", () => {
  it.each([
    ["24.5926, 72.7156", { latitude: 24.5926, longitude: 72.7156 }],
    ["(24.5926,72.7156)", { latitude: 24.5926, longitude: 72.7156 }],
    ["-33.86 151.2", { latitude: -33.86, longitude: 151.2 }],
    ["https://www.google.com/maps?q=24.5926,72.7156", { latitude: 24.5926, longitude: 72.7156 }],
    ["https://maps.google.com/?q=loc:24.5926%2C72.7156&z=15", { latitude: 24.5926, longitude: 72.7156 }],
    ["https://www.google.com/maps/@24.5,72.7,15z", { latitude: 24.5, longitude: 72.7 }],
    ["https://www.google.com/maps/search/24.5926,+72.7156", { latitude: 24.5926, longitude: 72.7156 }],
    ["https://maps.apple.com/?ll=24.5926,72.7156", { latitude: 24.5926, longitude: 72.7156 }],
    // The pin, not the middle of the screen.
    [
      "https://www.google.com/maps/place/Sample+Caf%C3%A9+%26+Bar/@24.5,72.7,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d24.5926!4d72.7156!16s",
      { latitude: 24.5926, longitude: 72.7156, name: "Sample Café & Bar" },
    ],
    ["https://www.google.com/maps/place/24%C2%B035'33.4%22N+72%C2%B042'56.2%22E/@24.5926,72.7156,17z", { latitude: 24.5926, longitude: 72.7156 }],
  ])("%s", (text, spot) => expect(parseSpot(text)).toEqual(spot))

  it.each(["", "Sample shop, Pune", "91, 0", "https://maps.app.goo.gl/AbC123", "9800000000", "%E0%A4%A"])("finds none in %j", (text) =>
    expect(parseSpot(text)).toBeNull(),
  )

  it("knows a short link, and links back to the map", () => {
    expect(isShortMapLink("https://maps.app.goo.gl/AbC123")).toBe(true)
    expect(isShortMapLink("https://www.google.com/maps")).toBe(false)
    expect(parseSpot(mapUrl({ latitude: 1.5, longitude: -2 }))).toEqual({ latitude: 1.5, longitude: -2 })
  })
})
