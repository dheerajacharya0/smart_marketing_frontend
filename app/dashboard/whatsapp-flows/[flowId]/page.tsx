"use client"

import { useState, type ReactNode } from "react"
import { useParams } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { FileStack, Inbox, Loader2, MoreVertical, Send } from "lucide-react"
import { toast } from "react-hot-toast"
import { LinesSkeleton } from "@/components/ui/skeleton"
import { DetailFacts, DetailHeader, DetailPane, DetailSection } from "@/components/detail-pane"
import { EmptyState } from "@/components/empty-state"
import { ListIcon, ListSkeleton } from "@/components/list-pane"
import { LoadFailed } from "@/components/load-failed"
import { openGate } from "@/components/number-gates"
import { Pager } from "@/components/pager"
import { Answers, NumberRow } from "@/components/person-row"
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
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Textarea } from "@/components/ui/textarea"
import { useActiveNumber } from "@/hooks/use-active-number"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import { queryKeys, useFlowKeyStatus, useWhatsappFlow, useWhatsappFlowResponses } from "@/hooks/use-queries"
import { useRealPage } from "@/hooks/use-real-page"
import { formDraftId } from "@/lib/form-drafts"
import { toastActionError } from "@/lib/plan-limit-toast"
import { cn } from "@/lib/utils"
import {
  deprecateWhatsappFlow,
  publishWhatsappFlow,
  rotateFlowKey,
  uploadWhatsappFlowDefinition,
  type WhatsappContext,
  type WhatsappFlow,
  type WhatsappFlowResponseStatus,
} from "@/services/api"
import { FormSheet } from "../form-sheet"
import { categoryNames, formStatus } from "../form-status"
import { SendFlowDialog } from "../send-flow-dialog"
import { useFormActions } from "../use-form-actions"

const PAGE_SIZE = 20

/** Sent, and not filled in yet, is a row of its own: the gap between the two is how many finish it. */
const ANSWERED: Record<WhatsappFlowResponseStatus, string> = {
  completed: "Filled in",
  sent: "Sent, not filled in yet",
  // Real answers from a real person, that fit no send we know of.
  orphaned: "Filled in, not from a send we know of",
}

const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : null

/** One form: how it looks on the phone, what people answered, and its design. */
export default function FormPage() {
  const { flowId } = useParams<{ flowId: string }>()
  const number = useActiveNumber()
  const read = useWhatsappFlow(number.active?.accountId, flowId)
  const gate = openGate({
    number,
    read: { data: read.data, error: read.error, retry: read.refetch },
    thing: "form",
    meanwhile: "It keeps working in WhatsApp.",
    back: "/dashboard/whatsapp-flows",
    backLabel: "Back to forms",
    title: "Form",
  })
  return gate ?? (number.active && read.data && <OpenForm key={read.data.id} form={read.data} context={number.active} />)
}

function OpenForm({ form, context }: { form: WhatsappFlow; context: WhatsappContext }) {
  const { accountId } = context
  const queryClient = useQueryClient()
  const actions = useFormActions(accountId)
  const [sending, setSending] = useState(false)
  const status = formStatus(form.status)
  // A number can only send forms of its own WhatsApp Business account.
  const elsewhere = Boolean(form.wabaId && context.wabaId && form.wabaId !== context.wabaId)
  const canSend = (form.status === "PUBLISHED" || form.status === "DRAFT") && !elsewhere
  const busy = actions.busyId === form.id

  return (
    <DetailPane
      header={
        <DetailHeader
          back="/dashboard/whatsapp-flows"
          backLabel="Back to forms"
          picture={<ListIcon icon={FileStack} className="h-10 w-10" />}
          title={form.name}
          line={<span className={cn(status.tone)}>{status.label}</span>}
          actions={
            <>
              {canSend && (
                <Button className="h-11 shrink-0 px-3 sm:h-10 sm:px-4" onClick={() => setSending(true)}>
                  <Send aria-hidden /> <span className="sr-only sm:not-sr-only">Send</span>
                </Button>
              )}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="More for this form" disabled={busy}>
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <MoreVertical className="h-5 w-5" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  {actions.menu(form)}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          }
        />
      }
    >
      <FormSheet form={form} />

      <DetailSection className="py-3">
        <p className="text-sm">{status.hint}</p>
        {elsewhere && (
          <p className="mt-1 text-sm text-foreground-secondary">
            It belongs to a different WhatsApp Business account than the selected number. Switch to one of its numbers to send it.
          </p>
        )}
      </DetailSection>

      {form.validationErrors && form.validationErrors.length > 0 && (
        <DetailSection title="Meta rejected this design" description="Fix these and upload it again. It can't be published until Meta accepts it.">
          <pre className="whitespace-pre-wrap break-words rounded-md bg-destructive-soft p-3 text-xs text-destructive">
            {JSON.stringify(form.validationErrors, null, 2)}
          </pre>
        </DetailSection>
      )}

      <Submissions accountId={accountId} metaFlowId={form.metaFlowId} />
      {/* Another design is another thing to edit. What was typed comes back from its draft. */}
      <Design key={JSON.stringify(form.definition)} form={form} accountId={accountId} />
      {form.endpointUrl && <EndpointKey url={form.endpointUrl} context={context} />}

      <DetailSection title="Details">
        <DetailFacts
          facts={[
            ["For", categoryNames(form.categories) || "Not said"],
            ["Published", day(form.publishedAt) ?? "Not yet"],
            ["Checked with Meta", day(form.lastSyncedAt) ?? "Never"],
          ]}
        />
      </DetailSection>

      <SendFlowDialog
        open={sending}
        onOpenChange={(open) => {
          setSending(open)
          // One that was sent is a row of its own.
          if (!open) void queryClient.invalidateQueries({ queryKey: queryKeys.whatsappFlowResponses(accountId, form.metaFlowId) })
        }}
        context={context}
        flow={form}
      />
      {actions.dialogs}
    </DetailPane>
  )
}

function Submissions({ accountId, metaFlowId }: { accountId: string; metaFlowId: string }) {
  const [offset, setOffset] = useState(0)
  const { data, isError, refetch } = useWhatsappFlowResponses(accountId, metaFlowId, { limit: PAGE_SIZE, offset })
  useRealPage({ offset, setOffset, pageSize: PAGE_SIZE, total: data?.total }, queryKeys.whatsappFlowResponses(accountId, metaFlowId))
  const rows = data?.items ?? []
  return (
    <DetailSection title="Answers" description="Someone shows up when the form is sent to them, and their answers once they fill it in.">
      {!data ? (
        isError ? (
          <LoadFailed message="Couldn't load the answers." onRetry={() => void refetch()} />
        ) : (
          <ListSkeleton label="Loading answers" />
        )
      ) : rows.length === 0 ? (
        <EmptyState plain icon={Inbox} title="No answers yet" description="Send the form to someone and their answers land here." />
      ) : (
        <ul aria-label="Answers">
          {rows.map((r) => (
            <NumberRow
              key={r.id}
              waId={r.contactWaId}
              chatId={r.conversationId}
              at={r.submittedAt ?? r.createdAt}
              line={ANSWERED[r.status] ?? r.status}
            >
              <Answers of={r.responseJson} />
            </NumberRow>
          ))}
        </ul>
      )}
      <Pager label="Pages of answers" offset={offset} pageSize={PAGE_SIZE} total={data?.total ?? 0} onChange={setOffset} />
    </DetailSection>
  )
}

function Design({ form, accountId }: { form: WhatsappFlow; accountId: string }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const isDraft = form.status === "DRAFT"
  const design = form.definition ? JSON.stringify(form.definition, null, 2) : ""
  const kept = useFormDraft(formDraftId(form.wabaId, form.id), { text: design })
  // What was typed, over the design as it is. Reading the form again leaves it.
  const [draft, setDraft] = useState<string | null>(kept.saved?.text ?? null)
  const typed = isDraft ? draft : null
  const text = typed ?? design
  useKeepForm(kept, { text })

  const run = async (label: string, change: () => Promise<WhatsappFlow>) => {
    setBusy(label)
    try {
      const updated = await change()
      // The answer is the form as it is now: asking again would be no more true.
      queryClient.setQueryData(queryKeys.whatsappFlow(accountId, form.id), updated)
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsappFlows(accountId) })
      return updated
    } catch (err) {
      toastActionError(err, `${label} failed`)
      return null
    } finally {
      setBusy(null)
    }
  }

  const upload = async () => {
    let definition: Record<string, unknown>
    try {
      definition = JSON.parse(text)
    } catch (err) {
      // Caught here with the place it is at: Meta's own message names nothing.
      toast.error(`That JSON doesn't parse: ${(err as Error).message}`)
      return
    }
    const updated = await run("Upload", async () => {
      const saved = await uploadWhatsappFlowDefinition(form.id, accountId, definition)
      kept.forget({ text })
      return saved
    })
    if (!updated) return
    if (updated.validationErrors?.length) toast.error("Uploaded, but Meta found problems. They are listed above.")
    else toast.success("Design uploaded")
  }

  return (
    <DetailSection
      title="Design"
      description={
        isDraft
          ? "Meta's Flow JSON. Replace it as often as you need while this is a draft."
          : "Publishing locked it for good. A change means a new form."
      }
    >
      <Textarea
        aria-label="Design as Flow JSON"
        value={text}
        onChange={(e) => setDraft(e.target.value === design ? null : e.target.value)}
        rows={12}
        readOnly={!isDraft}
        className="font-mono md:text-xs"
        placeholder='{"version": "7.0", "screens": [...]}'
      />
      {isDraft && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button className="h-11 sm:h-10" onClick={() => void upload()} disabled={busy !== null || !text.trim()}>
            {busy === "Upload" && <Loader2 className="animate-spin" />} Upload design
          </Button>
          <Ask
            title="Publish this form?"
            action="Publish permanently"
            keep="Not yet"
            onYes={() => void run("Publish", () => publishWhatsappFlow(form.id, accountId)).then((done) => done && toast.success("Published"))}
            button={
              <Button variant="outline" className="h-11 sm:h-10" disabled={busy !== null || !form.definition || typed !== null}>
                Publish
              </Button>
            }
          >
            Publishing is permanent: Meta freezes the design and it can never be edited again. Changing anything afterwards means
            creating a new form. Send it to yourself as a draft first if you haven&apos;t tried it.
          </Ask>
          {typed !== null && (
            <>
              <Button variant="ghost" className="h-11 sm:h-10" disabled={busy !== null} onClick={() => setDraft(null)}>
                Undo my change
              </Button>
              <p className="text-sm text-foreground-secondary">Not uploaded yet. Upload it before publishing.</p>
            </>
          )}
        </div>
      )}
      {form.status === "PUBLISHED" && (
        <div className="mt-3">
          <Ask
            title="Retire this form?"
            action="Retire"
            keep="Keep it live"
            onYes={() => void run("Retire", () => deprecateWhatsappFlow(form.id, accountId)).then((done) => done && toast.success("Retired"))}
            button={
              <Button variant="outline" className="h-11 sm:h-10" disabled={busy !== null}>
                Retire this form
              </Button>
            }
          >
            It can no longer be sent, and this can&apos;t be undone. Answers already received stay.
          </Ask>
        </div>
      )}
    </DetailSection>
  )
}

function EndpointKey({ url, context }: { url: string; context: WhatsappContext }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const { data: key, isError, refetch } = useFlowKeyStatus(context.accountId, context.phoneNumberId)

  const rotate = async () => {
    setBusy(true)
    try {
      queryClient.setQueryData(
        queryKeys.flowKeyStatus(context.accountId, context.phoneNumberId),
        await rotateFlowKey(context.accountId, context.phoneNumberId),
      )
      toast.success("Key uploaded to Meta")
    } catch (err) {
      toastActionError(err, "Key setup failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <DetailSection
      title="Endpoint encryption"
      description={
        <>
          This form calls <span className="break-all font-mono text-xs">{url}</span> for each screen. Meta encrypts those requests to
          a key held for this phone number.
        </>
      }
    >
      {!key ? (
        isError ? (
          <LoadFailed message="Couldn't check the key." onRetry={() => void refetch()} />
        ) : (
          <LinesSkeleton label="Checking the key" rows={2} />
        )
      ) : (
        <>
          <p className={cn("text-sm", key.configured && !key.uploadedAt && "text-destructive")}>
            {!key.configured
              ? "No key set up for this number yet. This form won't work until there is one."
              : key.uploadedAt
                ? `Key in place and uploaded to Meta on ${day(key.uploadedAt)}.`
                : // Meta still holds an older one, so every screen fails.
                  "A key exists here but Meta hasn't got it. This form fails until it is uploaded. Rotate the key to fix it."}
          </p>
          <div className="mt-3">
            <Ask
              title={key.configured ? "Rotate the encryption key?" : "Generate a key?"}
              action={key.configured ? "Rotate" : "Generate"}
              keep="Cancel"
              onYes={() => void rotate()}
              button={
                <Button variant="outline" className="h-11 sm:h-10" disabled={busy}>
                  {busy && <Loader2 className="animate-spin" />} {key.configured ? "Rotate key" : "Set up key"}
                </Button>
              }
            >
              {key.configured
                ? "Anyone part-way through this form right now will break, since Meta encrypted their session to the old key. Do this at a quiet time."
                : "A key pair is made here and the public half is sent to Meta. The private half never leaves the server."}
            </Ask>
          </div>
        </>
      )}
    </DetailSection>
  )
}

/** A button that asks first. */
function Ask({
  title,
  action,
  keep,
  onYes,
  button,
  children,
}: {
  title: string
  action: string
  keep: string
  onYes: () => void
  button: ReactNode
  children: ReactNode
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{button}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{children}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{keep}</AlertDialogCancel>
          <AlertDialogAction onClick={onYes}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
