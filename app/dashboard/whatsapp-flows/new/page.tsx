"use client"

import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { NewForm } from "../new-form"

export default function NewFormPage() {
  const number = useActiveNumber()
  const gate = openGate({ number, thing: "form", back: "/dashboard/whatsapp-flows", backLabel: "Back to forms", title: "New form" })
  return gate ?? (number.active && <NewForm key={number.active.wabaId} context={number.active} />)
}
