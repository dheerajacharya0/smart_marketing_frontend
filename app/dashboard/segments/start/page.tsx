import { DetailHeader } from "@/components/detail-pane"
import { SegmentIdeas } from "../segment-ideas"

/** The same start as beside the list on a computer, as a screen of its own for phones. */
export default function StartSegmentPage() {
  return (
    <div className="flex h-full flex-col">
      <DetailHeader back="/dashboard/segments" backLabel="Back to segments" title="Describe who you want" />
      <div className="min-h-0 flex-1">
        <SegmentIdeas />
      </div>
    </div>
  )
}
