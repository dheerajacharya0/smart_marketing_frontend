import { describe, expect, it } from "vitest"
import { peaksOf } from "@/lib/voice-peaks"

describe("peaksOf", () => {
  it("shows where it is loud, against the loudest part", () => {
    const samples = [...Array(100).fill(0), ...Array(100).fill(0.2), ...Array(100).fill(-0.4), ...Array(100).fill(0.1)]
    expect(peaksOf(samples, 4).map((p) => +p.toFixed(2))).toEqual([0, 0.5, 1, 0.25])
  })
  it("silence, or next to nothing, is flat", () => {
    expect(peaksOf(Array(800).fill(0), 4)).toEqual([0, 0, 0, 0])
    expect(peaksOf([], 4)).toEqual([0, 0, 0, 0])
    expect(peaksOf([0.5], 4)).toHaveLength(4)
  })
})
