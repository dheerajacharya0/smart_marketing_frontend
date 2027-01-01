import Link from "next/link"
import { ChevronRight, ExternalLink } from "lucide-react"
import { DetailSection } from "@/components/detail-pane"
import { SettingsPage } from "@/components/settings/settings-page"

/**
 * Documentation.
 *
 * Two tabs were removed here rather than restyled, because they documented a
 * product that does not exist:
 *
 * - **API Reference** described a customer-facing REST API (`POST /messages`,
 *   `GET /templates`, …) authenticated with `Authorization: Bearer YOUR_API_KEY`
 *   and told users to "generate API keys in your account settings" — none of
 *   which existed at the time.
 *
 *   API keys since landed (`POST /api-keys`, the keys card on API usage, and
 *   `/conversions` accepting one), so the guides below link to the screens that
 *   really do these things. The reference tab has deliberately not come back:
 *   an endpoint list written here would be a second source of truth against the
 *   backend, and would start rotting the day it shipped.
 * - **Webhooks** told users to configure a webhook URL in settings and verify
 *   `X-Hub-Signature`. Webhooks ran only between the backend and Meta then, and
 *   the settings screen it pointed at had only a hardcoded fake URL and a
 *   `whsec_***` secret. Customer webhook endpoints since landed on API usage,
 *   and the automation guide (`docs/automation`) documents them from the real
 *   event list rather than a hand-written one.
 *
 * Both read as working integration surfaces. A non-functional "Search
 * documentation" box went with them. What's left is real: guides that link to
 * genuine destinations, and an accurate FAQ.
 */

interface Guide {
  title: string
  description: string
  href: string
  /** Off-site (Meta's own docs) — opens in a new tab. */
  external?: boolean
}

const GETTING_STARTED: Guide[] = [
  {
    title: "Glossary of WhatsApp terms",
    description: "WABA, quality rating, messaging tier, 24-hour window, in plain language",
    href: "/dashboard/glossary",
  },
  {
    title: "WhatsApp Business API overview",
    description: "What the WhatsApp Business Platform does and how it's structured",
    href: "https://developers.facebook.com/docs/whatsapp/cloud-api",
    external: true,
  },
  {
    title: "Connect your WhatsApp account",
    description: "Link your Facebook Business Manager and register a number",
    href: "/dashboard/whatsapp",
  },
  {
    title: "Message templates",
    description: "How templates work, and why they're required to start a conversation",
    href: "https://developers.facebook.com/docs/whatsapp/message-templates",
    external: true,
  },
  {
    title: "Messaging limits & quality rating",
    description: "How many people you can message per day, and how that limit grows",
    href: "https://developers.facebook.com/docs/whatsapp/messaging-limits",
    external: true,
  },
]

const ADVANCED: Guide[] = [
  {
    title: "Team access & roles",
    description: "Invite teammates to your account and control what they can do",
    href: "/dashboard/settings/team",
  },
  {
    title: "API keys for your own systems",
    description: "Create a key so your store or CRM can call this account, and see what it calls",
    href: "/dashboard/api-usage",
  },
  {
    title: "Connect Zapier, Make, Pabbly or n8n",
    description: "Start workflows from new messages, contacts, payments and orders, and send messages from them",
    href: "/dashboard/docs/automation",
  },
  {
    title: "Template formatting & variables",
    description: "Build templates with dynamic values filled in per contact",
    href: "https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates",
    external: true,
  },
]

const FAQS = [
  {
    question: "How long does WhatsApp Business Account verification take?",
    answer:
      "Usually 1-3 business days, though it can take longer depending on the information provided and Meta's current processing times.",
  },
  {
    question: "What are the message template guidelines?",
    answer:
      "Templates must comply with WhatsApp's Business Policy. They can't carry promotional content unless the recipient opted in, and can't reference illegal activity, adult content, or weapons.",
  },
  {
    question: "How do I increase my message limit?",
    answer:
      "Limits are based on your quality rating and how many unique people you message. Keep the rating healthy by sending to people who want to hear from you: low block rates and high response rates are what move it up.",
  },
  {
    question: "What happens when a campaign hits the daily limit?",
    answer:
      "It pauses and resumes automatically as the 24-hour window rolls forward. Nobody is dropped: remaining recipients stay queued, and the campaign shows 'Waiting on daily limit' until it can send again.",
  },
  {
    question: "Can I use the same phone number for multiple WhatsApp Business Accounts?",
    answer:
      "No. A phone number belongs to one WhatsApp Business Account at a time, so each account needs its own number.",
  },
]

function GuideRow({ guide }: { guide: Guide }) {
  const Icon = guide.external ? ExternalLink : ChevronRight
  const look = "focus-ring flex min-h-14 items-center gap-3 rounded-sm py-3 hover:bg-accent"
  const inside = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block">{guide.title}</span>
        <span className="block text-sm text-foreground-secondary">{guide.description}</span>
      </span>
      <Icon aria-hidden className="h-4 w-4 shrink-0 text-foreground-secondary" />
    </>
  )
  return (
    <li>
      {guide.external ? (
        // rel="noopener noreferrer" per the Phase S #5 convention for target="_blank".
        <a href={guide.href} target="_blank" rel="noopener noreferrer" className={look}>
          {inside}
          <span className="sr-only">Opens Meta&apos;s docs in a new tab</span>
        </a>
      ) : (
        <Link href={guide.href} className={look}>
          {inside}
        </Link>
      )}
    </li>
  )
}

export default function DocsPage() {
  return (
    <SettingsPage title="Help & guides" intro="Guides for setting up and running WhatsApp messaging.">
      <DetailSection title="Getting started" description="Essential guides to get you up and running">
        <ul className="divide-y divide-border-subtle">
          {GETTING_STARTED.map((guide) => (
            <GuideRow key={guide.title} guide={guide} />
          ))}
        </ul>
      </DetailSection>
      <DetailSection title="Going further" description={<>Once you&apos;ve sent your first messages</>}>
        <ul className="divide-y divide-border-subtle">
          {ADVANCED.map((guide) => (
            <GuideRow key={guide.title} guide={guide} />
          ))}
        </ul>
      </DetailSection>
      <DetailSection title="Frequently asked questions">
        <div className="divide-y divide-border-subtle">
          {FAQS.map((faq) => (
            <div key={faq.question} className="py-4 first:pt-0 last:pb-0">
              <h3>{faq.question}</h3>
              <p className="mt-1 text-sm text-foreground-secondary">{faq.answer}</p>
            </div>
          ))}
        </div>
      </DetailSection>
    </SettingsPage>
  )
}
