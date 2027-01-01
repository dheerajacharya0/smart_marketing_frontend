"use client"

import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { RuleForm } from "../rule-form"

export default function NewRulePage() {
  const number = useActiveNumber()
  const gate = openGate({ number, thing: "rule", back: "/dashboard/automation", backLabel: "Back to rules", title: "New rule" })
  return gate ?? (number.active && <RuleForm key={number.active.phoneNumberId} context={number.active} />)
}
