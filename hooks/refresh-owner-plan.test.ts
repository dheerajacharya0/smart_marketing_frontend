import { QueryClient } from "@tanstack/react-query"
import { expect, it } from "vitest"
import { queryKeys, refreshOwnerPlan } from "./use-queries"

it("refreshes the plan on every number the owner has, and nothing else", async () => {
  const client = new QueryClient()
  const plan = ["a", "b"].flatMap((id) => [
    queryKeys.entitlementUsage(id),
    queryKeys.subscription(id),
    queryKeys.numberAddon(id),
  ])
  const other = queryKeys.phoneNumbers("a")
  for (const key of [...plan, other]) client.setQueryData(key, {})

  await refreshOwnerPlan(client)

  for (const key of plan) expect(client.getQueryState(key)?.isInvalidated).toBe(true)
  expect(client.getQueryState(other)?.isInvalidated).toBe(false)
})
