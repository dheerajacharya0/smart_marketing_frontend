"use client"

import { useState } from "react"
import Link from "next/link"
import { KeyRound, Loader2, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { DetailSection } from "@/components/detail-pane"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { EmptyState } from "@/components/empty-state"
import { Skeleton } from "@/components/ui/skeleton"
import { getErrorMessage } from "@/lib/errors"
import { Explain } from "@/components/explain"
import { useApiKeys } from "@/hooks/use-queries"
import { toast } from "react-hot-toast"
import {
  createApiKey,
  isPlanLimitError,
  revokeApiKey,
  type ApiKey,
  type ApiKeyTier,
  type CreatedApiKey,
} from "@/services/api"

/** Per-minute ceilings, mirrored from the backend's tier table. */
const TIERS: { value: ApiKeyTier; label: string; perMin: number }[] = [
  { value: "free", label: "Free", perMin: 60 },
  { value: "starter", label: "Starter", perMin: 300 },
  { value: "pro", label: "Pro", perMin: 1200 },
  { value: "enterprise", label: "Enterprise", perMin: 6000 },
]

function formatDate(iso: string | null): string {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

/**
 * API keys for calling this product from a customer's own systems.
 *
 * The key itself is shown once, at creation, and never again — only its hash is
 * stored. Everything else here is deliberately reversible-looking but isn't:
 * revoking keeps the row so the key's usage history survives it.
 */
export function ApiKeysCard({
  accountId,
  onKeysChanged,
}: {
  accountId: string | null | undefined
  onKeysChanged?: () => void
}) {
  const { data, isLoading, error, refetch } = useApiKeys(accountId)
  const keys: ApiKey[] = Array.isArray(data) ? data : []
  // Separate values, so a failed load can't render as "you have no keys" —
  // which is the reading that gets someone to mint a duplicate.
  const loadError = error ? getErrorMessage(error, "Couldn't load your API keys") : null

  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState("")
  const [tier, setTier] = useState<ApiKeyTier>("free")
  const [isCreating, setIsCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [createErrorPlanLimit, setCreateErrorPlanLimit] = useState(false)
  const [created, setCreated] = useState<CreatedApiKey | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)

  const handleCreate = async () => {
    if (!accountId) return
    setCreateError(null)
    setCreateErrorPlanLimit(false)
    if (!name.trim()) {
      setCreateError("Give the key a name so you can tell it apart later")
      return
    }
    setIsCreating(true)
    try {
      const key = await createApiKey({ accountId, name: name.trim(), tier })
      setCreated(key)
      setShowCreate(false)
      setName("")
      setTier("free")
      refetch()
      onKeysChanged?.()
    } catch (err) {
      setCreateError(getErrorMessage(err) || "Failed to create key")
      setCreateErrorPlanLimit(isPlanLimitError(err))
    } finally {
      setIsCreating(false)
    }
  }

  const handleRevoke = async (key: ApiKey) => {
    if (!accountId) return
    setRevokingId(key.id)
    try {
      await revokeApiKey(key.id, accountId)
      toast.success("Key revoked")
      refetch()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to revoke key")
    } finally {
      setRevokingId(null)
    }
  }

  // The description says "adding contacts", not syncing them: `/contacts` is
  // JWT-only, and a key can only create or add to one through
  // `/zapier/contacts`. "Using your key" below has the full scope list.
  return (
    <>
      <DetailSection
        title={<Explain term="api-key">API keys</Explain>}
        description="For calling this product from your own systems, sending messages, adding contacts and reporting sales."
        aside={
          <Button onClick={() => setShowCreate(true)} disabled={!accountId}>
            <Plus className="mr-2 h-4 w-4" /> New key
          </Button>
        }
      >
        {isLoading || !accountId ? (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-md" />
            ))}
          </div>
        ) : loadError ? (
          <EmptyState
            plain
            icon={KeyRound}
            title="Couldn't load your API keys"
            description={`${loadError}. Any keys you have are still active. Don't create a replacement until this list loads.`}
            action={
              <Button variant="outline" onClick={() => refetch()}>
                Try again
              </Button>
            }
          />
        ) : keys.length === 0 ? (
          <EmptyState
            plain
            icon={KeyRound}
            title="No API keys yet"
            description="Create one to let your store or CRM talk to this account."
          />
        ) : (
          <ul aria-label="API keys" className="divide-y divide-border-subtle">
            {keys.map((key) => (
              <li key={key.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className={cn("min-w-0 flex-1", key.revokedAt && "text-foreground-secondary")}>
                  <p className="break-words">
                    {key.name}
                    {key.revokedAt && (
                      <Badge variant="secondary" className="ml-2 align-middle">
                        Revoked
                      </Badge>
                    )}
                  </p>
                  {/* The prefix is enough to recognise a key in a log; the
                      rest of it exists nowhere we can read. */}
                  <p className="break-all font-mono text-xs text-muted-foreground">{key.prefix}…</p>
                  <p className="mt-0.5 text-sm text-foreground-secondary">
                    <span className="capitalize">{key.tier}</span>, {key.rateLimitPerMin}/min
                    {key.rateLimitOverride != null && " (custom)"}.{" "}
                    {key.revokedAt
                      ? `Revoked ${formatDate(key.revokedAt)}.`
                      : key.lastUsedAt
                        ? `Last used ${formatDate(key.lastUsedAt)}.`
                        : "Never used."}
                  </p>
                </div>
                {!key.revokedAt && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={revokingId === key.id}
                        className="-mr-2 h-11 shrink-0 text-destructive hover:text-destructive sm:h-9"
                      >
                        {revokingId === key.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          "Revoke"
                        )}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Revoke “{key.name}”?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Anything using this key stops working immediately. The key is kept
                          as a revoked record so its request history stays readable. It
                          can&apos;t be un-revoked, so you&apos;ll need a new key to
                          reconnect.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Keep it</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleRevoke(key)}>
                          Revoke key
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </li>
            ))}
          </ul>
        )}
      </DetailSection>

      <Dialog open={showCreate} onOpenChange={(open) => {
        setShowCreate(open)
        if (!open) {
          setName("")
          setCreateError(null)
          setCreateErrorPlanLimit(false)
        }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New API key</DialogTitle>
            <DialogDescription>
              The key is shown once when it&apos;s created and can&apos;t be looked up afterwards.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="key-name">Name</Label>
              <Input
                id="key-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="My campaign tracker"
              />
              <p className="text-xs text-muted-foreground">
                Only for you, it appears in this list and nowhere a customer sees.
              </p>
            </div>
            <div className="grid gap-2">
              <Label>Plan</Label>
              <Select value={tier} onValueChange={(v) => setTier(v as ApiKeyTier)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIERS.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label} - {t.perMin} requests/min
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {createError && (
              <p role="alert" className="text-sm text-destructive">
                {createError}
                {createErrorPlanLimit && (
                  <>
                    {" "}
                    <Link href="/dashboard/settings/plan" className="font-medium underline">
                      View plans
                    </Link>
                  </>
                )}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)} disabled={isCreating}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={isCreating}>
              {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Create key
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!created} onOpenChange={(open) => !open && setCreated(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your key now</DialogTitle>
            <DialogDescription>
              This is the only time “{created?.name}” can be read. We store a hash of it, so if
              it&apos;s lost you&apos;ll have to revoke it and create another.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input readOnly value={created?.key ?? ""} className="font-mono text-xs" />
            <Button
              variant="outline"
              onClick={() => {
                if (!created) return
                navigator.clipboard?.writeText(created.key)
                toast.success("Key copied")
              }}
            >
              Copy
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Send it as <code className="rounded bg-muted px-1">x-api-key</code> on your requests.
            Treat it like a password: anyone holding it can act on this account.
          </p>
          {/* The step that used to be missing: the key was handed over with no
              base URL and no example to paste it into. */}
          <p className="text-xs text-muted-foreground">
            “Using your key” below this list has a request you can run with it right away.
          </p>
          <DialogFooter>
            <Button onClick={() => setCreated(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
