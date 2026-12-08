"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "react-hot-toast"
import { AlertTriangle, ExternalLink, Info } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { getWabaHealth, type WabaHealth } from "@/services/api"
import { queryKeys, useWabaHealth } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { metaErrorInfo, metaFixUrl } from "@/lib/meta-errors"
import { adminMessage } from "@/lib/meta-admin-message"
import { MetaAdminHelp } from "@/components/meta-admin-help"
import { cn } from "@/lib/utils"

/**
 * Fixed by the customer in Meta's settings (billing, verification, an
 * appeal), which only a full admin of the Meta business can change. Not
 * what clears by itself, nor codes we don't know.
 */
function needsMetaAdmin(code: number | null): boolean {
  return code != null && metaErrorInfo(code).fixer === "customer_meta"
}

/**
 * What Meta's health check says is wrong with the account's numbers, with the
 * fix. BLOCKED (red) stops campaigns, drips and templates until fixed; LIMITED
 * (amber) only slows sending, typically an unverified business.
 *
 * Renders nothing while health is unknown or fine: an unread number must
 * never look broken.
 */
export function MetaHealthBanner({
  accountId,
  phoneNumberId,
  showLimited = false,
  className,
}: {
  accountId: string | null | undefined
  /** Only this number (the campaign wizard's sender). */
  phoneNumberId?: string | null
  /** Also explain LIMITED numbers (off on the dashboard, where it's noise). */
  showLimited?: boolean
  className?: string
}) {
  const health = useWabaHealth(accountId)
  const queryClient = useQueryClient()
  const { mutate: checkAgain, isPending } = useMutation({
    mutationFn: () => getWabaHealth(accountId as string, true),
    onSuccess: (fresh) => {
      queryClient.setQueryData(queryKeys.wabaHealth(accountId ?? ""), fresh)
      void queryClient.invalidateQueries({ queryKey: queryKeys.metaPaymentStatus(accountId ?? "") })
      const stillBlocked = relevant(fresh, phoneNumberId).some((n) => n.status === "BLOCKED")
      if (stillBlocked) {
        toast.error("Meta still reports the problem. After a fix, Meta can take a few minutes to update.")
      } else {
        toast.success("Meta allows sending again. Waiting campaigns resume by themselves.")
      }
    },
    onError: (error) => toast.error(`Couldn't ask Meta: ${getErrorMessage(error)}`),
  })

  const numbers = relevant(health.data ?? [], phoneNumberId).filter(
    (n) => n.status === "BLOCKED" || (showLimited && n.status === "LIMITED" && n.problems.length > 0)
  )
  if (!accountId || numbers.length === 0) return null

  return (
    <div className={cn("space-y-3", className)}>
      {numbers.map((n) => (
        <NumberHealthAlert
          key={n.phoneNumberId}
          health={n}
          onCheckAgain={() => checkAgain()}
          checking={isPending}
        />
      ))}
    </div>
  )
}

function relevant(list: WabaHealth[], phoneNumberId?: string | null): WabaHealth[] {
  return phoneNumberId ? list.filter((n) => n.phoneNumberId === phoneNumberId) : list
}

function NumberHealthAlert({
  health,
  onCheckAgain,
  checking,
}: {
  health: WabaHealth
  onCheckAgain: () => void
  checking: boolean
}) {
  const blocked = health.status === "BLOCKED"
  const number = health.displayPhoneNumber ?? health.phoneNumberId
  const tone = blocked
    ? { box: "border-destructive/40 bg-destructive-soft", title: "text-destructive", body: "text-destructive/80" }
    : { box: "border-warning/40 bg-warning-soft", title: "text-warning", body: "text-warning/80" }
  // Blocking problems first (the backend sorts them), each with its own fix.
  const problems = blocked ? health.problems : health.problems.filter((p) => !p.blocks)
  const link = (url: string) => metaFixUrl(url, { wabaId: health.wabaId, businessId: health.businessId }) ?? url
  // Only what a Meta business admin has to fix goes in the message for one.
  const adminFixes = problems
    .filter((p) => p.fixUrl && needsMetaAdmin(p.code))
    .map((p) => ({ label: p.label, url: link(p.fixUrl as string) }))

  return (
    <Alert className={tone.box}>
      {blocked ? (
        <AlertTriangle className={cn("h-4 w-4", tone.title)} />
      ) : (
        <Info className={cn("h-4 w-4", tone.title)} />
      )}
      <AlertTitle className={tone.title}>
        {blocked ? `Meta is blocking messages from ${number}` : `Meta is limiting messages from ${number}`}
      </AlertTitle>
      <AlertDescription className={tone.body}>
        {blocked && (
          <p>
            Campaigns, drips and templates from this number wait until it&apos;s fixed. Nothing is
            cancelled, and replies to people who messaged you in the last 24 hours still go through.
          </p>
        )}
        <p className="mt-2 text-xs">
          This number is on WhatsApp Business account{" "}
          <span className="font-medium">
            {health.wabaName ? `${health.wabaName} (ID ${health.wabaId})` : `ID ${health.wabaId}`}
          </span>
          {health.businessName && <> in business {health.businessName}</>}. A business can have
          more than one; the links below open this one.
        </p>
        <ul className="mt-2 space-y-2">
          {problems.map((p, i) => (
            <li key={`${p.entity}-${p.code ?? i}`}>
              <span className="font-medium">{p.label}</span>
              {p.code != null && <span className="opacity-70"> ({p.code})</span>}
              <span className="block">{p.hint}</span>
              {p.fixUrl && (
                <a
                  href={link(p.fixUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
                >
                  Fix in Meta
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
        {health.notes.length > 0 && (
          <ul className="mt-2 list-disc pl-5 text-xs opacity-80">
            {health.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        {/* Blocked only: a LIMITED number (usually an unverified business) shows
            in the campaign wizard and onboarding, where this would be noise; its
            hint already says a full admin is needed. */}
        {blocked && adminFixes.length > 0 && (
          <MetaAdminHelp
            message={adminMessage({
              number,
              wabaId: health.wabaId,
              wabaName: health.wabaName,
              businessName: health.businessName,
              fixes: adminFixes,
            })}
          />
        )}
        {blocked && (
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={onCheckAgain} disabled={checking}>
              {checking ? "Asking Meta…" : "Check again"}
            </Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  )
}
