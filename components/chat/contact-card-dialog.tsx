"use client"

import { useDeferredValue, useState } from "react"
import { ArrowLeft, Loader2, Search, SendHorizontal, UserRoundPlus } from "lucide-react"

import { ChatAvatar } from "@/components/chat/chat-row"
import { PhoneNumberInput } from "@/components/phone-number-input"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useContacts } from "@/hooks/use-queries"
import { getErrorMessage } from "@/lib/errors"
import { focusItself } from "@/lib/focus-itself"
import { checkRecipient } from "@/lib/phone-number"

export interface CardToSend {
  name: string
  phone: string
  onWhatsapp: boolean
}

/** Sends someone's name and number, as WhatsApp does: pick, look, send. */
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
  const contacts = useContacts(accountId, { search: search || undefined, limit: 50 })
  /** Null while picking. */
  const [card, setCard] = useState<CardToSend | null>(null)
  const [typed, setTyped] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = !!card?.name.trim() && checkRecipient(card.phone).valid

  const send = async () => {
    if (!card || !ready) return
    setSending(true)
    setError(null)
    try {
      await onSend({ ...card, name: card.name.trim() })
      onClose()
    } catch (err) {
      setError(getErrorMessage(err) || "Couldn't send the contact")
      setSending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent
        className="flex max-w-md flex-col gap-0 overflow-hidden p-0 max-sm:h-[92svh] max-sm:pb-0 sm:h-[min(40rem,calc(100svh-2rem))]"
        onOpenAutoFocus={focusItself}
      >
        <DialogHeader className="shrink-0 px-4 pb-3 pt-4 text-left">
          <div className="flex items-center gap-1 pr-8">
            {card && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Back to the list"
                className="-ml-2 h-11 w-11"
                onClick={() => {
                  setCard(null)
                  setError(null)
                }}
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            )}
            <DialogTitle className="text-lg">{!card ? "Send a contact" : typed ? "New contact" : "Send this contact?"}</DialogTitle>
          </div>
          <DialogDescription className="sr-only">The customer gets this person&apos;s name and number, and can save it.</DialogDescription>
        </DialogHeader>

        {!card ? (
          <>
            <div className="relative shrink-0 px-4 pb-2">
              <Search className="absolute left-7 top-[1.375rem] h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" aria-label="Search contacts" value={query} autoComplete="off" placeholder="Search name or number" className="h-11 rounded-full border-transparent bg-muted pl-10" onChange={(e) => setQuery(e.target.value)} />
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setTyped(true)
                    setCard({ name: "", phone: "", onWhatsapp: true })
                  }}
                  className="focus-ring flex min-h-16 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-accent"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <UserRoundPlus className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="text-base">Someone not on the list</span>
                </button>
              </li>
              {contacts.data?.items.map((contact) => (
                <li key={contact.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setTyped(false)
                      setCard({ name: contact.name || `+${contact.waId}`, phone: contact.waId, onWhatsapp: true })
                    }}
                    className="focus-ring flex min-h-16 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-accent"
                  >
                    <ChatAvatar name={contact.name || contact.waId} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base">{contact.name || `+${contact.waId}`}</span>
                      {contact.name && <span className="block truncate text-sm tabular-nums text-foreground-secondary">+{contact.waId}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {contacts.isError && <li className="px-2 py-3 text-sm text-destructive">Couldn&apos;t load your contacts.</li>}
              {contacts.data?.items.length === 0 && <li className="px-2 py-3 text-sm text-foreground-secondary">Nobody found.</li>}
            </ul>
          </>
        ) : (
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-2">
              {typed ? (
                <>
                  <div className="grid gap-2">
                    <Label htmlFor="card-name">Name</Label>
                    <Input id="card-name" value={card.name} maxLength={128} autoComplete="off" onChange={(e) => setCard({ ...card, name: e.target.value })} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="card-phone">Phone number</Label>
                    <PhoneNumberInput id="card-phone" value={card.phone} onChange={(phone) => setCard((now) => now && { ...now, phone })} />
                  </div>
                  <div className="flex min-h-11 items-center justify-between gap-3">
                    <Label htmlFor="card-whatsapp">This number is on WhatsApp</Label>
                    <Switch id="card-whatsapp" checked={card.onWhatsapp} onCheckedChange={(onWhatsapp) => setCard({ ...card, onWhatsapp })} />
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-4 rounded-xl bg-muted p-4">
                  <ChatAvatar name={card.name} />
                  <div className="min-w-0">
                    <p className="truncate text-base font-medium">{card.name}</p>
                    <p className="text-sm tabular-nums text-foreground-secondary">+{card.phone}</p>
                  </div>
                </div>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
            <div className="flex shrink-0 justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button type="submit" size="icon" aria-label="Send contact" disabled={!ready || sending} className="h-14 w-14 rounded-full !bg-primary !bg-none">
                {sending ? <Loader2 className="h-6 w-6 animate-spin" /> : <SendHorizontal className="h-6 w-6" />}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
