"use client"

import { useState } from "react"
import { usePathname } from "next/navigation"
import { FileText, PencilLine, SearchX } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { Chip, FilterChips, FilterGroup, MoreFilters, PickedChip } from "@/components/filter-chips"
import { ListIcon, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut, ListSkeleton, ListTopSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { Button } from "@/components/ui/button"
import { useFormDraftIds } from "@/hooks/use-form-draft"
import { templateDraftId } from "@/lib/form-drafts"
import { templateBody, templateKey, templateStatus } from "@/lib/template-status"
import { cn } from "@/lib/utils"
import { bodyWithExamples } from "@/lib/whatsapp-template"
import { useTemplates } from "./templates-context"

const ANY = "all"

/** `still`: nothing is coming, so nothing pulses. */
export function TemplateListLoading({ still }: { still?: boolean }) {
  return <ListPane top={still ? null : <ListTopSkeleton />}>{!still && <ListSkeleton label="Loading templates" />}</ListPane>
}

/** Every template on this account. Lives in the layout, so scroll, search and filters stay while one is open. */
export function TemplateSidebar() {
  const { wabaId, templates, failed, refetch, open, hrefOf, write, menu, busyName } = useTemplates()
  const drafts = useFormDraftIds()
  const writingNew = usePathname().endsWith("/templates/new")
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState(ANY)

  const counts = new Map<string, number>()
  for (const t of templates ?? []) if (t.status) counts.set(t.status, (counts.get(t.status) ?? 0) + 1)
  const wanted = query.trim().toLowerCase()
  const shown = templates
    ?.filter((t) => status === ANY || t.status === status)
    .filter((t) => `${t.name}\n${templateBody(t)?.text ?? ""}`.toLowerCase().includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name))
  const clear = () => {
    setQuery("")
    setStatus(ANY)
  }

  return (
    <>
      <h1 className="sr-only">Templates</h1>
      <ListPane
        top={
          <div className="space-y-2 px-3 pb-2 pt-3">
            <div className="flex items-center gap-2">
              <ListSearch label="Search templates" placeholder="Search templates" value={query} onChange={setQuery} />
              <ListNew label="New template" onClick={() => write(null)} />
            </div>
            {!!templates?.length && (
              <FilterChips label="Which templates">
                <Chip on={status === ANY} onClick={() => setStatus(ANY)}>
                  All
                </Chip>
                <Chip on={status === "APPROVED"} onClick={() => setStatus(status === "APPROVED" ? ANY : "APPROVED")}>
                  Approved
                </Chip>
                <MoreFilters>
                  <FilterGroup
                    title="Status"
                    value={status}
                    options={[
                      [ANY, "Any status", templates.length],
                      ...[...counts].sort().map(([s, n]) => [s, templateStatus(s).label, n] as [string, string, number]),
                    ]}
                    onChange={setStatus}
                  />
                </MoreFilters>
                {status !== ANY && status !== "APPROVED" && (
                  <PickedChip onClear={() => setStatus(ANY)}>{templateStatus(status).label}</PickedChip>
                )}
              </FilterChips>
            )}
          </div>
        }
      >
        {!wanted && status === ANY && drafts.has(templateDraftId(wabaId)) && (
          <ListShortcut icon={PencilLine} active={writingNew} onClick={() => write(null)}>
            Unfinished template
          </ListShortcut>
        )}
        {failed ? (
          <LoadFailed
            className="px-4 py-10"
            message="Couldn't load your templates. Approved ones stay approved: Meta holds them."
            onRetry={() => void refetch()}
          />
        ) : !shown ? (
          <ListSkeleton label="Loading templates" />
        ) : shown.length > 0 ? (
          <ul aria-label="Templates">
            {shown.map((t) => {
              const { label, text } = templateStatus(t.status)
              return (
                <ListRow
                  key={templateKey(t)}
                  href={hrefOf(t)}
                  active={!!open && templateKey(open) === templateKey(t)}
                  picture={<ListIcon icon={FileText} />}
                  title={t.name}
                  line={<span className="truncate">{bodyWithExamples(templateBody(t)) || "No words"}</span>}
                  note={
                    <>
                      {drafts.has(templateDraftId(wabaId, templateKey(t))) && (
                        <span className="text-primary-emphasis">Draft, </span>
                      )}
                      <span className={cn("font-medium", text)}>{label}</span>
                      {[t.category?.toLowerCase(), t.language].filter(Boolean).map((part) => `, ${part}`)}
                    </>
                  }
                  menu={
                    <ListRowMenu label={`Actions for ${t.name}`} busy={busyName === t.name}>
                      {menu(t)}
                    </ListRowMenu>
                  }
                />
              )
            })}
          </ul>
        ) : wanted || status !== ANY ? (
          <EmptyState
            plain
            icon={SearchX}
            title="No templates match"
            description="Try another word or status."
            className="px-4 py-10"
            action={
              <Button variant="outline" size="sm" onClick={clear}>
                Show all templates
              </Button>
            }
          />
        ) : (
          <EmptyState
            plain
            icon={FileText}
            title="No templates yet"
            description="WhatsApp needs an approved template before you can start a conversation."
            hint="Review usually takes minutes. Utility templates are approved more often than marketing ones."
            className="px-4 py-10"
            action={
              <Button variant="outline" onClick={() => write(null)}>
                New template
              </Button>
            }
          />
        )}
      </ListPane>
    </>
  )
}
