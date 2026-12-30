import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { placesNear, searchBackup, searchPlaces } from "./places"

const JAIPUR = { latitude: 26.91234, longitude: 75.78765 }
let id = 0
const feature = (name: string, more: object = {}, coordinates: [number, number] = [75.79, 26.91]) => ({
  properties: { osm_type: "N", osm_id: ++id, osm_key: "shop", name, city: "Jaipur", countrycode: "IN", ...more },
  geometry: { coordinates },
})
const asked: URL[] = []
let answers: (url: URL) => object | number
const names = (places: { name: string }[]) => places.map((p) => p.name)

beforeEach(() => {
  asked.length = 0
  vi.stubGlobal("fetch", async (address: string) => {
    const url = new URL(address)
    asked.push(url)
    const answer = answers(url)
    return typeof answer === "number" ? new Response("", { status: answer }) : Response.json(answer)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
const features = (...list: object[]) => ({ features: list })

describe("placesNear", () => {
  it("keeps named places once, without roads and stops", async () => {
    answers = () =>
      features(
        feature("Sample Cafe", { osm_key: "amenity", osm_id: 1, housenumber: "4", street: "Lake Road", state: "Rajasthan" }),
        feature("Sample Cafe", { osm_key: "building" }, [75.791, 26.91]),
        feature("Old tree", { osm_key: "natural" }),
        feature("Lake Road Stop", { osm_key: "public_transport", osm_value: "platform" }),
        feature("", { street: "Lake Road" }),
      )
    expect(await placesNear(JAIPUR)).toEqual([{ id: "N1", name: "Sample Cafe", address: "4 Lake Road, Jaipur, Rajasthan", latitude: 26.91, longitude: 75.79 }])
    answers = () => ({})
    expect(await placesNear(JAIPUR)).toEqual([])
  })
})

describe("searchPlaces", () => {
  it("looks around the spot, given only roughly", async () => {
    answers = () => features(feature("Lamp House"))
    await searchPlaces("lamp house", { near: JAIPUR, country: "IN" })
    expect(asked).toHaveLength(1)
    expect(Object.fromEntries(asked[0].searchParams)).toMatchObject({ lat: "26.91", lon: "75.79", zoom: "14", location_bias_scale: "0.1" })
  })

  it("starts from the customer's country when nobody said where they are, asked once", async () => {
    answers = (url) =>
      url.searchParams.get("layer") === "country"
        ? features(feature("India", {}, [78, 22]))
        : features(feature("Lamp House", { countrycode: "VE" }, [-66, 10]), feature("Lamp House"))
    const found = await searchPlaces("lamp house", { country: "IN" })
    expect(found.map((p) => p.latitude)).toEqual([26.91, 10])
    await searchPlaces("lamp house", { country: "IN" })
    expect(asked.map((u) => u.searchParams.get("q"))).toEqual(["India", "lamp house", "lamp house"])
    expect(asked[1].searchParams.get("zoom")).toBe("5")
  })

  it("puts what carries the shop's name first, and stops last", async () => {
    answers = () =>
      features(
        feature("Lake Nagar School", { district: "Lake Nagar" }),
        feature("McDonald's Stop", { osm_value: "bus_stop" }),
        feature("McDonald's", { district: "Lake Nagar" }, [75.8, 26.9]),
      )
    expect(names(await searchPlaces("mcdonalds lake nagar jaipur", { near: JAIPUR }))).toEqual(["McDonald's", "Lake Nagar School"])
    answers = () => features(feature("Lake Stop", { osm_value: "bus_stop" }))
    expect(names(await searchPlaces("lake stop", { near: JAIPUR }))).toEqual(["Lake Stop"])
  })

  it("finds the area first, then the shop in it", async () => {
    answers = (url) => {
      const q = url.searchParams.get("q")
      if (q === "lake nagar jaipur") return features(feature("Lake Nagar", {}, [75.81, 26.85]))
      if (q === "lamp house") return features(feature("Lamp House", {}, [75.82, 26.86]), feature("Lamp House", { city: "Pune" }, [73.8, 18.5]), feature("Lamp Post", {}, [75.81, 26.85]))
      return features(feature("Lake Nagar School", { district: "Lake Nagar" }))
    }
    expect(await searchPlaces("lamp house lake nagar jaipur", { near: JAIPUR })).toMatchObject([{ name: "Lamp House", latitude: 26.86 }])
    expect(asked.at(-1)!.searchParams.get("lat")).toBe("26.85")
    // The comma says where the area starts.
    asked.length = 0
    expect(await searchPlaces("lamp house, lake nagar jaipur", { near: JAIPUR })).toMatchObject([{ latitude: 26.86 }])
    expect(asked).toHaveLength(2)
  })

  it("leads to the address when the shop itself isn't on the map", async () => {
    answers = (url) => (url.searchParams.get("q") === "4 Lake Road" ? features(feature("", { osm_key: "building", housenumber: "4", street: "Lake Road" })) : {})
    expect(await searchPlaces("Lamp House, 4 Lake Road", { near: JAIPUR })).toMatchObject([{ name: "4 Lake Road", address: "Jaipur" }])
  })

  it("keeps the first answer when looking closer fails", async () => {
    answers = (url) => (url.searchParams.get("q") === "lamp house jaipur" ? features(feature("Lamp")) : 400)
    expect(names(await searchPlaces("lamp house jaipur", { near: JAIPUR }))).toEqual(["Lamp"])
  })

  it.each([",", ", jaipur", "lamp,", "(", "ज", "a b c d e f"])("copes with %j", async (text) => {
    answers = () => ({ features: [{}, { properties: { name: "x" } }] })
    expect(await searchPlaces(text, { near: JAIPUR })).toEqual([])
  })

  it("asks a busy service once more, then gives up", async () => {
    vi.useFakeTimers()
    let calls = 0
    answers = () => (++calls === 1 ? 503 : features(feature("Lamp House")))
    const found = searchPlaces("lamp house", { near: JAIPUR })
    await vi.advanceTimersByTimeAsync(1000)
    expect(names(await found)).toEqual(["Lamp House"])
    answers = () => 503
    const failed = expect(searchPlaces("lamp house", { near: JAIPUR })).rejects.toThrow("503")
    await vi.advanceTimersByTimeAsync(1000)
    await failed
    expect(asked).toHaveLength(4)
  })
})

it("leaves out places abroad that only sound a little like it", async () => {
  answers = () => features(feature("Far Field", { countrycode: "GB" }, [-1, 52]), feature("Old Tower", { countrycode: undefined }, [70, 10]), feature("Sample Tower", { countrycode: "FR" }, [2, 48]), feature("Tower Sampler"))
  expect(names(await searchPlaces("sample tower", { near: JAIPUR, country: "IN" }))).toEqual(["Tower Sampler", "Sample Tower", "Old Tower"])
  expect(names(await searchPlaces("sample tower", { near: JAIPUR }))).toHaveLength(4)
})

it("counts what is near you as home, for a customer from abroad too", async () => {
  const abroad = feature("Hotel Lamp", { countrycode: "US", city: "Sampleton" }, [-90, 38])
  answers = () => features(abroad, feature("Hotel Lamps House"))
  expect((await searchPlaces("lampp", { near: JAIPUR, country: "US" })).map((p) => p.latitude)).toEqual([38, 26.91])
  answers = () => features(abroad, feature("Hotel Lamp"))
  expect((await searchPlaces("hotel lamp", { near: JAIPUR, country: "US" })).length).toBe(2)
  answers = () => [{ osm_id: 1, name: "Hotel Lamp", lat: "26.9", lon: "75.7" }]
  asked.length = 0
  await searchBackup("hotel lamp", { near: JAIPUR, country: "US" })
  expect(asked).toHaveLength(1)
  expect(asked[0].searchParams.get("viewbox")).toBe("71.29,22.41,80.29,31.41")
  expect(asked[0].searchParams.has("countrycodes")).toBe(false)
})

it("doesn't wait again for a service that is down, until a minute later", async () => {
  vi.useFakeTimers()
  const typedOn = new AbortController()
  typedOn.abort()
  let down = true
  answers = () => {
    if (down) throw new TypeError("Failed to fetch")
    return features(feature("Lamp House"))
  }
  const search = (signal?: AbortSignal) => searchPlaces("lamp house", { near: JAIPUR }, signal)
  // Given up on because someone typed on: says nothing about the service.
  await expect(search(typedOn.signal)).rejects.toThrow()
  await expect(search()).rejects.toThrow("Failed to fetch")
  down = false
  await expect(search()).rejects.toThrow("is down")
  expect(asked).toHaveLength(2)
  vi.advanceTimersByTime(61_000)
  expect(names(await search())).toEqual(["Lamp House"])
})

describe("searchBackup", () => {
  it("asks the customer's country, then the world", async () => {
    const lamp = { osm_type: "node", osm_id: 5, name: "Lamp House", display_name: "Lamp House, Lake Road, Jaipur, India", lat: "26.9", lon: "75.7" }
    answers = (url) => (url.searchParams.has("countrycodes") ? [] : [lamp, { name: "nowhere" }])
    expect(await searchBackup("lamp house", { country: "IN" })).toEqual([{ id: "node5", name: "Lamp House", address: "Lake Road, Jaipur, India", latitude: 26.9, longitude: 75.7 }])
    expect(asked.map((u) => u.searchParams.get("countrycodes"))).toEqual(["in", null])
    answers = () => 429
    await expect(searchBackup("x", {})).rejects.toThrow("429")
  })
})
