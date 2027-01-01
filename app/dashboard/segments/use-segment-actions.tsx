"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Megaphone, Pencil, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { ConfirmDelete } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { queryKeys } from "@/hooks/use-queries"
import { useStillHere } from "@/hooks/use-still-here"
import { getErrorMessage } from "@/lib/errors"
import { deleteSegment, type Segment } from "@/services/api"

/** What can be done to a segment, the same from the list and from its own page. */
export function useSegmentActions(accountId: string | null) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState<Segment | null>(null)

  const remove = useMutation({
    mutationFn: (segment: Segment) => deleteSegment(segment.id, accountId as string),
    onSuccess: (_, segment) => {
      toast.success("Segment deleted")
      // Where they are now: another segment may have been opened meanwhile.
      if (window.location.pathname.startsWith(`/dashboard/segments/${segment.id}`)) router.push("/dashboard/segments")
      // Going back to it asks again, rather than showing it as it was.
      void queryClient.invalidateQueries({ queryKey: queryKeys.segment(accountId ?? "", segment.id), refetchType: "none" })
      void queryClient.invalidateQueries({ queryKey: queryKeys.segments(accountId ?? "") })
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Failed to delete segment"),
  })

  return {
    busyId: remove.isPending ? remove.variables.id : null,
    menu: (segment: Segment) => (
      <>
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/campaigns?segment=${segment.id}`}>
            <Megaphone /> Message them
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/segments/${segment.id}/edit`}>
            <Pencil /> Edit
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(segment)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </>
    ),
    dialogs: (
      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="Your customers are not affected. Only the saved group goes. This can't be undone."
        onConfirm={() => deleting && accountId && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    ),
  }
}

/** After one is made or changed: the list, the segment and its members are all read again. */
export function useSegmentSaved(accountId: string | null) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const stillHere = useStillHere()
  return (segment: Segment) => {
    if (accountId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.segments(accountId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.segment(accountId, segment.id) })
      void queryClient.invalidateQueries({ queryKey: ["segment-contacts", accountId, segment.id] })
    }
    if (stillHere()) router.push(`/dashboard/segments/${segment.id}`)
  }
}
