/** Pages laid out as the inbox is: a list, and what is open beside it. */
const SECTION = /^\/dashboard\/(chat|campaigns|contacts|segments|calls|links|templates|whatsapp\/[^/]+\/templates)(?=\/|$)/

export function isTwoPane(pathname: string | null | undefined): boolean {
  return SECTION.test(pathname ?? "")
}

/** Something is open in it. On a phone that takes the whole screen, over the list and the tab bar. */
export function isOpenItem(pathname: string | null | undefined): boolean {
  const section = (pathname ?? "").match(SECTION)?.[0]
  return section !== undefined && (pathname as string).length > section.length + 1
}
