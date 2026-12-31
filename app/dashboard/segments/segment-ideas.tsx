"use client"

import { UsersRound } from "lucide-react"
import { RestPane } from "@/components/detail-pane"
import { Explain } from "@/components/explain"
import { SEGMENT_STARTERS } from "@/lib/segment-starters"
import { AudienceAsk } from "../campaigns/audience-ask"
import { useSegmentsBlocked } from "./use-segments-blocked"

const STARTERS = SEGMENT_STARTERS.map((s) => ({
  href: `/dashboard/segments/new?starter=${encodeURIComponent(s.id)}`,
  label: s.label,
  blurb: s.blurb,
}))

/** Beside the list while no segment is open: describe one, or start from a common one. */
export function SegmentIdeas() {
  return (
    <RestPane
      icon={UsersRound}
      title="Who belongs together?"
      description={
        <>
          <Explain term="segment">Segments</Explain> are groups of customers that keep themselves up to date. Describe who you
          want, or start from a common one.
        </>
      }
    >
      <div className="mt-6 w-full">
        <AudienceAsk disabledReason={useSegmentsBlocked()} starters={STARTERS} />
      </div>
    </RestPane>
  )
}
