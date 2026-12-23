"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Store, Unplug } from "lucide-react"
import { toast } from "react-hot-toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { PageHeader } from "@/components/page-header"
import { RazorpayCard } from "@/components/integrations/razorpay-card"
import { GoogleSheetsCard } from "@/components/integrations/google-sheets-card"
import { describeSheetsConnectError } from "@/lib/google-sheets"
import { getErrorMessage } from "@/lib/errors"
import { formatDateTime } from "@/lib/format-date"
import {
  describeShopifyError,
  describeWooCommerceError,
  WOOCOMMERCE_KEY_LOCATION,
} from "@/lib/store-sync"
import { useAccountId } from "@/hooks/use-account-id"
import { queryKeys, useStores } from "@/hooks/use-queries"
import {
  disconnectStore,
  resyncStore,
  startShopifyInstall,
  startWooCommerceInstall,
  type StoreConnection,
  type StorePlatform,
} from "@/services/api"

const STATUS_BADGE: Record<StoreConnection["status"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  syncing: { label: "Syncing", variant: "secondary" },
  connected: { label: "Connected", variant: "default" },
  error: { label: "Needs reconnecting", variant: "destructive" },
  disconnected: { label: "Disconnected", variant: "outline" },
}

const PLATFORM_NAME: Record<StorePlatform, string> = {
  shopify: "Shopify",
  woocommerce: "WooCommerce",
}

/**
 * Reads the result a store's round trip leaves on the URL, says it once, and
 * clears it so a refresh doesn't repeat the toast. Its own component because
 * `useSearchParams()` needs a Suspense boundary or the production build fails.
 */
function ConnectResult() {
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

function StoreRow({ store, accountId }: { store: StoreConnection; accountId: string }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<"resync" | "disconnect" | null>(null)
  const badge = STATUS_BADGE[store.status]
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.stores(accountId) })

  const run = async (kind: "resync" | "disconnect") => {
    setBusy(kind)
    try {
      if (kind === "resync") {
        await resyncStore(store.id, accountId)
        toast.success("Re-reading the last 60 days of orders")
      } else {
        await disconnectStore(store.id, accountId)
        toast.success("Store disconnected. Its past sales stay in your ledger.")
      }
      await refresh()
    } catch (err) {
      toast.error(getErrorMessage(err) || "That didn't work")
    } finally {
      setBusy(null)
    }
  }

  const backfilling = store.backfillStatus === "pending" || store.backfillStatus === "running"
  const live = store.status !== "disconnected"

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium">{store.storeName || store.storeDomain}</span>
            <Badge variant={badge.variant}>{badge.label}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {store.storeDomain} · {store.currency}
          </p>
        </div>
        {live && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => run("resync")}
              disabled={busy !== null || backfilling}
            >
              {busy === "resync" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              )}
              Resync
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" disabled={busy !== null}>
                  <Unplug className="mr-1.5 h-3.5 w-3.5" />
                  Disconnect
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Disconnect {store.storeName || store.storeDomain}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    {store.platform === "woocommerce" ? (
                      <>
                        New orders stop arriving and our order updates are removed from your store.
                        To revoke our API key as well, delete the Converszio key in{" "}
                        {WOOCOMMERCE_KEY_LOCATION}.
                      </>
                    ) : (
                      <>New orders stop arriving and the app is removed from your Shopify store.</>
                    )}{" "}
                    Sales already synced stay in your ledger. They happened, and your past reports
                    shouldn&apos;t change.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep syncing</AlertDialogCancel>
                  <AlertDialogAction onClick={() => run("disconnect")}>Disconnect</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted-foreground">Orders synced</dt>
          <dd className="font-mono tabular-nums">
            {store.ordersSynced.toLocaleString()}
            {backfilling && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin text-muted-foreground" />}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Without a phone number</dt>
          <dd className="font-mono tabular-nums">{store.ordersWithoutPhone.toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Latest order</dt>
          <dd>{store.lastOrderAt ? formatDateTime(store.lastOrderAt) : "-"}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Last synced</dt>
          <dd>{store.lastSyncedAt ? formatDateTime(store.lastSyncedAt) : "-"}</dd>
        </div>
      </dl>

      {store.ordersWithoutPhone > 0 && (
        <p className="text-xs text-muted-foreground">
          Orders without a phone number can&apos;t be matched to a WhatsApp contact, so they
          aren&apos;t in your revenue. Making phone required at checkout closes this gap.
        </p>
      )}
      {store.lastError && live && (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {store.lastError}
        </p>
      )}
    </div>
  )
}

function ConnectShopify({ accountId, hasStore }: { accountId: string; hasStore: boolean }) {
  const [shop, setShop] = useState("")
  const [pending, setPending] = useState(false)

  const connect = async () => {
    if (!shop.trim()) return
    setPending(true)
    try {
      const { authorizeUrl } = await startShopifyInstall(accountId, shop.trim())
      // Full-page navigation: Shopify's approval screen can't be framed, and
      // the owner comes back through the backend's callback anyway.
      window.location.assign(authorizeUrl)
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't start the Shopify connection")
      setPending(false)
    }
  }

  return (
    <form
      className="grid gap-2 sm:max-w-md"
      onSubmit={(e) => {
        e.preventDefault()
        void connect()
      }}
    >
      <Label htmlFor="shopify-domain">{hasStore ? "Connect another store" : "Your Shopify store"}</Label>
      <div className="flex gap-2">
        <Input
          id="shopify-domain"
          value={shop}
          onChange={(e) => setShop(e.target.value)}
          placeholder="my-store.myshopify.com"
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" disabled={pending || !shop.trim()}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Connect
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Use the myshopify.com address from your Shopify admin, not your custom domain. You&apos;ll
        approve read-only access to orders on Shopify, then come straight back here.
      </p>
    </form>
  )
}

function ConnectWooCommerce({ accountId, hasStore }: { accountId: string; hasStore: boolean }) {
  const [store, setStore] = useState("")
  const [pending, setPending] = useState(false)

  const connect = async () => {
    if (!store.trim()) return
    setPending(true)
    try {
      const { authorizeUrl } = await startWooCommerceInstall(accountId, store.trim())
      // Full-page navigation to the store's own approval screen; the owner
      // comes back through the backend's return URL.
      window.location.assign(authorizeUrl)
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't start the WooCommerce connection", {
        duration: 8000,
      })
      setPending(false)
    }
  }

  return (
    <form
      className="grid gap-2 sm:max-w-md"
      onSubmit={(e) => {
        e.preventDefault()
        void connect()
      }}
    >
      <Label htmlFor="woocommerce-url">
        {hasStore ? "Connect another store" : "Your store's web address"}
      </Label>
      <div className="flex gap-2">
        <Input
          id="woocommerce-url"
          value={store}
          onChange={(e) => setStore(e.target.value)}
          placeholder="mystore.com"
          autoComplete="off"
          inputMode="url"
          spellCheck={false}
        />
        <Button type="submit" disabled={pending || !store.trim()}>
          {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Connect
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        You&apos;ll approve access on your WordPress admin (sign in as an administrator), then come
        straight back here. We read orders and add order-update webhooks, nothing else. Your site
        must use https.
      </p>
    </form>
  )
}

function PlatformCard({
  platform,
  description,
  stores,
  available,
  loading,
  accountId,
}: {
  platform: StorePlatform
  description: string
  stores: StoreConnection[]
  /** False only when the server says so; undefined while the list hasn't loaded. */
  available: boolean | undefined
  loading: boolean
  accountId: string | null
}) {
  const active = stores.filter((s) => s.status !== "disconnected")
  const Connect = platform === "shopify" ? ConnectShopify : ConnectWooCommerce
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Store className="h-5 w-5" /> {PLATFORM_NAME[platform]}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : available === false ? (
          <p className="text-sm text-muted-foreground">
            {PLATFORM_NAME[platform]} isn&apos;t set up on this server yet. Contact support to enable
            it.
          </p>
        ) : (
          accountId && (
            <>
              {stores.map((s) => (
                <StoreRow key={s.id} store={s} accountId={accountId} />
              ))}
              <Connect accountId={accountId} hasStore={active.length > 0} />
            </>
          )
        )}
        {active.some((s) => s.status === "connected") && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-success" />
            Orders are flowing into{" "}
            <Link href="/dashboard/revenue" className="underline underline-offset-4">
              Revenue
            </Link>
            .
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Integrations: connect an online store so every order arrives as a sale in
 * the revenue ledger, and Razorpay so agents and automations can send payment
 * links. Neither needs the owner to write code or post to our API.
 */
export default function IntegrationsPage() {
  const { accountId, resolved } = useAccountId()
  const { data, isLoading } = useStores(accountId)
  const stores = data?.stores ?? []

  return (
    <div className="space-y-6">
      <Suspense fallback={null}>
        <ConnectResult />
      </Suspense>
      <PageHeader
        title="Integrations"
        description="Connect your online store so every order shows up in Revenue, Razorpay to take payments inside a chat, and Google Sheets to keep a copy of your contacts."
      />

      {resolved && !accountId ? (
        <div className="rounded-md border p-8 text-center text-muted-foreground">
          No connected account yet. Link a Facebook/WhatsApp account first.
        </div>
      ) : (
        <>
          <PlatformCard
            platform="shopify"
            description="New, edited, refunded and cancelled orders sync within seconds. Cash-on-delivery orders count when placed and are voided if cancelled or returned."
            stores={stores.filter((s) => s.platform === "shopify")}
            available={data ? data.platforms.shopify.available : undefined}
            loading={isLoading}
            accountId={accountId}
          />
          <PlatformCard
            platform="woocommerce"
            description="New, edited, refunded and cancelled orders sync within seconds. Cash-on-delivery and bank-transfer orders count when placed; unpaid online checkouts count once they're paid."
            stores={stores.filter((s) => s.platform === "woocommerce")}
            available={data ? (data.platforms.woocommerce?.available ?? false) : undefined}
            loading={isLoading}
            accountId={accountId}
          />
          <h2 className="pt-2 text-lg font-semibold">Payments</h2>
          <RazorpayCard accountId={accountId} />
          <h2 className="pt-2 text-lg font-semibold">Contacts</h2>
          <GoogleSheetsCard accountId={accountId} />
        </>
      )}
    </div>
  )
}
