"use client"

import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { DripBuilder } from "../drip-builder"

export default function NewDripPage() {
  const number = useActiveNumber()
  const gate = openGate({
    number,
    thing: "series",
    back: "/dashboard/drips",
    backLabel: "Back to follow-ups",
    title: "New follow-up",
    alone: true,
  })
  return gate ?? (number.active && <DripBuilder key={number.active.phoneNumberId} context={number.active} />)
}
