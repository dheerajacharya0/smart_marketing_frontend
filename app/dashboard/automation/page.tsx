"use client"

import { Zap } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { RestPane } from "@/components/detail-pane"

/** No rule open yet. On a phone this address shows the list instead. */
export default function RulesPage() {
  return (
    <RestPane
      icon={Zap}
      title="When something happens, do something"
      description="Someone texts “hours”, you send your opening times. A new customer is added, they get a welcome. Pick a rule, or make a new one with the plus button."
    >
      <AutomationPickerNote current="automation" className="mt-8 w-full rounded-lg bg-card p-4 shadow-xs" />
    </RestPane>
  )
}
