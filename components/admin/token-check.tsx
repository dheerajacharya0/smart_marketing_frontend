"use client"

import { useState } from "react"
import { CheckCircle2, KeyRound, Loader2, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { getErrorMessage } from "@/lib/errors"
import { getAdminTokenScopes, type AdminTokenScopes } from "@/services/api"

const NOT_CHECKED: Record<string, string> = {
  no_token: "This account has no saved Facebook token.",
  app_not_configured: "The backend has no Facebook app id/secret configured, so Meta can't be asked.",
  meta_error: "Meta didn't answer the token check. Try again in a minute.",
}

/**
 * "Is it a token problem?" for one account, on demand: Meta's debug_token on
 * the account's saved token (valid, which app, type, expiry, and each
 * permission this app relies on). The token itself never reaches the browser.
 */
export function TokenCheck({ accountId }: { accountId: string }) {
  const [result, setResult] = useState<AdminTokenScopes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const check = async () => {
    setLoading(true)
    setError(null)
    try {
      setResult(await getAdminTokenScopes(accountId))
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't check the token"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="outline" size="sm" onClick={check} disabled={loading}>
        {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <KeyRound className="mr-1.5 h-3.5 w-3.5" />}
        {result ? "Check token again" : "Check Facebook token"}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && !result.checked && <p className="text-sm text-muted-foreground">{NOT_CHECKED[result.reason]}</p>}
      {result && result.checked && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap gap-1">
            {result.valid ? <Badge variant="secondary">Valid</Badge> : <Badge variant="destructive">Invalid or revoked</Badge>}
            {!result.appMatches && <Badge variant="destructive">Issued to another app</Badge>}
            {result.tokenType && <Badge variant="outline">{result.tokenType}</Badge>}
            <Badge variant="outline">
              {result.expiresAt ? `Expires ${new Date(result.expiresAt).toLocaleDateString()}` : "Never expires"}
            </Badge>
          </div>
          <ul className="space-y-1.5">
            {result.permissions.map((p) => (
              <li key={p.scope} className="flex items-start gap-2">
                {p.granted ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="granted" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-label="missing" />
                )}
                <div className="min-w-0">
                  <span className="font-mono text-xs">{p.scope}</span>
                  <span className="text-muted-foreground">: {p.granted ? "granted" : "missing"}</span>
                  <p className="text-xs text-muted-foreground">
                    {p.usedFor}
                    {p.targetIds.length > 0 && ` · limited to ${p.targetIds.join(", ")}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
