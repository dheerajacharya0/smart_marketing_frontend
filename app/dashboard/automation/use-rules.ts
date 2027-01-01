"use client"

import { useMemo } from "react"
import { useAutomationRules } from "@/hooks/use-queries"
import { useActiveNumber } from "@/hooks/use-active-number"
import { forActiveNumber } from "@/lib/active-number-scope"

/** The active number's rules, in the order they are tried. `all` has the account's other numbers' too. */
export function useRules() {
  const number = useActiveNumber()
  const { data, error, isFetching, refetch } = useAutomationRules(number.active?.accountId)
  const phoneNumberId = number.active?.phoneNumberId
  const rules = useMemo(
    () => (Array.isArray(data) ? forActiveNumber(data, phoneNumberId).sort((a, b) => a.priority - b.priority) : undefined),
    [data, phoneNumberId],
  )
  return { number, rules, all: Array.isArray(data) ? data : undefined, error, isFetching, refetch }
}
