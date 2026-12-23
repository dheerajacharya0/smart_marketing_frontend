import { describe, expect, it } from "vitest"
import {
  describeSheetsConnectError,
  sheetsProblem,
  syncSummary,
  type GoogleSheetsConnectionView,
} from "./google-sheets"

const base: GoogleSheetsConnectionView = {
  status: "connected",
  errorKind: null,
  lastError: null,
  googleEmail: "owner@example.com",
  spreadsheetUrl: "https://docs.google.com/spreadsheets/d/x",
  lastSyncedAt: "2026-12-23T10:00:00Z",
  fullPassAt: "2026-12-23T09:00:00Z",
  fullPassRunning: false,
  pendingContacts: 0,
  connectedAt: "2026-12-23T08:00:00Z",
}

describe("google sheets helpers", () => {
  it("has a message for every connect error code, and a fallback", () => {
    for (const code of ["denied", "scope_missing", "expired", "invalid_request", "failed", null, "weird"]) {
      expect(describeSheetsConnectError(code)).toMatch(/\S/)
    }
    expect(describeSheetsConnectError("scope_missing")).toMatch(/permission/)
  })

  it("maps each stopped state to the action that fixes it", () => {
    expect(sheetsProblem(base)).toBeNull()
    expect(sheetsProblem({ ...base, status: "error", errorKind: "reauth" })?.action).toBe("reconnect")
    expect(sheetsProblem({ ...base, status: "error", errorKind: "sheet_missing" })?.action).toBe("new_sheet")
    const left = sheetsProblem({ ...base, status: "error", errorKind: "connector_left" })
    expect(left?.action).toBe("reconnect")
    expect(left?.title).toMatch(/no longer manages/)
    const failed = sheetsProblem({ ...base, status: "error", errorKind: "failed", lastError: "500: boom" })
    expect(failed?.action).toBe("resync")
    expect(failed?.detail).toContain("500: boom")
  })

  it("summarises progress", () => {
    expect(syncSummary(base)).toBe("Up to date")
    expect(syncSummary({ ...base, pendingContacts: 1 })).toBe("1 contact waiting to be written")
    expect(syncSummary({ ...base, pendingContacts: 1204 })).toBe("1,204 contacts waiting to be written")
    expect(syncSummary({ ...base, fullPassRunning: true, fullPassAt: null, pendingContacts: 50 })).toBe(
      "Writing every contact to the sheet…"
    )
    // A daily re-check after the first pass reads as normal progress.
    expect(syncSummary({ ...base, fullPassRunning: true, pendingContacts: 900 })).toBe(
      "Up to date. Daily check of every row running"
    )
  })
})
