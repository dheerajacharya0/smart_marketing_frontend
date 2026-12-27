"use client"

import { reportSilent, swallow } from "@/lib/observability"
import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { getErrorMessage } from "@/lib/errors"
import {
  FileUp,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  ShieldCheck,
  Tag,
  TriangleAlert,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DataTable, type Column } from "@/components/data-table"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Explain } from "@/components/explain"
import { toast } from "react-hot-toast"
import {
  getUserDataFromCookie,
  getActiveWhatsappContext,
  getFacebookAccounts,
  listContacts,
  listContactTags,
  deleteContact,
  optInContact,
  optOutContact,
  markContactReachable,
  type Contact,
  type ContactTag,
} from "@/services/api"
import { PageHeader } from "@/components/page-header"
import { EmptyState } from "@/components/empty-state"
import { SavedGroups } from "@/components/customer/saved-groups"
import { InsightBanner } from "@/components/insight-banner"
import { BulkConsentDialog } from "@/components/contacts/bulk-consent-dialog"
import { CONTACTS_PAGE_SIZE, useContacts } from "@/hooks/use-queries"
import { contactLabel, realName } from "@/lib/contact-name"
import { contactsInsight, type ContactsInsightInput } from "@/lib/insights"
import { CONSENT_STATE_LABELS, consentState, optStatusTooltip, optedOutViaStop } from "@/lib/contact-consent"
import { ConsentBadge } from "@/components/contacts/consent-badge"
import { UnreachableBadge } from "@/components/contacts/unreachable-badge"
import { isUnreachable, unreachableExplanation } from "@/lib/contact-reachability"
import { cn } from "@/lib/utils"
import { ContactFormDialog } from "./contact-form-dialog"
import { BulkTagDialog } from "@/components/contacts/bulk-tag-dialog"
import { ManageTagsDialog } from "@/components/contacts/manage-tags-dialog"
import { CsvImportDialog } from "./csv-import-dialog"

// Shared with the nav prefetcher so a hover warms the exact key this page reads.
const PAGE_SIZE = CONTACTS_PAGE_SIZE

type OptedFilter = "all" | "in" | "out"

/** Two letters for the phone list's avatar: initials, or the number's last two digits. */
function contactInitials(contact: { name?: string | null; waId: string }) {
  const words = (contact.name ?? "").trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return contact.waId.slice(-2)
  return words
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("")
}

export default function ContactsPage() {
  const router = useRouter()
  const [accountId, setAccountId] = useState<string | null>(null)
  /** Why there's no account, once we know — null while still resolving. */
  const [accountBlocked, setAccountBlocked] = useState<
    "signed-out" | "none-linked" | "lookup-failed" | null
  >(null)

  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [optedFilter, setOptedFilter] = useState<OptedFilter>("all")
  // "" = every contact. A tag is how a campaign's labels are read back: "who
  // got yesterday's broadcast" is the contacts carrying its label.
  const [tagFilter, setTagFilter] = useState("")
  const [knownTags, setKnownTags] = useState<ContactTag[]>([])
  const [showBulkConsent, setShowBulkConsent] = useState(false)
  // Bumped by fetchContacts to re-run the account-wide read below (reach
  // counts and the tag list), which would otherwise go stale after an edit.
  const [reachNonce, setReachNonce] = useState(0)
  const [offset, setOffset] = useState(0)

  const [showForm, setShowForm] = useState(false)
  const [editingContact, setEditingContact] = useState<Contact | null>(null)
  const [showImport, setShowImport] = useState(false)
  const [showManageTags, setShowManageTags] = useState(false)
  // What the bulk-tag dialog acts on: the ticked rows, or the filtered list.
  const [bulkTagTarget, setBulkTagTarget] = useState<"selected" | "filtered" | null>(null)
  // Ticked rows, by contact id. Kept across pages and filters, so a selection
  // can be built up from several searches before tagging it.
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Shown when "Tag contacts" is pressed with nothing to tag yet: says how to
  // pick people, and makes the row checkboxes pulse so they are found.
  const [showTagHint, setShowTagHint] = useState(false)
  useEffect(() => {
    if (selected.size > 0) setShowTagHint(false)
  }, [selected])
  const [busyContactId, setBusyContactId] = useState<string | null>(null)
  // The phone list's "Delete" lives in a menu, which closes before a confirm
  // could open inside it — so the confirm is one dialog at page level.
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null)
  const [reach, setReach] = useState<ContactsInsightInput | null>(null)
  const [consentConfirmContact, setConsentConfirmContact] = useState<Contact | null>(null)

  // Deep links from the command palette (?new=1, ?import=1), from the
  // campaign wizard's blocked audience step (?opted=out, which lands on the
  // view where consent can be recorded) and from a campaign's labels (?tag=).
  // Read off window.location instead of useSearchParams — this page has no
  // Suspense boundary, and useSearchParams without one breaks the production
  // build.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get("new") === "1") setShowForm(true)
    if (params.get("import") === "1") setShowImport(true)
    const opted = params.get("opted")
    if (opted === "out" || opted === "in") setOptedFilter(opted)
    const tag = params.get("tag")?.trim().toLowerCase()
    if (tag) setTagFilter(tag)
    if (params.has("new") || params.has("import") || params.has("opted") || params.has("tag")) {
      window.history.replaceState(null, "", "/dashboard/contacts")
    }
  }, [])

  // Resolve the current account: active WhatsApp context first, otherwise
  // fall back to the first linked Facebook account (contacts don't require a
  // registered phone number, just an account).
  useEffect(() => {
    const init = async () => {
      const user = getUserDataFromCookie()
      // Every exit from here leaves `accountId` null, which disables Add
      // Contact and Import CSV. Record *why*, because "no account linked yet"
      // and "the lookup failed" are the same dead buttons otherwise, and the
      // second one looks like the feature is broken.
      if (!user?.id) {
        setAccountBlocked("signed-out")
        return
      }
      try {
        const ctx = await getActiveWhatsappContext()
        if (ctx) {
          setAccountId(ctx.accountId)
          return
        }
        const accounts = await getFacebookAccounts()
        const fbAccount = (accounts || []).find((a) => a.type === "facebook")
        if (fbAccount) {
          setAccountId(fbAccount.id)
          return
        }
        setAccountBlocked("none-linked")
      } catch (err) {
        reportSilent(err, { source: "app/dashboard/contacts/page.tsx", step: "resolve-account" })
        setAccountBlocked("lookup-failed")
      }
    }
    init()
  }, [])

  // Debounce search input (300ms) and reset to page 1 on change
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setOffset(0)
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  // The filters are the cache key, so paging back to a page already fetched is
  // served from cache instead of re-requesting it.
  const contactFilters = useMemo(
    () => ({
      search: search || undefined,
      optedIn: optedFilter === "all" ? undefined : optedFilter === "in",
      tag: tagFilter || undefined,
      limit: PAGE_SIZE,
      offset,
    }),
    [search, optedFilter, tagFilter, offset],
  )
  const { data, isLoading, error, refetch } = useContacts(accountId, contactFilters)
  const contacts: Contact[] = useMemo(
    () => (Array.isArray(data?.items) ? data.items : []),
    [data],
  )
  const total = data?.total ?? 0

  // Phone list: pages gather as you scroll instead of replacing each other.
  // A page that comes back again (a refetch after opting someone in) updates
  // its rows in place, so a gathered row is never staler than the table's.
  // Page one starts over, which is also what every filter change resets to.
  const [gathered, setGathered] = useState<Contact[]>([])
  useEffect(() => {
    if (!data) return
    setGathered((prev) => {
      if (offset === 0) return contacts
      const fresh = new Map(contacts.map((contact) => [contact.id, contact]))
      const merged = prev.map((contact) => fresh.get(contact.id) ?? contact)
      const known = new Set(prev.map((contact) => contact.id))
      return [...merged, ...contacts.filter((contact) => !known.has(contact.id))]
    })
  }, [data, contacts, offset])
  const loadMore = useCallback(() => {
    setOffset((current) => current + PAGE_SIZE)
  }, [])
  const loadError = error ? getErrorMessage(error, "Failed to load contacts") : null

  // Every edit here (save, import, delete, opt in/out, consent) can change the
  // account-wide counts and the tag list, not just the rows on screen: a tag
  // added in the form must show up in the tag filter straight away.
  const fetchContacts = useCallback(() => {
    refetch()
    setReachNonce((n) => n + 1)
  }, [refetch])

  // Account-wide counts for the insight banner, and the tag filter's list. `total` above follows the
  // current filter, so it can't answer "how much of the list is unreachable" —
  // these are two `limit: 1` reads for their `total`, fired once per account
  // rather than on every search keystroke.
  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    Promise.all([
      listContacts(accountId, { limit: 1 }),
      listContacts(accountId, { optedIn: true, limit: 1 }),
      listContactTags(accountId).catch(() => []),
    ])
      .then(([all, optedIn, tags]) => {
        if (cancelled) return
        if (Array.isArray(tags)) setKnownTags(tags)
        setReach({
          total: all.total ?? 0,
          optedInTotal: optedIn.total ?? 0,
          hasTags: Array.isArray(tags) ? tags.length > 0 : undefined,
        })
      })
      // A missing count means no banner, which is the correct failure: the
      // list itself is on screen and unaffected.
      .catch(swallow("app/dashboard/contacts/page.tsx"))
    return () => {
      cancelled = true
    }
  }, [accountId, reachNonce])

  const insight = useMemo(() => (reach ? contactsInsight(reach) : null), [reach])

  const performToggleOptIn = async (contact: Contact) => {
    if (!accountId) return
    setBusyContactId(contact.id)
    try {
      if (contact.optedIn) {
        await optOutContact(contact.id, accountId)
        toast.success(`${contact.name || contact.waId} opted out`)
      } else {
        await optInContact(contact.id, accountId)
        toast.success(`${contact.name || contact.waId} opted in`)
      }
      fetchContacts()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to update opt-in status")
    } finally {
      setBusyContactId(null)
    }
  }

  // "Try again" on a contact Meta couldn't reach: campaigns and drips include
  // them again; two more failures mark them again.
  const handleMarkReachable = async (contact: Contact) => {
    if (!accountId) return
    setBusyContactId(contact.id)
    try {
      await markContactReachable(contact.id, accountId)
      toast.success(`${contact.name || contact.waId} will be included in campaigns again`)
      fetchContacts()
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't update the contact"))
    } finally {
      setBusyContactId(null)
    }
  }

  const handleToggleOptIn = (contact: Contact) => {
    // STOP unsubscribes need an explicit consent confirmation before re-opt-in
    if (optedOutViaStop(contact)) {
      setConsentConfirmContact(contact)
      return
    }
    performToggleOptIn(contact)
  }

  const handleDelete = async (contact: Contact) => {
    if (!accountId) return
    setBusyContactId(contact.id)
    try {
      await deleteContact(contact.id, accountId)
      toast.success("Contact deleted")
      setGathered((prev) => prev.filter((row) => row.id !== contact.id))
      setSelected((prev) => {
        if (!prev.has(contact.id)) return prev
        const next = new Set(prev)
        next.delete(contact.id)
        return next
      })
      // If this was the only row on the last page, step back a page
      if (contacts.length === 1 && offset > 0) {
        setOffset(offset - PAGE_SIZE)
      } else {
        fetchContacts()
      }
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to delete contact")
    } finally {
      setBusyContactId(null)
    }
  }

  const openCreate = () => {
    setEditingContact(null)
    setShowForm(true)
  }

  const openEdit = (contact: Contact) => {
    setEditingContact(contact)
    setShowForm(true)
  }

  const formatPhone = (waId: string) => `+${waId}`
  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })

  const hasFilters = !!search || optedFilter !== "all" || !!tagFilter
  const showEmptyState = !isLoading && accountId && total === 0 && !hasFilters

  // Columns carry their own mobile role, so the same definition renders as a
  // table on desktop and as cards on a phone — see components/data-table.tsx.
  const columns: Column<Contact>[] = [
    {
      key: "name",
      header: "Name",
      card: "title",
      sortValue: (c) => contactLabel(c.name, c.waId),
      cell: (contact) => (
        // The row and the phone card both open the profile now; this stays a
        // real link so it keeps middle-click, "open in new tab" and a visible
        // target. On a phone it was the *only* way in, at 18px tall — under
        // the 24px minimum — because the card carried no handler of its own.
        <Link
          href={`/dashboard/contacts/${contact.id}`}
          className="font-medium underline-offset-4 hover:underline"
        >
          {realName(contact.name) ?? (
            <span className="text-muted-foreground">{formatPhone(contact.waId)}</span>
          )}
        </Link>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      card: "meta",
      sortValue: (c) => c.waId,
      className: "whitespace-nowrap",
      cell: (contact) => <span className="font-mono text-sm">{formatPhone(contact.waId)}</span>,
      // An unnamed contact's title is already the number; don't say it twice.
      cardCell: (contact) =>
        realName(contact.name) || isUnreachable(contact) ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            {realName(contact.name) && <span className="font-mono">{formatPhone(contact.waId)}</span>}
            <UnreachableBadge contact={contact} />
          </span>
        ) : null,
    },
    {
      key: "tags",
      header: "Tags",
      className: "hide-on-lg",
      cardCell: (contact) =>
        (contact.tags || []).length === 0 ? null : (
          <div className="flex flex-wrap gap-1">
            {(contact.tags || []).map((tag) => (
              <Badge key={tag} variant="outline" className="px-1.5 py-0 text-xs">
                {tag}
              </Badge>
            ))}
          </div>
        ),
      cell: (contact) =>
        (contact.tags || []).length === 0 ? (
          <span className="text-sm text-muted-foreground">-</span>
        ) : (
          <div className="flex max-w-48 flex-wrap gap-1">
            {(contact.tags || []).map((tag) => (
              <Badge key={tag} variant="outline" className="text-xs">
                {tag}
              </Badge>
            ))}
          </div>
        ),
    },
    {
      key: "status",
      header: (
        <>
          Status <Explain term="opt-in" />
        </>
      ),
      cardLabel: "Status",
      // The phone list shows this as the dot on the avatar instead.
      card: "hidden",
      sortValue: (c) => (c.optedIn ? 0 : 1),
      cell: (contact) => (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex cursor-help">
                <ConsentBadge contact={contact} />
              </span>
            </TooltipTrigger>
            <TooltipContent>{optStatusTooltip(contact)}</TooltipContent>
          </Tooltip>
          {isUnreachable(contact) && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="ml-1 inline-flex cursor-help">
                  <UnreachableBadge contact={contact} />
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">{unreachableExplanation(contact)}</TooltipContent>
            </Tooltip>
          )}
        </TooltipProvider>
      ),
    },
    {
      key: "added",
      header: "Added",
      sortValue: (c) => c.createdAt,
      className: "whitespace-nowrap hide-on-md",
      card: "hidden",
      cell: (contact) => (
        <span className="text-sm text-muted-foreground">{formatDate(contact.createdAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      // Three icon buttons per row made each phone card as tall as a paragraph;
      // the phone list gets the same actions in one menu ("menu" below).
      card: "hidden",
      cell: (contact) => (
        // The row/card opens the profile, so every control in here has to
        // stop the click before it reaches that handler — including the
        // confirm dialog, which Radix portals but React still bubbles
        // through this subtree. Same guard the segments list uses.
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            title={
              optedOutViaStop(contact)
                ? "This contact unsubscribed by texting STOP. They must text START to re-subscribe."
                : contact.optedIn
                  ? "Opt out"
                  : "Opt in"
            }
            disabled={busyContactId === contact.id}
            className={optedOutViaStop(contact) ? "opacity-50" : undefined}
            onClick={() => handleToggleOptIn(contact)}
          >
            {busyContactId === contact.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : contact.optedIn ? (
              <UserX className="h-3.5 w-3.5" />
            ) : (
              <UserCheck className="h-3.5 w-3.5" />
            )}
          </Button>
          <Button variant="ghost" size="sm" title="Edit" onClick={() => openEdit(contact)}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                title="Delete"
                disabled={busyContactId === contact.id}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {contact.name || formatPhone(contact.waId)}?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the contact permanently and can't be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => handleDelete(contact)}>Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ),
    },
    {
      key: "menu",
      header: "",
      // Phone list only: the table has the "actions" column above.
      className: "hidden",
      card: "actions",
      cell: (contact) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${contact.name || formatPhone(contact.waId)}`}
              disabled={busyContactId === contact.id}
            >
              {busyContactId === contact.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MoreHorizontal className="h-4 w-4" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => openEdit(contact)}>
              <Pencil className="mr-2 h-4 w-4" />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={optedOutViaStop(contact)}
              onSelect={() => handleToggleOptIn(contact)}
            >
              {contact.optedIn ? (
                <UserX className="mr-2 h-4 w-4" />
              ) : (
                <UserCheck className="mr-2 h-4 w-4" />
              )}
              {optedOutViaStop(contact) ? "Opted out by STOP" : contact.optedIn ? "Opt out" : "Opt in"}
            </DropdownMenuItem>
            {isUnreachable(contact) && (
              <DropdownMenuItem onSelect={() => handleMarkReachable(contact)}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Include in campaigns again
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={() => setDeleteTarget(contact)}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ]

  // Both header buttons are dead without an account, so the hover text has to
  // say which kind of dead it is.
  const blockedReason = accountId
    ? undefined
    : accountBlocked === "lookup-failed"
      ? "Couldn't check your linked accounts. Reload the page."
      : accountBlocked === "signed-out"
        ? "Your session expired. Sign in again."
        : accountBlocked === "none-linked"
          ? "Link a WhatsApp Business or Facebook account first."
          : "Checking your linked accounts…"

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description={total > 0 ? `${total.toLocaleString()} ${total === 1 ? "person" : "people"} in this list.` : "Everyone you can message."}
        actions={
          <>
            <Button className="h-11 flex-1 sm:h-10 sm:flex-none" onClick={openCreate} disabled={!accountId} title={blockedReason}>
              <Plus /> Add customer
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1 sm:h-10 sm:flex-none"
              onClick={() => setShowImport(true)}
              disabled={!accountId}
              title={blockedReason}
            >
              <FileUp /> Import
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-11 w-11 sm:h-10 sm:w-auto sm:px-4"
              onClick={() => setShowManageTags(true)}
              disabled={!accountId}
              title={blockedReason ?? "Manage tags"}
            >
              <Tag /> <span className="sr-only sm:not-sr-only">Manage tags</span>
            </Button>
          </>
        }
      />

      <SavedGroups accountId={accountId} />

      <InsightBanner insight={insight} />

      <Card variant="minimal">
        <CardContent className="p-0">
          {showEmptyState ? (
            <EmptyState
              icon={Users}
              title="No customers yet"
              description="Add your first customer or import an existing list from CSV."
              action={
                <>
                  <Button onClick={openCreate}>
                    <Plus /> Add customer
                  </Button>
                  <Button variant="outline" onClick={() => setShowImport(true)}>
                    <FileUp className="mr-2 h-4 w-4" /> Import CSV
                  </Button>
                </>
              }
              hint="You can only message people who opted in. Importing a list does not opt them in. Consent has to come from them."
            />
          ) : (
            <DataTable
              columns={columns}
              rows={contacts}
              getRowKey={(contact) => contact.id}
              onRowClick={(contact) => router.push(`/dashboard/contacts/${contact.id}`)}
              selection={{
                selected,
                onChange: setSelected,
                rowLabel: (contact) => contact.name || formatPhone(contact.waId),
                highlight: showTagHint,
              }}
              mobileLayout="list"
              mobileLeading={(contact) => (
                <span className="relative block">
                  <span
                    aria-hidden
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold",
                      contact.optedIn ? "bg-primary-soft text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {contactInitials(contact)}
                  </span>
                  {/* Consent as a presence dot: green opted in, amber no consent
                      on record, grey opted out. */}
                  <span
                    className={cn(
                      "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-card",
                      { in: "bg-success", none: "bg-warning", out: "bg-muted-foreground/50" }[consentState(contact)],
                    )}
                    title={CONSENT_STATE_LABELS[consentState(contact)]}
                  >
                    <span className="sr-only">{CONSENT_STATE_LABELS[consentState(contact)]}</span>
                  </span>
                </span>
              )}
              isLoading={isLoading}
              skeletonRows={6}
              error={
                loadError ? (
                  <EmptyState
                    plain
                    icon={Users}
                    title="Couldn't load your contacts"
                    description={`${loadError}. Nobody has been removed. This is a problem reading the list.`}
                    action={
                      <Button variant="outline" onClick={fetchContacts}>
                        Try again
                      </Button>
                    }
                  />
                ) : undefined
              }
              // The list is paged server-side, so client-side sorting would
              // only reorder the twenty rows currently on screen.
              disableSorting
              toolbar={
                <div className="space-y-2">
                  {selected.size > 0 ? (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary-soft/40 px-3 py-2 text-sm">
                      <span className="font-medium">{selected.size.toLocaleString()} selected</span>
                      <span className="text-xs text-muted-foreground">
                        Keep ticking on other pages or searches. The selection stays.
                      </span>
                      <div className="ml-auto flex gap-2">
                        <Button size="sm" onClick={() => setBulkTagTarget("selected")}>
                          <Tag className="mr-2 h-4 w-4" /> Tag selected
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                          Clear
                        </Button>
                      </div>
                    </div>
                  ) : (
                    showTagHint && (
                      <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary-soft/40 px-3 py-2 text-sm">
                        <Tag className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <p className="flex-1">
                          <span className="font-medium">Pick who to tag.</span> Tick the boxes next to the
                          contacts you want, then press <span className="font-medium">Tag selected</span>.
                          Or search or filter the list first to tag everyone it shows.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowTagHint(false)}
                          className="shrink-0 text-muted-foreground hover:text-foreground"
                          aria-label="Dismiss"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )
                  )}
                <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-row">
                  <div className="relative col-span-2 min-w-0 flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search by name or phone…"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      className="pl-9"
                      autoComplete="off"
                    />
                  </div>
                  <Select
                    value={optedFilter}
                    onValueChange={(v) => {
                      setOptedFilter(v as OptedFilter)
                      setOffset(0)
                    }}
                  >
                    <SelectTrigger className="w-full lg:w-44 lg:shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All contacts</SelectItem>
                      <SelectItem value="in">Opted in</SelectItem>
                      {/* optedIn=false: both "no consent" and "opted out". */}
                      <SelectItem value="out">Not opted in</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select
                    value={tagFilter || "__all"}
                    onValueChange={(v) => {
                      setTagFilter(v === "__all" ? "" : v)
                      setOffset(0)
                    }}
                  >
                    <SelectTrigger className="w-full lg:w-52 lg:shrink-0" aria-label="Filter by tag">
                      {/* SelectTrigger is itself `justify-between`: with a
                          leading icon as a second, separate child alongside
                          SelectValue, that spread the value across 3 items
                          instead of 2, pulling it away from the icon toward
                          the middle instead of sitting flush beside it.
                          Grouping icon+value keeps the trigger's own layout
                          back to its normal two things — the group, and the
                          chevron. A `div`, not a `span`: the trigger's own
                          `[&>span]:line-clamp-1` targets direct-child spans
                          for truncation, and matching it here collapses the
                          group into a vertical webkit box instead of a row
                          (confirmed — first attempt used a span and broke
                          this exact way; a div doesn't match the selector,
                          `truncate` on SelectValue below replaces the
                          clamp). */}
                      <div className="flex min-w-0 items-center gap-2">
                        <Tag className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <SelectValue placeholder="All tags" className="truncate" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all">All tags</SelectItem>
                      {/* A tag from a deep link may not be in the list yet, or
                          may be carried by nobody any more — still selectable,
                          so the filter shows what it is filtering on. */}
                      {tagFilter && !knownTags.some((t) => t.tag === tagFilter) && (
                        <SelectItem value={tagFilter}>{tagFilter}</SelectItem>
                      )}
                      {knownTags.map((t) => (
                        <SelectItem key={t.tag} value={t.tag}>
                          {t.tag}{" "}
                          <span className="text-muted-foreground">({t.count.toLocaleString()})</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {/* One tagging button, always in the same place, so people
                      find it before they know about the checkboxes. It tags the
                      ticked rows; with none ticked, everyone a filtered list
                      shows (the same set the server re-derives from these
                      filters); with neither, it explains how to pick people.
                      Never "everyone" unfiltered: one click would tag the whole
                      account by accident. */}
                  {total > 0 && (
                    <Button
                      variant={selected.size > 0 ? "default" : "outline"}
                      // justify-start: this sits directly under two Selects
                      // (value left, chevron right) in the same full-width
                      // stacked column below `lg`. The button's own default
                      // center-justified content isn't wrong on its own —
                      // it's how every other button in the app is laid out —
                      // but centered under two left-aligned rows reads as a
                      // crooked stack rather than three aligned controls.
                      // px-3 lg:px-4: same reasoning — Button's default px-4
                      // sits 4px right of SelectTrigger's own px-3, so the
                      // icon above it doesn't line up left-edge to left-edge
                      // while stacked; back to the button's normal px-4 once
                      // it's a standalone control in the row layout at lg.
                      className="col-span-2 shrink-0 justify-start px-3 lg:justify-center lg:px-4"
                      onClick={() => {
                        if (selected.size > 0) setBulkTagTarget("selected")
                        else if (hasFilters) setBulkTagTarget("filtered")
                        else setShowTagHint(true)
                      }}
                    >
                      <Tag className="mr-2 h-4 w-4" />
                      {selected.size > 0 ? "Tag selected" : hasFilters ? "Tag these" : "Tag contacts"}
                      {(selected.size > 0 || hasFilters) && (
                        <span className={cn("ml-1", selected.size > 0 ? "opacity-80" : "text-muted-foreground")}>
                          ({(selected.size > 0 ? selected.size : total).toLocaleString()})
                        </span>
                      )}
                    </Button>
                  )}
                  {/* Only offered against an explicitly opted-out view. Scoping
                      it to whatever filter happens to be active would let "all
                      contacts" mean "opt everyone in", which is the exact
                      mistake this flow exists to make hard. */}
                  {optedFilter === "out" && total > 0 && (
                    <Button
                      variant="outline"
                      className="shrink-0"
                      onClick={() => setShowBulkConsent(true)}
                    >
                      <ShieldCheck className="mr-2 h-4 w-4" />
                      Record consent
                      <span className="ml-1 text-muted-foreground">({total.toLocaleString()})</span>
                    </Button>
                  )}
                </div>
                </div>
              }
              empty={
                !accountId ? (
                  accountBlocked === "lookup-failed" ? (
                    <EmptyState
                      plain
                      icon={TriangleAlert}
                      title="Couldn't check your linked accounts"
                      description="Contacts need an account to belong to, and that lookup failed, so adding and importing are switched off. This is a connection problem, not a missing account."
                      action={
                        <Button variant="outline" onClick={() => window.location.reload()}>
                          Reload
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      plain
                      icon={Users}
                      title="No connected account yet"
                      description="Link a Facebook or WhatsApp Business account before adding contacts."
                      action={
                        <Button asChild>
                          <Link href="/dashboard/whatsapp/new">Connect an account</Link>
                        </Button>
                      }
                    />
                  )
                ) : (
                  <EmptyState
                    plain
                    icon={Search}
                    title="No contacts match your filters"
                    description="Try a different search term, or clear the opt-in and tag filters."
                    action={
                      <Button
                        variant="outline"
                        onClick={() => {
                          setSearchInput("")
                          setOptedFilter("all")
                          setTagFilter("")
                          setOffset(0)
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                  />
                )
              }
              mobileInfinite={{
                rows: gathered,
                hasMore: gathered.length < total,
                loadingMore: isLoading && offset > 0,
                onLoadMore: loadMore,
              }}
              pagination={{
                offset,
                pageSize: PAGE_SIZE,
                total,
                onOffsetChange: setOffset,
                noun: "contact",
              }}
            />
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={!!consentConfirmContact}
        onOpenChange={(open) => {
          if (!open) setConsentConfirmContact(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Re-subscribe {consentConfirmContact?.name || consentConfirmContact?.waId}?</AlertDialogTitle>
            <AlertDialogDescription>
              This contact unsubscribed by texting STOP. They must text START to re-subscribe. Manually
              opting them back in against their explicit request is a compliance risk. Only continue if
              they have given you consent outside WhatsApp.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const contact = consentConfirmContact
                setConsentConfirmContact(null)
                if (contact) performToggleOptIn(contact)
              }}
            >
              I have their consent: opt in
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget ? deleteTarget.name || formatPhone(deleteTarget.waId) : "contact"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This removes the contact permanently and can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteTarget) handleDelete(deleteTarget)
                setDeleteTarget(null)
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {accountId && (
        <>
          <ContactFormDialog
            open={showForm}
            onOpenChange={setShowForm}
            accountId={accountId}
            contact={editingContact}
            onSaved={fetchContacts}
            knownTags={knownTags.map((t) => t.tag)}
          />
          <BulkTagDialog
            open={bulkTagTarget !== null}
            onOpenChange={(open) => !open && setBulkTagTarget(null)}
            accountId={accountId}
            target={
              bulkTagTarget === "selected"
                ? { kind: "selected", contactIds: [...selected] }
                : {
                    kind: "filtered",
                    // The list's own filters, so the count confirmed is the set tagged.
                    filters: {
                      search: search || undefined,
                      optedIn: optedFilter === "all" ? undefined : optedFilter === "in",
                      tag: tagFilter || undefined,
                    },
                    total,
                    scopeLabel: [
                      optedFilter === "in" ? "opted in" : optedFilter === "out" ? "opted out" : "",
                      tagFilter && `tagged “${tagFilter}”`,
                      search && `matching “${search}”`,
                    ]
                      .filter(Boolean)
                      .join(", "),
                  }
            }
            knownTags={knownTags.map((t) => t.tag)}
            onComplete={() => {
              if (bulkTagTarget === "selected") setSelected(new Set())
              fetchContacts()
            }}
          />
          <ManageTagsDialog
            open={showManageTags}
            onOpenChange={setShowManageTags}
            accountId={accountId}
            onChanged={() => {
              // A renamed or deleted tag may be the one the list is filtered on.
              setTagFilter("")
              setOffset(0)
              fetchContacts()
            }}
            onShowContacts={(tag) => {
              setTagFilter(tag)
              setOffset(0)
              setShowManageTags(false)
            }}
          />
          <CsvImportDialog
            open={showImport}
            onOpenChange={setShowImport}
            accountId={accountId}
            onImported={fetchContacts}
          />
          <BulkConsentDialog
            open={showBulkConsent}
            onOpenChange={setShowBulkConsent}
            accountId={accountId}
            // Must be the list's own filters: the dialog pages through them to
            // collect ids, and `matchingTotal` is this list's count.
            filters={{ search: search || undefined, optedIn: false, tag: tagFilter || undefined }}
            matchingTotal={total}
            scopeLabel={[
              "opted out",
              tagFilter && `tagged “${tagFilter}”`,
              search && `matching “${search}”`,
            ]
              .filter(Boolean)
              .join(", ")}
            onComplete={() => {
              // Also re-reads the account-wide reach counts behind the banner —
              // without that the page still claims everyone is unreachable
              // right after fixing it.
              fetchContacts()
            }}
          />
        </>
      )}
    </div>
  )
}
