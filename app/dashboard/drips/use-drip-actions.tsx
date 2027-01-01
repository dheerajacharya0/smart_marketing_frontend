"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { Pencil, Power, Trash2, UserPlus, Users } from "lucide-react"
import { toast } from "react-hot-toast"
import { ConfirmDelete } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { queryKeys } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { deleteDrip, updateDrip, type DripSequence } from "@/services/api"
import { EnrollDialog } from "./enroll-dialog"

/** Everything shown about who is in a series: counts, places and the list of people. */
export function rereadDripPeople(queryClient: QueryClient, accountId: string, dripId: string) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.drip(accountId, dripId) })
  void queryClient.invalidateQueries({ queryKey: queryKeys.dripCounts(accountId, dripId) })
  void queryClient.invalidateQueries({ queryKey: ["drip-enrollments", accountId, dripId] })
}

/** What can be done to a follow-up series, the same from the list and from its own pages. */
export function useDripActions(accountId: string | undefined) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState<DripSequence | null>(null)
  const [adding, setAdding] = useState<DripSequence | null>(null)
  const reread = () => {
    // How many are switched on, of what the plan allows.
    void queryClient.invalidateQueries({ queryKey: queryKeys.entitlementUsage(accountId ?? "") })
    return queryClient.invalidateQueries({ queryKey: queryKeys.drips(accountId ?? "") })
  }

  const turn = useMutation({
    mutationFn: ({ drip, on }: { drip: DripSequence; on: boolean }) => updateDrip(drip.id, { accountId: accountId as string, isActive: on }),
    // Waited for, so the switch doesn't jump back until they are read again.
    onSuccess: (_, { drip }) =>
      Promise.all([reread(), queryClient.invalidateQueries({ queryKey: queryKeys.drip(accountId ?? "", drip.id) })]),
    onError: (err) => toastActionError(err, "Couldn't change this series"),
  })
  const remove = useMutation({
    mutationFn: (drip: DripSequence) => deleteDrip(drip.id, accountId as string),
    onSuccess: (_, drip) => {
      toast.success("Follow-up deleted")
      // Where they are now: another one may have been opened meanwhile.
      if (window.location.pathname.startsWith(`/dashboard/drips/${drip.id}`)) router.push("/dashboard/drips")
      // Going back to it asks again, rather than showing it as it was.
      void queryClient.invalidateQueries({ queryKey: queryKeys.drip(accountId ?? "", drip.id), refetchType: "none" })
      void reread()
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Failed to delete this follow-up"),
  })

  return {
    busyId: remove.isPending ? remove.variables.id : turn.isPending ? turn.variables.drip.id : null,
    turn: (drip: DripSequence, on: boolean) => turn.mutate({ drip, on }),
    addPeople: setAdding,
    menu: (drip: DripSequence) => (
      <>
        <DropdownMenuItem onSelect={() => setAdding(drip)}>
          <UserPlus /> Add people
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/drips/${drip.id}/enrollments`}>
            <Users /> See who is in it
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => turn.mutate({ drip, on: !drip.isActive })}>
          <Power /> {drip.isActive ? "Turn off" : "Turn on"}
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/drips/${drip.id}/edit`}>
            <Pencil /> Edit
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(drip)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </>
    ),
    dialogs: (
      <>
        <ConfirmDelete
          title={deleting && `Delete "${deleting.name}"?`}
          description="Everyone in it stops getting its messages right away. This can't be undone."
          onConfirm={() => deleting && accountId && remove.mutate(deleting)}
          onClose={() => setDeleting(null)}
        />
        {accountId && adding && (
          <EnrollDialog
            open
            onOpenChange={(open) => !open && setAdding(null)}
            dripId={adding.id}
            accountId={accountId}
            steps={adding.steps ?? []}
            off={!adding.isActive}
            onEnrolled={() => rereadDripPeople(queryClient, accountId, adding.id)}
          />
        )}
      </>
    ),
  }
}
