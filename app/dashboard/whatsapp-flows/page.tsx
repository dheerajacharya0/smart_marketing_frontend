"use client"

import { FileStack } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { RestPane } from "@/components/detail-pane"
import { Explain } from "@/components/explain"

/** No form open yet. On a phone this address shows the list instead. */
export default function FormsPage() {
  return (
    <RestPane
      icon={FileStack}
      title="Ask without leaving the chat"
      description={
        <>
          <Explain term="whatsapp-flow">Forms that open inside WhatsApp</Explain>: sign-ups, bookings, feedback. Pick one to see
          its answers, or make a new one with the plus button.
        </>
      }
    >
      <AutomationPickerNote current="form" className="mt-8 w-full rounded-lg bg-card p-4 shadow-xs" />
    </RestPane>
  )
}
