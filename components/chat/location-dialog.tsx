"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ExternalLink, Loader2, LocateFixed, MapPin } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { getErrorMessage } from "@/lib/errors"
import { isShortMapLink, mapUrl, parseSpot } from "@/lib/map-link"
import { listSentPlaces } from "@/services/api"

export interface PlaceToSend {
  latitude: number
  longitude: number
  name?: string
  address?: string
}

/** Sends a place: one sent before, a Google Maps link, or where this device is. */
export function LocationDialog({
  accountId,
  phoneNumberId,
  onSend,
  onClose,
}: {
  accountId: string
  phoneNumberId: string
  /** Rejects with what to tell the user. */
  onSend: (place: PlaceToSend) => Promise<void>
  onClose: () => void
}) {
  const { data: places } = useQuery({
    queryKey: ["sent-places", accountId, phoneNumberId],
    queryFn: () => listSentPlaces(accountId, phoneNumberId),
  })
  const [where, setWhere] = useState("")
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [locating, setLocating] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const spot = parseSpot(where)

  const locate = () => {
    setError(null)
    if (!navigator.geolocation) return setError("This browser can't tell where you are.")
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        setWhere(`${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`)
      },
      (err) => {
        setLocating(false)
        setError(
          err.code === err.PERMISSION_DENIED
            ? "Your browser is blocking your location. Allow it for this site in the browser's settings, then try again."
            : "Couldn't find where you are. Paste a Google Maps link instead.",
        )
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    )
  }

  const send = async (place: PlaceToSend) => {
    setSending(true)
    setError(null)
    try {
      await onSend(place)
      onClose()
    } catch (err) {
      setError(getErrorMessage(err) || "Couldn't send the location")
      setSending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send a location</DialogTitle>
          <DialogDescription>The customer can open it in their maps app.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!spot) return
            void send({
              latitude: spot.latitude,
              longitude: spot.longitude,
              ...(name.trim() && { name: name.trim() }),
              ...(address.trim() && { address: address.trim() }),
            })
          }}
        >
          {!!places?.length && (
            <div>
              <p className="mb-1 text-sm font-medium">Sent before</p>
              <ul className="max-h-40 overflow-y-auto">
                {places.map((place) => {
                  const { latitude, longitude, name: placeName, address: placeAddress } = place.content
                  return (
                    <li key={place.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setWhere(`${latitude}, ${longitude}`)
                          setName(placeName ?? "")
                          setAddress(placeAddress ?? "")
                        }}
                        className="focus-ring flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-accent"
                      >
                        <MapPin className="h-5 w-5 shrink-0 text-foreground-secondary" aria-hidden />
                        <span className="truncate text-sm">{placeName || placeAddress || `${latitude}, ${longitude}`}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="place-where">Google Maps link, or latitude and longitude</Label>
            <Input
              id="place-where"
              value={where}
              autoComplete="off"
              placeholder="24.5926, 72.7156"
              onChange={(e) => {
                setWhere(e.target.value)
                const found = parseSpot(e.target.value)?.name
                if (found && !name) setName(found)
              }}
            />
            {spot ? (
              <a href={mapUrl(spot)} target="_blank" rel="noopener noreferrer" className="focus-ring inline-flex items-center gap-1 rounded text-sm font-medium text-primary-emphasis">
                Check it on the map <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              </a>
            ) : where.trim() ? (
              <p className="text-sm text-destructive">
                {isShortMapLink(where)
                  ? "A short link hides the place. Open it in your browser, then copy the long address from the address bar."
                  : "No place found in that. In Google Maps, right-click the spot (or press and hold it) and copy the two numbers."}
              </p>
            ) : null}
            <Button type="button" variant="outline" disabled={locating} onClick={locate}>
              {locating ? <Loader2 className="animate-spin" /> : <LocateFixed />} Use where I am now
            </Button>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="place-name">Name (optional)</Label>
            <Input id="place-name" value={name} maxLength={256} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="place-address">Address (optional)</Label>
            <Input id="place-address" value={address} maxLength={512} onChange={(e) => setAddress(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={!spot || sending}>
              {sending && <Loader2 className="animate-spin" />} Send location
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
