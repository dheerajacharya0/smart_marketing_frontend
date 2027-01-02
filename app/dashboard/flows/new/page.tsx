"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { DetailSkeleton } from "@/components/detail-pane"
import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { readFlowAiDraft } from "@/lib/flow-ai-draft"
import { getFlowStarter } from "@/lib/flow-starters"
import { FlowBuilder } from "../flow-builder"

function NewFlow() {
  const number = useActiveNumber()
  // `?starter=<id>` begins from a ready-made one. An unknown id gives a blank builder.
  const params = useSearchParams()
  const starter = getFlowStarter(params.get("starter"))
  // `?ai=<id>` opens what the AI just wrote. Saved, thrown away or from another tab: a blank builder.
  const ai = params.get("ai")
  const gate = openGate({
    number,
    thing: "chatbot",
    back: "/dashboard/flows",
    backLabel: "Back to chatbots",
    title: "New chatbot",
    alone: true,
  })
  if (gate || !number.active) return gate
  const { phoneNumberId } = number.active
  return (
    <FlowBuilder
      key={`${phoneNumberId}:${starter?.id ?? ai}`}
      context={number.active}
      starter={starter}
      ai={starter ? null : readFlowAiDraft(ai, phoneNumberId)}
    />
  )
}

/** `useSearchParams` needs a Suspense boundary, or the production build fails. */
export default function NewFlowPage() {
  return (
    <Suspense fallback={<DetailSkeleton label="Loading the builder…" plain />}>
      <NewFlow />
    </Suspense>
  )
}
