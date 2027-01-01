import { strayBlanks } from "@/lib/message-tokens"

/** Says which `{{…}}` in a text nothing will fill in, while it is being typed. */
export function StrayBlanks({ text, known }: { text: string; known?: readonly string[] }) {
  const stray = strayBlanks(text, known)
  if (stray.length === 0) return null
  return (
    <p className="break-words text-xs text-warning">
      Nothing fills in {stray.join(", ")}. {known ? "The message goes out without it." : "People will see it just like that."} Small and capital letters count.
    </p>
  )
}
