import { existsSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { describe, expect, it } from "vitest"
import * as fe from "@/lib/meta-errors"

// The backend checkout, when it sits next to this one (D:/backend-wb next to
// D:/frontend-DA). CI checks out only this repo, so the comparison runs
// locally, where both are edited together.
const BACKEND_CATALOG = path.resolve(__dirname, "../../backend-wb/src/common/meta-error-catalog.ts")

describe.skipIf(!existsSync(BACKEND_CATALOG))("matches the backend catalogue", () => {
  it("has the same codes, categories, handling, wording and links", async () => {
    const be = (await import(/* @vite-ignore */ pathToFileURL(BACKEND_CATALOG).href)) as typeof fe
    expect(fe.META_ERRORS).toEqual(be.META_ERRORS)
    expect(fe.metaErrorInfo(999999)).toEqual(be.metaErrorInfo(999999))
    for (const text of ["131026 Message undeliverable", "132000: (#132000) x", "opted out", ""]) {
      expect(fe.metaCodeFromText(text)).toBe(be.metaCodeFromText(text))
    }
  })
})

describe("META_ERRORS", () => {
  it("explains the codes this platform's customers actually hit", () => {
    for (const code of [131042, 141006, 131026, 131049, 130472, 132000, 131047]) {
      expect(fe.isKnownMetaCode(code)).toBe(true)
      expect(fe.metaErrorInfo(code).hint.length).toBeGreaterThan(20)
    }
  })

  it("names every reason Meta folds into 131026", () => {
    const hint = fe.metaErrorInfo(131026).hint
    for (const reason of [/isn't on WhatsApp/, /blocked/, /old WhatsApp version/, /terms/]) {
      expect(hint).toMatch(reason)
    }
  })

  it("only links to Meta", () => {
    for (const e of Object.values(fe.META_ERRORS)) {
      if (e.fixUrl) expect(new URL(e.fixUrl).hostname).toMatch(/(^|\.)facebook\.com$/)
    }
  })
})
