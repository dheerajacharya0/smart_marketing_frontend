import { Settings } from "lucide-react"
import { RestPane } from "@/components/detail-pane"

/** The list beside this (or, on a phone, instead of it) is the page: components/settings/settings-shell.tsx. */
export default function SettingsPage() {
  return (
    <RestPane
      icon={Settings}
      title="Settings"
      description="Your numbers, team, plan, connections and alerts. Pick one from the list."
    />
  )
}
