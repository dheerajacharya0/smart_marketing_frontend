const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+/gi

/** The links in a message, ready to open. */
export function linksIn(text: string): string[] {
  const found = (text.match(LINK) ?? []).map((link) => {
    // The end of the sentence, not of the link.
    let clean = link.replace(/[.,!?;:'*_~]+$/, "")
    if (clean.endsWith(")") && !clean.includes("(")) clean = clean.slice(0, -1)
    return /^www\./i.test(clean) ? `https://${clean}` : clean
  })
  return [...new Set(found)].filter(opens)
}

function opens(link: string): boolean {
  try {
    return Boolean(new URL(link).hostname)
  } catch {
    return false
  }
}
