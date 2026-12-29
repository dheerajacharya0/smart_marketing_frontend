"use client"

import { useEffect, useState, type ComponentType } from "react"
import { toast } from "react-hot-toast"

interface Closes {
  onClose?: () => void
  onOpenChange?: (open: boolean) => void
}

const loads: (() => Promise<unknown>)[] = []

/**
 * A part of the chat that opens on a tap, kept out of what has to load before
 * the messages show. Where it can't be fetched it says so and closes, so the
 * next tap tries again: next/dynamic would take down the page, for good.
 */
function openedLater<P extends object>(fetchIt: () => Promise<ComponentType<P>>) {
  let here: ComponentType<P> | undefined
  const load = async () => (here ??= await fetchIt())
  loads.push(load)
  return function OpenedLater(props: P & Closes) {
    const [Part, setPart] = useState<ComponentType<P> | undefined>(() => here)
    useEffect(() => {
      if (Part) return
      let open = true
      load().then(
        (part) => open && setPart(() => part),
        () => {
          if (!open) return
          toast.error("Couldn't open this. Check your connection and try again.")
          props.onClose?.()
          props.onOpenChange?.(false)
        },
      )
      return () => {
        open = false
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return Part ? <Part {...props} /> : null
  }
}

export const AttachmentDialog = openedLater(() => import("@/components/chat/attachment-dialog").then((m) => m.AttachmentDialog))
export const BlockDialog = openedLater(() => import("@/components/chat/block-dialog").then((m) => m.BlockDialog))
export const ContactCardDialog = openedLater(() => import("@/components/chat/contact-card-dialog").then((m) => m.ContactCardDialog))
export const CustomerPanel = openedLater(() => import("@/components/chat/customer-panel").then((m) => m.CustomerPanel))
export const InteractiveDialog = openedLater(() => import("@/components/chat/interactive-dialog").then((m) => m.InteractiveDialog))
export const LocationDialog = openedLater(() => import("@/components/chat/location-dialog").then((m) => m.LocationDialog))
export const PaymentRequestDialog = openedLater(() => import("@/components/chat/payment-request-dialog").then((m) => m.PaymentRequestDialog))
export const SharedMedia = openedLater(() => import("@/components/chat/shared-media").then((m) => m.SharedMedia))

/**
 * Fetches them once the chat is up, so a tap finds them here: at once, with
 * the connection gone, and in a tab left open over a new release.
 */
export function loadTheRest() {
  loads.forEach((load) => void load().catch(() => {}))
}
