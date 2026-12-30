import { metresBetween, type LatLng } from "@/lib/world-map"

export interface Place extends LatLng {
  id: string
  name: string
  address: string
}

/** Where to look first: a spot, or only the country, such as "IN". */
export interface Around {
  near?: LatLng | null
  country?: string
}

/** Free place search on OpenStreetMap's data; no account, fair use. */
const SERVICE = "https://photon.komoot.io"

/** Not somewhere you'd send a person. */
const SKIP = new Set(["highway", "natural", "boundary", "landuse", "waterway", "route"])
/** Roadside points with the name of the place they stand at. */
const POINTS = new Set(["bus_stop", "stop", "stop_position", "platform", "crossing", "traffic_signals", "motorway_junction", "milestone", "taxi", "subway_entrance", "tram_stop"])
/** The same name closer than this is the same place, mapped twice. */
const SAME_PLACE_M = 400
/** "Shop, area": the shop is this close to the middle of the area. */
const IN_AREA_M = 15_000
/** Around the spot the search starts from: a day's drive. */
const AROUND_M = 500_000
const AROUND_DEGREES = 4.5
const RETRY_MS = 700
const TIMEOUT_MS = 6_000

interface Feature {
  properties?: Record<string, string | number | undefined>
  geometry?: { coordinates?: [longitude: number, latitude: number] }
}
type Answer = { features?: Feature[] } | null | undefined
interface Found extends Place {
  country: string
  point: boolean
}

function read(answer: Answer): Found[] {
  return (answer?.features ?? []).flatMap(({ properties: p = {}, geometry }) => {
    const [longitude, latitude] = geometry?.coordinates ?? []
    const street = [p.housenumber, p.street].filter(Boolean).join(" ")
    // A house has a number and no name.
    const name = String(p.name ?? "").trim() || street
    if (!name || typeof latitude !== "number" || typeof longitude !== "number") return []
    const address = [...new Set([street, p.district, p.city ?? p.county, p.state].filter((part) => part && part !== name))].join(", ")
    return [{
      id: `${p.osm_type}${p.osm_id}`,
      name: name.slice(0, 256),
      address: address.slice(0, 512),
      latitude,
      longitude,
      country: String(p.countrycode ?? ""),
      point: POINTS.has(String(p.osm_value)),
    }]
  })
}

function unique(places: Found[]): Place[] {
  const kept: Found[] = []
  for (const place of places) {
    const again = kept.some((k) => plain(k.name) === plain(place.name) && metresBetween(k, place) < SAME_PLACE_M)
    if (!again) kept.push(place)
  }
  return kept.map(({ id, name, address, latitude, longitude }) => ({ id, name, address, latitude, longitude }))
}

/** "McDonald's" and "mcdonalds" are one name. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’`.]/g, "")
    .replace(/[\s,()/–-]+/g, " ")
    .trim()
    .toLowerCase()
const wordsOf = (text: string) => plain(text).split(" ").filter(Boolean)
/** Whether its name and address have every word, the last one maybe half typed. */
export const matches = (place: { name?: string; address?: string }, text: string) => {
  const [there, words] = [` ${plain(`${place.name ?? ""} ${place.address ?? ""}`)}`, wordsOf(text)]
  return words.length > 0 && words.every((word) => there.includes(` ${word}`))
}
/** How many of these words its name has. */
const carries = (place: Place, words: string[]) => words.filter((word) => ` ${plain(place.name)}`.includes(` ${word}`)).length

const get = (url: string, signal?: AbortSignal) => {
  const late = AbortSignal.timeout(TIMEOUT_MS)
  // Only the words or the spot go out: no cookies.
  return fetch(url, { signal: signal && "any" in AbortSignal ? AbortSignal.any([signal, late]) : late, credentials: "omit" })
}

/** It didn't answer at all: for a minute, say so at once instead of waiting again. */
let downUntil = 0
const DOWN_MS = 60_000

async function ask(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<Answer> {
  if (Date.now() < downUntil) throw new Error("Place search is down")
  const url = `${SERVICE}${path}?${new URLSearchParams({ lang: "en", ...params })}`
  for (let again = false; ; again = true) {
    const res = await get(url, signal).catch((err: unknown) => {
      if (!signal?.aborted) downUntil = Date.now() + DOWN_MS
      throw err
    })
    if (res.ok) return res.json()
    // It is a shared service, and busy at times.
    if (again || (res.status !== 429 && res.status < 500)) throw new Error(`Place search answered ${res.status}`)
    await new Promise((done) => setTimeout(done, RETRY_MS))
    signal?.throwIfAborted()
  }
}

/** Two decimals, about a kilometre: enough to look around, and not where you are. */
const around = (at: LatLng, zoom: number) => ({
  lat: at.latitude.toFixed(2),
  lon: at.longitude.toFixed(2),
  zoom: String(zoom),
  // Close by counts for more than well known elsewhere.
  location_bias_scale: "0.1",
})

export async function placesNear(at: LatLng, signal?: AbortSignal): Promise<Place[]> {
  const answer = await ask("/reverse", { lat: at.latitude.toFixed(5), lon: at.longitude.toFixed(5), radius: "2", limit: "30" }, signal)
  const features = (answer?.features ?? []).filter(({ properties: p }) => p?.name && !SKIP.has(String(p.osm_key)))
  return unique(read({ features }).filter((place) => !place.point))
}

const countries = new Map<string, Promise<LatLng | null>>()
/** The middle of a country, for someone who hasn't said where they are. */
function middleOf(country: string): Promise<LatLng | null> {
  const known = countries.get(country)
  if (known) return known
  const name = new Intl.DisplayNames("en", { type: "region" }).of(country) ?? country
  const mine = ask("/api/", { q: name, layer: "country", limit: "1" })
    .then((answer) => read(answer)[0] ?? null)
    .catch(() => {
      countries.delete(country)
      return null
    })
  countries.set(country, mine)
  return mine
}

/**
 * Places by name, those around first. The map's search wants every word in one
 * entry, and few shops have their area and city filled in, so "shop area city"
 * is looked up in two steps when nothing has the shop's name: the area, then
 * the shop around it. A comma says outright where the area starts.
 */
export async function searchPlaces(text: string, { near, country }: Around, signal?: AbortSignal): Promise<Place[]> {
  const middle = !near && country ? await middleOf(country) : null
  const bias = near ? around(near, 14) : middle ? around(middle, 5) : {}
  // Around you is home too: a customer from abroad is sent places here.
  const home = (p: Found) => !country || p.country === country || (!!near && metresBetween(near, p) < AROUND_M)
  // It answers with something at any price. Abroad, only what was really asked for.
  const look = async (q: string, more: Record<string, string> = bias) =>
    read(await ask("/api/", { q, limit: "20", ...more }, signal)).filter((p) => home(p) || !p.country || matches(p, q))

  const ranked = (places: Found[], shop: string[]) => {
    // Stops only when there is nothing else to show.
    const real = places.some((p) => !p.point) ? places.filter((p) => !p.point) : places
    const rank = (p: Found) => 2 * (shop.length - carries(p, shop)) + (home(p) ? 0 : 1)
    return unique([...real].sort((a, b) => rank(a) - rank(b))).slice(0, 15)
  }
  const inArea = async (shop: string, area: string) => {
    const [at] = await look(area)
    if (!at) return { at: null, there: [] }
    const words = wordsOf(shop)
    const there = (await look(shop, around(at, 14))).filter((p) => carries(p, words) === words.length && metresBetween(p, at) < IN_AREA_M)
    return { at, there }
  }

  const comma = text.indexOf(",")
  const [before, after] = comma < 0 ? [text, ""] : [text.slice(0, comma).trim(), text.slice(comma + 1).trim()]
  if (before && after) {
    const { at, there } = await inArea(before, after)
    if (there.length) return ranked(there, wordsOf(before))
    const all = await look(text)
    // An address after the comma: at least it leads to the door.
    return ranked(all.length || !at ? all : [at], wordsOf(before))
  }

  const all = await look(text)
  const words = wordsOf(text)
  // The words at the end that name an area, as the addresses found show.
  const addresses = all.map((p) => ` ${plain(p.address)}`).join()
  let cut = words.length
  while (cut > 1 && addresses.includes(` ${words[cut - 1]}`)) cut--
  const shop = words.slice(0, cut)
  const best = Math.max(0, ...all.map((p) => (p.point ? 0 : carries(p, shop))))
  if (best < shop.length && words.length > 1) {
    const at = cut < words.length ? cut : 1
    try {
      const { there } = await inArea(words.slice(0, at).join(" "), words.slice(at).join(" "))
      if (there.length) return ranked(there, words.slice(0, at))
    } catch (err) {
      if (signal?.aborted) throw err
      // What was found first is still worth showing.
    }
  }
  return ranked(all, shop)
}

interface BackupPlace {
  osm_type?: string
  osm_id?: number
  name?: string
  display_name?: string
  lat?: string
  lon?: string
}

/**
 * OpenStreetMap's own search, for when the usual one is down. Only on a press
 * of a button: its rules forbid searching while someone types.
 */
export async function searchBackup(words: string, { near, country }: Around, signal?: AbortSignal): Promise<Place[]> {
  const search = async (more: Record<string, string>) => {
    const res = await get(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: words, format: "jsonv2", limit: "15", "accept-language": "en", ...more })}`, signal)
    if (!res.ok) throw new Error(`Backup place search answered ${res.status}`)
    return ((await res.json()) as BackupPlace[]).flatMap((p) => {
      const [latitude, longitude] = [Number(p.lat), Number(p.lon)]
      const [first = "", ...rest] = (p.display_name ?? "").split(", ")
      const name = p.name?.trim() || first
      if (!name || !p.lat || !p.lon || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return []
      const address = rest.join(", ").slice(0, 512)
      return [{ id: `${p.osm_type}${p.osm_id}`, name: name.slice(0, 256), address, latitude, longitude, country: "", point: false }]
    })
  }
  const [lat, lon] = [near?.latitude ?? 0, near?.longitude ?? 0]
  const first: Record<string, string> | null = near
    ? { viewbox: [lon - AROUND_DEGREES, lat - AROUND_DEGREES, lon + AROUND_DEGREES, lat + AROUND_DEGREES].map((n) => n.toFixed(2)).join(), bounded: "1" }
    : country
      ? { countrycodes: country.toLowerCase() }
      : null
  if (first) {
    const home = await search(first)
    if (home.length) return unique(home)
    // It allows one question a second.
    await new Promise((done) => setTimeout(done, 1000))
    signal?.throwIfAborted()
  }
  return unique(await search({}))
}
