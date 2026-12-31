// Shared helpers for turning a Meta template definition (from GET /whatsapp/templates)
// into the {{n}} param inputs a send form needs, and back into the `components`
// array POST /whatsapp/send-template expects. Nothing here is per-template —
// it's all derived from each template's own `components`/`example` fields.

// --- Meta template shapes (from GET /whatsapp/templates) --------------------
// The Graph API returns each template as a `components` array; these mirror the
// fields this app actually reads. Extra Graph fields are allowed via index sig.

export interface TemplateButton {
  type: string // "URL" | "QUICK_REPLY" | "PHONE_NUMBER" | "COPY_CODE" | ...
  text: string
  url?: string
  phone_number?: string
  /** URL buttons with a dynamic {{1}} carry an example URL as [example]. */
  example?: string[]
  [key: string]: unknown
}

export interface TemplateComponentExample {
  header_text?: string[]
  body_text?: string[][]
  body_text_named_params?: { param_name: string; example: string }[]
  [key: string]: unknown
}

export interface TemplateComponent {
  type: "HEADER" | "BODY" | "FOOTER" | "BUTTONS" | string
  format?: "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT" | string
  text?: string
  buttons?: TemplateButton[]
  example?: TemplateComponentExample
  [key: string]: unknown
}

// The full template shape (`WhatsappTemplate`) lives in services/api.ts, which
// owns the API return types and references TemplateComponent from here.

// Finds {{1}} / {{name}} style placeholders, deduped in first-seen order
export function extractTokens(text: string): string[] {
  const matches = [...text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) => m[1])
  return [...new Set(matches)]
}

export function isPositional(tokens: string[]): boolean {
  return tokens.length > 0 && tokens.every((t) => /^\d+$/.test(t))
}

/** What Meta was shown in place of a part's blanks: {{1}} or {{name}} to its example. */
export function exampleValues(part: TemplateComponent | undefined): Record<string, string> {
  const tokens = extractTokens(part?.text ?? "")
  if (!isPositional(tokens)) {
    return Object.fromEntries((part?.example?.body_text_named_params ?? []).map((p) => [p.param_name, p.example ?? ""]))
  }
  const examples = part?.type === "HEADER" ? part.example?.header_text : part?.example?.body_text?.[0]
  return Object.fromEntries([...tokens].sort((a, b) => Number(a) - Number(b)).map((token, i) => [token, examples?.[i] ?? ""]))
}

/** The body with its examples filled in, as Meta reviews it. */
export function bodyWithExamples(body: TemplateComponent | undefined): string {
  const examples = exampleValues(body)
  return (body?.text ?? "").replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, token) => examples[token] || match)
}

/**
 * The media type a template's header expects, or null when it has none (or a
 * text header, which takes parameters rather than a file).
 *
 * A template approved with an IMAGE header will not send without one — Meta
 * rejects the message — so this is what decides whether the media picker is
 * required rather than optional.
 */
export function templateHeaderMediaFormat(template: {
  components?: TemplateComponent[]
}): "image" | "video" | "document" | null {
  const header = (template.components ?? []).find((c) => c.type === "HEADER")
  switch (header?.format) {
    case "IMAGE":
      return "image"
    case "VIDEO":
      return "video"
    case "DOCUMENT":
      return "document"
    default:
      return null
  }
}

export interface TemplateParamGroup {
  type: "header" | "body"
  tokens: string[]
  examples: string[]
}

// Returns one group per component (header/body) that actually has {{n}}
// placeholders — a template with none anywhere yields an empty array.
export function getTemplateParamGroups(template: { components?: TemplateComponent[] }): TemplateParamGroup[] {
  const groups: TemplateParamGroup[] = []
  const components: TemplateComponent[] = template?.components || []

  const header = components.find((c) => c.type === "HEADER")
  if (header?.text) {
    const tokens = extractTokens(header.text)
    if (tokens.length) {
      const examples = header.example?.header_text || []
      groups.push({ type: "header", tokens, examples: tokens.map((_, i) => examples[i] || "") })
    }
  }

  const body = components.find((c) => c.type === "BODY")
  if (body?.text) {
    const rawTokens = extractTokens(body.text)
    if (rawTokens.length) {
      const positional = isPositional(rawTokens)
      const tokens = positional ? [...rawTokens].sort((a, b) => Number(a) - Number(b)) : rawTokens
      let examples: string[]
      if (positional) {
        const positionalExamples = body.example?.body_text?.[0] || []
        examples = tokens.map((_, i) => positionalExamples[i] || "")
      } else {
        const namedExamples = body.example?.body_text_named_params || []
        examples = tokens.map((tok) => namedExamples.find((p) => p.param_name === tok)?.example || "")
      }
      groups.push({ type: "body", tokens, examples })
    }
  }

  return groups
}

export type TemplateParamValues = Record<"header" | "body", Record<string, string>>

export function emptyTemplateParamValues(): TemplateParamValues {
  return { header: {}, body: {} }
}

export function allTemplateParamsFilled(groups: TemplateParamGroup[], values: TemplateParamValues): boolean {
  return groups.every((g) => g.tokens.every((tok) => !!values[g.type]?.[tok]?.trim()))
}

export type TemplateTextPart =
  | { kind: "text"; text: string }
  | { kind: "param"; token: string; value: string | null }

/**
 * Splits template text into literal runs and {{token}} slots, with each slot's
 * typed value (trimmed) or null while it's still empty — so a preview can show
 * the message as it will arrive and mark exactly which blanks are left.
 */
export function splitTemplateText(text: string, values: Record<string, string> = {}): TemplateTextPart[] {
  const parts: TemplateTextPart[] = []
  let last = 0
  for (const match of text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) {
    const at = match.index ?? 0
    if (at > last) parts.push({ kind: "text", text: text.slice(last, at) })
    const token = match[1]
    const value = values[token]?.trim()
    parts.push({ kind: "param", token, value: value ? value : null })
    last = at + match[0].length
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) })
  return parts
}

// Builds the `components` array for POST /whatsapp/send-template, or undefined
// when the template has no placeholders anywhere (Meta rejects an empty/absent
// components array the same way it rejects a wrong-count one, so omit it clean).
export function buildSendTemplateComponents(
  groups: TemplateParamGroup[],
  values: TemplateParamValues
): { type: string; parameters: { type: "text"; text: string }[] }[] | undefined {
  if (groups.length === 0) return undefined
  return groups.map((g) => ({
    type: g.type,
    parameters: g.tokens.map((tok) => ({ type: "text" as const, text: values[g.type]?.[tok] || "" })),
  }))
}
