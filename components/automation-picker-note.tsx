"use client"

import Link from "next/link"
import { Bot, Mails, Zap } from "lucide-react"

/**
 * How Rules, Chatbots, Drip follow-ups and Forms differ. All look like "the
 * robot that messages people", so each place points to the others and says when
 * to use them instead. The wording says the same as the glossary, in fewer words.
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

export function AutomationPickerNote({ current, className }: { current: "automation" | "flow" | "drip" | "form"; className?: string }) {
  return (
    <section aria-label="Which automation feature to use" className={className}>
      <h2 className="text-left text-sm font-medium text-foreground-secondary">Need something else?</h2>
      <ul className="mt-1">
        {OPTIONS.filter((o) => o.id !== current).map((o) => (
          <li key={o.id}>
            <Link href={o.href} className="focus-ring group flex min-h-11 gap-3 rounded-md py-2 text-left">
              <o.icon aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <span>
                <span className="text-base group-hover:underline group-hover:underline-offset-4">{o.title}</span>
                <span className="block text-sm text-foreground-secondary">{o.when}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
