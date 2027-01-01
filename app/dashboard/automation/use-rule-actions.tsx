"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Pencil, Power, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { ConfirmDelete } from "@/components/open-list"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { queryKeys } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { deleteAutomationRule, updateAutomationRule, type AutomationRule } from "@/services/api"

/** What can be done to a rule, the same from the list and from its own page. */
export function useRuleActions(accountId: string | undefined) {
  const router = useRouter()
  const pathname = usePathname()
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState<AutomationRule | null>(null)
  const reread = () => queryClient.invalidateQueries({ queryKey: queryKeys.automationRules(accountId ?? "") })

  const turn = useMutation({
    mutationFn: ({ rule, on }: { rule: AutomationRule; on: boolean }) =>
      updateAutomationRule(rule.id, { accountId: accountId as string, isActive: on }),
    // Waited for, so the switch doesn't jump back until the list is read again.
    onSuccess: reread,
    onError: (err) => toast.error(getErrorMessage(err) || "Failed to update rule"),
  })
  const remove = useMutation({
    mutationFn: (rule: AutomationRule) => deleteAutomationRule(rule.id, accountId as string),
    onSuccess: (_, rule) => {
      toast.success("Rule deleted")
      // Where they are now: another rule may have been opened meanwhile.
      if (window.location.pathname.startsWith(`/dashboard/automation/${rule.id}`)) router.push("/dashboard/automation")
      void reread()
    },
    onError: (err) => toast.error(getErrorMessage(err) || "Failed to delete rule"),
  })

  return {
    busyId: remove.isPending ? remove.variables.id : turn.isPending ? turn.variables.rule.id : null,
    turn: (rule: AutomationRule, on: boolean) => turn.mutate({ rule, on }),
    menu: (rule: AutomationRule) => (
      <>
        {/* Its open form has the switch. Turned here, saving that form would turn it back. */}
        {pathname !== `/dashboard/automation/${rule.id}/edit` && (
          <DropdownMenuItem onSelect={() => turn.mutate({ rule, on: !rule.isActive })}>
            <Power /> {rule.isActive ? "Turn off" : "Turn on"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href={`/dashboard/automation/${rule.id}/edit`}>
            <Pencil /> Edit
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(rule)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </>
    ),
    dialogs: (
      <ConfirmDelete
        title={deleting && `Delete "${deleting.name}"?`}
        description="This can't be undone."
        onConfirm={() => deleting && accountId && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    ),
  }
}
