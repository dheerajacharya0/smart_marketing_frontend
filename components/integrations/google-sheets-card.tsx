"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, ExternalLink, FileSpreadsheet, Loader2, RefreshCw, Unplug } from "lucide-react"
import { toast } from "react-hot-toast"
import { LinesSkeleton } from "@/components/ui/skeleton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DetailSection } from "@/components/detail-pane"
import { LoadFailed } from "@/components/load-failed"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { getErrorMessage } from "@/lib/errors"
import { formatDateTime } from "@/lib/format-date"
import { sheetsProblem, syncSummary } from "@/lib/google-sheets"
import { queryKeys, useGoogleSheets } from "@/hooks/use-queries"
import {
  disconnectGoogleSheets,
  newGoogleSheet,
  resyncGoogleSheets,
  startGoogleSheetsConnect,
} from "@/services/api"

/**
 * Contacts export: every contact as a row in a spreadsheet the app creates in
 * the owner's own Google Drive, kept up to date. One way only: edits in the
 * sheet never come back. The app can open only that spreadsheet (Google's
 * drive.file permission), nothing else in the Drive.
 */
export function GoogleSheetsCard({ accountId }: { accountId: string | null }) {
  const queryClient = useQueryClient()
  const { data, isLoading, error, refetch } = useGoogleSheets(accountId)
  const [busy, setBusy] = useState<null | "connect" | "resync" | "new_sheet" | "disconnect">(null)

  const refresh = () =>
    accountId ? queryClient.invalidateQueries({ queryKey: queryKeys.googleSheets(accountId) }) : Promise.resolve()

  const connect = async () => {
    if (!accountId) return
    setBusy("connect")
    try {
      const { url } = await startGoogleSheetsConnect(accountId)
      window.location.assign(url)
    } catch (err) {
      toast.error(getErrorMessage(err, "Couldn't start connecting Google Sheets"))
      setBusy(null)
    }
  }

  const run = async (kind: "resync" | "new_sheet" | "disconnect") => {
    if (!accountId) return
    setBusy(kind)
    try {
      if (kind === "resync") {
        await resyncGoogleSheets(accountId)
        toast.success("Writing every contact to the sheet again")
      } else if (kind === "new_sheet") {
        await newGoogleSheet(accountId)
        toast.success("New spreadsheet created. Contacts are being written to it.")
      } else {
        await disconnectGoogleSheets(accountId)
        toast.success("Google Sheets disconnected. The spreadsheet stays in your Google Drive.")
      }
      await refresh()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const c = data?.connection ?? null
  const problem = c ? sheetsProblem(c) : null

  return (
    <DetailSection
      title={
        <span className="flex flex-wrap items-center gap-2">
          <FileSpreadsheet className="h-5 w-5" /> Google Sheets
          {c && (
            <Badge variant={problem ? "destructive" : "default"}>{problem ? "Stopped" : "Connected"}</Badge>
          )}
        </span>
      }
      description={
        <>
          Keep a copy of your contacts in a Google Sheet: name, phone, labels, consent and attributes, one row per
          contact, updated within a few minutes of any change. The sheet is created in your own Google Drive, and
          this app can open only that sheet. Changes you make in the sheet don&apos;t come back here.
        </>
      }
    >
      <div className="space-y-4">
        {isLoading || !accountId ? (
          <LinesSkeleton label="Loading Google Sheets" />
        ) : error && !data ? (
          <LoadFailed message={getErrorMessage(error, "Couldn't load Google Sheets.")} onRetry={() => void refetch()} />
        ) : !data?.configured && !c ? (
          <p className="text-sm text-muted-foreground">Google Sheets isn&apos;t available on this server yet.</p>
        ) : !c ? (
          <Button onClick={connect} disabled={busy !== null}>
            {busy === "connect" ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="mr-2 h-4 w-4" />
            )}
            Connect Google Sheets
          </Button>
        ) : (
          <>
            {data?.configured === false && (
              <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Google Sheets is switched off on this server, so the sheet isn&apos;t being updated right now.
              </p>
            )}
            {problem && (
              <div className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{problem.title}</p>
                  <p className="break-words">{problem.detail}</p>
                </div>
              </div>
            )}
            <div className="space-y-1 text-sm">
              <a
                href={c.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
              >
                Open the spreadsheet <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {c.googleEmail && (
                <p className="text-muted-foreground">
                  In the Google Drive of <span className="text-foreground">{c.googleEmail}</span>
                </p>
              )}
              {!problem && <p className="text-muted-foreground">{syncSummary(c)}</p>}
              {c.lastSyncedAt && (
                <p className="text-xs text-muted-foreground">Last checked {formatDateTime(c.lastSyncedAt)}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {problem?.action === "reconnect" && (
                <Button size="sm" onClick={connect} disabled={busy !== null}>
                  {busy === "connect" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Reconnect Google
                </Button>
              )}
              {problem?.action === "new_sheet" && (
                <Button size="sm" onClick={() => run("new_sheet")} disabled={busy !== null}>
                  {busy === "new_sheet" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create a new spreadsheet
                </Button>
              )}
              {(!problem || problem.action === "resync") && (
                <Button variant="outline" size="sm" onClick={() => run("resync")} disabled={busy !== null}>
                  {busy === "resync" ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-2 h-4 w-4" />
                  )}
                  Write every contact again
                </Button>
              )}
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" disabled={busy !== null}>
                    <Unplug className="mr-2 h-4 w-4" /> Disconnect
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Disconnect Google Sheets?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The sheet stops updating and this app loses access to your Google Drive. The spreadsheet
                      itself stays in your Drive with the rows it has now; delete it there if you don&apos;t want
                      it. Connecting again later creates a new spreadsheet.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep connected</AlertDialogCancel>
                    <AlertDialogAction onClick={() => run("disconnect")}>Disconnect</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </>
        )}
      </div>
    </DetailSection>
  )
}
