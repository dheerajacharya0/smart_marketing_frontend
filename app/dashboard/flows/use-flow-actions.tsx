"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Pencil, Power, Trash2, Users } from "lucide-react"
import { toast } from "react-hot-toast"
import { ConfirmDelete } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { queryKeys } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { deleteFlow, updateFlow, type Flow } from "@/services/api"

/** What can be done to a chatbot, the same from the list and from its own page. */
export function useFlowActions(accountId: string | undefined) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState<Flow | null>(null)
  const reread = () => {
    // How many are switched on, of what the plan allows.
    void queryClient.invalidateQueries({ queryKey: queryKeys.entitlementUsage(accountId ?? "") })
    return queryClient.invalidateQueries({ queryKey: queryKeys.flows(accountId ?? "") })
  }

  const turn = useMutation({
    mutationFn: ({ flow, on }: { flow: Flow; on: boolean }) => updateFlow(flow.id, { accountId: accountId as string, isActive: on }),
    // Waited for, so the switch doesn't jump back until they are read again.
    onSuccess: (_, { flow }) =>
      Promise.all([reread(), queryClient.invalidateQueries({ queryKey: queryKeys.flow(accountId ?? "", flow.id) })]),
    onError: (err) => toastActionError(err, "Couldn't change this chatbot"),
  })
  const remove = useMutation({
    mutationFn: (flow: Flow) => deleteFlow(flow.id, accountId as string),
    onSuccess: (_, flow) => {
      toast.success("Chatbot deleted")
      // Where they are now: another one may have been opened meanwhile.
      if (window.location.pathname.startsWith(`/dashboard/flows/${flow.id}`)) router.push("/dashboard/flows")
      // Going back to it asks again, rather than showing it as it was.
      void queryClient.invalidateQueries({ queryKey: queryKeys.flow(accountId ?? "", flow.id), refetchType: "none" })
      void reread()
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Failed to delete this chatbot"),
  })

  return {
    busyId: remove.isPending ? remove.variables.id : turn.isPending ? turn.variables.flow.id : null,
    turn: (flow: Flow, on: boolean) => turn.mutate({ flow, on }),
    menu: (flow: Flow) => (
      <>
        <DropdownMenuItem onSelect={() => turn.mutate({ flow, on: !flow.isActive })}>
          <Power /> {flow.isActive ? "Turn off" : "Turn on"}
        </DropdownMenuItem>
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
      </>
    ),
    dialogs: (
      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="Anyone talking to it now stops right away. This can't be undone."
        onConfirm={() => deleting && accountId && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    ),
  }
}
