import { CheckCheck } from "lucide-react"
import { chatInitials } from "@/lib/chat-initials"
import { META_RATES_INR } from "@/lib/savings"
import { cn } from "@/lib/utils"

/*
 * WhatsApp-style example chats for the landing page. Plain HTML with a CSS
 * entrance, so the words are there before any script runs, at a size people
 * can read on a phone.
 */

function Panel({ name, note, children }: { name: string; note: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-3xl border border-lp-line bg-[var(--wa-wall)] shadow-[var(--lp-shadow)]">
      <div className="flex items-center gap-3 bg-[var(--wa-head)] px-4 py-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-lp-btn text-sm font-semibold text-white">
          {chatInitials(name)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-[color:var(--wa-text)]">{name}</p>
          <p className="text-xs text-[color:var(--wa-meta)]">{note}</p>
        </div>
      </div>
      <div className="lp-wa-wall space-y-2 px-3 py-4 sm:px-4">{children}</div>
    </div>
  )
}

function Bubble({
  out,
  by,
  time,
  buttons,
  step,
  children,
}: {
  /** Sent from this side of the chat: right-hand, tinted, with ticks. */
  out?: boolean
  by?: string
  time: string
  buttons?: string[]
  /** Place in the order the messages arrive. */
  step: number
  children: React.ReactNode
}) {
  return (
    <div className={cn("lp-arrive w-fit max-w-[85%]", out && "ml-auto")} style={{ animationDelay: `${step * 0.55}s` }}>
      <div className={cn("rounded-xl px-3 py-2 shadow-sm", out ? "rounded-tr-sm bg-[var(--wa-out)]" : "rounded-tl-sm bg-[var(--wa-in)]")}>
        {by && <p className="text-xs font-semibold text-[color:var(--wa-by)]">{by}</p>}
        <p className="text-[0.95rem] leading-snug text-[color:var(--wa-text)]">{children}</p>
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[0.6875rem] text-[color:var(--wa-meta)]">
          {time}
          {out && <CheckCheck aria-hidden="true" className="size-4 text-[color:var(--wa-tick)]" />}
        </p>
      </div>
      {buttons?.map((b) => (
        <p key={b} className="mt-1 rounded-lg bg-[var(--wa-in)] py-2 text-center text-[0.9rem] font-medium text-[color:var(--wa-btn)] shadow-sm">
          {b}
        </p>
      ))}
    </div>
  )
}

/** The hero: one reminder, the customer's answer, and what the message cost. */
export function HeroStory() {
  return (
    <figure>
      <Panel name="Smile Dental Care" note="Business account">
        <Bubble step={0} time="6:00 PM" buttons={["Confirm", "Reschedule"]}>
          Hi Priya, your appointment with Dr. Mehta is tomorrow at 11:00 AM.
        </Bubble>
        <Bubble step={1} out time="6:03 PM">
          Confirm
        </Bubble>
        <Bubble step={2} time="6:03 PM">
          Thank you! See you tomorrow.
        </Bubble>
      </Panel>
      <figcaption className="mt-4 rounded-2xl border border-lp-line bg-lp-elev px-4 py-3 text-sm">
        <span className="flex justify-between gap-4 text-lp-text">
          Meta charges for this reminder <span className="tabular-nums">₹{META_RATES_INR.utility}</span>
        </span>
        <span className="mt-1.5 flex justify-between gap-4 font-semibold text-lp-fg">
          Converszio adds <span className="tabular-nums text-lp-teal">₹0</span>
        </span>
        <span className="mt-1.5 block text-xs text-lp-subtle">Example chat. Meta&apos;s India rate, before GST.</span>
      </figcaption>
    </figure>
  )
}

/** The AI section: it answers what it knows, then a person takes the rest. */
export function AiStory() {
  return (
    <figure>
      <Panel name="Nisha Verma" note="How your team sees the chat">
        <Bubble step={0} time="7:10 PM">
          Are you open on Sunday?
        </Bubble>
        <Bubble step={0} out by="AI assistant" time="7:10 PM">
          Yes, we&apos;re open 10 AM to 6 PM on Sundays.
        </Bubble>
        <Bubble step={0} time="7:12 PM">
          I was charged twice on my last visit
        </Bubble>
        <Bubble step={0} out by="AI assistant" time="7:12 PM">
          Sorry about that. I&apos;m passing this to our team, and someone will reply here.
        </Bubble>
        <div className="mx-auto max-w-[92%] rounded-xl bg-[var(--wa-chip)] px-3 py-2 text-center text-[0.8125rem] text-[color:var(--wa-text)] shadow-sm">
          <p className="font-semibold">Passed to your team</p>
          <p className="mt-0.5">Customer wants: a refund for a double charge</p>
        </div>
        <Bubble step={0} out by="Meera" time="7:20 PM">
          Hi Nisha, Meera here. I can see both payments and I&apos;m refunding one now.
        </Bubble>
      </Panel>
      <figcaption className="mt-3 text-center text-xs text-lp-subtle">Example chat. The people are made up.</figcaption>
    </figure>
  )
}
