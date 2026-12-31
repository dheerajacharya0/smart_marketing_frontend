import { DetailHeader, DetailPane } from "@/components/detail-pane"
import { LinkMaker } from "./link-maker"

/** With no link open, the place to make one. On a phone this address shows the list instead. */
export default function LinksPage() {
  return (
    <DetailPane header={<DetailHeader back="/dashboard/links" backLabel="Back to links" title="New link" />}>
      <LinkMaker />
    </DetailPane>
  )
}
