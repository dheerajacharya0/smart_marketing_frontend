"use client"

import { useCallback, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { forActiveNumber } from "@/lib/active-number-scope"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Bot, Pencil, Plus, Trash2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { Explain } from "@/components/explain"
import { useEntitlementUsage, useFlows } from "@/hooks/use-queries"
import { useActiveNumber } from "@/hooks/use-active-number"
import { LoadFailed } from "@/components/load-failed"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { FlowStarterLibrary } from "./flow-starter-library"
import { EmptyState } from "@/components/empty-state"
import { BandFigures, ConfirmDelete, RowMenu } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ChatScene } from "./chat-scene"
import { toast } from "react-hot-toast"
import {
  updateFlow,
  deleteFlow,
  type Flow,
} from "@/services/api"

export default function FlowsPage() {
  const router = useRouter()
  // The flows query sits disabled (isLoading: false) until the number is
  // known; `contextPending` covers that gap. A failed lookup is its own
  // state, not "no number".
  const {
    active: context,
    error: contextError,
    pending: contextPending,
    retry: retryContext,
  } = useActiveNumber()
  const { data, isLoading, error, refetch } = useFlows(context?.accountId)
  const flows: Flow[] = forActiveNumber(Array.isArray(data) ? data : [], context?.phoneNumberId)
  const loadError = error ? getErrorMessage(error, "Couldn't load your chatbots") : null
  // The entitlement cap is account-wide, but the list above is filtered to
  // the selected number — without this, an account that splits active flows
  // across its numbers never sees the real total until a create is blocked.
  const { data: usage } = useEntitlementUsage(context?.accountId)
  const journeyLimit = usage?.limits.chatbotJourneys ?? null
  const journeysUsed = usage?.usage.chatbotJourneys ?? null
  const [deleting, setDeleting] = useState<Flow | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)


  const fetchFlows = useCallback(() => {
    refetch()
  }, [refetch])

  const handleToggleActive = async (flow: Flow, next: boolean) => {
    if (!context) return
    setBusyId(flow.id)
    try {
      await updateFlow(flow.id, { accountId: context.accountId, isActive: next })
      fetchFlows()
    } catch (err) {
      toastActionError(err, "Failed to update this chatbot")
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (flow: Flow) => {
    if (!context) return
    setBusyId(flow.id)
    try {
      await deleteFlow(flow.id, context.accountId)
      toast.success("Chatbot deleted")
      fetchFlows()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to delete this chatbot")
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title="Chatbots"
        description={
          <>
            A customer writes, the <Explain term="flow">chatbot</Explain> answers, asks and offers buttons, and passes
            them to your team when it should.
          </>
        }
        actions={
          <Button className="h-11" onClick={() => router.push("/dashboard/flows/new")} disabled={!context}>
            <Plus /> New chatbot
          </Button>
        }
      >
        {journeyLimit != null && journeysUsed != null && (
          <BandFigures figures={[{ value: journeysUsed, label: `switched on across your numbers, of ${journeyLimit} on your plan` }]} />
        )}
      </PageHeader>

      {isLoading || contextPending ? (
        <div aria-busy aria-label="Loading chatbots" className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
          <Skeleton className="h-80 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      ) : !context && contextError ? (
        // Not "no number": the lookup failed. Chatbots already running keep
        // answering either way.
        <LoadFailed message="Couldn't load your WhatsApp number." onRetry={() => void retryContext()} />
      ) : loadError ? (
        // Distinct from the empty state below: a chatbot that failed to load
        // is still running for the customers already in it.
        <LoadFailed message={loadError} onRetry={() => void refetch()} />
      ) : !context ? (
        <EmptyState
          plain
          icon={Bot}
          title="No registered WhatsApp number yet"
          description="Finish the WhatsApp setup before building a chatbot."
          action={
            <Button asChild>
              <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
            </Button>
          }
        />
      ) : flows.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No chatbots yet"
          description="A word from the customer starts it. Then it sends messages, shows buttons, asks questions and can hand over to a person, without you touching the inbox."
          action={
            <Button onClick={() => router.push("/dashboard/flows/new")}>
              <Plus /> New chatbot
            </Button>
          }
        />
      ) : (
        <section aria-label="Your chatbots">
          <ul className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
            {flows.map((flow) => (
              <li key={flow.id} className="flex min-w-0 flex-col">
                <div className="mb-3 flex items-start gap-3">
                  <div className="min-w-0 flex-1 pt-1.5">
                    <h2 className="break-words text-xl leading-snug">
                      <Link href={`/dashboard/flows/${flow.id}`} className="focus-ring rounded-sm underline-offset-4 hover:underline">
                        {flow.name}
                      </Link>
                    </h2>
                    {flow.description && <p className="mt-0.5 text-sm text-foreground-secondary">{flow.description}</p>}
                    {flows.length > 1 && <p className="mt-0.5 text-xs text-foreground-secondary">Priority {flow.priority}</p>}
                  </div>
                  <label className="flex h-11 shrink-0 items-center gap-2.5 text-sm text-foreground-secondary">
                    <span className="max-sm:sr-only">{flow.isActive ? "On" : "Off"}</span>
                    <Switch
                      checked={flow.isActive}
                      disabled={busyId === flow.id}
                      aria-label={`${flow.name} is on`}
                      onCheckedChange={(v) => handleToggleActive(flow, v)}
                    />
                  </label>
                  <RowMenu label={`Actions for ${flow.name}`} busy={busyId === flow.id}>
                    <DropdownMenuItem asChild>
                      <Link href={`/dashboard/flows/${flow.id}/sessions`}>
                        <Users /> See who talked to it
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href={`/dashboard/flows/${flow.id}/edit`}>
                        <Pencil /> Edit
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(flow)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </RowMenu>
                </div>
                <div className="flex-1">
                  <ChatScene flow={flow} />
                </div>
              </li>
            ))}
          </ul>
          {flows.length > 1 && (
            <p className="mt-6 text-sm text-foreground-secondary">
              If a message could start more than one, the lowest priority number wins. Chatbots go before rules.
            </p>
          )}
        </section>
      )}

      <FlowStarterLibrary disabled={!context} />

      <AutomationPickerNote current="flow" />

      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="Anyone talking to it now stops right away. This can't be undone."
        onConfirm={() => deleting && handleDelete(deleting)}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
