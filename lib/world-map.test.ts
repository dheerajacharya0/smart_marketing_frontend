import { describe, expect, it } from "vitest"

import { toPlaces } from "./places"
import { fromPixels, metresBetween, tilesFor, toPixels } from "./world-map"

const taj = { latitude: 27.1751, longitude: 78.0421 }

describe("the map", () => {
  it("knows which picture a place is on", () => {
    // Zoom 15 has the Taj Mahal on tile 23487/13812.
    const { x, y } = toPixels(taj, 15)
    expect([Math.floor(x / 256), Math.floor(y / 256)]).toEqual([23487, 13812])
  })

  it("goes to pixels and back to the same place, on both sides of the world", () => {
    for (const at of [taj, { latitude: -33.86, longitude: 151.2 }, { latitude: 40.7, longitude: -74 }]) {
      const back = fromPixels(toPixels(at, 16), 16)
      expect(back.latitude).toBeCloseTo(at.latitude, 6)
      expect(back.longitude).toBeCloseTo(at.longitude, 6)
    }
  })

  it("covers the whole box, also where the world begins again", () => {
    for (const at of [taj, { latitude: 0, longitude: 179.99 }]) {
      const tiles = tilesFor(at, 15, 390, 300)
      expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0)
      expect(Math.max(...tiles.map((t) => t.left + 256))).toBeGreaterThanOrEqual(390)
      expect(Math.max(...tiles.map((t) => t.top + 256))).toBeGreaterThanOrEqual(300)
      expect(new Set(tiles.map((t) => t.key)).size).toBe(tiles.length)
      expect(tiles.every((t) => /\/15\/\d+\/\d+\.png$/.test(t.url))).toBe(true)
    }
  })

  it("measures how far apart two places are", () => {
    expect(metresBetween(taj, { latitude: 27.1795, longitude: 78.0211 })).toBeGreaterThan(2000)
    expect(metresBetween(taj, taj)).toBe(0)
  })
})

describe("toPlaces", () => {
  const feature = (properties: object, coordinates: [number, number] = [72.7, 24.5]) => ({ properties: { osm_type: "N", osm_id: 1, ...properties }, geometry: { coordinates } })
  it("keeps named places once, with a readable address", () => {
    const answer = {
      features: [
        feature({ name: "Sample Cafe", osm_key: "amenity", housenumber: "4", street: "Lake Road", city: "Sampleton", state: "Somewhere" }),
        feature({ name: "Sample Cafe", osm_key: "building", osm_id: 2, housenumber: "4", street: "Lake Road", city: "Sampleton", state: "Somewhere" }),
        feature({ name: "Old tree", osm_key: "natural" }),
        feature({ osm_key: "shop" }),
      ],
    }
    expect(toPlaces(answer, true)).toEqual([{ id: "N1", name: "Sample Cafe", address: "4 Lake Road, Sampleton, Somewhere", latitude: 24.5, longitude: 72.7 }])
    // Searched for by name, a street or a hill is what they meant.
    expect(toPlaces(answer, false).map((p) => p.name)).toContain("Old tree")
    expect(toPlaces(null, true)).toEqual([])
  })
})
