"use client"

import { useState } from "react"
import { DetailSection } from "@/components/detail-pane"
import { ConfirmDelete } from "@/components/open-list"
import { Button } from "@/components/ui/button"

/** Above a form that was opened with what was typed last time. */
export function DraftNote({ outdated, onDiscard }: { outdated: boolean; onDiscard: () => void }) {
  const [asking, setAsking] = useState(false)
  return (
    <DetailSection className="py-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">
          <span className="font-medium text-primary-emphasis">Draft.</span> You didn&apos;t finish this last time.
          {outdated && " It was changed since then. Saving replaces that change."}
        </p>
        <Button variant="ghost" className="-mr-2 h-11 shrink-0 px-2 sm:h-9" onClick={() => setAsking(true)}>
          Delete draft
        </Button>
      </div>
      <ConfirmDelete
        title={asking ? "Delete this draft?" : null}
        description="What you typed here goes. Nothing else is deleted."
        onConfirm={onDiscard}
        onClose={() => setAsking(false)}
      />
    </DetailSection>
  )
}
