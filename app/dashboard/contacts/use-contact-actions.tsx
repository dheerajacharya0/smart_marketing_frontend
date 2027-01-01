"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Pencil, RotateCcw, Trash2, UserCheck, UserX } from "lucide-react"
import { toast } from "react-hot-toast"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { queryKeys, useContactTags } from "@/hooks/use-queries"
import { optedOutViaStop } from "@/lib/contact-consent"
import { contactLabel } from "@/lib/contact-name"
import { isUnreachable } from "@/lib/contact-reachability"
import { getErrorMessage } from "@/lib/errors"
import { deleteContact, markContactReachable, optInContact, optOutContact, type Contact } from "@/services/api"
import { ContactFormDialog } from "./contact-form-dialog"

const nameOf = (contact: Contact) => contactLabel(contact.name, contact.waId)

/** What can be done to one customer, the same from the list and from their own page. */
export function useContactActions(accountId: string | null, { onDeleted }: { onDeleted?: (contact: Contact) => void } = {}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: tags } = useContactTags(accountId)

  const [formOpen, setFormOpen] = useState(false)
  /** Null: a new customer. */
  const [editing, setEditing] = useState<Contact | null>(null)
  const openForm = (contact: Contact | null) => {
    setEditing(contact)
    setFormOpen(true)
  }
  const [deleting, setDeleting] = useState<Contact | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  /** Any edit can change the counts and the labels too, not only the row. */
  const refresh = () => {
    if (!accountId) return
    void queryClient.invalidateQueries({ queryKey: ["contacts", accountId] })
    void queryClient.invalidateQueries({ queryKey: ["contact", accountId] })
    void queryClient.invalidateQueries({ queryKey: queryKeys.contactTags(accountId) })
  }

  const run = async (contact: Contact, action: () => Promise<unknown>, done: string, failed: string) => {
    if (!accountId) return
    setBusyId(contact.id)
    try {
      await action()
      toast.success(done)
      return true
    } catch (err) {
      toast.error(getErrorMessage(err, failed))
    } finally {
      setBusyId(null)
    }
  }

  const setConsent = async (contact: Contact) => {
    if (!accountId) return
    const ok = contact.optedIn
      ? await run(contact, () => optOutContact(contact.id, accountId), `${nameOf(contact)} opted out`, "Failed to update opt-in status")
      : await run(contact, () => optInContact(contact.id, accountId), `${nameOf(contact)} opted in`, "Failed to update opt-in status")
    if (ok) refresh()
  }

  /** For a customer Meta couldn't reach: two more failures mark them again. */
  const includeAgain = async (contact: Contact) => {
    if (!accountId) return
    const done = `${nameOf(contact)} will be included in campaigns again`
    if (await run(contact, () => markContactReachable(contact.id, accountId), done, "Couldn't update the contact")) refresh()
  }

  const remove = async (contact: Contact) => {
    if (!accountId) return
    if (!(await run(contact, () => deleteContact(contact.id, accountId), "Contact deleted", "Failed to delete contact"))) return
    onDeleted?.(contact)
    // Where they are now: another customer may have been opened meanwhile.
    if (window.location.pathname === `/dashboard/contacts/${contact.id}`) router.push("/dashboard/contacts")
    // Going back to them asks again, rather than showing them as they were.
    void queryClient.invalidateQueries({ queryKey: queryKeys.contact(accountId, contact.id), refetchType: "none" })
    void queryClient.invalidateQueries({ queryKey: ["contacts", accountId] })
    void queryClient.invalidateQueries({ queryKey: queryKeys.contactTags(accountId) })
  }

  const menu = (contact: Contact) => (
    <>
      <DropdownMenuItem onSelect={() => openForm(contact)}>
        <Pencil />
        Edit
      </DropdownMenuItem>
      {/* Someone who texted STOP comes back only by texting START. */}
      <DropdownMenuItem disabled={optedOutViaStop(contact)} onSelect={() => void setConsent(contact)}>
        {contact.optedIn ? <UserX /> : <UserCheck />}
        {optedOutViaStop(contact) ? "Opted out by STOP" : contact.optedIn ? "Opt out" : "Opt in"}
      </DropdownMenuItem>
      {isUnreachable(contact) && (
        <DropdownMenuItem onSelect={() => void includeAgain(contact)}>
          <RotateCcw />
          Include in campaigns again
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(contact)}>
        <Trash2 />
        Delete
      </DropdownMenuItem>
    </>
  )

  const dialogs: ReactNode = (
    <>
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting ? nameOf(deleting) : "contact"}?</AlertDialogTitle>
            <AlertDialogDescription>This removes the contact permanently and can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && void remove(deleting)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {accountId && (
        <ContactFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          accountId={accountId}
          contact={editing}
          onSaved={refresh}
          knownTags={tags?.map((t) => t.tag)}
        />
      )}
    </>
  )

  return { busyId, menu, dialogs, refresh, openForm }
}
