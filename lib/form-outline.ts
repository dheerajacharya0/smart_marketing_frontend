/** What a WhatsApp form asks, read from Meta's Flow JSON. Unknown shapes give nothing rather than a guess. */
export interface FormOutline {
  title: string | null
  fields: { kind: "text" | "date" | "choice" | "tick" | "file"; label: string }[]
  button: string | null
  screens: number
}

const KIND: Record<string, FormOutline["fields"][number]["kind"]> = {
  TextInput: "text",
  TextArea: "text",
  DatePicker: "date",
  CalendarPicker: "date",
  Dropdown: "choice",
  RadioButtonsGroup: "choice",
  CheckboxGroup: "choice",
  ChipsSelector: "choice",
  OptIn: "tick",
  PhotoPicker: "file",
  DocumentPicker: "file",
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
/** A label can be a binding like "${data.title}", which only WhatsApp can fill in. */
const words = (v: unknown) => (typeof v === "string" && v.trim() && !v.includes("${") ? v.trim() : null)

export function formOutline(definition: unknown): FormOutline | null {
  if (!isRecord(definition) || !Array.isArray(definition.screens)) return null
  const screens = definition.screens.filter(isRecord)
  if (screens.length === 0) return null
  const outline: FormOutline = { title: words(screens[0].title), fields: [], button: null, screens: screens.length }
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!isRecord(node)) return
    const label = words(node.label)
    const kind = typeof node.type === "string" ? KIND[node.type] : undefined
    if (kind && label) outline.fields.push({ kind, label })
    if (node.type === "Footer" && !outline.button) outline.button = label
    for (const key of ["children", "then", "else"]) visit(node[key])
    if (isRecord(node.cases)) Object.values(node.cases).forEach(visit)
  }
  for (const screen of screens) if (isRecord(screen.layout)) visit(screen.layout.children)
  return outline
}
