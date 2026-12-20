"use client"

import Link from "next/link"
import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, Plus, Tags, Trash2 } from "lucide-react"
import { toast } from "react-hot-toast"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { queryKeys, useAiTags } from "@/hooks/use-queries"
import { getErrorMessage, getErrorStatus } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import { cleanTags, tagListIssue } from "@/lib/ai-tags"
import { saveAiTags, testAiTags, type AiTagDefinition, type AiTagSettings } from "@/services/api"
import { formatResetDay } from "./ai-usage-summary"

interface Props {
  accountId: string
  phoneNumberId: string
  /** Shown in the title when the account has more than one number. */
  numberLabel?: string
}

const count = (n: number) => n.toLocaleString("en-IN")

/**
 * AI tagging for one number: the AI reads what customers write and adds the
 * owner's tags that fit to the contact, which can start "tag added"
 * automations and drips. Owners and admins only; an agent gets a 403 and
 * sees nothing, as does anyone on a backend without the feature (404).
 */
export function AiTagsCard({ accountId, phoneNumberId, numberLabel }: Props) {
  const query = useAiTags(accountId, phoneNumberId)
  const queryClient = useQueryClient()

  const [enabled, setEnabled] = useState(false)
  const [rows, setRows] = useState<AiTagDefinition[]>([])
  const [saving, setSaving] = useState(false)
  const [formFrom, setFormFrom] = useState<string | null>(null)
  const [tryText, setTryText] = useState("")
  const [trying, setTrying] = useState(false)
  const [tried, setTried] = useState<{ text: string; tags: string[] } | null>(null)

  // Loaded (or saved, or another number): the form starts from the saved values.
  const s = query.data
  const savedForm = s ? JSON.stringify([s.phoneNumberId, s.enabled, s.tags]) : null
  if (s && savedForm !== formFrom) {
    setFormFrom(savedForm)
    setEnabled(s.enabled)
    setRows(s.tags.map((t) => ({ ...t })))
  }

  const status = getErrorStatus(query.error)
  if (status === 403 || status === 404) return null

  const header = (
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base">
        <Tags className="h-4 w-4 text-primary" aria-hidden />
        AI tags{numberLabel ? ` · ${numberLabel}` : ""}
      </CardTitle>
      <CardDescription>
        AI reads what customers write and adds the tags from your list that fit, like{" "}
        <span className="font-medium">complaint</span> or <span className="font-medium">ready-to-buy</span>. A tag
        can start an automation rule or a drip with the &ldquo;Tag added&rdquo; trigger. The AI only adds tags,
        never removes them, and tags every chat, even one a person is handling.
      </CardDescription>
    </CardHeader>
  )

  if (query.isLoading) {
    return (
      <Card>
        {header}
        <CardContent className="space-y-3">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-24 w-full" />
        </CardContent>
      </Card>
    )
  }

  if (query.isError || !query.data) {
    return (
      <Card>
        {header}
        <CardContent className="flex items-center gap-3 text-sm text-muted-foreground">
          Couldn&apos;t load the AI tag settings.
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  const settings: AiTagSettings = query.data
  const issue = tagListIssue(rows, settings)
  const needsTag = enabled && rows.length === 0
  const blocked = Boolean(issue) || needsTag
  const usage = settings.usage
  const usedUp = usage !== null && usage.limit !== null && usage.used >= usage.limit

  const updateRow = (index: number, patch: Partial<AiTagDefinition>) =>
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))

  const save = async () => {
    if (blocked) return
    setSaving(true)
    try {
      const saved = await saveAiTags(phoneNumberId, accountId, { enabled, tags: cleanTags(rows) })
      queryClient.setQueryData(queryKeys.aiTags(accountId, phoneNumberId), saved)
      toast.success(saved.enabled ? "AI tags are on" : "AI tag settings saved")
    } catch (err) {
      toastActionError(err, "Couldn't save the AI tag settings")
    } finally {
      setSaving(false)
    }
  }

  const tryIt = async () => {
    const text = tryText.trim()
    // Enter while a try is running would send it again.
    if (trying || !text || issue || rows.length === 0) return
    setTrying(true)
    try {
      const result = await testAiTags(phoneNumberId, accountId, { text, tags: cleanTags(rows) })
      setTried({ text, tags: result.tags })
    } catch (err) {
      toast.error(getErrorMessage(err) || "Couldn't try that message")
    } finally {
      setTrying(false)
    }
  }

  return (
    <Card>
      {header}
      <CardContent className="space-y-5">
        {!settings.planAllows && (
          <p className="rounded-md border border-border-subtle bg-muted/50 p-3 text-sm">
            AI tags are part of the Growth and Pro plans.{" "}
            <Link href="/dashboard/settings/plan" className="font-medium text-primary underline-offset-4 hover:underline">
              See plans
            </Link>
          </p>
        )}

        <div className="flex items-center gap-3">
          <Switch
            id={`ai-tags-${phoneNumberId}`}
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={!settings.planAllows && !enabled}
          />
          <Label htmlFor={`ai-tags-${phoneNumberId}`}>Tag incoming messages with AI</Label>
        </div>

        {usage && (
          <p className={`text-xs ${usedUp ? "text-destructive" : "text-muted-foreground"}`} data-testid="ai-tags-usage">
            {usage.limit !== null
              ? `${count(usage.used)} of ${count(usage.limit)} checks used this month (all your numbers together). `
              : `${count(usage.used)} checks this month. `}
            One check reads all the messages a customer sends in a row.{" "}
            {usedUp
              ? `None left: new messages aren't tagged until ${formatResetDay(usage.resetsOn)}.`
              : `Resets ${formatResetDay(usage.resetsOn)}.`}
          </p>
        )}

        <div className="space-y-2">
          <Label>Your tags</Label>
          {settings.suggested && (
            <p className="text-xs text-muted-foreground">
              Suggested to start with. Change them to fit your business, then save.
            </p>
          )}
          <div className="space-y-2">
            {rows.map((row, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-md border p-2 sm:flex-row sm:items-center">
                <Input
                  value={row.name}
                  maxLength={settings.maxTagNameChars}
                  onChange={(e) => updateRow(i, { name: e.target.value })}
                  placeholder="tag-name"
                  aria-label={`Tag ${i + 1} name`}
                  className="h-9 sm:w-[180px]"
                />
                <Input
                  value={row.meaning}
                  maxLength={settings.maxTagMeaningChars}
                  onChange={(e) => updateRow(i, { meaning: e.target.value })}
                  placeholder="When to add it, e.g. asks about a price or discount"
                  aria-label={`Tag ${i + 1} meaning`}
                  className="h-9 flex-1"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0 self-end sm:self-auto"
                  aria-label={`Remove tag ${row.name || i + 1}`}
                  onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRows((prev) => [...prev, { name: "", meaning: "" }])}
              disabled={rows.length >= settings.maxTags}
            >
              <Plus className="mr-1 h-4 w-4" />
              Add tag
            </Button>
            <span className="text-xs text-muted-foreground">
              {rows.length} / {settings.maxTags}
            </span>
          </div>
          {(issue || needsTag) && (
            <p className="text-xs text-destructive">{issue ?? "Add at least one tag to turn this on."}</p>
          )}
          <p className="text-xs text-muted-foreground">
            Tag names are saved in lower case, like all contact tags. A &ldquo;Tag added&rdquo; rule runs once per
            contact, the first time they get the tag.
          </p>
        </div>

        <div className="flex justify-end">
          <Button onClick={() => void save()} disabled={saving || blocked}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save
          </Button>
        </div>

        {settings.planAllows && (
          <div className="space-y-2 border-t pt-5">
            <Label htmlFor={`ai-tags-try-${phoneNumberId}`}>Try it</Label>
            <p className="text-xs text-muted-foreground">
              Write a message as a customer would. Uses the tags above, saved or not. Nothing is tagged.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id={`ai-tags-try-${phoneNumberId}`}
                value={tryText}
                maxLength={1000}
                onChange={(e) => setTryText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void tryIt()
                }}
                placeholder="e.g. my order hasn't come yet, it's been a week"
                className="h-9 flex-1"
              />
              <Button
                variant="secondary"
                onClick={() => void tryIt()}
                disabled={trying || !tryText.trim() || Boolean(issue) || rows.length === 0}
              >
                {trying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Try
              </Button>
            </div>
            {tried && (
              <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
                {tried.tags.length ? (
                  <>
                    <span className="text-muted-foreground">Would add:</span>
                    {tried.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        {tag}
                      </Badge>
                    ))}
                  </>
                ) : (
                  <span className="text-muted-foreground">No tag fits this message.</span>
                )}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
