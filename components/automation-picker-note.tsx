"use client"

import Link from "next/link"
import { Bot, Mails, Zap } from "lucide-react"

/**
 * How Rules, Chatbots and Drip follow-ups differ. All three look like "the robot
 * that messages people", so each page ends with the other two and when to use
 * them instead. The wording says the same as the glossary, in fewer words.
 */
const OPTIONS = [
  {
    id: "automation" as const,
    icon: Zap,
    title: "Rules",
    href: "/dashboard/automation",
    when: "Something happens, you react. Someone texts “hours”, you send your opening times.",
  },
  {
    id: "flow" as const,
    icon: Bot,
    title: "Chatbots",
    href: "/dashboard/flows",
    when: "A back-and-forth, where the next message depends on their answer.",
  },
  {
    id: "drip" as const,
    icon: Mails,
    title: "Drip follow-ups",
    href: "/dashboard/drips",
    when: "Messages on a schedule after someone joins: welcome now, an offer on day 7.",
  },
]

export function AutomationPickerNote({ current }: { current: "automation" | "flow" | "drip" }) {
  return (
    <section aria-label="Which automation feature to use" className="pt-4">
      <h2 className="text-lg">Need something else?</h2>
      <ul className="mt-3 grid gap-x-10 gap-y-2 sm:grid-cols-2">
        {OPTIONS.filter((o) => o.id !== current).map((o) => (
          <li key={o.id}>
            <Link href={o.href} className="focus-ring group flex min-h-11 gap-3 rounded-md py-2">
              <o.icon aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <span>
                <span className="font-medium group-hover:underline group-hover:underline-offset-4">{o.title}</span>
                <span className="block text-sm text-foreground-secondary">{o.when}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
