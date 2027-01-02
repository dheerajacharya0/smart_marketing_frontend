"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { getErrorMessage } from "@/lib/errors"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react"
import { DetailHeader, DetailPane } from "@/components/detail-pane"
import { DraftNote } from "@/components/draft-note"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useFormDraft, useKeepForm } from "@/hooks/use-form-draft"
import { queryKeys } from "@/hooks/use-queries"
import { useStillHere } from "@/hooks/use-still-here"
import { forgetFlowAiDraft, noteParts, renameInNote, type FlowAiDraft } from "@/lib/flow-ai-draft"
import { saveFlowLayout } from "@/lib/flow-layout"
import { flowAskDraftId, flowDraftId, formDrafts } from "@/lib/form-drafts"
import { toastActionError } from "@/lib/plan-limit-toast"
import { toast } from "react-hot-toast"
import {
  createFlow,
  getUserDataFromCookie,
  updateFlow,
  type Flow,
  type FlowDefinition,
  type FlowNode,
  type WhatsappContext,
} from "@/services/api"
import {
  validateFlow,
  renameNode,
  parseFlowErrorNodeId,
  availableTokens,
  generateNodeId,
  emptyNode,
  type FlowIssue,
} from "@/lib/flow-validation"
import { removeNodeFromDefinition, setPortTarget } from "@/lib/flow-graph"
import type { FlowStarter } from "@/lib/flow-starters"
import { FlowSimulator } from "./flow-simulator"
import { FlowCanvas } from "./flow-canvas"
import { FlowNodeEditor } from "./flow-node-editor"
import { useFlowLayout } from "./use-flow-layout"

interface Form {
  name: string
  description: string
  triggerMatchType: Flow["triggerMatchType"]
  keywordsText: string
  priority: string
  isActive: boolean
  definition: FlowDefinition
  /** Only on one the AI wrote: what it left for the owner to check. Empty once dismissed. */
  aiNotes?: string[]
}

interface Props {
  context: WhatsappContext
  flow?: Flow | null
  /**
   * Pre-fills a new flow from `lib/flow-starters.ts`. Kept separate from `flow`
   * so `isEdit` stays false — a synthetic flow would make the builder PATCH an
   * id that doesn't exist. Ignored when editing.
   */
  starter?: FlowStarter | null
  /** Opens a new flow with what the AI wrote. */
  ai?: FlowAiDraft | null
}

function formOf(flow: Flow | null | undefined, seed: FlowStarter | FlowAiDraft["flow"] | null | undefined): Form {
  return {
    name: flow?.name || seed?.name || "",
    description: flow?.description || seed?.description || "",
    triggerMatchType: flow?.triggerMatchType || seed?.triggerMatchType || "contains",
    keywordsText: (flow?.triggerKeywords || seed?.triggerKeywords || []).join(", "),
    priority: String(flow?.priority ?? 0),
    isActive: flow?.isActive ?? true,
    // A starter is a shared singleton, so it is copied: editing one chatbot
    // must not change what the next person who picks that starter gets.
    definition: flow?.definition ?? (seed ? structuredClone(seed.definition) : { entryNodeId: "", nodes: [] }),
  }
}

export function FlowBuilder(props: Props) {
  const [discarded, setDiscarded] = useState(0)
  // Thrown away, an AI draft doesn't come back: what is left is a blank chatbot.
  const ai = discarded ? null : props.ai
  return <Builder key={discarded} {...props} ai={ai} onDiscarded={() => setDiscarded((n) => n + 1)} />
}

function Builder({ context, flow, starter, ai, onDiscarded }: Props & { onDiscarded: () => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()
  const isEdit = !!flow

  const [base] = useState(() => formOf(flow, isEdit ? null : starter))
  const [from] = useState(isEdit ? "" : (starter?.id ?? ai?.id ?? ""))
  const kept = useFormDraft(flowDraftId(context.phoneNumberId, flow?.id), base, from)
  // What the AI wrote counts as typed: looked at and left, it is still there. Off, so nobody
  // gets a message the owner hasn't read.
  const [first] = useState<Form>(() => {
    if (kept.saved || !ai || isEdit) return kept.saved ?? base
    // Cards dragged in an earlier unsaved chatbot would pull same-named steps out of place.
    saveFlowLayout("new", {})
    return { ...formOf(null, ai.flow), isActive: false, aiNotes: ai.notes }
  })

  const [name, setName] = useState(first.name)
  const [description, setDescription] = useState(first.description)
  const [triggerMatchType, setTriggerMatchType] = useState(first.triggerMatchType)
  const [keywordsText, setKeywordsText] = useState(first.keywordsText)
  const [priority, setPriority] = useState(first.priority)
  const [isActive, setIsActive] = useState(first.isActive)
  const [definition, setDefinition] = useState<FlowDefinition>(first.definition)
  const [aiNotes, setAiNotes] = useState(first.aiNotes)
  const [isSaving, setIsSaving] = useState(false)
  const [serverError, setServerError] = useState<{ nodeId: string | null; message: string } | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)

  // Canvas coordinates are saved with the flow (`definition.layout`). The
  // `localStorage` copy under this key is what carries a drag on a flow that
  // hasn't been saved yet — a new flow shares one key until it has an id.
  const layout = useFlowLayout(flow?.id ?? "new", definition)

  // Counts each time cards were put somewhere. Dragging moves them every frame,
  // and the draft is only written once they are let go.
  const [settled, setSettled] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const arranged = useMemo(() => (settled > 0 ? layout.layoutForSave() : null), [settled])
  const form: Form = {
    name,
    description,
    triggerMatchType,
    keywordsText,
    priority,
    isActive,
    definition: arranged ? { ...definition, layout: arranged } : definition,
    ...(aiNotes ? { aiNotes } : {}),
  }
  useKeepForm(kept, form)

  const issues = useMemo(() => {
    const list: FlowIssue[] = [...validateFlow(definition)]
    if (!name.trim()) list.unshift({ nodeId: null, message: "Give the chatbot a name" })
    if (triggerMatchType !== "any" && !keywordsText.split(",").some((k) => k.trim()))
      list.unshift({ nodeId: null, message: "Add at least one word that starts it, or let any message start it" })
    return list
  }, [definition, name, triggerMatchType, keywordsText])

  const tokens = availableTokens(definition.nodes)
  const canSave = issues.length === 0

  const updateNodes = (mutate: (nodes: FlowNode[]) => FlowNode[]) => {
    setServerError(null)
    setDefinition((prev) => ({ ...prev, nodes: mutate(prev.nodes) }))
  }

  const patchNode = (id: string, patch: Partial<FlowNode>) => {
    updateNodes((nodes) => nodes.map((n) => (n.id === id ? ({ ...n, ...patch } as FlowNode) : n)))
  }

  const addNode = useCallback((type: FlowNode["type"]): string => {
    const id = generateNodeId(type, new Set(definition.nodes.map((n) => n.id)))
    setServerError(null)
    setDefinition((prev) => ({
      entryNodeId: prev.entryNodeId || id,
      nodes: [...prev.nodes, emptyNode(type, id)],
    }))
    return id
  }, [definition.nodes])

  const removeNode = useCallback(
    (id: string) => {
      setServerError(null)
      setDefinition((prev) => removeNodeFromDefinition(prev, id))
      layout.forgetNode(id)
      setSelectedNodeId((current) => (current === id ? null : current))
    },
    [layout]
  )

  const handleRename = (oldId: string, newId: string) => {
    const trimmed = newId.trim()
    if (!trimmed || trimmed === oldId) return false
    // Two steps under one name could never be told apart again.
    if (definition.nodes.some((n) => n.id === trimmed)) {
      toast.error(`Another step is called "${trimmed}"`)
      return false
    }
    setServerError(null)
    setDefinition((prev) => renameNode(prev, oldId, trimmed))
    setAiNotes((prev) => prev?.map((note) => renameInNote(note, oldId, trimmed)))
    layout.renameNodeKey(oldId, trimmed)
    setSelectedNodeId((current) => (current === oldId ? trimmed : current))
    return true
  }

  const setEntry = useCallback((id: string) => {
    setServerError(null)
    setDefinition((prev) => ({ ...prev, entryNodeId: id }))
  }, [])

  /** Drag-connect and edge-delete both land here: one port, one target. */
  const connectPort = useCallback((sourceId: string, portId: string, targetId: string | undefined) => {
    setServerError(null)
    setDefinition((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === sourceId ? setPortTarget(n, portId, targetId) : n)),
    }))
  }, [])

  const handleSave = async () => {
    if (!canSave) return
    setIsSaving(true)
    setServerError(null)
    try {
      const keywords = keywordsText
        .split(",")
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean)
      const payload = {
        accountId: context.accountId,
        phoneNumberId: context.phoneNumberId,
        name: name.trim(),
        // Sent when empty too, or one that was cleared would stay.
        description: description.trim(),
        triggerMatchType,
        ...(triggerMatchType !== "any" ? { triggerKeywords: keywords } : {}),
        isActive,
        priority: Math.min(1000, Math.max(0, Math.trunc(Number(priority) || 0))),
        // The canvas arrangement travels with the definition. Rebuilt from the
        // live positions rather than reusing whatever `layout` was loaded with,
        // so a node deleted this session doesn't keep its coordinates.
        definition: { ...definition, layout: layout.layoutForSave() },
      }
      const saved = isEdit && flow ? await updateFlow(flow.id, payload) : await createFlow(payload)
      toast.success(isEdit ? "Chatbot updated" : isActive ? "Chatbot created" : "Chatbot created. It is switched off.")
      kept.forget(form)
      if (aiNotes) {
        forgetFlowAiDraft()
        formDrafts.save(getUserDataFromCookie()?.id, flowAskDraftId(context.phoneNumberId), "")
      }
      // Saved with it now. Left here, the next new chatbot would take these places over.
      saveFlowLayout(flow?.id ?? "new", {})
      // Read anew when it opens, not shown as it was before.
      queryClient.removeQueries({ queryKey: queryKeys.flow(context.accountId, saved.id) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.flows(context.accountId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.entitlementUsage(context.accountId) })
      if (stillHere()) router.push(`/dashboard/flows/${saved.id}`)
    } catch (err) {
      // Only now: once it is saved, the button stays off until the next page is there.
      setIsSaving(false)
      const message = getErrorMessage(err) || "Failed to save this chatbot"
      const nodeId = parseFlowErrorNodeId(message)
      setServerError({ nodeId, message })
      if (nodeId) setSelectedNodeId(nodeId)
      else toastActionError(err, "Failed to save this chatbot")
    }
  }

  const nodeIssues = useCallback(
    (id: string) => {
      const list = issues.filter((i) => i.nodeId === id).map((i) => i.message)
      if (serverError?.nodeId === id) list.push(serverError.message)
      return list
    },
    [issues, serverError]
  )
  const issueCountFor = useCallback((id: string) => nodeIssues(id).length, [nodeIssues])
  const selectedNode = definition.nodes.find((n) => n.id === selectedNodeId) || null

  // The notes are at the top, and the step's own words can be a screen or two below.
  const stepRef = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState(0)
  const openStep = (id: string) => {
    setSelectedNodeId(id)
    setOpened((n) => n + 1)
  }
  useEffect(() => {
    if (!opened) return
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    stepRef.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" })
  }, [opened])
  const stepIds = new Set(definition.nodes.map((n) => n.id))

  return (
    <DetailPane
      header={
        <DetailHeader
          alone
          back={flow ? `/dashboard/flows/${flow.id}` : "/dashboard/flows"}
          backLabel={flow ? "Back to the chatbot" : "Back to chatbots"}
          title={isEdit ? "Edit chatbot" : "New chatbot"}
          line={context.displayPhoneNumber || undefined}
          actions={
            <Button className="h-11 shrink-0 sm:h-10" onClick={handleSave} disabled={!canSave || isSaving}>
              {isSaving && <Loader2 className="animate-spin" />}
              {isEdit ? "Save changes" : "Create chatbot"}
            </Button>
          }
        />
      }
    >
      {kept.saved && (
        <DraftNote
          outdated={isEdit && kept.outdated}
          onDiscard={() => {
            kept.discard()
            forgetFlowAiDraft()
            saveFlowLayout(flow?.id ?? "new", {})
            onDiscarded()
          }}
        />
      )}

      {aiNotes && (
        <Block title="Written by AI">
          <p className="text-sm">
            Read every message before you save. The AI may have worded something in a way you wouldn&apos;t.
            {!isActive && " It stays off until you switch it on."}
          </p>
          {aiNotes.length > 0 && (
            <>
              <ul aria-label="Notes from the AI" className="mt-3 list-disc space-y-1.5 break-words pl-5 text-sm text-foreground-secondary">
                {aiNotes.map((note, i) => (
                  <li key={i}>
                    {noteParts(note, stepIds).map(({ text, stepId }, part) =>
                      stepId ? (
                        <button
                          key={part}
                          type="button"
                          className="focus-ring rounded-sm text-left font-medium text-primary-emphasis hover:underline"
                          onClick={() => openStep(stepId)}
                        >
                          {text}
                        </button>
                      ) : (
                        <span key={part}>{text}</span>
                      ),
                    )}
                  </li>
                ))}
              </ul>
              <Button variant="ghost" className="-ml-2 mt-1 h-11 px-2 sm:h-9" onClick={() => setAiNotes([])}>
                Hide these notes
              </Button>
            </>
          )}
        </Block>
      )}

      <Block title="What starts it" hint="A message that matches starts it. Chatbots go before rules, and between chatbots the lower priority number goes first.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div className="grid content-start gap-2">
            <Label htmlFor="flow-name">Name</Label>
            <Input id="flow-name" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder="Lead qualifier" />
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="flow-match">Started by</Label>
            <Select value={triggerMatchType} onValueChange={(v) => setTriggerMatchType(v as typeof triggerMatchType)}>
              <SelectTrigger id="flow-match">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="exact">A message that is exactly a keyword</SelectItem>
                <SelectItem value="contains">A message with a keyword in it</SelectItem>
                <SelectItem value="any">Any message</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {triggerMatchType !== "any" && (
            <div className="grid content-start gap-2">
              <Label htmlFor="flow-keywords">Keywords (comma separated)</Label>
              <Input
                id="flow-keywords"
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                placeholder="start, menu, hi"
              />
            </div>
          )}
          <div className="grid content-start gap-2">
            <Label htmlFor="flow-description">Description (optional)</Label>
            <Input id="flow-description" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="flow-priority">Priority</Label>
            <Input id="flow-priority" type="number" min={0} max={1000} value={priority} onChange={(e) => setPriority(e.target.value)} />
          </div>
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 self-end">
            <span className="text-base">On</span>
            <Switch aria-label="On" checked={isActive} onCheckedChange={setIsActive} />
          </label>
        </div>
      </Block>

      <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Block
          title="Steps"
          hint={
            definition.nodes.length === 0
              ? "Tap a kind of step to add it, or drag it in. The chat runs from the entry step and follows the arrows."
              : "Tap a step to edit it. Drag from a dot to another step to connect them. Pick an arrow and press Delete to take it away."
          }
        >
          <FlowCanvas
            definition={definition}
            positions={layout.positions}
            selectedNodeId={selectedNodeId}
            issueCountFor={issueCountFor}
            onSelect={setSelectedNodeId}
            onMoveNode={layout.moveNode}
            onCommitPositions={() => {
              layout.commitPositions()
              setSettled((n) => n + 1)
            }}
            onConnectPort={connectPort}
            onAddNode={addNode}
            onPlaceNode={layout.placeNode}
            onRemoveNode={removeNode}
            onSetEntry={setEntry}
            onAutoArrange={() => {
              layout.resetLayout()
              setSettled((n) => n + 1)
            }}
          />
        </Block>

        <div className="min-w-0 space-y-2">
          <div ref={stepRef}>
            <Block title={selectedNode ? "This step" : "No step picked"} hint={selectedNode ? undefined : "Tap one to edit what it says and where it goes."}>
              {selectedNode && (
                <FlowNodeEditor
                  node={selectedNode}
                  definition={definition}
                  isEntry={definition.entryNodeId === selectedNode.id}
                  issues={nodeIssues(selectedNode.id)}
                  tokens={tokens}
                  onPatch={patchNode}
                  onRename={handleRename}
                  onRemove={removeNode}
                  onSetEntry={setEntry}
                  onAddNode={addNode}
                />
              )}
            </Block>
          </div>

          <Block title={issues.length === 0 ? "Ready" : "Before you can save"}>
            {issues.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-success">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> Nothing is missing.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {issues.map((issue, i) => (
                  <li key={i} className="flex items-start gap-2 break-words text-sm text-destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    {issue.nodeId ? (
                      // On a canvas the step it is about can be off screen.
                      <button
                        type="button"
                        className="focus-ring min-w-0 rounded-sm text-left hover:underline"
                        onClick={() => setSelectedNodeId(issue.nodeId)}
                      >
                        <span className="font-mono text-xs">[{issue.nodeId}]</span> {issue.message}
                      </button>
                    ) : (
                      <span className="min-w-0">{issue.message}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {serverError && !serverError.nodeId && <p className="mt-2 text-sm text-destructive">{serverError.message}</p>}
          </Block>

          <Block title="Try it" hint="Plays the chat here. Nothing is sent.">
            <FlowSimulator definition={definition} />
          </Block>
        </div>
      </div>
    </DetailPane>
  )
}

/** As `DetailSection`, as wide as it can be. */
function Block({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <section className="min-w-0 bg-card px-4 py-4 sm:px-6">
      <h2 className="text-base font-medium leading-snug">{title}</h2>
      {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      {children && <div className="mt-3">{children}</div>}
    </section>
  )
}
