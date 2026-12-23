"use client"

import { useEffect, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "react-hot-toast"
import { describeSheetsConnectError } from "@/lib/google-sheets"
import { describeShopifyError, describeWooCommerceError } from "@/lib/store-sync"
import { useAccountId } from "@/hooks/use-account-id"
import { queryKeys } from "@/hooks/use-queries"
import type { StorePlatform } from "@/services/api"

export const PLATFORM_NAME: Record<StorePlatform, string> = {
  shopify: "Shopify",
  woocommerce: "WooCommerce",
}

/**
 * Reads the result a store's round trip leaves on the URL, says it once, and
 * clears it so a refresh doesn't repeat the toast. Its own component because
 * `useSearchParams()` needs a Suspense boundary or the production build fails.
 */
export function ConnectResult() {
  const params = useSearchParams()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { accountId } = useAccountId()
  // The effect re-runs when accountId loads, before router.replace has cleared
  // the query string: without this the same result toasted twice.
  const shown = useRef<string | null>(null)

  useEffect(() => {
    const query = params.toString()
    if (!query || shown.current === query) return
    const sheets = params.get("sheets")
    const platform: StorePlatform | null = params.get("shopify")
      ? "shopify"
      : params.get("woocommerce")
        ? "woocommerce"
        : null
    if (!sheets && !platform) return
    shown.current = query
    if (sheets) {
      if (sheets === "connected") {
        toast.success("Google Sheets connected. Your contacts are being written to the new spreadsheet.")
      } else {
        toast.error(describeSheetsConnectError(params.get("error")), { duration: 8000 })
      }
      if (accountId) void queryClient.invalidateQueries({ queryKey: queryKeys.googleSheets(accountId) })
      router.replace("/dashboard/integrations")
      return
    }
    if (!platform) return
    const result = params.get(platform)
    if (result === "connected") {
      toast.success(`${PLATFORM_NAME[platform]} connected. Pulling in the last 60 days of orders…`)
      if (accountId) void queryClient.invalidateQueries({ queryKey: queryKeys.stores(accountId) })
    } else {
      const describe = platform === "shopify" ? describeShopifyError : describeWooCommerceError
      toast.error(
        describe(params.get("error"), {
          storeCurrency: params.get("storeCurrency"),
          accountCurrency: params.get("accountCurrency"),
        }),
        { duration: 8000 }
      )
    }
    router.replace("/dashboard/integrations")
  }, [params, router, queryClient, accountId])

  return null
}
