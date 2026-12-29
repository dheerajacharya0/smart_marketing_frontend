"use client"

import { useDeferredValue, useState } from "react"
import { Loader2 } from "lucide-react"

import { ChatAvatar } from "@/components/chat/chat-row"
import { PhoneNumberInput } from "@/components/phone-number-input"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useContacts } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { checkRecipient } from "@/lib/phone-number"

export interface CardToSend {
  name: string
  phone: string
  onWhatsapp: boolean
}

/** Sends someone's name and number, picked from the contacts or typed in. */
export function ContactCardDialog({
  accountId,
  onSend,
  onClose,
}: {
  accountId: string
  /** Rejects with what to tell the user. */
  onSend: (card: CardToSend) => Promise<void>
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const search = useDeferredValue(query.trim())
  const { data } = useContacts(accountId, { search: search || undefined, limit: 20 })
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  /** The number field reads its value once: a picked contact needs a new one. */
  const [pickedId, setPickedId] = useState("")
  const [onWhatsapp, setOnWhatsapp] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = !!name.trim() && checkRecipient(phone).valid

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send a contact</DialogTitle>
          <DialogDescription>The customer gets this person&apos;s name and number, and can save it.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!ready) return
            setSending(true)
            setError(null)
            try {
              await onSend({ name: name.trim(), phone, onWhatsapp })
              onClose()
            } catch (err) {
              setError(getErrorMessage(err) || "Couldn't send the contact")
              setSending(false)
            }
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="card-search">Pick from your contacts</Label>
            <Input id="card-search" type="search" value={query} autoComplete="off" placeholder="Name or number" onChange={(e) => setQuery(e.target.value)} />
            <ul className="max-h-40 overflow-y-auto">
              {data?.items.map((contact) => (
                <li key={contact.id}>
                  <button
                    type="button"
                    aria-pressed={pickedId === contact.id}
                    onClick={() => {
                      setPickedId(contact.id)
                      setName(contact.name ?? "")
                      setPhone(contact.waId)
                      setOnWhatsapp(true)
                    }}
                    className="focus-ring flex min-h-12 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-accent aria-pressed:bg-accent"
                  >
                    <ChatAvatar name={contact.name || contact.waId} className="h-8 w-8" />
                    <span className="min-w-0 flex-1 truncate text-sm">{contact.name || `+${contact.waId}`}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="card-name">Name</Label>
            <Input id="card-name" value={name} maxLength={128} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="card-phone">Phone number</Label>
            <PhoneNumberInput key={pickedId} id="card-phone" value={phone} onChange={setPhone} />
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <Label htmlFor="card-whatsapp">This number is on WhatsApp</Label>
            <Switch id="card-whatsapp" checked={onWhatsapp} onCheckedChange={setOnWhatsapp} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={!ready || sending}>
              {sending && <Loader2 className="animate-spin" />} Send contact
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
