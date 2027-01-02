/** Pages laid out as the inbox is: a list, and what is open beside it. */
const SECTION = /^\/dashboard\/(chat|campaigns|contacts|segments|calls|links|templates|automation|flows|drips|whatsapp-flows|whatsapp\/[^/]+\/templates)(?=\/|$)/

/** Setup and help, with the list of settings beside them. Connecting a number has its own steps, and its own look. */
const SETTINGS =
  /^\/dashboard\/((settings|integrations|notifications|api-usage|profile|docs|glossary|support|users)(\/.*)?|whatsapp(\/(?!new\/?$)[^/]+)?\/?)$/

/** One page of figures, sections from edge to edge: no list beside it. */
const SHEET = /^\/dashboard\/(more|results|ads|revenue|ai)\/?$/

export function isSettings(pathname: string | null | undefined): boolean {
  return SETTINGS.test(pathname ?? "")
}

export function isSheet(pathname: string | null | undefined): boolean {
  return SHEET.test(pathname ?? "")
}

export function isTwoPane(pathname: string | null | undefined): boolean {
  return /^\/dashboard\/?$/.test(pathname ?? "") || SECTION.test(pathname ?? "") || isSettings(pathname)
}

/** The chatbot and follow-up builders: they need the list's room too, so it steps aside on a computer as well. */
export function isWideItem(pathname: string | null | undefined): boolean {
  return /^\/dashboard\/(flows|drips)\/(new|[^/]+\/edit)\/?$/.test(pathname ?? "")
}

/** Something is open in it. On a phone that takes the whole screen, over the list and the tab bar. */
export function isOpenItem(pathname: string | null | undefined): boolean {
  if (isSettings(pathname)) return !/^\/dashboard\/settings\/?$/.test(pathname as string)
  const section = (pathname ?? "").match(SECTION)?.[0]
  return section !== undefined && (pathname as string).length > section.length + 1
}
