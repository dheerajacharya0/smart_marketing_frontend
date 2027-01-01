"use client"

import { useParams } from "next/navigation"
import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFreshLoad } from "@/hooks/use-fresh-load"
import { getDrip } from "@/services/api"
import { DripBuilder } from "../../drip-builder"

export default function EditDripPage() {
  const { dripId } = useParams<{ dripId: string }>()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  // Read anew on every visit, not from the query cache: the builder takes it
  // over once, and an older copy would be saved over newer changes.
  const read = useFreshLoad(accountId ? () => getDrip(dripId, accountId) : null, `${accountId}:${dripId}`)
  const gate = openGate({
    number,
    read,
    thing: "series",
    meanwhile: "Everyone in it keeps getting their messages.",
    back: "/dashboard/drips",
    backLabel: "Back to follow-ups",
    title: "Edit follow-up",
    alone: true,
  })
  if (gate || !number.active || !read.data) return gate
  // Its own number, and that one's templates: a link can open it while another is selected.
  const { phoneNumberId, wabaId } = read.data
  const context =
    phoneNumberId === number.active.phoneNumberId ? number.active : { ...number.active, phoneNumberId, wabaId, displayPhoneNumber: undefined }
  return <DripBuilder context={context} drip={read.data} />
}
