"use client"

import { useCallback, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { forActiveNumber } from "@/lib/active-number-scope"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Bot, Loader2, Pencil, Plus, Trash2, Users } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { Explain } from "@/components/explain"
import { useEntitlementUsage, useFlows } from "@/hooks/use-queries"
import { useActiveNumber } from "@/hooks/use-active-number"
import { LoadFailed } from "@/components/load-failed"
import { AutomationPickerNote } from "@/components/automation-picker-note"
import { FlowStarterLibrary } from "./flow-starter-library"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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
  const loadError = error ? getErrorMessage(error, "Failed to load flows") : null
  // The entitlement cap is account-wide, but the list above is filtered to
  // the selected number — without this, an account that splits active flows
  // across its numbers never sees the real total until a create is blocked.
  const { data: usage } = useEntitlementUsage(context?.accountId)
  const journeyLimit = usage?.limits.chatbotJourneys ?? null
  const journeysUsed = usage?.usage.chatbotJourneys ?? null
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
      toastActionError(err, "Failed to update flow")
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (flow: Flow) => {
    if (!context) return
    setBusyId(flow.id)
    try {
      await deleteFlow(flow.id, context.accountId)
      toast.success("Flow deleted")
      fetchFlows()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to delete flow")
    } finally {
      setBusyId(null)
    }
  }

  const triggerLabel = (flow: Flow) =>
    flow.triggerMatchType === "any"
      ? "Any message"
      : `${flow.triggerMatchType === "exact" ? "Exact" : "Contains"}: ${(flow.triggerKeywords || []).join(", ")}`

  return (
    <div className="space-y-6">
      <PageHeader
        title="Chatbots"
        description={
          <>
            Keyword-triggered <Explain term="flow">bots</Explain> that walk contacts through
            messages, buttons and questions.
          </>
        }
        actions={
          <Button onClick={() => router.push("/dashboard/flows/new")} disabled={!context}>
            <Plus className="mr-2 h-4 w-4" /> New Flow
          </Button>
        }
      />

      <AutomationPickerNote current="flow" />

      <FlowStarterLibrary disabled={!context} />

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle>All Flows</CardTitle>
            <CardDescription>
              Lower priority number runs first when several flows could trigger; flows take priority
              over automation rules.
            </CardDescription>
          </div>
          {journeyLimit != null && journeysUsed != null && (
            <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">
              {journeysUsed} of {journeyLimit} active account-wide
            </span>
          )}
        </CardHeader>
        <CardContent>
          {!isLoading && context && flows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12">
              <div className="rounded-full bg-accent p-3 mb-3">
                <Bot className="h-6 w-6 text-accent-foreground" />
              </div>
              <h3 className="text-lg font-medium">No flows yet</h3>
              <p className="text-sm text-muted-foreground mt-1 mb-4 max-w-md text-center">
                A flow is a stateful chatbot: a keyword starts it, then it sends messages, shows buttons,
                asks questions and can hand off to a human, all without you touching the inbox.
              </p>
              <Button onClick={() => router.push("/dashboard/flows/new")}>
                <Plus className="mr-2 h-4 w-4" /> New Flow
              </Button>
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Trigger</TableHead>
                    <TableHead>Active</TableHead>
                    <TableHead>Priority</TableHead>
                    <TableHead>Nodes</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading || contextPending ? (
                    <TableRow>
                      <TableCell colSpan={6} className="h-24 text-center">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto text-primary" />
                      </TableCell>
                    </TableRow>
                  ) : !context && contextError ? (
                    // Not "no number": the lookup failed. Flows already
                    // running keep answering either way.
                    <TableRow>
                      <TableCell colSpan={6} className="p-0">
                        <LoadFailed
                          message="Couldn't load your WhatsApp number."
                          onRetry={() => void retryContext()}
                        />
                      </TableCell>
                    </TableRow>
                  ) : loadError ? (
                    // Distinct from the empty row below: a flow that failed to
                    // load is still running for the contacts already in it.
                    <TableRow>
                      <TableCell colSpan={6} className="h-24 text-center">
                        <p className="text-sm text-muted-foreground">{loadError}</p>
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-2"
                          onClick={() => refetch()}
                        >
                          Try again
                        </Button>
                      </TableCell>
                    </TableRow>
                  ) : !context ? (
                    <TableRow>
                      <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                        No registered WhatsApp number yet. Finish the WhatsApp setup flow first.
                      </TableCell>
                    </TableRow>
                  ) : (
                    flows.map((flow) => (
                      <TableRow key={flow.id}>
                        <TableCell className="font-medium">
                          <Link href={`/dashboard/flows/${flow.id}`} className="underline-offset-4 hover:underline">
                            {flow.name}
                          </Link>
                          {flow.description && (
                            <p className="text-xs text-muted-foreground truncate max-w-56">{flow.description}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{triggerLabel(flow)}</Badge>
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={flow.isActive}
                            disabled={busyId === flow.id}
                            onCheckedChange={(v) => handleToggleActive(flow, v)}
                          />
                        </TableCell>
                        <TableCell>{flow.priority}</TableCell>
                        <TableCell>{flow.definition?.nodes?.length ?? 0}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" title="Sessions" asChild>
                              <Link href={`/dashboard/flows/${flow.id}/sessions`}>
                                <Users className="h-3.5 w-3.5" />
                              </Link>
                            </Button>
                            <Button variant="ghost" size="sm" title="Edit" asChild>
                              <Link href={`/dashboard/flows/${flow.id}/edit`}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Link>
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Delete"
                                  disabled={busyId === flow.id}
                                  className="text-destructive hover:text-destructive"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Delete "{flow.name}"?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Active sessions stop immediately. This can't be undone.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => handleDelete(flow)}>Delete</AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
