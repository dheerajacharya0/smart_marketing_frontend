"use client"

import { useParams } from "next/navigation"
import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFreshLoad } from "@/hooks/use-fresh-load"
import { getFlow } from "@/services/api"
import { FlowBuilder } from "../../flow-builder"

export default function EditFlowPage() {
  const { flowId } = useParams<{ flowId: string }>()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  // Read anew on every visit, not from the query cache: the builder takes it
  // over once, and an older copy would be saved over newer changes.
  const read = useFreshLoad(accountId ? () => getFlow(flowId, accountId) : null, `${accountId}:${flowId}`)
  const gate = openGate({
    number,
    read,
    thing: "chatbot",
    meanwhile: "It keeps answering as before.",
    back: "/dashboard/flows",
    backLabel: "Back to chatbots",
    title: "Edit chatbot",
    alone: true,
  })
  if (gate || !number.active || !read.data) return gate
  // It stays on its own number, which a link can open while another is selected.
  const { phoneNumberId } = read.data
  const context = phoneNumberId === number.active.phoneNumberId ? number.active : { ...number.active, phoneNumberId, displayPhoneNumber: undefined }
  return <FlowBuilder context={context} flow={read.data} />
}
