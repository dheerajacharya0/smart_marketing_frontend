import { describe, expect, it } from "vitest"
import { opusSamples, webmToOgg } from "./voice-note"

/** A WebM as Chrome streams it: lengths of the outer boxes unknown. */
function webm(packets: number[][]): Uint8Array {
  const box = (id: number[], body: number[]) => [...id, 0x40 | (body.length >> 8), body.length & 255, ...body]
  const open = (id: number[]) => [...id, 0x01, 255, 255, 255, 255, 255, 255, 255]
  const head = [..."OpusHead"].map((c) => c.charCodeAt(0)).concat([1, 2, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0])
  return Uint8Array.from([
    ...box([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x86, 0x81, 1]),
    ...open([0x18, 0x53, 0x80, 0x67]),
    ...box([0x16, 0x54, 0xae, 0x6b], box([0xae], box([0x63, 0xa2], head))),
    ...open([0x1f, 0x43, 0xb6, 0x75]),
    ...packets.flatMap((p) => box([0xa3], [0x81, 0, 0, 0x80, ...p])),
  ])
}

function readOgg(pages: Uint8Array[]) {
  return pages.map((page) => {
    const view = new DataView(page.buffer)
    const lacing = [...page.subarray(27, 27 + page[26])]
    return { flags: page[5], granule: view.getUint32(6, true), sequence: view.getUint32(18, true), lacing, body: page.subarray(27 + lacing.length) }
  })
}

/** 60 ms of speech in one channel. */
const packet = (size: number) => [0x58, ...Array.from({ length: size - 1 }, (_, i) => i % 251)]

describe("webmToOgg", () => {
  it("moves every packet across untouched, as one channel", () => {
    const packets = [packet(40), packet(255), packet(600)]
    const [head, tags, sound] = readOgg(webmToOgg(webm(packets)))
    expect(head.flags).toBe(2)
    expect(new TextDecoder().decode(head.body.subarray(0, 8))).toBe("OpusHead")
    expect([...head.body.subarray(8, 12)]).toEqual([1, 1, 0x38, 0x01])
    expect(new TextDecoder().decode(tags.body.subarray(0, 8))).toBe("OpusTags")
    // A packet of exactly 255 bytes ends with a zero.
    expect(sound.lacing).toEqual([40, 255, 0, 255, 255, 90])
    expect([...sound.body]).toEqual(packets.flat())
    expect(sound).toMatchObject({ flags: 4, granule: 3 * 2880, sequence: 2 })
  })

  it("starts a new page about every second, counting on", () => {
    const pages = readOgg(webmToOgg(webm(Array.from({ length: 40 }, () => packet(150)))))
    expect(pages.map((p) => p.sequence)).toEqual([0, 1, 2, 3, 4])
    expect(pages.at(-1)).toMatchObject({ flags: 4, granule: 40 * 2880 })
    expect(pages.slice(2).every((p) => p.lacing.length <= 255)).toBe(true)
  })

  it("refuses an empty or broken recording", () => {
    expect(() => webmToOgg(webm([]))).toThrow("empty")
    expect(() => webmToOgg(Uint8Array.of(0, 0, 0))).toThrow()
  })
})

it.each([
  [[0x58], 2880],
  [[0x59], 5760],
  [[0x5b, 0x03], 8640],
  [[0x78], 960],
  [[0xf8], 960],
])("opusSamples %j", (bytes, samples) => expect(opusSamples(Uint8Array.from(bytes))).toBe(samples))
