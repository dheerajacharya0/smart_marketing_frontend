"use client"

import { Mails } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { RestPane } from "@/components/detail-pane"
import { Explain } from "@/components/explain"

/** No series open yet. On a phone this address shows the list instead. */
export default function DripsPage() {
  return (
    <RestPane
      icon={Mails}
      title="Messages that go out by themselves, over days"
      description={
        <>
          Everyone moves along a series on their own clock, from the moment they join. Only{" "}
          <Explain term="opt-in">opted-in</Explain> people get them. Pick one, or make a new one with the plus button.
        </>
      }
    >
      <AutomationPickerNote current="drip" className="mt-8 w-full rounded-lg bg-card p-4 shadow-xs" />
    </RestPane>
  )
}
