"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { FileText, Store } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ListIcon, ListPane, ListRow, ListSkeleton, ListTopSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { TwoPane } from "@/components/two-pane"
import { EmptyState } from "@/components/empty-state"
import { useAccountId } from "@/hooks/use-account-id"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useAccountRole } from "@/hooks/use-account-role"
import { getErrorMessage } from "@/lib/errors"
import { safeReturnTo } from "@/lib/return-to"
import {
  getWhatsappBusinessAccount,
  listWhatsappPhoneNumbers,
  type WhatsappBusinessAccountItem,
} from "@/services/api"

/**
 * An agent can't read the business-accounts list (owner/admin only), but can
 * read the account's phone numbers — and each registered number names the
 * WABA its templates live under. Same shape as the business list, so the rest
 * of the page doesn't care which one it got.
 */
async function wabasFromPhoneNumbers(accountId: string): Promise<WhatsappBusinessAccountItem[]> {
  const numbers = await listWhatsappPhoneNumbers(accountId)
  const byWaba = new Map<string, WhatsappBusinessAccountItem>()
  for (const n of Array.isArray(numbers) ? numbers : []) {
    if (!n.wabaId || byWaba.has(n.wabaId)) continue
    byWaba.set(n.wabaId, {
      id: n.wabaId,
      name: n.verifiedName ?? undefined,
      details: { display_phone_number: n.displayPhoneNumber ?? undefined },
    })
  }
  return [...byWaba.values()]
}

/**
 * Templates, findable.
 *
 * A campaign cannot exist without an approved template, and yet the only way
 * to reach one was `/dashboard/whatsapp/<accountId>/templates?wabaId=<wabaId>`
 * — a URL nobody types, under "WhatsApp setup", absent from the nav. The one
 * mandatory artifact in the product was the hardest thing in it to find.
 *
 * This is the front door. It resolves the ids that URL needs and forwards, so
 * the real screen stays where it is rather than being duplicated:
 *
 * - a number active in the sidebar switcher — straight to that number's WABA
 * - otherwise, one WhatsApp Business Account (the normal case) — straight through
 * - several — pick which
 * - none — say so, and point at setup rather than 404ing
 *
 * Note the route segment is named `[wabaId]` but is read as the *account* id,
 * with the actual WABA id in the query string. Both are passed here explicitly
 * so the mismatch stays in one place.
 */
export default function TemplatesEntryPage() {
  // useSearchParams needs a Suspense boundary or the production build fails.
  return (
    <Suspense fallback={<Opening />}>
      <TemplatesEntry />
    </Suspense>
  )
}

function TemplatesEntry() {
  const router = useRouter()
  // "Create a template" from a screen that needed one: open the editor and
  // remember the way back. Passed through to the real templates screen.
  const searchParams = useSearchParams()
  const openNew = searchParams.get("new") === "1"
  const returnTo = safeReturnTo(searchParams.get("returnTo"))
  const { accountId, resolved: accountResolved, error: accountError } = useAccountId()
  const { role, isManager } = useAccountRole()
  const { active, resolved: activeResolved } = useActiveNumber()

  const [wabas, setWabas] = useState<WhatsappBusinessAccountItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const templatesHref = useCallback(
    (wabaId: string, forAccountId: string | null = accountId) =>
      `/dashboard/whatsapp/${encodeURIComponent(forAccountId ?? "")}/templates${openNew ? "/new" : ""}?wabaId=${encodeURIComponent(wabaId)}` +
      (returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""),
    [accountId, openNew, returnTo],
  )

  // Templates belong to the number being worked on. Taking the first WABA in
  // the list instead showed the first-added number's templates whichever
  // number was selected. The active number carries its own account id, which
  // is current the moment a switch happens; `useAccountId` can lag behind it.
  const activeHref = active?.wabaId ? templatesHref(active.wabaId, active.accountId) : null
  useEffect(() => {
    if (activeHref) router.replace(activeHref)
  }, [activeHref, router])

  useEffect(() => {
    // Not yet known whether there's an active number, or there is one and the
    // effect above is already going to it.
    if (!activeResolved || activeHref) return
    if (!accountId) {
      // Stop showing a spinner once we know there is no account to ask about.
      if (accountResolved) setLoading(false)
      return
    }
    // Which list we may read depends on the role, so wait until it's known.
    if (!role) return
    let cancelled = false
    setLoading(true)
    const load = isManager
      ? getWhatsappBusinessAccount(accountId).then((res) => res?.data ?? [])
      : wabasFromPhoneNumbers(accountId)
    load
      .then((list) => {
        if (cancelled) return
        setWabas(list)
        setLoadError(null)
        // Sole account: this page has nothing to ask, so don't make them click.
        // `replace`, not `push` — Back should leave, not bounce back here.
        if (list.length === 1) router.replace(templatesHref(list[0].id))
      })
      .catch((err) => {
        if (cancelled) return
        setLoadError(getErrorMessage(err) || "Couldn't load your WhatsApp Business Accounts")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [accountId, accountResolved, role, isManager, router, templatesHref, activeResolved, activeHref])

  if (!activeResolved || activeHref || loading || (wabas.length === 1 && !loadError)) return <Opening />

  return (
    <TwoPane
      open={false}
      list={
        <ListPane top={null}>
          <h1 className="px-4 pb-1 pt-4 text-xl font-medium">Templates</h1>
          {loadError || (!accountId && accountError) ? (
            <LoadFailed
              className="px-4 py-10"
              message={
                loadError ? "Couldn't load your WhatsApp Business Accounts. Your templates are safe." : "Couldn't check your linked accounts."
              }
              onRetry={() => window.location.reload()}
            />
          ) : !accountId ? (
            <EmptyState
              plain
              icon={FileText}
              title="No connected account yet"
              description="Templates live on a WhatsApp Business Account. Connect one and they show up here."
              className="px-4 py-10"
              action={
                <Button asChild>
                  <Link href="/dashboard/whatsapp/new">Connect an account</Link>
                </Button>
              }
            />
          ) : wabas.length === 0 ? (
            <EmptyState
              plain
              icon={FileText}
              title="No WhatsApp Business Account yet"
              description="Templates are approved per WhatsApp Business Account. Finish setup and this fills in."
              className="px-4 py-10"
              action={
                <Button asChild>
                  <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
                </Button>
              }
            />
          ) : (
            <>
              <p className="px-4 pb-2 text-sm text-foreground-secondary">
                Choose an account. Meta approves templates separately for each.
              </p>
              <ul aria-label="WhatsApp Business Accounts">
                {wabas.map((waba) => (
                  <ListRow
                    key={waba.id}
                    href={templatesHref(waba.id)}
                    picture={<ListIcon icon={Store} />}
                    title={waba.name || waba.details?.verified_name || "WhatsApp Business Account"}
                    line={waba.details?.display_phone_number || waba.id}
                  />
                ))}
              </ul>
            </>
          )}
        </ListPane>
      }
    >
      <Resting />
    </TwoPane>
  )
}

function Opening() {
  return (
    <TwoPane open={false} list={<ListPane top={<ListTopSkeleton />}><ListSkeleton label="Opening your templates" /></ListPane>}>
      <Resting />
    </TwoPane>
  )
}

const Resting = () => <div className="chat-thread-ground h-full" />
