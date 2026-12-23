/**
 * Google Sheets contacts export: what the card says about a connection, and
 * the error codes the OAuth round trip leaves on the URL (`?sheets=error&error=`).
 * Mirrors backend src/google-sheets (GoogleSheetsConnectError, errorKind).
 */

export type GoogleSheetsErrorKind = "reauth" | "sheet_missing" | "failed" | "connector_left"

export interface GoogleSheetsConnectionView {
  status: "connected" | "error"
  errorKind: GoogleSheetsErrorKind | null
  lastError: string | null
  googleEmail: string | null
  spreadsheetUrl: string
  lastSyncedAt: string | null
  fullPassAt: string | null
  fullPassRunning: boolean
  pendingContacts: number
  connectedAt: string
}

export interface GoogleSheetsStatus {
  configured: boolean
  connection: GoogleSheetsConnectionView | null
}

/** The owner-facing line for an OAuth round trip that came back with an error. */
export function describeSheetsConnectError(code: string | null): string {
  switch (code) {
    case "denied":
      return "Google Sheets wasn't connected: access was not allowed in Google."
    case "scope_missing":
      return "Google Sheets wasn't connected: tick the permission to create and edit its own spreadsheets, then try again."
    case "expired":
      return "That connect link expired. Start again from Integrations."
    case "invalid_request":
      return "Google Sheets couldn't be connected from that link. Start again from Integrations."
    default:
      return "Google Sheets couldn't be connected. Please try again."
  }
}

export type SheetsProblem = {
  title: string
  detail: string
  /** What the card offers to fix it. */
  action: "reconnect" | "new_sheet" | "resync"
}

/** Null while the export runs normally. */
export function sheetsProblem(c: GoogleSheetsConnectionView): SheetsProblem | null {
  if (c.status !== "error") return null
  switch (c.errorKind) {
    case "reauth":
      return {
        title: "Google stopped accepting this connection",
        detail: "Access was removed in the Google account, or it expired. Reconnect to carry on with the same spreadsheet.",
        action: "reconnect",
      }
    case "connector_left":
      return {
        title: "The person who connected it no longer manages this workspace",
        detail: "The export stopped so your contacts no longer go to their Google Drive. Reconnect with your own Google account; a new spreadsheet is created there.",
        action: "reconnect",
      }
    case "sheet_missing":
      return {
        title: "The spreadsheet is gone",
        detail: "It was deleted, or its Contacts tab was. Create a new spreadsheet and every contact is written to it again.",
        action: "new_sheet",
      }
    default:
      return {
        title: "The export stopped after repeated errors",
        detail: c.lastError ? `Google said: ${c.lastError}` : "Try syncing again.",
        action: "resync",
      }
  }
}

/**
 * "Up to date", "1,204 contacts waiting", or "Writing every contact…". A
 * pass from the start the owner asked for has no fullPassAt yet; the daily
 * check of every row keeps the last one, and isn't shown as a backlog.
 */
export function syncSummary(c: GoogleSheetsConnectionView): string {
  if (c.fullPassRunning && !c.fullPassAt) return "Writing every contact to the sheet…"
  if (c.fullPassRunning) return "Up to date. Daily check of every row running"
  if (c.pendingContacts > 0) {
    const n = c.pendingContacts.toLocaleString("en-IN")
    return `${n} ${c.pendingContacts === 1 ? "contact" : "contacts"} waiting to be written`
  }
  return "Up to date"
}
