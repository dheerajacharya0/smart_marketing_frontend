"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "react-hot-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { queryKeys, useAiAutoReply } from "@/hooks/use-queries"
import { getErrorStatus } from "@/lib/errors"
import { toastActionError } from "@/lib/plan-limit-toast"
import {
  COMMON_TIME_ZONES,
  DAY_LABELS,
  MAX_BUSINESS_INFO_CHARS,
  duringHoursLabel,
  fromDayRows,
  hoursIssue,
  toDayRows,
  valueToWait,
  waitToValue,
  type DayRow,
} from "@/lib/ai-auto-reply"
import { saveAiAutoReply, type AiAutoReplySettings } from "@/services/api"
import { AiKnowledgeSources } from "./ai-knowledge-sources"
import { AiTestChat } from "./ai-test-chat"
import { AiUsageSummary } from "./ai-usage-summary"

interface Props {
  accountId: string
  phoneNumberId: string
  /** Shown in the title when the account has more than one number. */
  numberLabel?: string
}

/**
 * AI auto-reply for one number: outside business hours (and inside them, after
 * a wait for the team, when the owner chooses), the AI answers from the
 * owner's business info and hands anything else to the team. Owners and
 * admins only; an agent gets a 403 and sees nothing.
 */
export function AiAutoReplyCard({ accountId, phoneNumberId, numberLabel }: Props) {
  const query = useAiAutoReply(accountId, phoneNumberId)
  const queryClient = useQueryClient()

  const [enabled, setEnabled] = useState(false)
  const [businessInfo, setBusinessInfo] = useState("")
  const [timeZone, setTimeZone] = useState("Asia/Kolkata")
  const [rows, setRows] = useState<DayRow[]>([])
  const [handoffMessage, setHandoffMessage] = useState("")
  const [wait, setWait] = useState<number | null>(null)
  const [bookingUrl, setBookingUrl] = useState("")
  const [saving, setSaving] = useState(false)
  const [formFrom, setFormFrom] = useState<string | null>(null)

  // Loaded (or reloaded for another number): the form starts from the saved
  // values. Keyed on the form's own fields, not the whole answer: adding or
  // removing a website or PDF answers with the same fields, and must not
  // throw away what is typed in the form and not saved yet.
  const s = query.data
  const savedForm = s
    ? JSON.stringify([
        s.phoneNumberId,
        s.enabled,
        s.businessInfo,
        s.timeZone,
        s.hours,
        s.handoffMessage,
        s.duringHoursWaitMinutes ?? null,
        s.bookingUrl ?? "",
      ])
    : null
  if (s && savedForm !== formFrom) {
    setFormFrom(savedForm)
    setEnabled(s.enabled)
    setBusinessInfo(s.businessInfo)
    setTimeZone(s.timeZone)
    setRows(toDayRows(s.hours))
    setHandoffMessage(s.handoffMessage)
    setWait(s.duringHoursWaitMinutes ?? null)
    setBookingUrl(s.bookingUrl ?? "")
  }

  const zones = useMemo(
    () => (COMMON_TIME_ZONES.includes(timeZone) ? COMMON_TIME_ZONES : [timeZone, ...COMMON_TIME_ZONES]),
    [timeZone],
  )

  if (getErrorStatus(query.error) === 403) return null

  const header = (
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden />
        AI auto-reply{numberLabel ? ` · ${numberLabel}` : ""}
      </CardTitle>
      <CardDescription>
        Outside your business hours (and during them too, if you choose), AI answers customers using only the
        business info, websites and PDFs you add here. Anything it
        can&apos;t answer, it tells the customer your team will reply, and marks the chat{" "}
        <span className="font-medium">needs-human</span>. It stays out of chats assigned to someone (assign a chat
        to yourself to keep the AI out while you handle it) and messages answered by your automation rules and
        chatbots.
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
          Couldn&apos;t load the AI auto-reply settings.
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    )
  }

  const settings = query.data
  const issue = hoursIssue(rows)
  const tooLong = businessInfo.length > MAX_BUSINESS_INFO_CHARS
  const hasSources = (settings.sources ?? []).length > 0
  const needsInfo = enabled && !businessInfo.trim() && !hasSources
  // An older backend doesn't know the setting: leave it out of the form.
  const waitOptions = settings.duringHoursWaitOptions
  const waitShown = waitOptions !== undefined
  const waitValues = waitOptions && wait !== null && !waitOptions.includes(wait) ? [...waitOptions, wait] : waitOptions
  // An older backend refuses a field it doesn't know: send it only when it's there.
  const bookingShown = settings.bookingUrl !== undefined
  const example = settings.bookingLinkExample
  const exampleShown = example && bookingUrl.trim() === settings.bookingUrl

  const updateRow = (index: number, patch: Partial<DayRow>) =>
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))

  const save = async () => {
    if (issue || tooLong || needsInfo) return
    setSaving(true)
    try {
      const saved: AiAutoReplySettings = await saveAiAutoReply(phoneNumberId, accountId, {
        enabled,
        businessInfo,
        timeZone,
        hours: fromDayRows(rows),
        handoffMessage,
        ...(waitShown ? { duringHoursWaitMinutes: wait } : {}),
        ...(bookingShown ? { bookingUrl } : {}),
      })
      queryClient.setQueryData(queryKeys.aiAutoReply(accountId, phoneNumberId), saved)
      toast.success(saved.enabled ? "AI auto-reply is on" : "AI auto-reply settings saved")
    } catch (err) {
      toastActionError(err, "Couldn't save the AI auto-reply settings")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      {header}
      <CardContent className="space-y-5">
        {!settings.planAllows && (
          <p className="rounded-md border border-border-subtle bg-muted/50 p-3 text-sm">
            AI auto-reply is part of the Growth and Pro plans.{" "}
            <Link href="/dashboard/settings/plan" className="font-medium text-primary underline-offset-4 hover:underline">
              See plans
            </Link>
          </p>
        )}

        <div className="flex items-center gap-3">
          <Switch
            id={`ai-auto-reply-${phoneNumberId}`}
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={!settings.planAllows && !enabled}
          />
          <Label htmlFor={`ai-auto-reply-${phoneNumberId}`}>
            {wait === null ? "Reply with AI outside business hours" : "Reply with AI"}
          </Label>
        </div>

        {settings.planAllows && settings.usage && <AiUsageSummary usage={settings.usage} />}

        <div className="space-y-2">
          <Label htmlFor={`ai-business-info-${phoneNumberId}`}>Business info</Label>
          <Textarea
            id={`ai-business-info-${phoneNumberId}`}
            value={businessInfo}
            onChange={(e) => setBusinessInfo(e.target.value)}
            rows={7}
            placeholder={
              "What you sell and the prices, delivery areas and charges, opening hours, return policy, payment options, answers to common questions…"
            }
          />
          <p className={`text-xs ${tooLong || needsInfo ? "text-destructive" : "text-muted-foreground"}`}>
            {needsInfo
              ? "Add your business info, a website or a PDF: the AI answers only from them."
              : `The AI never makes up prices, stock or policies. ${businessInfo.length.toLocaleString("en-IN")} / ${MAX_BUSINESS_INFO_CHARS.toLocaleString("en-IN")} characters.`}
          </p>
        </div>

        <AiKnowledgeSources
          accountId={accountId}
          phoneNumberId={phoneNumberId}
          settings={settings}
          onChange={(next) => queryClient.setQueryData(queryKeys.aiAutoReply(accountId, phoneNumberId), next)}
        />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Business hours (people reply during these)</Label>
            <Select value={timeZone} onValueChange={setTimeZone}>
              <SelectTrigger className="h-8 w-[200px]" aria-label="Time zone">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {zones.map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone.replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="divide-y rounded-md border">
            {rows.map((row, i) => (
              <div key={row.day} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <label className="flex w-32 items-center gap-2">
                  <Checkbox checked={row.open} onCheckedChange={(v) => updateRow(i, { open: v === true })} />
                  {DAY_LABELS[row.day]}
                </label>
                {row.open ? (
                  <div className="flex items-center gap-2">
                    <Input
                      type="time"
                      className="h-8 w-[110px]"
                      value={row.start}
                      aria-label={`${DAY_LABELS[row.day]} opens`}
                      onChange={(e) => updateRow(i, { start: e.target.value })}
                    />
                    <span className="text-muted-foreground">to</span>
                    <Input
                      type="time"
                      className="h-8 w-[110px]"
                      value={row.end}
                      aria-label={`${DAY_LABELS[row.day]} closes`}
                      onChange={(e) => updateRow(i, { end: e.target.value })}
                    />
                  </div>
                ) : (
                  <span className="text-muted-foreground">Closed: AI replies all day</span>
                )}
              </div>
            ))}
          </div>
          {issue && <p className="text-xs text-destructive">{issue}</p>}
        </div>

        {waitShown && (
          <div className="space-y-2">
            <Label htmlFor={`ai-during-hours-${phoneNumberId}`}>During business hours</Label>
            <Select value={waitToValue(wait)} onValueChange={(v) => setWait(valueToWait(v))}>
              <SelectTrigger id={`ai-during-hours-${phoneNumberId}`} className="h-9 w-full sm:w-[300px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">{duringHoursLabel(null)}</SelectItem>
                {(waitValues ?? []).map((minutes) => (
                  <SelectItem key={minutes} value={waitToValue(minutes)}>
                    {duringHoursLabel(minutes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {!rows.some((row) => row.open)
                ? "Every day is closed above, so the AI already answers all the time."
                : wait === null
                  ? "The AI stays out while your team is in."
                  : wait === 0
                    ? "The AI answers every new message straight away, unless the chat is assigned to someone."
                    : `If nobody from your team replies to a message within ${wait} minutes, the AI answers it. It stays out of chats assigned to someone.`}
            </p>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor={`ai-handoff-${phoneNumberId}`}>Message when the AI hands over</Label>
          <Input
            id={`ai-handoff-${phoneNumberId}`}
            value={handoffMessage}
            maxLength={500}
            onChange={(e) => setHandoffMessage(e.target.value)}
            placeholder={settings.defaultHandoffMessage}
          />
          {waitShown && wait !== null && (
            <p className="text-xs text-muted-foreground">
              {handoffMessage.trim()
                ? "Also sent during business hours, so word it to fit both."
                : `During business hours, the AI sends: “${settings.defaultHandoffMessageDuringHours ?? settings.defaultHandoffMessage}”`}
            </p>
          )}
        </div>

        {bookingShown && (
          <div className="space-y-2">
            <Label htmlFor={`ai-booking-${phoneNumberId}`}>Online booking link (optional)</Label>
            <Input
              id={`ai-booking-${phoneNumberId}`}
              type="url"
              inputMode="url"
              value={bookingUrl}
              maxLength={500}
              onChange={(e) => setBookingUrl(e.target.value)}
              placeholder="https://"
            />
            <p className="text-xs text-muted-foreground">
              If customers can book on your website, search any dates on your booking page and paste the address here.
              When a customer gives their dates, the AI sends this link with their dates filled in, so they see live
              prices and availability and can book.
            </p>
            {exampleShown &&
              (example.filled ? (
                <p className="break-all text-xs text-muted-foreground">
                  A customer asking about {shortDate(example.checkin)} to {shortDate(example.checkout)}
                  {example.adults ? `, ${example.adults} adults` : ""}, gets:{" "}
                  <a href={example.url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                    {example.url}
                  </a>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Customers&apos; dates can&apos;t be filled into this link, so they get it as it is. Search a
                  check-in and check-out date on your booking page first, then copy the address from there.
                </p>
              ))}
          </div>
        )}

        <div className="flex justify-end">
          <Button onClick={() => void save()} disabled={saving || Boolean(issue) || tooLong || needsInfo}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save
          </Button>
        </div>

        {settings.planAllows && (
          <div className="border-t pt-5">
            <AiTestChat
              accountId={accountId}
              phoneNumberId={phoneNumberId}
              businessInfo={businessInfo}
              timeZone={timeZone}
              hours={issue ? undefined : fromDayRows(rows)}
              handoffMessage={handoffMessage}
              duringHoursWaitMinutes={waitShown ? wait : undefined}
              bookingUrl={bookingShown ? bookingUrl : undefined}
              aiOn={settings.enabled}
              blocked={
                tooLong
                  ? `Shorten the business info to ${MAX_BUSINESS_INFO_CHARS.toLocaleString("en-IN")} characters to try it.`
                  : !businessInfo.trim() && !hasSources
                    ? "Write some business info, or add a website or PDF, to try it."
                    : null
              }
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** "6 Jan" from "2027-01-06". */
function shortDate(ymd: string): string {
  const date = new Date(`${ymd}T00:00:00`)
  return Number.isNaN(date.getTime()) ? ymd : date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
}
