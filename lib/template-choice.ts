import type { WhatsappTemplate } from "@/services/api"

/** One template may exist in several languages under one name, so a picker can't go by name alone. */
export const templateKey = (t: Pick<WhatsappTemplate, "name" | "language">) => `${t.name}|${t.language ?? ""}`

/** The one in this language. Another language is no stand-in; only when none was said is it the first of that name. */
export function findTemplate(
  templates: readonly WhatsappTemplate[],
  name: string,
  language?: string | null,
): WhatsappTemplate | undefined {
  return templates.find((t) => t.name === name && (!language || t.language === language))
}

export const templateOfKey = (templates: readonly WhatsappTemplate[], key: string) => templates.find((t) => templateKey(t) === key)
