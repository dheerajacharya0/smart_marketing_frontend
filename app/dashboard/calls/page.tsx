import { Phone } from "lucide-react"
import { RestPane } from "@/components/detail-pane"

/** No call open yet. On a phone this address shows the list instead. */
export default function CallsPage() {
  return (
    <RestPane
      icon={Phone}
      title="Calls on your WhatsApp number"
      description="A call rings every teammate who can see all conversations. The first to answer takes it."
    />
  )
}
