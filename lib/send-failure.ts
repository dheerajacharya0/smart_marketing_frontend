import { metaCodeFromText, metaErrorInfo, type MetaErrorCategory, type MetaErrorInfo } from "@/lib/meta-errors"

/**
 * What to show for a failed (or held) send on a campaign or drip row.
 *
 * The backend stores Meta's code and its category next to the error text
 * (`errorCode` / `errorCategory`). Rows written before that, and anything the
 * API returns without them, fall back to the code at the start of the text.
 */
export interface SendFailureView {
  /** Meta's code, when there is one. */
  code: number | null
  /** Catalogue entry for `code`; null for our own messages (skips, network). */
  info: MetaErrorInfo | null
  category: MetaErrorCategory | null
  /** Short text for the cell. */
  label: string
  /** Plain explanation, when the code is known. */
  hint: string | null
  /** The raw text we stored (Meta's own wording, or our skip reason). */
  raw: string
  /** Meta page where the customer fixes it. */
  fixUrl?: string
}

export function sendFailureView(
  error: string | null | undefined,
  errorCode?: number | null,
  errorCategory?: string | null
): SendFailureView | null {
  const raw = error?.trim()
  if (!raw) return null
  // The text decides. Every Meta failure we store starts with its code, and
  // our own reasons (skips, holds without Meta) never do — so a code column
  // that disagrees with the text is stale (left from an earlier attempt) and
  // must not relabel "Contact opted out" as a Meta error.
  const code = metaCodeFromText(raw)
  if (code == null) {
    return { code: null, info: null, category: null, label: raw, hint: null, raw }
  }
  const info = metaErrorInfo(code)
  const known = info.category !== "unknown"
  return {
    code,
    info,
    // The stored category wins when it belongs to this code: it is what the
    // backend acted on.
    category:
      errorCode === code && errorCategory ? (errorCategory as MetaErrorCategory) : info.category,
    // An unknown code keeps Meta's own words, which say more than "Meta error N".
    label: known ? info.label : raw,
    hint: known ? info.hint : null,
    raw,
    fixUrl: info.fixUrl,
  }
}
