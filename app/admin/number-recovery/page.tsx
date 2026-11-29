"use client"

import { AdminNav } from "@/components/admin/admin-nav"
import { useEffect, useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Loader2, Phone, RefreshCw, Search, ShieldCheck } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getErrorMessage } from "@/lib/errors"
import {
  adminConfirmNumberRecovery,
  getAdminOrphanedWabaPhoneNumbers,
  getAdminOrphanedWhatsappAccounts,
  getAdminRecoveryEvidence,
  searchAdminAccounts,
  type AdminAccountHint,
  type AdminOrphanedWabaPhoneNumber,
  type AdminOrphanedWabaSummary,
  type AdminRecoveryEvidence,
} from "@/services/api"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function formatSeen(iso: string | null): string {
  if (!iso) return "date unknown"
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? "date unknown" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
}

/** "Asha Shop · asha@shop.test" — whichever of the two are known. */
function accountLabel(a: Pick<AdminAccountHint, "accountName" | "ownerEmail" | "ownerName" | "accountId">): string {
  const who = a.ownerEmail || a.ownerName
  const name = a.accountName
  if (name && who) return `${name} · ${who}`
  return name || who || a.accountId
}

/**
 * Who a WABA belongs to, as far as we can tell: the accounts that used it here
 * before (from its chats, templates and rules) and its owner at Meta. An
 * orphan has no account link by definition, so these are hints for the
 * admin, not proof.
 */
function WabaPeople({ waba }: { waba: AdminOrphanedWabaSummary }) {
  const previous = waba.previousAccounts ?? []
  return (
    <div className="space-y-1 text-xs">
      {waba.ownerBusiness?.name && (
        <p className="text-muted-foreground">
          Owner at Meta: <span className="text-foreground">{waba.ownerBusiness.name}</span>
        </p>
      )}
      {previous.length === 0 ? (
        <p className="text-muted-foreground">Never used here</p>
      ) : (
        previous.slice(0, 3).map((a) => (
          <p key={a.accountId} className="break-all">
            <span className="font-medium">{accountLabel(a)}</span>
            <span className="text-muted-foreground"> · last seen {formatSeen(a.lastSeenAt)}</span>
          </p>
        ))
      )}
      {previous.length > 3 && <p className="text-muted-foreground">+{previous.length - 3} more</p>}
    </div>
  )
}

/** One line of evidence: what was checked, and what Meta said. */
function EvidenceRow({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone: "good" | "bad" | "neutral"
}) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm">{label}</span>
      <Badge
        variant={tone === "bad" ? "destructive" : tone === "good" ? "secondary" : "outline"}
        className="w-fit"
      >
        {value}
      </Badge>
    </div>
  )
}

/**
 * The verdict an admin reads before linking. A positive check is real proof:
 * only someone who manages a WABA can grant it to the app, or have it show
 * under their business. A negative is a reason to stop. "Couldn't check" is
 * neither — it just means the proof has to come from the support ticket.
 */
function EvidenceSummary({ evidence }: { evidence: AdminRecoveryEvidence }) {
  const confirmed = evidence.tokenGrant === "granted" || evidence.businessListing === "listed"
  const contradicted =
    !confirmed && (evidence.tokenGrant === "not_granted" || evidence.businessListing === "not_listed")
  return (
    <div className="space-y-3 rounded-md border p-3">
      <EvidenceRow
        label="Facebook connected on this account"
        value={evidence.facebookConnected ? "Yes" : "No"}
        tone={evidence.facebookConnected ? "good" : "neutral"}
      />
      <EvidenceRow
        label="Their Facebook login was granted this WhatsApp account"
        value={
          evidence.tokenGrant === "granted"
            ? "Granted"
            : evidence.tokenGrant === "not_granted"
              ? "Not granted"
              : "Couldn't check"
        }
        tone={evidence.tokenGrant === "granted" ? "good" : evidence.tokenGrant === "not_granted" ? "bad" : "neutral"}
      />
      <EvidenceRow
        label="Their Facebook business lists this number"
        value={
          evidence.businessListing === "listed"
            ? "Listed"
            : evidence.businessListing === "not_listed"
              ? "Not listed"
              : "Couldn't check"
        }
        tone={
          evidence.businessListing === "listed" ? "good" : evidence.businessListing === "not_listed" ? "bad" : "neutral"
        }
      />
      <p className="text-sm text-muted-foreground">
        {confirmed
          ? "Facebook confirms this customer manages this WhatsApp account."
          : contradicted
            ? "This customer's Facebook connection does not include this WhatsApp account. Don't link it without strong proof from the customer, such as a message sent from the number itself."
            : "Facebook couldn't confirm either way. Get proof from the customer, such as a message sent from the number itself, before linking."}
      </p>
    </div>
  )
}

/**
 * Platform-admin-only tool, unlinked from any nav — bookmark-only, same
 * "ops tool, not a customer page" positioning as the backend endpoints
 * behind it (AdminGuard). Not gated client-side beyond requiring a session:
 * every call here 403s for anyone whose account isn't a platform admin, and
 * the error from that 403 is what this page actually shows as the gate.
 *
 * Finishes the one case self-service number recovery can't:
 * confirmNumberRecovery's ALREADY_VERIFIED_NO_SELF_SERVICE dead end, where
 * Meta already verified an orphaned WABA's number but the customer's own
 * Facebook business doesn't list it, so there's no way to prove ownership
 * without a human reading the support ticket first.
 */
export default function AdminNumberRecoveryPage() {
  const [loadingWabas, setLoadingWabas] = useState(false)
  const [wabaError, setWabaError] = useState<string | null>(null)
  const [wabas, setWabas] = useState<AdminOrphanedWabaSummary[] | null>(null)
  const [checked, setChecked] = useState<number | null>(null)

  const [selectedWaba, setSelectedWaba] = useState<AdminOrphanedWabaSummary | null>(null)
  const [loadingNumbers, setLoadingNumbers] = useState(false)
  const [numbersError, setNumbersError] = useState<string | null>(null)
  const [numbers, setNumbers] = useState<AdminOrphanedWabaPhoneNumber[] | null>(null)

  const [selectedNumber, setSelectedNumber] = useState<AdminOrphanedWabaPhoneNumber | null>(null)
  const [accountId, setAccountId] = useState("")
  // Who the target account id is: picked from a search or a hint, or looked
  // up when an id is pasted. Shown next to the confirm button, so the admin
  // reads a name and an email instead of trusting a UUID.
  const [targetAccount, setTargetAccount] = useState<AdminAccountHint | null>(null)
  const [targetLookup, setTargetLookup] = useState<"idle" | "loading" | "missing" | "error">("idle")
  const [accountQuery, setAccountQuery] = useState("")
  const [accountResults, setAccountResults] = useState<AdminAccountHint[] | null>(null)
  const [searchingAccounts, setSearchingAccounts] = useState(false)
  const [accountSearchError, setAccountSearchError] = useState<string | null>(null)
  const [pin, setPin] = useState("")
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState<{ wabaId: string; phoneNumberId: string } | null>(null)

  const [evidence, setEvidence] = useState<AdminRecoveryEvidence | null>(null)
  const [checkingEvidence, setCheckingEvidence] = useState(false)
  const [evidenceError, setEvidenceError] = useState<string | null>(null)

  // Bumped whenever the account, WABA or number changes: a check still in
  // flight for the previous one must not land afterwards and show its verdict
  // against the new one — "confirmed" for the wrong account is the one result
  // this panel must never show.
  const evidenceRequest = useRef(0)

  // Account search, debounced. The latest query wins.
  const searchRequest = useRef(0)
  useEffect(() => {
    const q = accountQuery.trim()
    if (q.length < 2) {
      setAccountResults(null)
      setAccountSearchError(null)
      return
    }
    const id = ++searchRequest.current
    const timer = setTimeout(async () => {
      setSearchingAccounts(true)
      setAccountSearchError(null)
      try {
        const results = await searchAdminAccounts(q)
        if (id === searchRequest.current) setAccountResults(results)
      } catch (err) {
        if (id === searchRequest.current) setAccountSearchError(getErrorMessage(err, "Couldn't search accounts"))
      } finally {
        if (id === searchRequest.current) setSearchingAccounts(false)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [accountQuery])

  // An id typed or pasted by hand is looked up, so it still shows whose it is.
  const lookupRequest = useRef(0)
  useEffect(() => {
    const id = accountId.trim()
    const req = ++lookupRequest.current
    if (!UUID_RE.test(id)) {
      setTargetAccount(null)
      setTargetLookup("idle")
      return
    }
    if (targetAccount?.accountId.toLowerCase() === id.toLowerCase()) return
    // A different id: the previous name must go now, not when the lookup
    // lands, or the page names one account while the box holds another.
    setTargetAccount(null)
    setTargetLookup("loading")
    searchAdminAccounts(id)
      .then((results) => {
        if (req !== lookupRequest.current) return
        const match = results.find((a) => a.accountId.toLowerCase() === id.toLowerCase()) ?? null
        setTargetAccount(match)
        setTargetLookup(match ? "idle" : "missing")
      })
      .catch(() => {
        if (req === lookupRequest.current) setTargetLookup("error")
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId])

  const pickAccount = (a: AdminAccountHint) => {
    setTargetAccount(a)
    setTargetLookup("idle")
    setAccountId(a.accountId)
    resetEvidence()
  }

  const resetEvidence = () => {
    evidenceRequest.current++
    setEvidence(null)
    setEvidenceError(null)
    setCheckingEvidence(false)
  }

  const checkEvidence = async () => {
    if (!selectedWaba || !selectedNumber || !UUID_RE.test(accountId.trim()) || checkingEvidence) return
    const id = ++evidenceRequest.current
    setCheckingEvidence(true)
    setEvidenceError(null)
    try {
      const result = await getAdminRecoveryEvidence({
        accountId: accountId.trim(),
        wabaId: selectedWaba.id,
        phoneNumberId: selectedNumber.id,
      })
      if (id === evidenceRequest.current) setEvidence(result)
    } catch (err) {
      if (id !== evidenceRequest.current) return
      setEvidence(null)
      setEvidenceError(getErrorMessage(err, "Couldn't check this account's Facebook connection"))
    } finally {
      if (id === evidenceRequest.current) setCheckingEvidence(false)
    }
  }

  const loadWabas = async () => {
    setLoadingWabas(true)
    setWabaError(null)
    try {
      const result = await getAdminOrphanedWhatsappAccounts()
      setWabas(result.orphaned)
      setChecked(result.checked)
    } catch (err) {
      setWabaError(getErrorMessage(err, "Couldn't load orphaned WABAs"))
      setWabas(null)
    } finally {
      setLoadingWabas(false)
    }
  }

  const selectWaba = async (waba: AdminOrphanedWabaSummary) => {
    setSelectedWaba(waba)
    setSelectedNumber(null)
    resetEvidence()
    setConfirmed(null)
    setConfirmError(null)
    setNumbers(null)
    setNumbersError(null)
    setLoadingNumbers(true)
    try {
      const result = await getAdminOrphanedWabaPhoneNumbers(waba.id)
      setNumbers(result)
    } catch (err) {
      setNumbersError(getErrorMessage(err, "Couldn't load this WABA's numbers"))
    } finally {
      setLoadingNumbers(false)
    }
  }

  const selectNumber = (number: AdminOrphanedWabaPhoneNumber) => {
    setSelectedNumber(number)
    setConfirmed(null)
    setConfirmError(null)
    setAccountId("")
    setPin("")
    resetEvidence()
  }

  // Same rule as the backend's needsCloudRegistration: a number still on the
  // WhatsApp Business app is never registered, so it never needs a PIN.
  const needsPin = selectedNumber?.platform_type !== "CLOUD_API" && selectedNumber?.is_on_biz_app !== true

  const submitConfirm = async () => {
    if (!selectedWaba || !selectedNumber || !accountId.trim() || confirming) return
    setConfirming(true)
    setConfirmError(null)
    try {
      const result = await adminConfirmNumberRecovery({
        accountId: accountId.trim(),
        wabaId: selectedWaba.id,
        phoneNumberId: selectedNumber.id,
        ...(pin.trim() ? { pin: pin.trim() } : {}),
      })
      setConfirmed(result)
    } catch (err) {
      setConfirmError(getErrorMessage(err, "Couldn't finish the recovery"))
    } finally {
      setConfirming(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <AdminNav />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Number recovery (admin)</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Finishes a support ticket self-service recovery couldn&apos;t: an orphaned WABA Meta
          already verified, where the customer&apos;s own Facebook business doesn&apos;t list it.
          Confirm ownership before using this — it skips the OTP and Facebook checks the
          customer-facing flow has. &quot;Check ownership with Facebook&quot; shows what the
          customer&apos;s own Facebook connection says; when it can&apos;t confirm, get proof from
          the ticket, such as a message sent from the number itself.
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-base">Orphaned WABAs</CardTitle>
            <CardDescription>
              Shared with Converszio&apos;s Business Portfolio at Meta, with no matching row here.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={loadWabas} disabled={loadingWabas}>
            {loadingWabas ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            {wabas ? "Refresh" : "Load"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {wabaError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{wabaError}</AlertDescription>
            </Alert>
          )}
          {checked !== null && (
            <p className="text-xs text-muted-foreground">
              {checked} WABA{checked === 1 ? "" : "s"} shared, {wabas?.length ?? 0} orphaned.
            </p>
          )}
          {wabas && wabas.length === 0 && (
            <p className="text-sm text-muted-foreground">No orphaned WABAs right now.</p>
          )}
          {wabas && wabas.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>WABA id</TableHead>
                  <TableHead>Used here by</TableHead>
                  <TableHead className="text-right">Numbers</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {wabas.map((waba) => (
                  <TableRow
                    key={waba.id}
                    className={selectedWaba?.id === waba.id ? "bg-muted/50" : undefined}
                  >
                    <TableCell>{waba.name || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{waba.id}</TableCell>
                    <TableCell className="max-w-[320px]">
                      <WabaPeople waba={waba} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => selectWaba(waba)}>
                        {loadingNumbers && selectedWaba?.id === waba.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          "View numbers"
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {selectedWaba && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Numbers on {selectedWaba.name || selectedWaba.id}</CardTitle>
            <CardDescription>Pick the number the support ticket is about.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {numbersError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{numbersError}</AlertDescription>
              </Alert>
            )}
            {numbers && numbers.length === 0 && (
              <p className="text-sm text-muted-foreground">Meta reports no numbers on this WABA.</p>
            )}
            {numbers && numbers.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Number</TableHead>
                    <TableHead>Verified name</TableHead>
                    <TableHead>Platform</TableHead>
                    <TableHead className="text-right">Pick</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {numbers.map((n) => (
                    <TableRow
                      key={n.id}
                      className={selectedNumber?.id === n.id ? "bg-muted/50" : undefined}
                    >
                      <TableCell className="flex items-center gap-2">
                        <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                        {n.display_phone_number || n.id}
                      </TableCell>
                      <TableCell>{n.verified_name || "—"}</TableCell>
                      <TableCell>
                        <Badge variant={n.platform_type === "CLOUD_API" ? "secondary" : "outline"}>
                          {n.platform_type || "unknown"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => selectNumber(n)}>
                          Select
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {selectedWaba && selectedNumber && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Finish recovery for {selectedNumber.display_phone_number || selectedNumber.id}
            </CardTitle>
            <CardDescription>
              Links it to the target account exactly as if Embedded Signup had completed cleanly.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {confirmed ? (
              <Alert>
                <CheckCircle2 className="h-4 w-4" />
                <AlertDescription>
                  Done — WABA {confirmed.wabaId} / number {confirmed.phoneNumberId} linked and
                  subscribed.
                </AlertDescription>
              </Alert>
            ) : (
              <>
                {(selectedWaba.previousAccounts?.length ?? 0) > 0 && (
                  <div className="space-y-2 rounded-md border p-3">
                    <p className="text-sm font-medium">Used this WhatsApp account before</p>
                    {selectedWaba.previousAccounts!.map((a) => (
                      <div key={a.accountId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 break-all">
                          {accountLabel(a)}
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            · last seen {formatSeen(a.lastSeenAt)}
                            {a.sources?.length ? ` (${a.sources.join(", ")})` : ""}
                          </span>
                        </span>
                        <Button size="sm" variant="outline" onClick={() => pickAccount(a)}>
                          Use this account
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid gap-2">
                  <Label htmlFor="admin-recovery-search">Find account by email or name</Label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="admin-recovery-search"
                      value={accountQuery}
                      onChange={(e) => setAccountQuery(e.target.value)}
                      placeholder="Email from the support ticket"
                      className="pl-8"
                    />
                  </div>
                  {searchingAccounts && <p className="text-xs text-muted-foreground">Searching…</p>}
                  {accountSearchError && <p className="text-xs text-destructive">{accountSearchError}</p>}
                  {accountResults && !searchingAccounts && accountResults.length === 0 && (
                    <p className="text-xs text-muted-foreground">No account matches.</p>
                  )}
                  {accountResults && accountResults.length > 0 && (
                    <div className="divide-y rounded-md border">
                      {accountResults.map((a) => (
                        <div key={a.accountId} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm">
                          <span className="min-w-0 break-all">
                            {accountLabel(a)}
                            <span className="text-xs text-muted-foreground">
                              {" "}
                              · {a.numbers ?? 0} number{a.numbers === 1 ? "" : "s"} linked
                            </span>
                          </span>
                          <Button size="sm" variant="ghost" onClick={() => pickAccount(a)}>
                            Use
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="admin-recovery-account">Target account id</Label>
                  <Input
                    id="admin-recovery-account"
                    value={accountId}
                    onChange={(e) => {
                      setAccountId(e.target.value)
                      resetEvidence()
                    }}
                    placeholder="UUID of the account from the support ticket"
                    className="font-mono text-xs"
                  />
                  {targetAccount && targetAccount.accountId.toLowerCase() === accountId.trim().toLowerCase() && (
                    <p className="text-sm">
                      Linking to <span className="font-medium">{accountLabel(targetAccount)}</span>
                      {targetAccount.ownerName && targetAccount.ownerEmail && (
                        <span className="text-muted-foreground"> ({targetAccount.ownerName})</span>
                      )}
                    </p>
                  )}
                  {targetLookup === "loading" && <p className="text-xs text-muted-foreground">Looking up this account…</p>}
                  {targetLookup === "missing" && (
                    <p className="text-xs text-destructive">No account has this id. Check the ticket.</p>
                  )}
                  {targetLookup === "error" && (
                    <p className="text-xs text-muted-foreground">Couldn&apos;t look up whose account this is.</p>
                  )}
                </div>
                <div className="space-y-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={checkEvidence}
                    disabled={checkingEvidence || !UUID_RE.test(accountId.trim())}
                  >
                    {checkingEvidence ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="mr-2 h-4 w-4" />
                    )}
                    Check ownership with Facebook
                  </Button>
                  {evidenceError && (
                    <Alert variant="destructive">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription>{evidenceError}</AlertDescription>
                    </Alert>
                  )}
                  {evidence && <EvidenceSummary evidence={evidence} />}
                </div>
                {needsPin && (
                  <div className="grid gap-2">
                    <Label htmlFor="admin-recovery-pin">
                      6-digit PIN <span className="text-muted-foreground">(not on the Cloud API yet)</span>
                    </Label>
                    <Input
                      id="admin-recovery-pin"
                      inputMode="numeric"
                      maxLength={6}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                      placeholder="000000"
                      className="max-w-[160px] font-mono"
                    />
                  </div>
                )}
                {confirmError && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>{confirmError}</AlertDescription>
                  </Alert>
                )}
                <Button
                  onClick={submitConfirm}
                  // Not for an id that matches no account: the server refuses it
                  // anyway, and a live button reads as "this id is fine".
                  disabled={confirming || !accountId.trim() || targetLookup === "missing"}
                >
                  {confirming && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Confirm recovery
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
