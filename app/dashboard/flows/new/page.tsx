"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { DetailSkeleton } from "@/components/detail-pane"
import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { getFlowStarter } from "@/lib/flow-starters"
import { FlowBuilder } from "../flow-builder"

function NewFlow() {
  const number = useActiveNumber()
  // `?starter=<id>` begins from a ready-made one. An unknown id gives a blank builder.
  const starter = getFlowStarter(useSearchParams().get("starter"))
  const gate = openGate({
    number,
    thing: "chatbot",
    back: "/dashboard/flows",
    backLabel: "Back to chatbots",
    title: "New chatbot",
    alone: true,
  })
  return gate ?? (number.active && <FlowBuilder key={`${number.active.phoneNumberId}:${starter?.id}`} context={number.active} starter={starter} />)
}

/** `useSearchParams` needs a Suspense boundary, or the production build fails. */
export default function NewFlowPage() {
  return (
    <Suspense fallback={<DetailSkeleton label="Loading the builder…" plain />}>
      <NewFlow />
    </Suspense>
  )
}
