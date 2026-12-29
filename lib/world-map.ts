export interface LatLng {
  latitude: number
  longitude: number
}

export const TILE = 256
export const MIN_ZOOM = 2
export const MAX_ZOOM = 18

/** OpenStreetMap's own tiles: free, as long as its name is on the map. */
export const tileUrl = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`

const size = (zoom: number) => TILE * 2 ** zoom
/** The flat map ends here; the poles aren't on it. */
const MAX_LATITUDE = 85.05112878

/** Where a place is on the flat map of the world, in pixels. */
export function toPixels({ latitude, longitude }: LatLng, zoom: number): { x: number; y: number } {
  const lat = (Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI) / 180
  return {
    x: ((longitude + 180) / 360) * size(zoom),
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * size(zoom),
  }
}

export function fromPixels({ x, y }: { x: number; y: number }, zoom: number): LatLng {
  const world = size(zoom)
  const flat = Math.max(0, Math.min(world, y))
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - (2 * flat) / world))) * 180) / Math.PI,
    // Round the world and on.
    longitude: ((((x / world) * 360) % 360) + 360) % 360 - 180,
  }
}

export interface Tile {
  key: string
  url: string
  left: number
  top: number
}

/** The pictures that fill a box with `center` in its middle. */
export function tilesFor(center: LatLng, zoom: number, width: number, height: number): Tile[] {
  const middle = toPixels(center, zoom)
  const left = middle.x - width / 2
  const top = middle.y - height / 2
  const across = 2 ** zoom
  const tiles: Tile[] = []
  for (let y = Math.max(0, Math.floor(top / TILE)); y * TILE < top + height && y < across; y++) {
    for (let x = Math.floor(left / TILE); x * TILE < left + width; x++) {
      tiles.push({
        key: `${zoom}/${x}/${y}`,
        url: tileUrl(zoom, ((x % across) + across) % across, y),
        left: Math.round(x * TILE - left),
        top: Math.round(y * TILE - top),
      })
    }
  }
  return tiles
}

/** How far apart two places are, in metres. */
export function metresBetween(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2
  return 12_742_000 * Math.asin(Math.sqrt(h))
}
