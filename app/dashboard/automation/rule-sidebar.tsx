"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { PencilLine, SearchX, Zap } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { EmptyState } from "@/components/empty-state"
import { ListIcon, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut } from "@/components/list-pane"
import { listGate } from "@/components/number-gates"
import { Button } from "@/components/ui/button"
import { useFormDraftIds } from "@/hooks/use-form-draft"
import { useFlows } from "@/hooks/use-queries"
import { describeAction, describeTrigger, shadowedBy } from "@/lib/automation-rules"
import { ruleDraftId } from "@/lib/form-drafts"
import { TRIGGER_ICON } from "./rule-look"
import { useRuleActions } from "./use-rule-actions"
import { useRules } from "./use-rules"

/** Every rule, first tried first. Lives in the layout, so scroll and search stay while rules open beside it. */
export function RuleSidebar() {
  const pathname = usePathname()
  const { number, rules, error, refetch } = useRules()
  const phoneNumberId = number.active?.phoneNumberId
  const actions = useRuleActions(number.active?.accountId)
  const drafts = useFormDraftIds()
  // Only a rule that starts a chatbot needs its name.
  const startsFlow = rules?.some((r) => r.actions.some((a) => a.type === "start_flow"))
  const { data: flows } = useFlows(startsFlow ? number.active?.accountId : null)
  const flowNames = Object.fromEntries((flows ?? []).map((f) => [f.id, f.name]))
  const [query, setQuery] = useState("")

  const wanted = query.trim().toLowerCase()
  const shown = (rules ?? []).filter((r) => `${r.name} ${describeTrigger(r.trigger)}`.toLowerCase().includes(wanted))
  const gate = listGate({
    number,
    read: { data: rules, error, retry: refetch },
    icon: Zap,
    things: "rules",
    meanwhile: "They keep running on incoming messages.",
  })

  return (
    <>
      <h1 className="sr-only">Rules</h1>
      <ListPane
        top={
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <ListSearch label="Search rules" placeholder="Search rules" value={query} onChange={setQuery} />
            <ListNew
              label="New rule"
              href="/dashboard/automation/new"
              disabledReason={number.active ? undefined : "Connect a WhatsApp number first"}
            />
          </div>
        }
      >
        {!wanted && phoneNumberId && drafts.has(ruleDraftId(phoneNumberId)) && (
          <ListShortcut icon={PencilLine} href="/dashboard/automation/new" active={pathname === "/dashboard/automation/new"}>
            Unfinished rule
          </ListShortcut>
        )}
        {gate ??
          (shown.length > 0 && rules ? (
            <>
              {rules.length > 1 && !wanted && (
                <p className="px-3 pb-1 pt-2 text-xs text-muted-foreground">Tried from the top. The first that matches runs.</p>
              )}
              <ol aria-label="Your rules, in the order they are tried">
                {shown.map((rule) => {
                  const blocker = shadowedBy(rule, rules)[0]
                  return (
                    <ListRow
                      key={rule.id}
                      href={`/dashboard/automation/${rule.id}`}
                      active={pathname.startsWith(`/dashboard/automation/${rule.id}`)}
                      picture={<ListIcon icon={TRIGGER_ICON[rule.trigger.type] ?? Zap} className={rule.isActive ? undefined : "opacity-50"} />}
                      title={rule.name}
                      time={rule.isActive ? undefined : "Off"}
                      line={<span className="truncate">{describeTrigger(rule.trigger)}</span>}
                      note={
                        <>
                          {phoneNumberId && drafts.has(ruleDraftId(phoneNumberId, rule.id)) && (
                            <span className="text-primary-emphasis">Draft, </span>
                          )}
                          {blocker ? (
                            <span className="text-warning">Never runs, {blocker.name} answers first</span>
                          ) : (
                            rule.actions.map((a) => describeAction(a, { flows: flowNames })).join(", ")
                          )}
                        </>
                      }
                      menu={
                        <ListRowMenu label={`Actions for ${rule.name}`} busy={actions.busyId === rule.id}>
                          {actions.menu(rule)}
                        </ListRowMenu>
                      }
                    />
                  )
                })}
              </ol>
            </>
          ) : wanted ? (
            <EmptyState
              plain
              icon={SearchX}
              title="No rules match"
              description="Try part of its name, or a word that sets it off."
              className="px-4 py-10"
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  Show all rules
                </Button>
              }
            />
          ) : (
            <EmptyState
              plain
              icon={Zap}
              title="No rules yet"
              description="A rule is one trigger and one action: someone texts “hours”, you send your opening times."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/automation/new">New rule</Link>
                </Button>
              }
            />
          ))}
        <AutomationPickerNote current="automation" className="border-t border-border-subtle px-4 py-4 lg:hidden" />
      </ListPane>
      {actions.dialogs}
    </>
  )
}
