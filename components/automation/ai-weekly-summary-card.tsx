"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Mail } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { queryKeys, useAiWeeklySummary } from "@/hooks/use-queries"
import { getErrorStatus } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { saveAiWeeklySummary } from "@/services/api"

interface Props {
  accountId: string
}

/**
 * The Monday email to the account owner on what the AI did last week. One
 * switch for the whole account, saved as soon as it is flipped. Owners and
 * admins only; an agent (403) or an older backend (404) sees nothing.
 */
export function AiWeeklySummaryCard({ accountId }: Props) {
  const query = useAiWeeklySummary(accountId)
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)

  const status = getErrorStatus(query.error)
  if (status === 403 || status === 404) return null

  const header = (
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base">
        <Mail className="h-4 w-4 text-primary" aria-hidden />
        Weekly summary email
      </CardTitle>
      <CardDescription>
        Every Monday morning, the account owner gets an email on what the AI did last week: how many messages it
        answered, the chats it handed to your team and what those customers wanted, and the tags it added. It is
        sent only in a week the AI did something.
      </CardDescription>
    </CardHeader>
  )

  if (query.isLoading) {
    return (
      <Card>
        {header}
        <CardContent>
          <Skeleton className="h-6 w-48" />
        </CardContent>
      </Card>
    )
  }

  if (query.isError || !query.data) {
    return (
      <Card>
        {header}
        <CardContent className="flex items-center gap-3 text-sm text-muted-foreground">
          Couldn&apos;t load this setting.
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  const enabled = query.data.enabled

  const change = async (next: boolean) => {
    if (saving) return
    setSaving(true)
    try {
      const saved = await saveAiWeeklySummary(accountId, next)
      queryClient.setQueryData(queryKeys.aiWeeklySummary(accountId), saved)
      toast.success(saved.enabled ? "Weekly summary email is on" : "Weekly summary email is off")
    } catch (err) {
      toastActionError(err, "Couldn't change the weekly summary email")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      {header}
      <CardContent>
        <div className="flex items-center gap-3">
          <Switch
            id="ai-weekly-summary"
            checked={enabled}
            disabled={saving}
            onCheckedChange={(next) => void change(next)}
          />
          <Label htmlFor="ai-weekly-summary">{enabled ? "On" : "Off"}</Label>
        </div>
      </CardContent>
    </Card>
  )
}
