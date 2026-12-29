import { describe, expect, it } from "vitest"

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
