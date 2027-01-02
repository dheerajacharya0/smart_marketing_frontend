"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Bot, ChevronRight } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { RestPane } from "@/components/detail-pane"
import { Explain } from "@/components/explain"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useActiveNumber } from "@/hooks/use-active-number"
import { FLOW_STARTERS } from "@/lib/flow-starters"
import { INDUSTRIES, type IndustryId } from "@/lib/industry-flows"
import { AiFlowPrompt } from "./ai-flow-prompt"

type Filter = IndustryId | "all"

/** Remembered per browser: a salon picks "Salon & spa" once, not every visit. */
const STORAGE_KEY = "flowStarterIndustry"

function readSaved(): Filter {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === "all" || INDUSTRIES.some((i) => i.id === v)) return v as Filter
  } catch {
    // Storage is blocked (private window): show everything.
  }
  return "all"
}

/** Beside the list while no chatbot is open: the AI to describe one to, and working ones for the owner's line of business. */
export function FlowIdeas() {
  const { active } = useActiveNumber()
  const [filter, setFilter] = useState<Filter>("all")
  // After mount: localStorage isn't there during the server render.
  useEffect(() => setFilter(readSaved()), [])

  const pick = (next: Filter) => {
    setFilter(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Not remembered. It still applies on this visit.
    }
  }

  // The general ones stay after a business's own, so a clinic still finds "Welcome menu".
  const own = filter === "all" ? FLOW_STARTERS : FLOW_STARTERS.filter((s) => s.industry === filter)
  const starters = filter === "all" || filter === "general" ? own : [...own, ...FLOW_STARTERS.filter((s) => s.industry === "general")]

  return (
    <RestPane
      icon={Bot}
      title="A chat that answers itself"
      description={
        <>
          A customer writes, the <Explain term="flow">chatbot</Explain> answers, asks and offers buttons, and passes them to your
          team when it should. Describe yours, or begin with a working one and change it.
        </>
      }
    >
      {active && <AiFlowPrompt key={active.phoneNumberId} context={active} />}
      <div className="mt-4 w-full rounded-lg bg-card text-left shadow-xs">
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
          <h3 id="flow-business" className="text-sm font-medium text-foreground-secondary">
            Your business
          </h3>
          <Select value={filter} onValueChange={(v) => pick(v as Filter)}>
            <SelectTrigger aria-labelledby="flow-business" className="h-11 w-44 sm:h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All kinds</SelectItem>
              {INDUSTRIES.map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {i.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ul aria-label="Ready-made chatbots" className="divide-y divide-border-subtle">
          {starters.map((s) => (
            <li key={s.id}>
              <Link
                href={`/dashboard/flows/new?starter=${encodeURIComponent(s.id)}`}
                className="focus-ring flex items-center gap-3 px-4 py-3 transition-colors duration-fast hover:bg-accent"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-base">{s.label}</span>
                  <span className="block text-sm text-foreground-secondary">{s.blurb}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <AutomationPickerNote current="flow" className="mt-4 w-full rounded-lg bg-card p-4 shadow-xs" />
    </RestPane>
  )
}
