import { DetailHeader } from "@/components/detail-pane"
import { CampaignIdeas } from "../campaign-ideas"

/** The same start as beside the list on a computer, as a screen of its own for phones. */
export default function StartCampaignPage() {
  return (
    <div className="flex h-full flex-col">
      <DetailHeader back="/dashboard/campaigns" backLabel="Back to campaigns" title="Find people to message" />
      <div className="min-h-0 flex-1">
        <CampaignIdeas />
      </div>
    </div>
  )
}
