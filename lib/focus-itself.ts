/** For a dialog that shouldn't bring up a phone's keyboard: it takes the focus, not its first field. */
export function focusItself(e: Event) {
  e.preventDefault()
  const dialog = e.currentTarget as HTMLElement
  // Opening is enough to see where you are.
  dialog.style.outline = "none"
  dialog.focus()
}
