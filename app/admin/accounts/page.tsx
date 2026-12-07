"use client"

import { useMemo, useState } from "react"
import { AlertTriangle, Loader2, Phone, RefreshCw, Search, UserX } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { AdminNav } from "@/components/admin/admin-nav"
import { TokenCheck } from "@/components/admin/token-check"
import { useAdminDirectory } from "@/hooks/use-queries"
import { getErrorMessage, getErrorStatus } from "@/lib/errors"
import type { AdminDirectory, AdminDirectoryAccount } from "@/services/api"
import { accountMatches, isLiveNumber } from "@/lib/admin-directory"

/**
 * Every account, who owns it and which WhatsApp numbers it has, plus everyone
 * who signed up and never got an account. Answers "did this customer connect?"
 * in one look: the number-recovery tool only lists WABAs that failed to link,
 * so a successful connection never showed there, and a signup that stopped
 * before the Facebook step showed nowhere.
 *
 * Platform-admin only, bookmark-only like the other admin pages: every call
 * 403s for anyone without `role = 'admin'`, and that 403 is the page's gate.
 */

function formatDate(iso: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
}

function StatusBadge({ status }: { status: string }) {
  const s = status.toLowerCase()
  if (s === "registered") return <Badge variant="secondary">Connected</Badge>
  if (s === "disconnected") return <Badge variant="destructive">Disconnected</Badge>
  // Code confirmed but never registered on the Cloud API: it can't send yet.
  if (s === "verified") return <Badge variant="outline">Verified, not registered</Badge>
  return <Badge variant="outline">{status}</Badge>
}

function AccountCard({ account }: { account: AdminDirectoryAccount }) {
  const owner = account.owner
  return (
    <Card>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="break-words text-base">{account.accountName || "Unnamed account"}</CardTitle>
            <CardDescription className="break-all">
              {owner?.email ? (
                <a className="underline-offset-4 hover:underline" href={`mailto:${owner.email}`}>
                  {owner.email}
                </a>
              ) : (
                "No owner on file"
              )}
              {owner?.name ? ` · ${owner.name}` : ""}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1">
            {account.plan && <Badge variant="outline" className="capitalize">{account.plan}</Badge>}
            {account.facebookConnected ? (
              <Badge variant="secondary">Facebook connected</Badge>
            ) : (
              <Badge variant="outline">Facebook not connected</Badge>
            )}
            {account.needsReauth && <Badge variant="destructive">Needs reconnect</Badge>}
            {owner && !owner.emailVerified && <Badge variant="outline">Email unverified</Badge>}
            {account.members.length > 0 && (
              <Badge variant="outline">
                {account.members.length} teammate{account.members.length === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">{account.accountId}</p>
        {account.facebookConnected && <TokenCheck accountId={account.accountId} />}
        {account.members.length > 0 && (
          <p className="break-all text-xs text-muted-foreground">
            Teammates:{" "}
            {account.members
              .map((m) => `${m.email || m.name || "unknown"} (${m.role})`)
              .join(", ")}
          </p>
        )}
      </CardHeader>
      <CardContent>
        {account.numbers.length === 0 ? (
          <p className="text-sm text-muted-foreground">No WhatsApp number connected.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Business name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Connected</TableHead>
                  <TableHead>WABA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {account.numbers.map((n) => (
                  <TableRow key={n.phoneNumberId}>
                    <TableCell className="whitespace-nowrap font-medium">
                      {n.displayPhoneNumber || n.phoneNumberId}
                    </TableCell>
                    <TableCell>{n.verifiedName || "—"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge status={n.status} />
                        {n.coexistence && <Badge variant="outline">Business app too</Badge>}
                        {n.qualityRating && n.qualityRating !== "UNKNOWN" && (
                          <Badge variant="outline">{n.qualityRating.toLowerCase()}</Badge>
                        )}
                        {/* Meta's own health check: why a customer's sends fail. */}
                        {n.healthStatus === "BLOCKED" && (
                          <Badge className="bg-destructive-soft text-destructive hover:bg-destructive-soft">
                            Meta blocking
                          </Badge>
                        )}
                        {n.healthStatus === "LIMITED" && (
                          <Badge className="bg-warning-soft text-warning hover:bg-warning-soft">Meta limited</Badge>
                        )}
                      </div>
                      {n.healthStatus && n.healthStatus !== "AVAILABLE" && (n.healthProblems?.length ?? 0) > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">{n.healthProblems?.join(" · ")}</p>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(n.connectedAt)}</TableCell>
                    <TableCell className="font-mono text-xs">{n.wabaId}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Summary({ data }: { data: AdminDirectory }) {
  // Live numbers only: "verified" ones can't send yet and disconnected ones are gone.
  const connectedNumbers = data.accounts.reduce(
    (sum, a) => sum + a.numbers.filter((n) => isLiveNumber(n.status)).length,
    0
  )
  const withoutNumber = data.accounts.filter((a) => a.numbers.length === 0).length
  const stats = [
    { label: "Accounts", value: data.accounts.length },
    { label: "Connected numbers", value: connectedNumbers },
    { label: "Accounts with no number", value: withoutNumber },
    { label: "Signed up, no account", value: data.usersWithoutAccount.length },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{s.label}</p>
          <p className="text-xl font-semibold tabular-nums">{s.value}</p>
        </div>
      ))}
    </div>
  )
}

export default function AdminAccountsPage() {
  const { data, error, isLoading, isFetching, refetch } = useAdminDirectory()
  const [query, setQuery] = useState("")

  const accounts = useMemo(
    () => (data?.accounts ?? []).filter((a) => accountMatches(a, query)),
    [data, query]
  )
  const loose = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (data?.usersWithoutAccount ?? []).filter(
      (u) => !q || u.email.toLowerCase().includes(q) || (u.name ?? "").toLowerCase().includes(q)
    )
  }, [data, query])

  const gateStatus = getErrorStatus(error)

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <AdminNav />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Accounts &amp; numbers (admin)</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every account, who owns it and which WhatsApp numbers it has connected, plus people who
            signed up but never got as far as an account.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
          Refresh
        </Button>
      </div>

      {gateStatus === 403 ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>Your account isn&apos;t a platform admin, so this list is hidden from you.</AlertDescription>
        </Alert>
      ) : error ? (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{getErrorMessage(error, "Couldn't load accounts")}</AlertDescription>
        </Alert>
      ) : isLoading || !data ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading accounts…
        </p>
      ) : (
        <>
          <Summary data={data} />
          {data.truncated && (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                This list hit its size limit and isn&apos;t complete. Search narrows what&apos;s shown,
                not what was loaded.
              </AlertDescription>
            </Alert>
          )}

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search accounts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Email, name, phone number, business name or WABA id"
              className="pl-8"
            />
          </div>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <Phone className="h-4 w-4" /> Accounts ({accounts.length})
            </h2>
            {accounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {query.trim() ? "No account or connected number matches." : "No accounts yet."}
              </p>
            ) : (
              accounts.map((a) => <AccountCard key={a.accountId} account={a} />)
            )}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <UserX className="h-4 w-4" /> Signed up, no account ({loose.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              They made a login but neither own an account nor belong to one, so they never reached
              the WhatsApp connect step.
            </p>
            {loose.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {query.trim() ? "No one here matches." : "Nobody: every signup has an account."}
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {loose.map((u) => (
                  <div key={u.userId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <span className="min-w-0 break-all">
                      <a className="font-medium underline-offset-4 hover:underline" href={`mailto:${u.email}`}>
                        {u.email}
                      </a>
                      {u.name ? <span className="text-muted-foreground"> · {u.name}</span> : null}
                    </span>
                    {u.emailVerified ? (
                      <Badge variant="secondary">Email verified</Badge>
                    ) : (
                      <Badge variant="outline">Email unverified</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
