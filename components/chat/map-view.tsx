"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { Minus, Plus } from "lucide-react"

import { fromPixels, MAX_ZOOM, MIN_ZOOM, tilesFor, toPixels, type LatLng } from "@/lib/world-map"
import { cn } from "@/lib/utils"

/** The pin, its point on the middle of the map. */
export function MapPinMark({ lifted }: { lifted?: boolean }) {
  return (
    <span aria-hidden className={cn("pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full transition-transform duration-fast", lifted && "-translate-y-[calc(100%+8px)]")}>
      <svg viewBox="0 0 24 32" className="h-9 w-7 drop-shadow">
        <path d="M12 0a12 12 0 0 0-12 12c0 8.4 12 20 12 20s12-11.6 12-20A12 12 0 0 0 12 0Z" className="fill-destructive" />
        <circle cx="12" cy="12" r="4.5" className="fill-white" />
      </svg>
    </span>
  )
}

function Tiles({ center, zoom, width, height }: { center: LatLng; zoom: number; width: number; height: number }) {
  return tilesFor(center, zoom, width, height).map((tile) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={tile.key}
      src={tile.url}
      alt=""
      width={256}
      height={256}
      loading="lazy"
      decoding="async"
      draggable={false}
      // Offline, or the map service is down: the pin still says "a place".
      onError={(e) => (e.currentTarget.style.visibility = "hidden")}
      className="pointer-events-none absolute max-w-none select-none"
      style={{ left: tile.left, top: tile.top, width: 256, height: 256 }}
    />
  ))
}

/** The map's owners ask for their name on every picture of it. */
const Credit = () => (
  <span className="pointer-events-none absolute bottom-0 right-0 bg-white/75 px-1 text-[9px] leading-[14px] text-neutral-700">© OpenStreetMap</span>
)

/** A still picture of the map with a pin on it. */
export function MapPicture({ at, width, height, className }: { at: LatLng; width: number; height: number; className?: string }) {
  return (
    <span className={cn("relative block overflow-hidden bg-muted", className)} style={{ maxWidth: width, height }}>
      {/* As wide as it can be, and centred, so a narrow bubble cuts both sides alike. */}
      <span className="absolute left-1/2 top-0 block -translate-x-1/2" style={{ width, height }}>
        <Tiles center={at} zoom={15} width={width} height={height} />
      </span>
      <MapPinMark />
      <Credit />
    </span>
  )
}

/** A map to move under a pin: drag, pinch, the wheel, the arrow keys. */
export function MapView({
  center,
  zoom,
  onMove,
  className,
  children,
}: {
  center: LatLng
  zoom: number
  onMove: (center: LatLng, zoom: number) => void
  className?: string
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [dragging, setDragging] = useState(false)
  const now = useRef({ center, zoom, onMove })
  now.current = { center, zoom, onMove }
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  /** Fingers' distance apart when the zoom last changed. */
  const spread = useRef(0)

  const moveBy = (dx: number, dy: number) => {
    const { center: from, zoom: z, onMove: move } = now.current
    const at = toPixels(from, z)
    const to = fromPixels({ x: at.x + dx, y: at.y + dy }, z)
    // Two moves can come before the next render.
    now.current.center = to
    move(to, z)
  }
  const zoomBy = (by: number) => {
    const { center: at, zoom: z, onMove: move } = now.current
    const to = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + by))
    if (to === z) return
    now.current.zoom = to
    move(at, to)
  }

  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    observer?.observe(el)
    // Not through React, which can't stop the page from scrolling along.
    let turned = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      turned += e.deltaY
      if (Math.abs(turned) < 60) return
      zoomBy(turned < 0 ? 1 : -1)
      turned = 0
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => {
      observer?.disconnect()
      el.removeEventListener("wheel", onWheel)
    }
  }, [])

  const apart = () => {
    const [a, b] = [...fingers.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const lift = (id: number) => {
    fingers.current.delete(id)
    if (fingers.current.size === 0) setDragging(false)
  }

  return (
    <div className={cn("relative overflow-hidden bg-muted", className)}>
      <div
        ref={box}
        role="application"
        aria-label="Map. Drag it, or use the arrow keys, to move the pin."
        tabIndex={0}
        className="focus-ring absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId)
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (fingers.current.size === 2) spread.current = apart()
          setDragging(true)
        }}
        onPointerMove={(e) => {
          const last = fingers.current.get(e.pointerId)
          if (!last) return
          fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          if (fingers.current.size === 1) return moveBy(last.x - e.clientX, last.y - e.clientY)
          if (fingers.current.size !== 2 || !spread.current) return
          const ratio = apart() / spread.current
          if (ratio < 1.5 && ratio > 0.67) return
          zoomBy(ratio > 1 ? 1 : -1)
          spread.current = apart()
        }}
        onPointerUp={(e) => lift(e.pointerId)}
        onPointerCancel={(e) => lift(e.pointerId)}
        onDoubleClick={() => zoomBy(1)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key]
          if (step) moveBy(step[0], step[1])
          else if (e.key === "+" || e.key === "=") zoomBy(1)
          else if (e.key === "-") zoomBy(-1)
          else return
          e.preventDefault()
        }}
      >
        {size.width > 0 && <Tiles center={center} zoom={zoom} width={size.width} height={size.height} />}
      </div>
      <MapPinMark lifted={dragging} />
      <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-lg bg-card shadow-sm">
        <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomBy(1)} className="focus-ring flex h-11 w-11 items-center justify-center disabled:opacity-40 sm:h-9 sm:w-9">
          <Plus className="h-5 w-5" />
        </button>
        <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => zoomBy(-1)} className="focus-ring flex h-11 w-11 items-center justify-center border-t border-border-subtle disabled:opacity-40 sm:h-9 sm:w-9">
          <Minus className="h-5 w-5" />
        </button>
      </div>
      {children}
      <Credit />
    </div>
  )
}
