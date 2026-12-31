"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { formDrafts, readFormDraft } from "@/lib/form-drafts"
import { getUserDataFromCookie } from "@/services/api"

/**
 * Keeps what is typed into a form in this browser, so leaving it loses nothing.
 *
 * `base` is the form with nothing typed: a form equal to it isn't a draft.
 * `from` names a chosen start (a starter, an AI text). A draft from another
 * start isn't picked up then, and is only replaced once this one has something
 * of its own.
 */
export function useFormDraft<T extends object>(id: string, base: T, from = "") {
  const userId = getUserDataFromCookie()?.id
  const [baseText] = useState(() => JSON.stringify(base))
  const [found] = useState(() => {
    const draft = readFormDraft<T>(userId, id)
    return draft && (!from || draft.from === from) ? draft : null
  })
  const ours = useRef(found !== null)

  return {
    /** What was typed last time. */
    saved: found?.value ?? null,
    /** The original was changed by someone after this was typed. */
    outdated: found !== null && found.base !== baseText,
    keep: (value: T) => {
      if (JSON.stringify(value) !== baseText) {
        ours.current = true
        // The start it was typed over stays, so "outdated" is still true next time.
        const draft = { value, from: from || (found?.from ?? ""), base: found?.base ?? baseText }
        formDrafts.save(userId, id, JSON.stringify(draft))
      } else if (ours.current) formDrafts.save(userId, id, "")
    },
    /** It was submitted. Something typed since stays. */
    forget: (value: T) => {
      const now = readFormDraft<T>(userId, id)
      if (now && JSON.stringify(now.value) === JSON.stringify(value)) formDrafts.save(userId, id, "")
    },
    discard: () => formDrafts.save(userId, id, ""),
  }
}

/** Keeps the form each time it changes. */
export function useKeepForm<T extends object>(draft: { keep: (value: T) => void }, value: T) {
  const text = JSON.stringify(value)
  const latest = useRef({ draft, value })
  latest.current = { draft, value }
  useEffect(() => latest.current.draft.keep(latest.current.value), [text])
}

/** Which forms have a draft. Changes when one appears or goes, not with every letter. */
export function useFormDraftIds(): ReadonlySet<string> {
  const ids = useSyncExternalStore(
    formDrafts.subscribe,
    () => Object.keys(formDrafts.read(getUserDataFromCookie()?.id)).sort().join("\n"),
    () => "",
  )
  return new Set(ids.split("\n"))
}
