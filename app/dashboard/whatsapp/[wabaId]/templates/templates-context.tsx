"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation"
import { Pencil, Send, Sparkles, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { FixWhatsAppPermissionsDialog } from "@/components/fix-whatsapp-permissions-dialog"
import { ConfirmDelete } from "@/components/open-list"
import { TemplateFixDialog, canSuggestFix } from "@/components/templates/template-fix-dialog"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { useWhatsappTemplates } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { canEditTemplate, templateKey } from "@/lib/template-status"
import { ApiError, deleteWhatsappTemplate, type WhatsappTemplate } from "@/services/api"

/** What the editor starts from. */
export type TemplateDraft = Pick<WhatsappTemplate, "category" | "language" | "components"> & { name?: string }

/** A draft handed to the editor. A new `no` starts it again, and is never used twice, even after a reload. */
interface Writing {
  no: number
  /** "new", or the key of the template being changed. */
  target: string
  draft: TemplateDraft
}

function useTemplatesValue() {
  const router = useRouter()
  const pathname = usePathname()
  // The segment is named for the WABA but holds the account's id. The WABA is in the query.
  const { wabaId: accountId, templateId } = useParams<{ wabaId: string; templateId?: string }>()
  const wabaId = useSearchParams().get("wabaId") ?? ""

  // Polls itself while Meta still has a template under review, and stops once none is.
  const query = useWhatsappTemplates(accountId, wabaId, { pollWhile: (rows) => rows.some((t) => t.status === "PENDING") })
  const templates = query.data

  const [writing, setWriting] = useState<Writing | null>(null)
  // Handed over once. After leaving the editor its own draft is what counts, so
  // Back doesn't bring a submitted text up again as an unfinished one.
  useEffect(() => {
    if (!/\/(new|edit)$/.test(pathname)) setWriting(null)
  }, [pathname])
  const [fixing, setFixing] = useState<WhatsappTemplate | null>(null)
  const [deleting, setDeleting] = useState<WhatsappTemplate | null>(null)
  const [busyName, setBusyName] = useState<string | null>(null)

  // Meta error 100 means we have partner, not owner, access to this WABA. What
  // hit it is kept here and done again once the customer grants access.
  const [askingAccess, setAskingAccess] = useState(false)
  const retry = useRef<(() => void) | null>(null)
  const askForAccess = (again: () => void) => {
    retry.current = again
    setAskingAccess(true)
  }

  const base = `/dashboard/whatsapp/${encodeURIComponent(accountId)}/templates`
  const href = (path = "") => `${base}${path && `/${path}`}?wabaId=${encodeURIComponent(wabaId)}`
  const hrefOf = (template: WhatsappTemplate) => href(encodeURIComponent(templateKey(template)))
  const editPath = (template: WhatsappTemplate) => `${encodeURIComponent(templateKey(template))}/edit`

  /** Opens the editor on a draft. Already there, it only starts again. */
  const write = (draft: TemplateDraft | null, template?: WhatsappTemplate) => {
    const path = template ? editPath(template) : "new"
    const there = pathname === `${base}/${path}`
    // "New" pressed while writing one: what is typed stays.
    if (!draft && there) return
    setWriting(draft ? { no: Date.now(), target: template ? templateKey(template) : "new", draft } : null)
    if (!there) router.push(href(path))
  }

  const remove = async (name: string) => {
    setBusyName(name)
    try {
      await deleteWhatsappTemplate(name, accountId, wabaId)
      toast.success("Template deleted")
      // Every language of a name goes at once.
      // Asked of the address now: another may have been opened meanwhile.
      const openNow = window.location.pathname.slice(base.length + 1).split("/")[0]
      if (templates?.some((t) => t.name === name && encodeURIComponent(templateKey(t)) === openNow)) {
        router.push(href())
      }
      void query.refetch()
    } catch (err) {
      if (err instanceof ApiError && err.metaCode === 100) askForAccess(() => void remove(name))
      else toast.error(getErrorMessage(err) || "Failed to delete template")
    } finally {
      setBusyName(null)
    }
  }

  const menu = (template: WhatsappTemplate) => (
    <>
      {template.status === "APPROVED" && (
        <DropdownMenuItem asChild>
          <Link href="/dashboard/campaigns?new=1">
            <Send /> Use in a campaign
          </Link>
        </DropdownMenuItem>
      )}
      {canSuggestFix(template) && (
        <DropdownMenuItem onSelect={() => setFixing(template)}>
          <Sparkles /> Fix with AI
        </DropdownMenuItem>
      )}
      {canEditTemplate(template) && (
        <>
          <DropdownMenuItem onSelect={() => write(null, template)}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(template)}>
        <Trash2 /> Delete
      </DropdownMenuItem>
    </>
  )

  const dialogs = (
    <>
      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="This deletes the template on Meta's side, not just here, in every language it has. This can't be undone."
        onConfirm={() => deleting && void remove(deleting.name)}
        onClose={() => setDeleting(null)}
      />
      <TemplateFixDialog
        template={fixing}
        accountId={accountId}
        onClose={() => setFixing(null)}
        onResubmitted={() => {
          setFixing(null)
          void query.refetch()
        }}
        onEditFirst={(fixed) => {
          setFixing(null)
          write(fixed, fixed)
        }}
      />
      <FixWhatsAppPermissionsDialog
        open={askingAccess}
        onOpenChange={(open) => {
          if (!open) retry.current = null
          setAskingAccess(open)
        }}
        accountId={accountId}
        onGranted={() => {
          const again = retry.current
          retry.current = null
          again?.()
        }}
      />
    </>
  )

  return {
    accountId,
    wabaId,
    templates,
    failed: query.isError && !templates,
    refetch: query.refetch,
    href,
    hrefOf,
    write,
    writing,
    menu,
    fix: setFixing,
    busyName,
    askForAccess,
    dialogs,
    /** The template whose page is open. */
    open: templateId && templates?.find((t) => templateKey(t) === decodeURIComponent(templateId)),
  }
}

const TemplatesContext = createContext<ReturnType<typeof useTemplatesValue> | null>(null)

/** One WABA's templates, shared by the list and whatever is open beside it. */
export function TemplatesProvider({ children }: { children: ReactNode }) {
  const value = useTemplatesValue()
  return (
    <TemplatesContext.Provider value={value}>
      {children}
      {value.dialogs}
    </TemplatesContext.Provider>
  )
}

export function useTemplates() {
  const value = useContext(TemplatesContext)
  if (!value) throw new Error("useTemplates needs a TemplatesProvider")
  return value
}
