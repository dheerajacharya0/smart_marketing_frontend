"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { FileUp, ListChecks, MoreVertical, SearchX, ShieldCheck, Tag, Users, UsersRound, X } from "lucide-react"
import { ChatAvatar } from "@/components/chat/chat-row"
import { BulkConsentDialog } from "@/components/contacts/bulk-consent-dialog"
import { BulkTagDialog } from "@/components/contacts/bulk-tag-dialog"
import { ManageTagsDialog } from "@/components/contacts/manage-tags-dialog"
import { EmptyState } from "@/components/empty-state"
import { Chip, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { InsightBanner } from "@/components/insight-banner"
import { ListMore, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAccountId } from "@/hooks/use-account-id"
import { useContactPages, useContacts, useContactTags, useSegments } from "@/hooks/use-queries"
import { CONSENT_STATE_LABELS, consentState } from "@/lib/contact-consent"
import { contactLabel, realName } from "@/lib/contact-name"
import { isUnreachable } from "@/lib/contact-reachability"
import { contactsInsight } from "@/lib/insights"
import type { Contact } from "@/services/api"
import { CsvImportDialog } from "./csv-import-dialog"
import { useContactActions } from "./use-contact-actions"

type OptedFilter = "all" | "in" | "out"
const ANY = "__any"
const OPTED: readonly (readonly [OptedFilter, string])[] = [
  ["all", "Everyone"],
  ["in", "Opted in"],
  // Both "no consent" and "opted out".
  ["out", "Not opted in"],
]

/** What to know about a customer before opening them, or nothing. */
function ContactNote({ contact }: { contact: Contact }) {
  const consent = consentState(contact)
  const said = [consent === "in" ? null : CONSENT_STATE_LABELS[consent], ...(contact.tags ?? [])].filter(Boolean).join(", ")
  if (!isUnreachable(contact)) return <>{said}</>
  return (
    <>
      <span className="text-destructive">Not reachable</span>
      {said && `, ${said}`}
    </>
  )
}
const hasNote = (contact: Contact) => !contact.optedIn || !!contact.tags?.length || isUnreachable(contact)

/**
 * The customers list. Lives in the layout, so scroll, search, filters and
 * ticked rows stay while customers open beside it. Its dialogs are here because
 * links from all over the app open them on this address.
 */
export function ContactSidebar() {
  const pathname = usePathname()
  const params = useSearchParams()
  const queryClient = useQueryClient()
  const { accountId, resolved, error: accountError, retry: retryAccount } = useAccountId()

  const [query, setQuery] = useState("")
  const [search, setSearch] = useState("")
  useEffect(() => {
    const id = setTimeout(() => setSearch(query.trim()), 300)
    return () => clearTimeout(id)
  }, [query])
  const [opted, setOpted] = useState<OptedFilter>("all")
  /** How a campaign's labels are read back: who got yesterday's broadcast carries its label. */
  const [label, setLabel] = useState("")

  const [picking, setPicking] = useState(false)
  /** By id, kept across searches and filters, so a set can be built up from several. */
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const stopPicking = () => {
    setPicking(false)
    setPicked(new Set())
  }

  const [importing, setImporting] = useState(false)
  const [managingLabels, setManagingLabels] = useState(false)
  const [labelling, setLabelling] = useState<"picked" | "filtered" | null>(null)
  const [recordingConsent, setRecordingConsent] = useState(false)

  const actions = useContactActions(accountId, {
    onDeleted: (contact) =>
      setPicked((prev) => {
        const next = new Set(prev)
        next.delete(contact.id)
        return next
      }),
  })
  const { openForm, refresh } = actions

  // Links from the command palette (?new, ?import), a campaign's audience step
  // (?opted=out, where consent can be recorded) and a campaign's labels (?tag=).
  useEffect(() => {
    if (!["new", "import", "opted", "tag"].some((key) => params.has(key))) return
    if (params.get("new") === "1") openForm(null)
    if (params.get("import") === "1") setImporting(true)
    const wanted = params.get("opted")
    if (wanted === "out" || wanted === "in") setOpted(wanted)
    const tag = params.get("tag")?.trim().toLowerCase()
    if (tag) setLabel(tag)
    // Or the same link would do nothing the next time.
    window.history.replaceState(null, "", window.location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the address changes
  }, [params])

  const filters = useMemo(
    () => ({ search: search || undefined, optedIn: opted === "all" ? undefined : opted === "in", tag: label || undefined }),
    [search, opted, label],
  )
  const list = useContactPages(accountId, filters)
  const contacts = useMemo(() => {
    // Someone added while scrolling pushes everyone down one: the last of a page comes again on the next.
    const all = new Map(list.data?.pages.flatMap((page) => page.items).map((c) => [c.id, c]))
    return [...all.values()]
  }, [list.data])
  const total = list.data?.pages[0].total ?? 0
  const filtered = !!search || opted !== "all" || !!label
  const clear = () => {
    setQuery("")
    setSearch("")
    setOpted("all")
    setLabel("")
  }

  // The whole list's counts, whatever is filtered.
  const everyone = useContacts(accountId, { limit: 1 }).data?.total
  const optedIn = useContacts(accountId, { optedIn: true, limit: 1 }).data?.total
  const { data: labels } = useContactTags(accountId)
  const { data: groups } = useSegments(accountId)
  const insight = useMemo(
    () =>
      everyone === undefined || optedIn === undefined
        ? null
        : contactsInsight({ total: everyone, optedInTotal: optedIn, hasTags: labels ? labels.length > 0 : undefined }),
    [everyone, optedIn, labels],
  )

  const labelOptions: [string, string, number?][] = [
    [ANY, "Any label"],
    // One from a link may not be in the list yet, or be on nobody any more.
    ...(label && !labels?.some((l) => l.tag === label) ? [[label, label] as [string, string]] : []),
    ...(labels ?? []).map((l) => [l.tag, l.tag, l.count] as [string, string, number]),
  ]
  const scope = [
    opted === "in" ? "opted in" : opted === "out" ? "opted out" : "",
    label && `labelled “${label}”`,
    search && `matching “${search}”`,
  ]
    .filter(Boolean)
    .join(", ")
  const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? "customer" : "customers"}`

  // Why nothing can be added, in the words of the reason.
  const blocked = accountId
    ? undefined
    : !resolved
      ? "Checking your linked accounts…"
      : accountError
        ? "Couldn't check your linked accounts. Try again."
        : "Link a WhatsApp Business or Facebook account first."

  return (
    <>
      <h1 className="sr-only">Customers</h1>
      <ListPane
        top={
          <div className="space-y-2 px-3 pb-2 pt-3">
            {picking && (
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon" className="-ml-2 h-11 w-11 shrink-0 sm:h-10 sm:w-10" aria-label="Stop selecting" onClick={stopPicking}>
                  <X className="h-5 w-5" />
                </Button>
                <p className="min-w-0 flex-1 truncate text-base font-medium" aria-live="polite">
                  {picked.size.toLocaleString()} selected
                </p>
                <Button
                  variant="ghost"
                  className="h-11 px-2 sm:h-10"
                  onClick={() => setPicked((prev) => new Set([...prev, ...contacts.map((c) => c.id)]))}
                  disabled={contacts.every((c) => picked.has(c.id))}
                >
                  All shown
                </Button>
                <Button className="h-11 sm:h-10" disabled={picked.size === 0} onClick={() => setLabelling("picked")}>
                  <Tag /> Label
                </Button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <ListSearch label="Search customers" placeholder="Search name or number" value={query} onChange={setQuery} />
              {!picking && (
                <>
                  <ListNew label="Add customer" disabledReason={blocked} onClick={() => openForm(null)} />
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="-mx-2 h-11 w-11 shrink-0 sm:h-10 sm:w-10" aria-label="More for customers" disabled={!accountId} title={blocked}>
                        <MoreVertical className="h-5 w-5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem className="min-h-11 sm:min-h-9" onSelect={() => setPicking(true)} disabled={contacts.length === 0}>
                        <ListChecks /> Select customers
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11 sm:min-h-9" onSelect={() => setImporting(true)}>
                        <FileUp /> Import from CSV
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11 sm:min-h-9" onSelect={() => setManagingLabels(true)}>
                        <Tag /> Manage labels
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>
            {accountId && (
              <FilterChips label="Which customers">
                <Chip on={!filtered} onClick={clear}>
                  All
                </Chip>
                <Chip on={opted === "in"} onClick={() => setOpted(opted === "in" ? "all" : "in")}>
                  Opted in
                </Chip>
                <MoreFilters>
                  <FilterGroup title="Consent" value={opted} options={OPTED} onChange={(value) => setOpted(value as OptedFilter)} />
                  {labelOptions.length > 1 && (
                    <>
                      <DropdownMenuSeparator />
                      <FilterGroup
                        title="Label"
                        value={label || ANY}
                        options={labelOptions}
                        onChange={(value) => setLabel(value === ANY ? "" : value)}
                      />
                    </>
                  )}
                </MoreFilters>
                {opted === "out" && <PickedChip onClear={() => setOpted("all")}>Not opted in</PickedChip>}
                {label && <PickedChip onClear={() => setLabel("")}>{label}</PickedChip>}
              </FilterChips>
            )}
          </div>
        }
      >
        {!filtered && !picking && (
          <>
            <InsightBanner insight={insight} className="mx-3 my-2" />
            {!!groups?.length && (
              <ListShortcut icon={UsersRound} href="/dashboard/segments" count={groups.length}>
                Saved groups
              </ListShortcut>
            )}
          </>
        )}

        {/* What a filtered list can be done with as a whole. Never offered for
            everyone: one tap would label the entire account by accident. */}
        {total > 0 && !list.isPlaceholderData && (
          <div className="flex min-h-9 flex-wrap items-center gap-x-1 px-4 text-xs text-foreground-secondary">
            <p className="mr-auto py-1.5">
              {filtered
                ? people(total)
                : `${people(total)}${optedIn === undefined ? "" : `, ${optedIn.toLocaleString()} opted in`}`}
            </p>
            {filtered && !picking && (
              <Button variant="ghost" size="sm" className="-mr-2 h-11 px-2 text-primary-emphasis sm:h-9" onClick={() => setLabelling("filtered")}>
                <Tag /> Label them
              </Button>
            )}
            {opted === "out" && !picking && (
              <Button variant="ghost" size="sm" className="-mr-2 h-11 px-2 text-primary-emphasis sm:h-9" onClick={() => setRecordingConsent(true)}>
                <ShieldCheck /> Record consent
              </Button>
            )}
          </div>
        )}

        {!accountId && resolved ? (
          accountError ? (
            <LoadFailed
              className="px-4 py-10"
              message="Couldn't check your linked accounts. Nobody has been removed."
              onRetry={() => void retryAccount()}
            />
          ) : (
            <EmptyState
              plain
              icon={Users}
              title="No connected account yet"
              description="Link a Facebook or WhatsApp Business account before adding customers."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/whatsapp/new">Connect an account</Link>
                </Button>
              }
            />
          )
        ) : list.isError && !list.data ? (
          <LoadFailed
            className="px-4 py-10"
            message="Couldn't load your customers. Nobody has been removed."
            onRetry={() => void list.refetch()}
          />
        ) : !list.data ? (
          <ListSkeleton label="Loading customers" />
        ) : contacts.length > 0 ? (
          <>
            <ul aria-label="Customers">
              {contacts.map((contact) => {
                const name = contactLabel(contact.name, contact.waId)
                const on = picked.has(contact.id)
                return (
                  <ListRow
                    key={contact.id}
                    href={`/dashboard/contacts/${contact.id}`}
                    active={pathname === `/dashboard/contacts/${contact.id}`}
                    picture={<ChatAvatar name={name} />}
                    title={name}
                    // An unnamed customer's title is already the number.
                    line={realName(contact.name) ? <span className="truncate tabular-nums">+{contact.waId}</span> : "No name yet"}
                    note={hasNote(contact) && <ContactNote contact={contact} />}
                    tick={
                      picking
                        ? {
                            on,
                            onChange: () =>
                              setPicked((prev) => {
                                const next = new Set(prev)
                                if (!next.delete(contact.id)) next.add(contact.id)
                                return next
                              }),
                          }
                        : undefined
                    }
                    menu={
                      <ListRowMenu label={`Actions for ${name}`} busy={actions.busyId === contact.id}>
                        {actions.menu(contact)}
                      </ListRowMenu>
                    }
                  />
                )
              })}
            </ul>
            {list.hasNextPage && (
              <ListMore
                loading={list.isFetching}
                failed={list.isFetchNextPageError}
                onMore={() => void list.fetchNextPage({ cancelRefetch: false })}
              />
            )}
          </>
        ) : filtered ? (
          <EmptyState
            plain
            icon={SearchX}
            title="No customers match"
            description="Try part of a name or a number."
            className="px-4 py-10"
            action={
              <Button variant="outline" size="sm" onClick={clear}>
                Show all customers
              </Button>
            }
          />
        ) : (
          <EmptyState
            plain
            icon={Users}
            title="No customers yet"
            description="Add your first customer or import a list from CSV."
            hint="Importing a list does not opt people in. Consent has to come from them."
            className="px-4 py-10"
            action={
              <>
                <Button variant="outline" onClick={() => openForm(null)}>
                  Add customer
                </Button>
                <Button variant="outline" onClick={() => setImporting(true)}>
                  Import CSV
                </Button>
              </>
            }
          />
        )}
      </ListPane>

      {actions.dialogs}
      {accountId && (
        <>
          <BulkTagDialog
            open={labelling !== null}
            onOpenChange={(open) => !open && setLabelling(null)}
            accountId={accountId}
            target={
              labelling === "picked"
                ? { kind: "selected", contactIds: [...picked] }
                : // The list's own filters, so the count confirmed is the set labelled.
                  { kind: "filtered", filters, total, scopeLabel: scope }
            }
            knownTags={(labels ?? []).map((l) => l.tag)}
            onComplete={() => {
              if (labelling === "picked") stopPicking()
              refresh()
            }}
          />
          <ManageTagsDialog
            open={managingLabels}
            onOpenChange={setManagingLabels}
            accountId={accountId}
            onChanged={() => {
              // A renamed or deleted label may be the one the list is filtered on.
              setLabel("")
              refresh()
            }}
            onShowContacts={(tag) => {
              setLabel(tag)
              setManagingLabels(false)
            }}
          />
          <CsvImportDialog
            open={importing}
            onOpenChange={setImporting}
            accountId={accountId}
            onImported={() => {
              refresh()
              void queryClient.invalidateQueries({ queryKey: ["contact-attribute-keys", accountId] })
            }}
          />
          <BulkConsentDialog
            open={recordingConsent}
            onOpenChange={setRecordingConsent}
            accountId={accountId}
            // The dialog pages through these to collect ids, and `matchingTotal` is this list's count.
            filters={{ ...filters, optedIn: false }}
            matchingTotal={total}
            scopeLabel={scope}
            onComplete={refresh}
          />
        </>
      )}
    </>
  )
}
