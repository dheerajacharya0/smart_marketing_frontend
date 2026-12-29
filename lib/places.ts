import type { LatLng } from "@/lib/world-map"

export interface Place extends LatLng {
  id: string
  name: string
  address: string
}

/** Free place search on OpenStreetMap's data; no account, fair use. */
const SERVICE = "https://photon.komoot.io"

/** Not somewhere you'd send a person. */
const SKIP = new Set(["highway", "natural", "boundary", "landuse", "waterway", "route"])

interface Feature {
  properties?: Record<string, string | number | undefined>
  geometry?: { coordinates?: [longitude: number, latitude: number] }
}

export function toPlaces(answer: { features?: Feature[] } | null | undefined, nearby: boolean): Place[] {
  const seen = new Set<string>()
  return (answer?.features ?? []).flatMap(({ properties: p = {}, geometry }) => {
    const [longitude, latitude] = geometry?.coordinates ?? []
    const name = String(p.name ?? "").trim()
    if (!name || typeof latitude !== "number" || typeof longitude !== "number") return []
    if (nearby && SKIP.has(String(p.osm_key))) return []
    const street = [p.housenumber, p.street].filter(Boolean).join(" ")
    const address = [...new Set([street, p.district, p.city ?? p.county, p.state].filter((part) => part && part !== name))].join(", ")
    // The same shop is often on the map twice, as a building and as a point.
    if (seen.has(`${name}|${address}`)) return []
    seen.add(`${name}|${address}`)
    return [{ id: `${p.osm_type}${p.osm_id}`, name: name.slice(0, 256), address: address.slice(0, 512), latitude, longitude }]
  })
}

async function ask(path: string, params: Record<string, string>, signal?: AbortSignal) {
  // Only the words or the spot go out: no cookies.
  const res = await fetch(`${SERVICE}${path}?${new URLSearchParams({ lang: "en", ...params })}`, { signal, credentials: "omit" })
  if (!res.ok) throw new Error(`Place search answered ${res.status}`)
  return res.json()
}

export const placesNear = async (at: LatLng, signal?: AbortSignal) =>
  toPlaces(await ask("/reverse", { lat: at.latitude.toFixed(5), lon: at.longitude.toFixed(5), radius: "2", limit: "30" }, signal), true)

export const searchPlaces = async (words: string, near: LatLng | null, signal?: AbortSignal) =>
  toPlaces(
    await ask("/api/", { q: words, limit: "15", ...(near && { lat: near.latitude.toFixed(2), lon: near.longitude.toFixed(2) }) }, signal),
    false,
  )
