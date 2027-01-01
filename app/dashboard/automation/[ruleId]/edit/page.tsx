"use client"

import { useParams } from "next/navigation"
import { openGate } from "@/components/number-gates"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFreshLoad } from "@/hooks/use-fresh-load"
import { listAutomationRules } from "@/services/api"
import { RuleForm } from "../../rule-form"

export default function EditRulePage() {
  const { ruleId } = useParams<{ ruleId: string }>()
  const number = useActiveNumber()
  const accountId = number.active?.accountId
  // Read anew on every visit, not from the query cache: the form takes it over
  // once, and an older copy would be saved over newer changes.
  const read = useFreshLoad(
    accountId ? async () => (await listAutomationRules(accountId)).find((r) => r.id === ruleId) : null,
    `${accountId}:${ruleId}`,
  )
  const gate = openGate({
    number,
    read,
    thing: "rule",
    meanwhile: "It keeps running on incoming messages.",
    back: "/dashboard/automation",
    backLabel: "Back to rules",
    title: "Edit rule",
  })
  return gate ?? (number.active && read.data && <RuleForm key={read.data.id} context={number.active} rule={read.data} />)
}
