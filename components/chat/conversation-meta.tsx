"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { getErrorMessage } from "@/lib/errors"
import { Check, ChevronDown, Plus, Tag, UserCircle, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { toast } from "react-hot-toast"
import {
  assignConversation,
  unassignConversation,
  addConversationLabel,
  removeConversationLabel,
  type Conversation,
} from "@/services/api"
import { useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@/hooks/use-queries"
import { publishConversationUpdate } from "@/hooks/use-whatsapp-conversations"
import { useTeamMembers } from "@/hooks/use-team-members"
import { displayLabel, initials } from "@/lib/team-display"

// Both are optimistic: local state updates immediately, then re-syncs from
// props when the WS broadcast (or a refetch) lands the authoritative values.

/** Who handles this chat. */
export function ConversationAssignee({
  conversationId,
  accountId,
  assigneeId,
  assigneeName,
}: {
  conversationId: string
  accountId: string
  assigneeId: string | null
  assigneeName: string | null
}) {
  const { assignees } = useTeamMembers(accountId)

  const [localAssignee, setLocalAssignee] = useState<{ id: string | null; name: string | null }>({
    id: assigneeId,
    name: assigneeName,
  })

  useEffect(() => {
    setLocalAssignee({ id: assigneeId, name: assigneeName })
  }, [assigneeId, assigneeName])

  const handleAssign = async (userId: string, name: string) => {
    const prev = localAssignee
    setLocalAssignee({ id: userId, name })
    try {
      publishConversationUpdate(await assignConversation(conversationId, accountId, userId))
      toast.success(`Assigned to ${name}`)
    } catch (err) {
      setLocalAssignee(prev)
      toast.error(getErrorMessage(err) || "Failed to assign")
    }
  }

  const handleUnassign = async () => {
    const prev = localAssignee
    setLocalAssignee({ id: null, name: null })
    try {
      publishConversationUpdate(await unassignConversation(conversationId, accountId))
      toast.success("Unassigned")
    } catch (err) {
      setLocalAssignee(prev)
      toast.error(getErrorMessage(err) || "Failed to unassign")
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="h-11 sm:h-10">
            {localAssignee.id ? (
              <>
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary/15 text-[9px] font-medium text-primary mr-1.5">
                  {initials(localAssignee.name || "?")}
                </span>
                {localAssignee.name}
              </>
            ) : (
              <>
                <UserCircle className="mr-1.5 h-4 w-4" /> Unassigned
              </>
            )}
            <ChevronDown className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          <DropdownMenuLabel className="text-xs">Assign to</DropdownMenuLabel>
          {assignees.map((a) => (
            <DropdownMenuItem key={a.userId} onClick={() => handleAssign(a.userId, a.name)}>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary/15 text-[9px] font-medium text-primary mr-2">
                {initials(a.name)}
              </span>
              <span className="flex-1 truncate">{a.name}</span>
              {localAssignee.id === a.userId && <Check className="h-3.5 w-3.5" />}
            </DropdownMenuItem>
          ))}
          {localAssignee.id && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleUnassign}>
                <UserCircle className="mr-2 h-4 w-4" /> Unassign
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/**
 * The customer's labels, with a way to add and remove them. The same ones as on
 * their contact page and in campaigns, whichever chat they are changed from.
 */
export function ConversationLabels({
  conversationId,
  accountId,
  labels,
  knownLabels,
}: {
  conversationId: string
  accountId: string
  labels: string[]
  knownLabels: string[]
}) {
  const [localLabels, setLocalLabels] = useState<string[]>(labels)
  const [labelInput, setLabelInput] = useState("")
  const queryClient = useQueryClient()
  const [addOpen, setAddOpen] = useState(false)

  useEffect(() => {
    setLocalLabels(labels)
  }, [labels])

  // Quick changes go out one after another, so each answer includes the ones
  // before it. Only the last is shown: an earlier answer would briefly undo a
  // change still on its way.
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const waiting = useRef(0)
  const answer = useRef<Conversation | null>(null)
  const save = async (request: () => Promise<Conversation>, undo: () => void, failed: string) => {
    waiting.current++
    const mine = queue.current.then(request)
    queue.current = mine.catch(() => undefined)
    try {
      answer.current = await mine
    } catch (err) {
      undo()
      toast.error(getErrorMessage(err) || failed)
    }
    if (--waiting.current > 0 || !answer.current) return
    const conversation = answer.current
    answer.current = null
    publishConversationUpdate(conversation)
    queryClient.invalidateQueries({ queryKey: queryKeys.contactTags(accountId) })
    queryClient.invalidateQueries({ queryKey: ["contact-by-number", accountId, conversation.contactWaId] })
  }

  const handleAddLabel = (raw: string) => {
    const label = raw.trim().toLowerCase()
    if (!label || localLabels.includes(label)) {
      setLabelInput("")
      setAddOpen(false)
      return
    }
    setLocalLabels((prev) => [...prev, label])
    setLabelInput("")
    setAddOpen(false)
    void save(
      () => addConversationLabel(conversationId, accountId, label),
      () => setLocalLabels((prev) => prev.filter((l) => l !== label)),
      "Failed to add label",
    )
  }

  const handleRemoveLabel = (label: string) => {
    setLocalLabels((prev) => prev.filter((l) => l !== label))
    void save(
      () => removeConversationLabel(conversationId, accountId, label),
      () => setLocalLabels((prev) => (prev.includes(label) ? prev : [...prev, label])),
      "Failed to remove label",
    )
  }

  // Label suggestions: known labels across the account, minus ones already set,
  // filtered by what's typed.
  const suggestions = useMemo(() => {
    const q = labelInput.trim().toLowerCase()
    return knownLabels
      .filter((l) => !localLabels.includes(l))
      .filter((l) => !q || l.includes(q))
      .slice(0, 6)
  }, [knownLabels, localLabels, labelInput])

  return (
    <div className="flex flex-wrap items-center gap-2">
      {localLabels.map((label) => (
        <Badge key={label} variant="secondary" className="h-11 max-w-full gap-1 pl-3 pr-1 text-sm sm:h-10">
          <span className="truncate">{displayLabel(label)}</span>
          <button
            onClick={() => handleRemoveLabel(label)}
            aria-label={`Remove ${label} label`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-background/60"
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      ))}

      <Popover open={addOpen} onOpenChange={setAddOpen}>
        <PopoverTrigger asChild>
          {/* Icon-only, this read as a dead "+" next to the tag glyph — say
              what it does. */}
          <Button variant="outline" className="h-11 sm:h-10" title="Add a label to this customer">
            <Tag className="mr-1.5 h-3.5 w-3.5" /> Add label
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56 p-2 space-y-2">
          <Input
            autoFocus
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddLabel(labelInput)
            }}
            placeholder="Add a label…"
            className="h-8"
          />
          {suggestions.length > 0 && (
            <div className="space-y-0.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => handleAddLabel(s)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1 text-sm hover:bg-accent"
                >
                  <Tag className="h-3.5 w-3.5 text-muted-foreground" /> {displayLabel(s)}
                </button>
              ))}
            </div>
          )}
          {labelInput.trim() && !suggestions.includes(labelInput.trim().toLowerCase()) && (
            <button
              onClick={() => handleAddLabel(labelInput)}
              className="flex w-full items-center gap-2 rounded px-2 py-1 text-sm hover:bg-accent"
            >
              <Plus className="h-3.5 w-3.5" /> Create "{labelInput.trim().toLowerCase()}"
            </button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
