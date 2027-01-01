"use client"

import { swallow } from "@/lib/observability"
import { useQuery } from "@tanstack/react-query"
import { getErrorMessage } from "@/lib/errors"
import { useState, useCallback, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { ConnectWhatsAppButton } from "@/components/connect-whatsapp-button"
import { TokenHealthBanners } from "@/components/token-health-banner"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { LoadFailed } from "@/components/load-failed"
import { DetailSection } from "@/components/detail-pane"
import { ListIcon, ListRowMenu, ListSearch, ListSkeleton } from "@/components/list-pane"
import { SettingsPage } from "@/components/settings/settings-page"
import { Badge } from "@/components/ui/badge"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { MessageSquare, Phone } from "lucide-react"
import { QualityBadge, messagingTierLabel } from "@/components/quality-badge"
import { Explain } from "@/components/explain"
import { disconnectedNumbers, pickAccountNumbers } from "@/lib/account-numbers"
import { coexistenceSyncState, type CoexistenceSyncState } from "@/lib/coexistence-sync"
import { CoexistenceSyncBanners } from "@/components/coexistence-sync-banner"
import {
  getFacebookAccounts,
  type FacebookAccount,
  type WhatsappPhoneNumber,
  getUserDataFromCookie,
  listWhatsappPhoneNumbers,
  syncBusiness,
  getWhatsappBusinessAccount,
  linkWhatsappPhone,
  subscribeWhatsappWaba,
} from "@/services/api"
import { toast } from "react-hot-toast"
import { DisconnectNumberDialog } from "@/components/disconnect-number-dialog"
import { RecoverWhatsAppNumberDialog } from "@/components/recover-whatsapp-number-dialog"

/**
 * One row per connected number. The list used to be one row per Facebook
 * login with every other number squeezed into an "Also:" line, so a second
 * business on the same login (its own display name, quality and limit) read
 * as if it wasn't connected at all.
 */
interface NumberRow {
  key: string
  account: FacebookAccount
  /** The number's WhatsApp display name, else the account's name. */
  name: string
  phoneNumber: string | null
  wabaId?: string
  phoneNumberId?: string
  createdAt?: string
  qualityRating: string | null
  messagingTier: string | null
  qualityUpdatedAt: string | null
  addedBy?: WhatsappPhoneNumber["addedBy"]
  /** Also on the WhatsApp Business app (Meta coexistence). */
  coexistence?: boolean
  coexistenceSync: CoexistenceSyncState
  /** False for a login that has no registered number yet. */
  hasNumber: boolean
  /** The lookup failed, so whether it has a number isn't known. */
  failed?: boolean
  /** Taken out of this workspace; shown so it can be reconnected. */
  disconnected?: boolean
}

interface AccountsData {
  accounts: FacebookAccount[]
  rows: NumberRow[]
}

export default function WhatsAppBusinessPage() {
  const router = useRouter()
  const [searchTerm, setSearchTerm] = useState("")

  // Kept in the page rather than hooks/use-queries.ts: this is not a read, it
  // is an orchestration — a list, then a sync and a phone-number lookup per
  // account, with a live Meta fallback when our copy of the number is stale.
  // What it gains from `useQuery` is that a failure is now an error rather than
  // an empty list, on the screen that answers "is WhatsApp connected at all".
  const loadAccounts = useCallback(async (): Promise<AccountsData> => {
    const user = getUserDataFromCookie()
    if (!user?.id) return { accounts: [], rows: [] }

    const accountsList = await getFacebookAccounts()
    const accounts = (accountsList || []).filter((a) => a.type === "facebook")
    const perAccount = await Promise.all(
      accounts.map(async (account): Promise<NumberRow[]> => {
        const bare: NumberRow = {
          key: account.id,
          account,
          name: account.name || "-",
          phoneNumber: null,
          qualityRating: null,
          messagingTier: account.messagingLimit ?? null,
          qualityUpdatedAt: null,
          coexistenceSync: { kind: "none" },
          hasNumber: false,
        }
        try {
          // Refresh our DB copy from Meta first — display name/number on
          // the phone number record can be stale/null if it was never
          // synced after registration.
          // Not for an account Meta has already rejected: the sync can
          // only 401 again, and the reconnect banner above says why.
          if (!account.needsReauth) {
            await syncBusiness(account.id).catch(swallow("app/dashboard/whatsapp/page.tsx"))
          }
          const numbers = await listWhatsappPhoneNumbers(account.id)
          const { primary, others } = pickAccountNumbers(
            account.whatsappBusinessDetails?.phoneNumberId,
            numbers
          )
          const disconnectedRows: NumberRow[] = disconnectedNumbers(numbers).map((n) => ({
            key: `${account.id}:${n.phoneNumberId}`,
            account,
            name: n.verifiedName || account.name || "-",
            phoneNumber: n.displayPhoneNumber ?? null,
            wabaId: n.wabaId,
            phoneNumberId: n.phoneNumberId,
            createdAt: n.createdAt,
            qualityRating: null,
            messagingTier: null,
            qualityUpdatedAt: null,
            addedBy: n.addedBy,
            coexistenceSync: { kind: "none" },
            hasNumber: true,
            disconnected: true,
          }))
          if (!primary) return disconnectedRows.length ? disconnectedRows : [bare]

          let primaryDigits = primary.displayPhoneNumber ?? null
          // Our DB copy can be stale/never-synced (null) — fall back to a
          // live Meta lookup, same call step-4's confirmation page uses
          // successfully to show the real number.
          // Skipped for a rejected login: Meta can only refuse again.
          if (!primaryDigits && !account.needsReauth) {
            try {
              const wabaRes = await getWhatsappBusinessAccount(account.id)
              const waba = (wabaRes?.data || []).find((w) => w.id === primary.wabaId)
              primaryDigits = waba?.details?.display_phone_number || null
            } catch (err) {
              console.log("live waba lookup err", account.id, err)
            }
          }

          const liveRows = [primary, ...others].map((n): NumberRow => {
            const isPrimary = n === primary
            return {
              key: `${account.id}:${n.phoneNumberId}`,
              account,
              name: n.verifiedName || account.name || "-",
              phoneNumber: isPrimary ? primaryDigits : (n.displayPhoneNumber ?? null),
              wabaId: n.wabaId,
              phoneNumberId: n.phoneNumberId,
              createdAt: n.createdAt,
              qualityRating: n.qualityRating ?? null,
              // Per-number tier comes only from a quality webhook; until one
              // arrives, the portfolio limit stands in — but that limit is
              // stored for the main number's portfolio only.
              messagingTier: n.messagingTier ?? (isPrimary ? (account.messagingLimit ?? null) : null),
              qualityUpdatedAt: n.qualityUpdatedAt ?? null,
              addedBy: n.addedBy,
              coexistence: n.coexistence,
              coexistenceSync: coexistenceSyncState(n),
              hasNumber: true,
            }
          })
          return [...liveRows, ...disconnectedRows]
        } catch (err) {
          console.log("phone numbers fetch err", account.id, err)
          return [{ ...bare, failed: true }]
        }
      }),
    )
    return { accounts, rows: perAccount.flat() }
  }, [])

  const {
    data,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["whatsapp-accounts"],
    queryFn: loadAccounts,
  })
  const accounts = data?.accounts ?? []
  const rows = data?.rows ?? []
  const loadError = error
    ? getErrorMessage(error, "Couldn't load your connected accounts")
    : null

  // Nothing connected yet: the card shows only the way to connect a number.
  const isEmpty = !isLoading && !loadError && rows.length === 0
  const [disconnectRow, setDisconnectRow] = useState<NumberRow | null>(null)
  const [recoverRow, setRecoverRow] = useState<NumberRow | null>(null)
  const [reconnecting, setReconnecting] = useState<string | null>(null)

  // Reconnect a disconnected number: the link path (it is still registered
  // at Meta), then switch delivery back on. A number Meta no longer has
  // registered can't be linked; the guided setup registers it again.
  const reconnect = async (row: NumberRow) => {
    if (!row.wabaId || !row.phoneNumberId) return
    setReconnecting(row.key)
    try {
      await linkWhatsappPhone({ accountId: row.account.id, wabaId: row.wabaId, phoneNumberId: row.phoneNumberId })
      await subscribeWhatsappWaba({ accountId: row.account.id, wabaId: row.wabaId })
      toast.success("Number reconnected")
      await refetch()
    } catch (err) {
      toast.error(
        getErrorMessage(err, "Couldn't reconnect this number.") +
        " If Meta no longer has it registered, connect it again with Connect WhatsApp.",
        { duration: 8000 }
      )
    } finally {
      setReconnecting(null)
    }
  }

  const needle = searchTerm.trim().toLowerCase()
  const filteredRows = needle
    ? rows.filter((row) =>
      [row.name, row.phoneNumber, row.account.name, row.addedBy?.name, row.addedBy?.email].some((v) =>
        v?.toLowerCase().includes(needle)
      )
    )
    : rows

  const getStatusBadge = (row: NumberRow) => {
    if (row.disconnected) return <Badge variant="outline">Disconnected</Badge>
    // `status` is set once at signup and never learns the Facebook login
    // died; needsReauth does, so it wins.
    if (row.account.needsReauth) return <Badge variant="destructive">Reconnect needed</Badge>
    switch (row.account.status) {
      case "verified":
        return <Badge className="bg-primary">Verified</Badge>
      case "pending":
        return <Badge variant="outline">Pending</Badge>
      case "in_progress":
        return <Badge variant="secondary">In Progress</Badge>
      default:
        return row.account.status ? <Badge variant="outline">{row.account.status}</Badge> : null
    }
  }

  const addedBy = (row: NumberRow) =>
    row.addedBy ? (
      <span title={row.addedBy.email}>{row.addedBy.name || row.addedBy.email}</span>
    ) : (
      // Numbers connected before the backend recorded this have no answer —
      // say so rather than guessing the account owner.
      <span className="text-muted-foreground">{row.hasNumber ? "Not recorded" : "-"}</span>
    )

  const numberPage = (row: NumberRow) => `/dashboard/whatsapp/${row.account.id}?number=${row.phoneNumberId}`

  const addedOn = (row: NumberRow) =>
    row.createdAt ? new Date(row.createdAt).toLocaleDateString() : "-"

  const actionsMenu = (row: NumberRow) => {
    const { account } = row
    // Owner or admin only, as the backend enforces; absent role means owner.
    const canManage = account.role !== "agent"
    if (row.disconnected) {
      return (
        <ListRowMenu label={`Actions for ${row.name}`} busy={reconnecting === row.key}>
          <DropdownMenuItem disabled={!canManage || reconnecting === row.key} onSelect={() => reconnect(row)}>
            Reconnect number
          </DropdownMenuItem>
        </ListRowMenu>
      )
    }
    return (
      <ListRowMenu label={`Actions for ${row.name}`}>
        <DropdownMenuItem
          onClick={() => {
            if (account.status === "verified") {
              const query = new URLSearchParams({
                wabaId: row.wabaId || "",
                phoneNumberId: row.phoneNumberId || "",
              })
              router.push(`/dashboard/whatsapp/${account.id}/step-4?${query.toString()}`)
            } else if (account.facebookBusinessDetails?.businessId) {
              // The Business is already on file — step 1 would only repeat
              // the Facebook login and business pick for nothing. Step 2
              // reads the business straight from the account, independent
              // of step 1 having just run.
              router.push(`/dashboard/whatsapp/${account.id}/step-2`)
            } else {
              router.push(`/dashboard/whatsapp/${account.id}/step-1`)
            }
          }}
        >
          {account.status === "verified" ? "View setup" : "Continue setup"}
        </DropdownMenuItem>
        {account.facebookBusinessDetails?.businessId && (
          <DropdownMenuItem onClick={() => router.push(`/dashboard/whatsapp/${account.id}/step-2`)}>
            Sync from Facebook
          </DropdownMenuItem>
        )}
        {/* The no-number case gets its own visible button below, not
              buried here — this is only the secondary path, for recovering
              an *additional* number on an account that already has one. */}
        {row.hasNumber && canManage ? (
          <DropdownMenuItem onClick={() => setRecoverRow(row)}>Check for another number</DropdownMenuItem>
        ) : null}
        {row.hasNumber ? (
          <>
            <DropdownMenuItem
              onClick={() => {
                const query = new URLSearchParams({ wabaId: row.wabaId || "" })
                router.push(`/dashboard/whatsapp/${account.id}/templates?${query.toString()}`)
              }}
            >
              Manage templates
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push(numberPage(row))}>Health and settings</DropdownMenuItem>
          </>
        ) : null}
        {/* Replaces a "Delete Account" item that did nothing. */}
        {row.hasNumber && row.phoneNumberId && canManage ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setDisconnectRow(row)}
            >
              Disconnect number
            </DropdownMenuItem>
          </>
        ) : null}
      </ListRowMenu>
    )
  }

  const connected = rows.filter((row) => row.hasNumber && !row.disconnected).length

  return (
    <SettingsPage
      title="WhatsApp numbers"
      intro="The numbers your customers write to, and how Meta rates each one."
      // The one way in. Its dialog links the step-by-step setup.
      actions={!isEmpty && <ConnectWhatsAppButton label={<>Connect<span className="max-sm:sr-only"> a number</span></>} className="h-11 sm:h-10" onSuccess={() => refetch()} />}
    >
      {/* Feature 2 — token-health re-link prompts */}
      <div className="space-y-2 bg-card px-4 pt-4 empty:hidden sm:px-6 [&>*]:mx-auto [&>*]:max-w-3xl">
        <TokenHealthBanners accounts={accounts} onReconnected={() => refetch()} />

        <CoexistenceSyncBanners
          items={rows
            .filter((row) => row.phoneNumberId)
            .map((row) => ({
              key: row.key,
              accountId: row.account.id,
              phoneNumberId: row.phoneNumberId as string,
              label: row.phoneNumber ? `${row.name} (${row.phoneNumber})` : row.name,
              state: row.coexistenceSync,
            }))}
          onRetried={() => refetch()}
        />
      </div>

      <DetailSection
        title={connected > 1 ? `${connected} numbers connected` : isEmpty ? undefined : "Your numbers"}
      >
        {isLoading ? (
          <ListSkeleton label="Loading your numbers" />
        ) : loadError ? (
          // Never an empty list here: a connected number reading as "none" is
          // the one wrong answer this page must not give.
          <LoadFailed message={`${loadError}. Any connected number is unaffected.`} onRetry={() => void refetch()} />
        ) : isEmpty ? (
          <EmptyState
            plain
            icon={MessageSquare}
            title="No WhatsApp number connected yet"
            description="Connect a number to start messaging your customers. It takes about 3 minutes."
            action={<ConnectWhatsAppButton label="Connect WhatsApp" onSuccess={() => refetch()} />}
          />
        ) : (
          <>
            {(rows.length > 3 || searchTerm) && (
              <div className="mb-3">
                <ListSearch
                  label="Search numbers"
                  placeholder="Search name, number or person"
                  value={searchTerm}
                  onChange={setSearchTerm}
                />
              </div>
            )}
            {filteredRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-foreground-secondary">No numbers match “{searchTerm.trim()}”.</p>
            ) : (
              <ul aria-label="Your numbers" className="divide-y divide-border-subtle">
                {filteredRows.map((row) => (
                  <li key={row.key} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                    <ListIcon icon={Phone} />
                    <div className={cn("min-w-0 flex-1", row.disconnected && "text-foreground-secondary")}>
                      <h3 className="break-words text-base font-medium">
                        {row.phoneNumberId ? (
                          <Link href={numberPage(row)} className="focus-ring rounded-sm underline-offset-4 hover:underline">
                            {row.phoneNumber || "Number not available"}
                          </Link>
                        ) : (
                          row.failed ? row.name : "No number yet"
                        )}
                      </h3>
                      {!row.failed && <p className="break-words text-sm text-foreground-secondary">{row.name}</p>}
                      <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
                        {getStatusBadge(row)}
                        {row.coexistence && <Badge variant="outline">Also on the Business app</Badge>}
                      </div>
                      {row.failed && (
                        <div role="alert" className="mt-1 text-sm">
                          <p>Couldn&apos;t load this account&apos;s numbers. Any connected number is unaffected.</p>
                          <Button variant="outline" className="mt-2 h-11 sm:h-9" onClick={() => void refetch()}>
                            Try again
                          </Button>
                        </div>
                      )}
                      {!row.hasNumber && !row.failed && !row.disconnected && row.account.role !== "agent" ? (
                        <Button variant="link" className="mt-1 h-auto min-h-11 whitespace-normal p-0 text-left" onClick={() => setRecoverRow(row)}>
                          Already set up on WhatsApp? Check your number
                        </Button>
                      ) : null}
                      {row.hasNumber && (
                        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3 text-sm">
                          {!row.disconnected && (
                            <>
                              <Fact label={<>Quality <Explain term="quality-rating" /></>}>
                                <QualityBadge rating={row.qualityRating} updatedAt={row.qualityUpdatedAt} />
                              </Fact>
                              <Fact label={<>Daily limit <Explain term="messaging-tier" /></>}>
                                {messagingTierLabel(row.messagingTier) ?? "Not known yet"}
                              </Fact>
                            </>
                          )}
                          <Fact label="Added by">{addedBy(row)}</Fact>
                          <Fact label="Added on">{addedOn(row)}</Fact>
                        </dl>
                      )}
                    </div>
                    {!row.failed && actionsMenu(row)}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </DetailSection>

      {disconnectRow?.phoneNumberId ? (
        <DisconnectNumberDialog
          open
          onOpenChange={(open) => !open && setDisconnectRow(null)}
          accountId={disconnectRow.account.id}
          phoneNumberId={disconnectRow.phoneNumberId}
          label={disconnectRow.phoneNumber || disconnectRow.name}
          phoneNumber={disconnectRow.phoneNumber}
          wabaId={disconnectRow.wabaId}
          onDisconnected={() => {
            toast.success("Number disconnected")
            void refetch()
          }}
        />
      ) : null}

      {recoverRow ? (
        <RecoverWhatsAppNumberDialog
          open
          onOpenChange={(open) => !open && setRecoverRow(null)}
          accountId={recoverRow.account.id}
          onRecovered={() => {
            toast.success("Number recovered and connected")
            void refetch()
          }}
        />
      ) : null}
    </SettingsPage>
  )
}

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-foreground-secondary">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  )
}
