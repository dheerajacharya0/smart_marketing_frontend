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

  it("takes a name typed before the numbers", () => {
    const spot = { latitude: 24.62921, longitude: -72.75601 }
    expect(parseSpot("Sample Shop 24.62921, -72.75601")).toEqual({ ...spot, name: "Sample Shop" })
    expect(parseSpot("नमूना दुकान: (24.62921, -72.75601)")).toEqual({ ...spot, name: "नमूना दुकान" })
    expect(parseSpot("7 Sample 24.62921, -72.75601")).toEqual({ ...spot, name: "7 Sample" })
    expect(parseSpot(`${"a ".repeat(50_000)}24.62921, -72.75601`)).toBeNull()
    for (const text of ["12.34567 24.62921, 72.75601", "Shop 12, 34 Lake Road", "Shop 12, 34", "Flat 4.5, 6.5", "Sample 124.62921, 72.75601"]) expect(parseSpot(text)).toBeNull()
  })

  it.each([
    [`24°37'45.2"N 72°45'21.6"E`, { latitude: 24.629222, longitude: 72.756 }],
    ["Sample Shop: 24.62921° S, 72.75601° W", { latitude: -24.62921, longitude: -72.75601, name: "Sample Shop" }],
    ["24° 37′ 45″ N, 72° 45′ 21″ E", { latitude: 24.629167, longitude: 72.755833 }],
    [`72°45'21.6"E 24°37'45.2"N`, null],
    ["99° N, 72° E", null],
    ["Oven at 200° Easy", null],
  ])("reads degrees in %s", (text, spot) => expect(parseSpot(text)).toEqual(spot))

  it("keeps a name as long as can be sent", () => {
    expect(parseSpot(`https://www.google.com/maps/place/${"y".repeat(600)}/@24.6,72.7,17z`)?.name).toHaveLength(256)
    expect(parseSpot(`Shop ${"x".repeat(270)} 24.62921, 72.75601`)?.name).toHaveLength(256)
  })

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
    ["Sample Shop https://www.google.com/maps/place/Sample+Shop/data=!4m2 see you", "Sample Shop"],
    ["https://www.google.com/maps", ""],
    ["https://evil.example/?u=https://www.google.com/maps/place/x", null],
    ["https://google.evil.example/maps/place/x", null],
    ["lamp shop", null],
  ])("reads the name in %s", (text, name) => expect(placeInLink(text)).toBe(name))

  it("links back to the map", () => {
    expect(parseSpot(mapUrl({ latitude: 1.5, longitude: -2 }))).toEqual({ latitude: 1.5, longitude: -2 })
  })
})
