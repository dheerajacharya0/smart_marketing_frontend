import { FileText } from "lucide-react"
import { RestPane } from "@/components/detail-pane"
import { Explain } from "@/components/explain"
import { TemplateStarters } from "./template-starters"

/** No template open yet. On a phone this address shows the list instead. */
export default function TemplatesPage() {
  return (
    <RestPane
      icon={FileText}
      title="Messages Meta has approved"
      description={
        <>
          Every conversation you start goes out as an approved <Explain term="template">message template</Explain>. Meta
          reviews each one, usually in minutes. <Explain term="template-status">Its status</Explain> says where it is.
        </>
      }
    >
      <TemplateStarters className="mt-6 justify-center" />
    </RestPane>
  )
}
