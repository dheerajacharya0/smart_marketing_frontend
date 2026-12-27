"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { FileStack, Plus, RefreshCw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/page-header"
import { Explain } from "@/components/explain"
import { useWhatsappFlows } from "@/hooks/use-queries"
import { useActiveNumber } from "@/hooks/use-active-number"
import { LoadFailed } from "@/components/load-failed"
import { toast } from "react-hot-toast"
import { getErrorMessage } from "@/lib/errors"
import {
  deleteWhatsappFlow,
  syncWhatsappFlow,
  type WhatsappFlow,
} from "@/services/api"
import { ConfirmDelete, COVERS_ROW, RowMenu } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { FormSheet } from "./form-sheet"
import { FlowStatusBadge } from "./flow-status-badge"
import { NewFlowDialog } from "./new-flow-dialog"

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

/**
 * Meta WhatsApp Flows — forms that open inside WhatsApp.
 *
 * A different product from `/dashboard/flows` (our own chatbot engine), and the
 * page says so up front: two things called "flows" in one sidebar is a support
 * ticket waiting to happen.
 */
export default function WhatsappFlowsPage() {
  const {
    active: context,
    error: contextError,
    hasNoNumber,
    retry: retryContext,
  } = useActiveNumber()
  const { data, isLoading, error, refetch } = useWhatsappFlows(context?.accountId)
  // The backend lists every form on the account, but a form lives on one WABA
  // and only that WABA's numbers can send it. Show the active number's.
  const flows: WhatsappFlow[] = Array.isArray(data)
    ? data.filter((f) => !context?.wabaId || f.wabaId === context.wabaId)
    : []
  const loadError = error ? getErrorMessage(error, "Couldn't load forms") : null
  const [showNew, setShowNew] = useState(false)
  const [deleting, setDeleting] = useState<WhatsappFlow | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const fetchFlows = useCallback(() => {
    refetch()
  }, [refetch])

  const handleSync = async (flow: WhatsappFlow) => {
    if (!context) return
    setBusyId(flow.id)
    try {
      const updated = await syncWhatsappFlow(flow.id, context.accountId)
      refetch()
      toast.success(`Meta says: ${updated.status.toLowerCase()}`)
    } catch (err) {
      toast.error(getErrorMessage(err) || "Sync failed")
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (flow: WhatsappFlow) => {
    if (!context) return
    setBusyId(flow.id)
    try {
      await deleteWhatsappFlow(flow.id, context.accountId)
      toast.success("Form deleted")
      fetchFlows()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't delete this form")
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-10">
      <PageHeader
        title="Forms"
        description={
          <>
            <Explain term="whatsapp-flow">Forms that open inside WhatsApp</Explain>: sign-ups, bookings, feedback. People
            fill them in without leaving the chat.
          </>
        }
        actions={
          <Button className="h-11" onClick={() => setShowNew(true)} disabled={!context}>
            <Plus /> New form
          </Button>
        }
      />

      {/* The number comes first: until it's known there's no account to list
          forms for, and the forms query sits disabled (not loading), so it
          can't stand in for "still working". */}
      {!context && contextError ? (
        <LoadFailed message="Couldn't load your WhatsApp number." onRetry={() => void retryContext()} />
      ) : isLoading || (!context && !hasNoNumber) ? (
        <div aria-busy aria-label="Loading forms" className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-80 w-full rounded-xl" />
          ))}
        </div>
      ) : loadError ? (
        // Meta owns these forms; a list that didn't load says nothing about
        // whether they're still published and collecting.
        <LoadFailed message={loadError} onRetry={fetchFlows} />
      ) : !context ? (
        <EmptyState
          plain
          icon={FileStack}
          title="Connect a WhatsApp number first"
          description="A form is sent from a number, so it needs one."
          action={
            <Button asChild>
              <Link href="/dashboard/whatsapp">Go to WhatsApp setup</Link>
            </Button>
          }
        />
      ) : flows.length === 0 ? (
        <EmptyState
          icon={FileStack}
          title="No forms yet"
          description="Create one, upload its design, then publish it to Meta before sending."
          action={
            <Button onClick={() => setShowNew(true)}>
              <Plus /> New form
            </Button>
          }
        />
      ) : (
        <section aria-label="Your forms">
          <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
            {flows.map((flow) => (
              <li key={flow.id} className="relative min-w-0">
                <FormSheet form={flow} />
                <div className="mt-3 flex items-start gap-2">
                  <div className="min-w-0 flex-1 pt-1.5">
                    <h2 className="break-words text-lg leading-snug">
                      <Link href={`/dashboard/whatsapp-flows/${flow.id}`} className={COVERS_ROW}>
                        {flow.name}
                      </Link>
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground-secondary">
                      <FlowStatusBadge status={flow.status} />
                      <span>{flow.categories.map((c) => c.replace(/_/g, " ").toLowerCase()).join(", ")}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-foreground-secondary">
                      {flow.publishedAt ? `Published ${formatDate(flow.publishedAt)}. ` : "Not published. "}
                      {flow.lastSyncedAt ? `Checked with Meta ${formatDate(flow.lastSyncedAt)}.` : "Never checked with Meta."}
                    </p>
                  </div>
                  <RowMenu label={`Actions for ${flow.name}`} busy={busyId === flow.id}>
                    <DropdownMenuItem onSelect={() => void handleSync(flow)}>
                      <RefreshCw /> Check its status with Meta
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(flow)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </RowMenu>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-8 max-w-[70ch] text-sm text-foreground-secondary">
            Meta decides a form&apos;s status. Publishing locks its design for good, and Meta can slow or block one
            without telling us, so check with Meta if one stops working.
          </p>
        </section>
      )}

      <p className="max-w-[70ch] text-sm text-foreground-secondary">
        Want a back-and-forth in ordinary messages instead? That is a{" "}
        <Link href="/dashboard/flows" className="font-medium text-primary underline underline-offset-4">
          chatbot
        </Link>
        .
      </p>

      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="This removes the form from Meta too. Answers already received are kept."
        onConfirm={() => deleting && void handleDelete(deleting)}
        onClose={() => setDeleting(null)}
      />

      {context && (
        <NewFlowDialog
          open={showNew}
          onOpenChange={setShowNew}
          context={context}
          onCreated={() => fetchFlows()}
        />
      )}
    </div>
  )
}
