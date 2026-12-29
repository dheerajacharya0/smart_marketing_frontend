import { describe, expect, it } from "vitest"
import { mapUrl, parseSpot, placeInLink, shortMapLink } from "./map-link"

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

  it("takes where directions lead, not the middle of the map or the start", () => {
    const way = "https://www.google.com/maps/dir/Start/End/@41.91,12.48,14z/data=!4m14!1m5!1m1!1s0x0!2m2!1d12.4768729!2d41.8986108!1m5!1m1!1s0x1!2m2!1d12.4536007!2d41.9021788!3e2"
    expect(parseSpot(way)).toEqual({ latitude: 41.9021788, longitude: 12.4536007 })
  })

  it.each([
    ["https://maps.app.goo.gl/AbC_1-2?g_st=iw", "https://maps.app.goo.gl/AbC_1-2"],
    ["Sample Shop https://maps.app.goo.gl/AbC123", "https://maps.app.goo.gl/AbC123"],
    ["goo.gl/maps/xyz", "https://goo.gl/maps/xyz"],
    ["https://www.google.com/maps", null],
    ["https://goo.gl/other", null],
    ["https://maps.app.goo.gl/", null],
  ])("finds the short link in %s", (text, link) => expect(shortMapLink(text)).toBe(link))

  it.each([
    ["https://www.google.com/maps/place/Sample+Shop,+4+Lake+Road,+Sampleton/data=!4m2!3m1!1s0x1?utm_source=x", "Sample Shop, 4 Lake Road, Sampleton"],
    ["https://maps.google.com/?q=Sample+Caf%C3%A9&ftid=0x1", "Sample Café"],
    ["https://www.google.co.in/maps/search/lamp+shops/", "lamp shops"],
    ["https://www.google.com/maps", ""],
    ["https://google.evil.example/maps/place/x", null],
    ["lamp shop", null],
  ])("reads the name in %s", (text, name) => expect(placeInLink(text)).toBe(name))

  it("links back to the map", () => {
    expect(parseSpot(mapUrl({ latitude: 1.5, longitude: -2 }))).toEqual({ latitude: 1.5, longitude: -2 })
  })
})
