import { DetailHeader } from "@/components/detail-pane"
import { FlowIdeas } from "../flow-ideas"

/** The same start as beside the list on a computer, as a screen of its own for phones. */
export default function StartFlowPage() {
  return (
    <div className="flex h-full flex-col">
      <DetailHeader back="/dashboard/flows" backLabel="Back to chatbots" title="Ready-made chatbots" />
      <div className="min-h-0 flex-1">
        <FlowIdeas />
      </div>
    </div>
  )
}
