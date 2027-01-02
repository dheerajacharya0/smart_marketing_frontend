"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bot, PencilLine, SearchX, Sparkles } from "lucide-react"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { EmptyState } from "@/components/empty-state"
import { ListIcon, ListNew, ListPane, ListRow, ListRowMenu, ListSearch, ListShortcut } from "@/components/list-pane"
import { listGate } from "@/components/number-gates"
import { Button } from "@/components/ui/button"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFormDraftIds } from "@/hooks/use-form-draft"
import { useEntitlementUsage, useFlows } from "@/hooks/use-queries"
import { forActiveNumber } from "@/lib/active-number-scope"
import { startsWhen } from "@/lib/flow-outline"
import { flowDraftId } from "@/lib/form-drafts"
import { useFlowActions } from "./use-flow-actions"

/** Every chatbot. Lives in the layout, so scroll and search stay while chatbots open beside it. */
export function FlowSidebar() {
  const pathname = usePathname()
  const number = useActiveNumber()
  const { accountId, phoneNumberId } = number.active ?? {}
  const { data, error, refetch } = useFlows(accountId)
  const { data: usage } = useEntitlementUsage(accountId)
  const actions = useFlowActions(accountId)
  const drafts = useFormDraftIds()
  const [query, setQuery] = useState("")

  // The one that wins a message comes first.
  const flows = Array.isArray(data) ? forActiveNumber(data, phoneNumberId).sort((a, b) => a.priority - b.priority) : undefined
  const wanted = query.trim().toLowerCase()
  const shown = (flows ?? []).filter((f) =>
    `${f.name} ${f.description ?? ""} ${(f.triggerKeywords ?? []).join(" ")}`.toLowerCase().includes(wanted),
  )
  const gate = listGate({
    number,
    read: { data: flows, error, retry: refetch },
    icon: Bot,
    things: "chatbots",
    meanwhile: "They keep answering.",
  })
  // Counted over the whole account: an owner who splits them across numbers
  // would otherwise first learn the total when one more is refused.
  const limit = usage?.limits.chatbotJourneys ?? null
  const used = usage?.usage.chatbotJourneys ?? null

  return (
    <>
      <h1 className="sr-only">Chatbots</h1>
      <ListPane
        top={
          <div className="flex items-center gap-2 px-3 pb-2 pt-3">
            <ListSearch label="Search chatbots" placeholder="Search chatbots" value={query} onChange={setQuery} />
            <ListNew
              label="New chatbot"
              href="/dashboard/flows/new"
              disabledReason={number.active ? undefined : "Connect a WhatsApp number first"}
            />
          </div>
        }
      >
        {/* On a computer these are already beside the list. */}
        {!wanted && number.active && (
          <ListShortcut icon={Sparkles} href="/dashboard/flows/start" className="lg:hidden">
            Describe one, or pick a ready-made one
          </ListShortcut>
        )}
        {!wanted && phoneNumberId && drafts.has(flowDraftId(phoneNumberId)) && (
          <ListShortcut icon={PencilLine} href="/dashboard/flows/new">
            Unfinished chatbot
          </ListShortcut>
        )}
        {gate ??
          (shown.length > 0 ? (
            <>
              {shown.length > 1 && !wanted && (
                <p className="px-3 pb-1 pt-2 text-xs text-muted-foreground">
                  If a message could start two, the upper one answers. Chatbots go before rules.
                </p>
              )}
              <ul aria-label="Your chatbots">
                {shown.map((flow) => (
                  <ListRow
                    key={flow.id}
                    href={`/dashboard/flows/${flow.id}`}
                    active={pathname.startsWith(`/dashboard/flows/${flow.id}`)}
                    picture={<ListIcon icon={Bot} className={flow.isActive ? undefined : "opacity-50"} />}
                    title={flow.name}
                    time={flow.isActive ? undefined : "Off"}
                    line={<span className="truncate">{startsWhen(flow)}</span>}
                    note={
                      <>
                        {phoneNumberId && drafts.has(flowDraftId(phoneNumberId, flow.id)) && (
                          <span className="text-primary-emphasis">Draft, </span>
                        )}
                        {flow.description || `${flow.definition?.nodes?.length ?? 0} steps`}
                      </>
                    }
                    menu={
                      <ListRowMenu label={`Actions for ${flow.name}`} busy={actions.busyId === flow.id}>
                        {actions.menu(flow)}
                      </ListRowMenu>
                    }
                  />
                ))}
              </ul>
              {limit !== null && used !== null && !wanted && (
                <p className="p-4 text-center text-xs text-foreground-secondary">
                  {used} of {limit} on your plan switched on, across all your numbers.
                </p>
              )}
            </>
          ) : wanted ? (
            <EmptyState
              plain
              icon={SearchX}
              title="No chatbots match"
              description="Try part of its name, or a word that starts it."
              className="px-4 py-10"
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  Show all chatbots
                </Button>
              }
            />
          ) : (
            <EmptyState
              plain
              icon={Bot}
              title="No chatbots yet"
              description="A word from the customer starts it. Then it sends messages, shows buttons, asks questions and can hand over to a person."
              className="px-4 py-10"
              action={
                <Button variant="outline" asChild>
                  <Link href="/dashboard/flows/new">New chatbot</Link>
                </Button>
              }
            />
          ))}
        <AutomationPickerNote current="flow" className="border-t border-border-subtle px-4 py-4 lg:hidden" />
      </ListPane>
      {actions.dialogs}
    </>
  )
}
