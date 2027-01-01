"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { FileStack, PencilLine, SearchX } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { EmptyState } from "@/components/empty-state"
import { ListIcon, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut } from "@/components/list-pane"
import { listGate } from "@/components/number-gates"
import { Button } from "@/components/ui/button"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFormDraftIds } from "@/hooks/use-form-draft"
import { useWhatsappFlows } from "@/hooks/use-queries"
import { formDraftId } from "@/lib/form-drafts"
import { formOutline } from "@/lib/form-outline"
import { cn } from "@/lib/utils"
import type { WhatsappFlow } from "@/services/api"
import { categoryNames, formStatus } from "./form-status"
import { useFormActions } from "./use-form-actions"

/** "Name, Date and 2 more" */
function asks(form: WhatsappFlow): string {
  const fields = formOutline(form.definition)?.fields.map((f) => f.label)
  if (!fields) return "No design yet"
  if (fields.length === 0) return "Asks nothing"
  return `Asks ${fields.slice(0, 2).join(", ")}${fields.length > 2 ? ` and ${fields.length - 2} more` : ""}`
}

/** Every form. Lives in the layout, so scroll and search stay while forms open beside it. */
export function FormSidebar() {
  const pathname = usePathname()
  const number = useActiveNumber()
  const { accountId, wabaId } = number.active ?? {}
  const { data, error, refetch } = useWhatsappFlows(accountId)
  const actions = useFormActions(accountId)
  const drafts = useFormDraftIds()
  const [query, setQuery] = useState("")

  // All of the account's come back, but only numbers of the same WhatsApp
  // Business account can send one.
  const forms = Array.isArray(data) ? data.filter((f) => !wabaId || f.wabaId === wabaId) : undefined
  const wanted = query.trim().toLowerCase()
  const shown = (forms ?? []).filter((f) => `${f.name} ${categoryNames(f.categories)}`.toLowerCase().includes(wanted))
  const gate = listGate({
    number,
    read: { data: forms, error, retry: refetch },
    icon: FileStack,
    things: "forms",
    meanwhile: "They keep working in WhatsApp.",
  })

  return (
    <>
      <h1 className="sr-only">Forms</h1>
      <ListPane
        top={
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <ListSearch label="Search forms" placeholder="Search forms" value={query} onChange={setQuery} />
            <ListNew
              label="New form"
              href="/dashboard/whatsapp-flows/new"
              disabledReason={number.active ? undefined : "Connect a WhatsApp number first"}
            />
          </div>
        }
      >
        {!wanted && wabaId && drafts.has(formDraftId(wabaId)) && (
          <ListShortcut
            icon={PencilLine}
            href="/dashboard/whatsapp-flows/new"
            active={pathname === "/dashboard/whatsapp-flows/new"}
          >
            Unfinished form
          </ListShortcut>
        )}
        {gate ??
          (shown.length > 0 ? (
            <>
              <ul aria-label="Your forms">
                {shown.map((form) => {
                  const status = formStatus(form.status)
                  return (
                    <ListRow
                      key={form.id}
                      href={`/dashboard/whatsapp-flows/${form.id}`}
                      active={pathname.startsWith(`/dashboard/whatsapp-flows/${form.id}`)}
                      picture={<ListIcon icon={FileStack} className={form.status === "DEPRECATED" ? "opacity-50" : undefined} />}
                      title={form.name}
                      line={<span className="truncate">{asks(form)}</span>}
                      note={
                        <>
                          {drafts.has(formDraftId(form.wabaId, form.id)) && (
                            <span className="text-primary-emphasis">Design not uploaded, </span>
                          )}
                          <span className={cn(status.tone)}>{status.label}</span>, {categoryNames(form.categories).toLowerCase()}
                        </>
                      }
                      menu={
                        <ListRowMenu label={`Actions for ${form.name}`} busy={actions.busyId === form.id}>
                          {actions.menu(form)}
                        </ListRowMenu>
                      }
                    />
                  )
                })}
              </ul>
              {!wanted && (
                <p className="p-4 text-center text-xs text-foreground-secondary">
                  Meta can slow or block a form without telling us. Check with Meta if one stops working.
                </p>
              )}
            </>
          ) : wanted ? (
            <EmptyState
              plain
              icon={SearchX}
              title="No forms match"
              description="Try part of its name, or what it is for."
              className="px-4 py-10"
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  Show all forms
                </Button>
              }
            />
          ) : (
            <EmptyState
              plain
              icon={FileStack}
              title="No forms yet"
              description="Create one, upload its design, then publish it to Meta before sending."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/whatsapp-flows/new">New form</Link>
                </Button>
              }
            />
          ))}
        <AutomationPickerNote current="form" className="border-t border-border-subtle px-4 py-4 lg:hidden" />
      </ListPane>
      {actions.dialogs}
    </>
  )
}
