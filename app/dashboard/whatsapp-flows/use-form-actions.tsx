"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RefreshCw, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { ConfirmDelete } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { queryKeys } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { deleteWhatsappFlow, syncWhatsappFlow, type WhatsappFlow } from "@/services/api"

/** What can be done to a form, the same from the list and from its own page. */
export function useFormActions(accountId: string | undefined) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState<WhatsappFlow | null>(null)
  const reread = () => queryClient.invalidateQueries({ queryKey: queryKeys.whatsappFlows(accountId ?? "") })

  const sync = useMutation({
    mutationFn: (form: WhatsappFlow) => syncWhatsappFlow(form.id, accountId as string),
    onSuccess: (updated, form) => {
      // The answer is the form as it is now: Meta owns its status.
      queryClient.setQueryData(queryKeys.whatsappFlow(accountId ?? "", form.id), updated)
      toast.success(`Meta says: ${updated.status.toLowerCase()}`)
      void reread()
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Couldn't check with Meta"),
  })
  const remove = useMutation({
    mutationFn: (form: WhatsappFlow) => deleteWhatsappFlow(form.id, accountId as string),
    onSuccess: (_, form) => {
      toast.success("Form deleted")
      // Where they are now: another one may have been opened meanwhile.
      if (window.location.pathname.startsWith(`/dashboard/whatsapp-flows/${form.id}`)) router.push("/dashboard/whatsapp-flows")
      // Going back to it asks again, rather than showing it as it was.
      void queryClient.invalidateQueries({ queryKey: queryKeys.whatsappFlow(accountId ?? "", form.id), refetchType: "none" })
      void reread()
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Couldn't delete this form"),
  })

  return {
    busyId: remove.isPending ? remove.variables.id : sync.isPending ? sync.variables.id : null,
    menu: (form: WhatsappFlow) => (
      <>
        <DropdownMenuItem onSelect={() => sync.mutate(form)}>
          <RefreshCw /> Check its status with Meta
        </DropdownMenuItem>
        {/* Once published it can only be retired: Meta keeps it. */}
        {!form.publishedAt && form.status !== "PUBLISHED" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(form)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </>
        )}
      </>
    ),
    dialogs: (
      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="This removes the form from Meta too. Answers already received are kept."
        onConfirm={() => deleting && accountId && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    ),
  }
}
