"use client"

import { useEffect, useRef, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ExternalLink, History, Loader2, LocateFixed, MapPin, Search } from "lucide-react"

import { MapView } from "@/components/chat/map-view"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { getErrorMessage } from "@/lib/errors"
import { focusItself } from "@/lib/focus-itself"
import { parseSpot, placeInLink, shortMapLink } from "@/lib/map-link"
import { checkRecipient } from "@/lib/phone-number"
import { placesNear, searchBackup, searchPlaces } from "@/lib/places"
import { metresBetween, type LatLng } from "@/lib/world-map"
import { expandMapLink, listSentPlaces } from "@/services/api"

export interface PlaceToSend extends LatLng {
  name?: string
  address?: string
}

/** Moved less than this, the pin is still where you are. */
const SAME_SPOT_M = 25
const SETTLE_MS = 500

function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return settled
}

const round = ({ latitude, longitude }: LatLng): LatLng => ({ latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) })

/**
 * Sends a place the way WhatsApp does: a map with a pin, where you are now,
 * and what is around it. One tap on any of them sends it.
 */
export function LocationDialog({
  accountId,
  phoneNumberId,
  contactPhone,
  onSend,
  onClose,
}: {
  accountId: string
  phoneNumberId: string
  /** The customer's number: places in their country come first. */
  contactPhone?: string
  /** Rejects with what to tell the user. */
  onSend: (place: PlaceToSend) => Promise<void>
  onClose: () => void
}) {
  const { data: sentBefore } = useQuery({
    queryKey: ["sent-places", accountId, phoneNumberId],
    queryFn: () => listSentPlaces(accountId, phoneNumberId),
  })
  /** This device, and how sure it is, in metres. */
  const [here, setHere] = useState<(LatLng & { accuracy: number }) | null>(null)
  const [locating, setLocating] = useState(false)
  const [hereError, setHereError] = useState<string | null>(null)
  const [center, setCenter] = useState<LatLng | null>(null)
  const [zoom, setZoom] = useState(16)
  /** Moved by hand: finding this device must not pull the map away. */
  const moved = useRef(false)
  const [query, setQuery] = useState("")
  /** Which row is being sent. */
  const [sending, setSending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const locate = (goThere: boolean) => {
    if (!navigator.geolocation) return setHereError("This browser can't tell where you are. Search for a place instead.")
    setLocating(true)
    setHereError(null)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        setHere({ ...round(coords), accuracy: Math.round(coords.accuracy) })
        if (!goThere && moved.current) return
        moved.current = false
        setCenter(round(coords))
        setZoom(16)
      },
      (err) => {
        setLocating(false)
        setHereError(
          err.code === err.PERMISSION_DENIED
            ? "Your browser is blocking your location. Allow it for this site in the browser's settings, then tap here."
            : "Couldn't find where you are. Tap to try again, or search for a place.",
        )
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    )
  }
  useEffect(() => {
    locate(false)
  }, [])

  // Until this device is found, the last place sent is the best guess.
  const last = sentBefore?.[0]?.content
  const shown = center ?? (last ? { latitude: Number(last.latitude), longitude: Number(last.longitude) } : null)

  const words = query.trim()
  // The long address is behind a short link, and only our server can ask for it.
  const short = shortMapLink(words)
  const opened = useQuery({
    queryKey: ["map-link", short],
    queryFn: ({ signal }) => expandMapLink(short!, signal),
    enabled: !!short,
    staleTime: Infinity,
    retry: false,
  })
  const typed = short ? (opened.data ?? "") : words
  const pasted = typed ? parseSpot(typed) : null
  /** Phones share a link with the name of the place in it, and no numbers. */
  const inLink = pasted ? null : placeInLink(typed)
  const wanted = inLink ?? typed
  const settledWords = useSettled(wanted, SETTLE_MS)
  const searching = wanted.length >= 2 && !pasted && !/^https?:\/\//i.test(wanted)
  /** A link that leads to no place. */
  const lost = !!words && !pasted && !searching && !opened.isFetching && (inLink === "" || opened.isError || /^https?:\/\//i.test(wanted))
  const country = contactPhone ? checkRecipient(contactPhone).country : undefined
  const found = useQuery({
    queryKey: ["places-search", settledWords],
    queryFn: ({ signal }) => searchPlaces(settledWords, { near: shown, country }, signal),
    enabled: searching && settledWords === wanted,
    staleTime: Infinity,
    retry: false,
  })
  /** Asked for by hand after the usual search failed. */
  const [askedAgain, setAskedAgain] = useState("")
  const backup = useQuery({
    queryKey: ["places-backup", askedAgain, country],
    queryFn: ({ signal }) => searchBackup(askedAgain, { country }, signal),
    enabled: !!askedAgain && askedAgain === wanted,
    staleTime: Infinity,
    retry: false,
  })
  const spot = useSettled(shown, SETTLE_MS)
  const near = useQuery({
    queryKey: ["places-near", spot?.latitude.toFixed(4), spot?.longitude.toFixed(4)],
    queryFn: ({ signal }) => placesNear(spot!, signal),
    enabled: !!spot && !words && (!!center || !locating),
    staleTime: Infinity,
    retry: false,
    placeholderData: keepPreviousData,
  })

  const send = async (key: string, place: PlaceToSend) => {
    if (sending) return
    setSending(key)
    setError(null)
    try {
      await onSend({
        ...round(place),
        ...(place.name && { name: place.name }),
        ...(place.address && { address: place.address }),
      })
      onClose()
    } catch (err) {
      setError(getErrorMessage(err) || "Couldn't send the location")
      setSending(null)
    }
  }

  const row = (key: string, icon: typeof MapPin, title: string, detail: string | undefined, run: () => void, strong = false) => {
    const Icon = icon
    return (
      <li key={key}>
        <button type="button" disabled={!!sending} onClick={run} className="focus-ring flex min-h-14 w-full items-center gap-4 rounded-md px-2 text-left hover:bg-accent disabled:opacity-60">
          <span className={strong ? "text-primary-emphasis" : "text-foreground-secondary"}>
            {sending === key ? <Loader2 className="h-6 w-6 animate-spin" aria-label="Sending" /> : <Icon className="h-6 w-6" aria-hidden />}
          </span>
          <span className="min-w-0 flex-1 py-1.5">
            <span className="block truncate text-base">{title}</span>
            {detail && <span className="block truncate text-sm text-foreground-secondary">{detail}</span>}
          </span>
        </button>
      </li>
    )
  }
  const away = !!shown && moved.current && (!here || metresBetween(shown, here) > SAME_SPOT_M)
  const places = !searching ? near : askedAgain === wanted ? backup : found

  return (
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent
        className="flex max-w-md flex-col gap-0 overflow-hidden p-0 max-sm:h-[92svh] max-sm:pb-0 sm:h-[min(44rem,calc(100svh-2rem))]"
        // On a phone the keyboard would cover the map.
        onOpenAutoFocus={focusItself}
      >
        <DialogHeader className="shrink-0 space-y-2 px-4 pb-3 pt-4 text-left">
          <DialogTitle className="pr-8 text-lg">Send location</DialogTitle>
          <DialogDescription className="sr-only">Tap a place to send it.</DialogDescription>
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              aria-label="Search for a place, or paste a Google Maps link"
              placeholder="Search or paste a Google Maps link"
              className="h-11 rounded-full border-transparent bg-muted pl-10"
              value={query}
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </DialogHeader>

        {!words &&
          (shown ? (
            <MapView
              center={shown}
              zoom={zoom}
              onMove={(to, z) => {
                moved.current = true
                setCenter(to)
                setZoom(z)
              }}
              className="h-[38%] min-h-44 shrink-0"
            >
              <Button type="button" size="icon" variant="outline" aria-label="Go to where I am" disabled={locating} onClick={() => locate(true)} className="absolute bottom-5 right-2 h-11 w-11 rounded-full bg-card">
                {locating ? <Loader2 className="h-5 w-5 animate-spin" /> : <LocateFixed className="h-5 w-5" />}
              </Button>
            </MapView>
          ) : (
            <div className="flex h-[38%] min-h-44 shrink-0 items-center justify-center bg-muted px-8 text-center text-sm text-foreground-secondary">
              {locating ? <Loader2 className="h-6 w-6 animate-spin" aria-label="Finding where you are" /> : "Search for a place to see it here."}
            </div>
          ))}

        {error && (
          <p role="alert" className="shrink-0 px-4 pt-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
          {pasted ? (
            <ul>{row("pasted", MapPin, pasted.name ?? "Send this place", `${pasted.latitude}, ${pasted.longitude}`, () => void send("pasted", pasted), true)}</ul>
          ) : opened.isFetching ? (
            <p className="px-2 py-3 text-sm text-foreground-secondary">Opening the link…</p>
          ) : lost ? (
            <p className="px-2 py-3 text-sm text-destructive">Couldn&apos;t find the place in that link. Search for its name instead.</p>
          ) : (
            <>
              {!words && (
                <ul>
                  {away && row("pin", MapPin, "Send this location", "Where the pin is", () => void send("pin", shown), true)}
                  {here
                    ? row("here", LocateFixed, "Send your current location", `Accurate to ${here.accuracy} metres`, () => void send("here", here), true)
                    : row("find", LocateFixed, locating ? "Finding where you are…" : "Use your current location", hereError ?? undefined, () => locate(true), true)}
                </ul>
              )}
              {!words && !!sentBefore?.length && (
                <>
                  <h3 className="px-2 pb-1 pt-3 text-sm font-medium text-foreground-secondary">Sent before</h3>
                  <ul>
                    {sentBefore.slice(0, 5).map(({ id, content }) => {
                      const place = { latitude: Number(content.latitude), longitude: Number(content.longitude), name: content.name, address: content.address }
                      return row(id, History, place.name || place.address || `${place.latitude}, ${place.longitude}`, place.name ? place.address : undefined, () => void send(id, place))
                    })}
                  </ul>
                </>
              )}
              {(searching || spot) && (!words || searching) && (
                <>
                  <h3 className="px-2 pb-1 pt-3 text-sm font-medium text-foreground-secondary">{searching ? "Places" : "Nearby places"}</h3>
                  {places.data?.length ? (
                    <ul>{places.data.map((place) => row(place.id, MapPin, place.name, place.address || undefined, () => void send(place.id, place)))}</ul>
                  ) : places.isError ? (
                    <>
                      <p className="px-2 py-3 text-sm text-foreground-secondary">
                        Couldn&apos;t look up places right now.{searching ? "" : " The pin and your own location still work."}
                      </p>
                      {searching && places !== backup && (
                        <Button type="button" variant="outline" className="mx-2 mb-2 h-11" onClick={() => setAskedAgain(wanted)}>
                          Search another map
                        </Button>
                      )}
                    </>
                  ) : places.isSuccess ? (
                    <p className="px-2 py-3 text-sm text-foreground-secondary">{searching ? "No place found. Try another name, or add the city." : "No named places here. Move the map, or search."}</p>
                  ) : (
                    <p className="px-2 py-3 text-sm text-foreground-secondary">Looking…</p>
                  )}
                  {/* Many small shops are only on Google's map, which can't be searched from here for free. */}
                  {searching && !places.isPending && (
                    <a
                      href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: wanted })}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="focus-ring mt-1 flex min-h-14 items-center gap-4 rounded-md px-2 hover:bg-accent"
                    >
                      <ExternalLink className="h-6 w-6 text-foreground-secondary" aria-hidden />
                      <span className="min-w-0 flex-1 py-1.5">
                        <span className="block text-base">Not here? Find it on Google Maps</span>
                        <span className="block text-sm text-foreground-secondary">Press Share there, copy the link, and paste it above.</span>
                      </span>
                    </a>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
