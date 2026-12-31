import { DetailHeader, DetailPane } from "@/components/detail-pane"
import { LinkMaker } from "../link-maker"

export default function NewLinkPage() {
  return (
    <DetailPane header={<DetailHeader back="/dashboard/links" backLabel="Back to links" title="New link" />}>
      <LinkMaker />
    </DetailPane>
  )
}
