"use client"

import { useId } from "react"
import { DetailSection } from "@/components/detail-pane"
import { Switch } from "@/components/ui/switch"

/** The main switch of an open item, a row like those in WhatsApp's settings. */
export function OnOffSection({
  on,
  means,
  disabled,
  onChange,
}: {
  on: boolean
  /** What being on, or off, means right now. */
  means: string
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  const id = useId()
  return (
    <DetailSection className="py-3">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0">
          <span id={id} className="block text-base">
            {on ? "On" : "Off"}
          </span>
          <span className="block text-sm text-foreground-secondary">{means}</span>
        </span>
        <Switch aria-labelledby={id} checked={on} disabled={disabled} onCheckedChange={onChange} />
      </label>
    </DetailSection>
  )
}
