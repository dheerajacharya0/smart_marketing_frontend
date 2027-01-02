import type { Metadata } from "next"
import Link from "next/link"
import localFont from "next/font/local"
import {
  ArrowRight,
  BarChart3,
  Check,
  CreditCard,
  Inbox,
  Infinity as InfinityIcon,
  Mail,
  Megaphone,
  Plug,
  ShieldCheck,
  Workflow,
} from "lucide-react"
import { env } from "@/lib/env"
import { Faq } from "@/components/landing/faq"
import { Logo } from "@/components/landing/logo"
import { SignupLink } from "@/components/landing/signup-link"
import { SignupStart } from "@/components/landing/signup-start"
import { PriceComparison } from "@/components/landing/comparison"
import { Plans } from "@/components/landing/plans"
import { NavLinks } from "@/components/landing/nav-links"
import { UseCases } from "@/components/landing/use-cases"
import { ThemeToggle, landingThemeScript } from "@/components/landing/theme-toggle"
import { PillarVisual } from "@/components/landing/pillar-visual"
import { AiStory, HeroStory } from "@/components/landing/story-chat"
import { Playground } from "@/components/landing/playground"
import { Delights } from "@/components/landing/delights"
import { ShareOnWhatsApp } from "@/components/landing/share-whatsapp"
import { COMPETITORS_CHECKED, META_RATES_INR } from "@/lib/savings"
import { FAQ, faqJsonLd, TRIAL_DAYS } from "@/lib/landing-faq"
import { STARTING_MESSAGING_LIMIT } from "@/lib/meta-pricing"
import { planOffersJsonLd } from "@/lib/plan-prices"
import { SITE_URL } from "@/lib/site"
import { LEGAL_ENTITY } from "@/components/landing/legal-page"
import "./landing.css"

// Self-hosted (next/font/local) — next/font/google fetches live from Google
// Fonts at build time, which flakes on CI runners with no/blocked egress.
const display = localFont({ src: "../public/fonts/sora-latin-variable.woff2", weight: "100 800", variable: "--font-landing", display: "swap" })
const lcd = localFont({ src: "../public/fonts/jetbrains-mono-latin-variable.woff2", weight: "100 800", variable: "--font-lcd", display: "swap" })

// Title and H1 both carry "WhatsApp": the head term every ranking page uses,
// and the one word the old title left out. Keep the title under 60 chars and
// the description under ~140 so neither truncates in results.
export const metadata: Metadata = {
  title: "WhatsApp Marketing Software, 0% Markup on Meta | Converszio",
  description:
    "WhatsApp campaigns, follow-ups and a shared inbox on the official API. Pay Meta's rate with zero markup. Unlimited seats, 30 days free.",
  keywords: [
    "WhatsApp Business API",
    "WhatsApp marketing software",
    "WhatsApp campaigns",
    "WhatsApp automation",
    "WhatsApp CRM",
    "WhatsApp Cloud API tool India",
  ],
  alternates: { canonical: "/" },
  // The image comes from app/opengraph-image.tsx; share-whatsapp.tsx sends
  // this URL around, so the preview card is what most visitors see first.
  openGraph: {
    title: "Converszio: WhatsApp marketing with zero markup on Meta",
    description: "Run targeted WhatsApp campaigns, automate follow-ups and share one inbox with your whole team. Meta bills you at its own rate.",
    type: "website",
    url: "/",
    siteName: "Converszio",
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: "Converszio: WhatsApp marketing with zero markup on Meta",
    description: "Run targeted WhatsApp campaigns, automate follow-ups and share one inbox with your whole team. Meta bills you at its own rate.",
  },
}

// Google requires structured data to match what the page shows, so `offers`
// comes from the same prices as the plan cards.
const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Converszio",
    url: SITE_URL,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    description:
      "WhatsApp marketing and customer conversation platform: campaigns, automated follow-ups, a shared team inbox and sales reporting, built on the WhatsApp Cloud API. Meta bills message charges directly, with no markup.",
    offers: planOffersJsonLd(),
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Converszio",
    url: SITE_URL,
    logo: `${SITE_URL}/converszio-logo.png`,
    legalName: LEGAL_ENTITY,
    // Official profiles: helps Google treat "Converszio" as a brand, not a typo of "conversion".
    sameAs: ["https://www.instagram.com/converszio/"],
  },
  faqJsonLd(),
]

const USES = [
  "Appointment reminders",
  "Invoice reminders",
  "Login OTPs",
  "Sale announcements",
  "Abandoned cart recovery",
  "COD confirmation",
  "Lead follow-ups",
  "Order tracking",
  "Back-in-stock alerts",
]

/** The three messaging pillars from the brand guide. */
const PILLARS = [
  {
    icon: Megaphone,
    visual: "reach" as const,
    t: "Reach with relevance",
    d: "Send useful messages to the right customer groups.",
    points: ["Targeted WhatsApp campaigns", "Segments built from your contacts", "AI-assisted template drafting"],
  },
  {
    icon: Workflow,
    visual: "follow" as const,
    t: "Follow up consistently",
    d: "Keep enquiries moving with repeatable journeys.",
    points: ["Drip sequences on a schedule", "Follow-ups that respond to customer replies", "WhatsApp Flows forms inside the chat"],
  },
  {
    icon: Inbox,
    visual: "clarity" as const,
    t: "Work with clarity",
    d: "Keep conversations and campaign results visible.",
    points: ["One shared inbox for the whole team", "Delivery, read and reply rates per campaign", "The Meta cost of every message, shown openly"],
  },
]

/** Meta reviews every template before it can be sent, so the send is never promised for the same day. */
const STEPS = [
  {
    when: "Today",
    t: "Connect your number",
    d: "Sign in with Facebook, pick your WhatsApp number, and add a payment method so Meta can bill you directly.",
  },
  {
    when: "Today",
    t: "Bring customers, write a message",
    d: "Import your contacts and group them. AI can draft the message for you to edit.",
  },
  {
    when: "Usually within 24 hours",
    t: "Meta approves, you send",
    d: `Meta checks each new message template first. Once it's approved, send. New accounts can reach ${STARTING_MESSAGING_LIMIT} people a day to start, and Meta raises that as you go.`,
  },
]

const AI_POINTS = [
  "Learns from your website, a PDF or what you type in, and answers only from that",
  "Works all day, or only outside your business hours",
  "Stays out of any chat a person is handling",
]

/**
 * Feature groups, named as the brand guide recommends. Only what the product
 * ships today; anything not yet generally available carries its status.
 */
const FEATURE_GROUPS: { icon: typeof Megaphone; t: string; items: { name: string; status?: string }[] }[] = [
  { icon: Megaphone, t: "Campaigns and Marketing", items: [{ name: "Targeted campaigns" }, { name: "Segments" }, { name: "Template library" }] },
  { icon: Workflow, t: "Automation and Follow-ups", items: [{ name: "Drip sequences" }, { name: "Automation flows" }, { name: "WhatsApp Flows" }] },
  { icon: Inbox, t: "Inbox and Customer Engagement", items: [{ name: "Shared team inbox" }, { name: "WhatsApp calling" }] },
  { icon: BarChart3, t: "Revenue and Performance", items: [{ name: "Tracked links" }] },
  { icon: Plug, t: "Commerce and Integrations", items: [{ name: "API and webhooks" }] },
  { icon: ShieldCheck, t: "Trust and Administration", items: [{ name: "Team invites and roles" }, { name: "Number health alerts" }] },
]

const supportEmail = env.NEXT_PUBLIC_SUPPORT_EMAIL || ""

const CARD = "rounded-3xl border border-lp-line bg-lp-card"

const H2 = "font-landing text-balance text-[clamp(1.75rem,3.4vw,2.25rem)] font-bold leading-[1.12] tracking-[-0.03em] text-lp-fg"

export default function Home() {
  return (
    <div className={`${display.variable} ${lcd.variable} lp relative min-h-screen overflow-x-clip`}>
      <script dangerouslySetInnerHTML={{ __html: landingThemeScript }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <Delights />

      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-lp-line bg-lp-nav backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/" aria-label="Converszio home" className="inline-flex min-h-11 items-center">
            <Logo priority />
          </Link>
          <NavLinks />
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="max-[359px]:hidden">
              <ThemeToggle />
            </span>
            <Link href="/login" className="hidden min-h-11 items-center whitespace-nowrap px-1 text-sm font-semibold text-lp-text transition hover:text-lp-fg sm:flex">
              Log in
            </Link>
            <SignupLink className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-lp-btn px-4 text-sm font-semibold text-white transition hover:bg-lp-btn-hover">
              Get started
            </SignupLink>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:min-h-[min(44rem,calc(100svh-4rem))] lg:grid-cols-[1.15fr_1fr]">
          {/* Left edge lines up with the sections below. */}
          <div className="self-center px-4 py-12 sm:px-8 sm:py-16 lg:pl-[max(2rem,calc((100vw-80rem)/2+2rem))] lg:pr-14">
            <h1 className="font-landing max-w-2xl text-balance text-[clamp(2.25rem,5vw,3.75rem)] font-bold leading-[1.08] tracking-[-0.035em] text-lp-fg">
              WhatsApp marketing with <span className="text-lp-accent">0% markup</span> on Meta&apos;s charges
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-lp-muted">
              Meta bills you directly at its own price. You pay us one flat plan for campaigns, follow-ups, AI replies and one
              inbox your whole team shares.
            </p>
            <div className="mt-8 max-w-lg">
              <SignupStart />
            </div>
            <a
              href="#try"
              className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-lp-accent underline-offset-4 hover:underline"
            >
              Try a campaign first, no signup
              <ArrowRight className="size-4" />
            </a>
            <p className="mt-4 flex items-start gap-2 text-sm text-lp-muted">
              <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-lp-teal" />
              Built on the official WhatsApp Business Platform
            </p>
          </div>
          <div className="grid place-items-center bg-lp-btn px-4 py-10 sm:px-8 sm:py-14">
            <div className="w-full max-w-md">
              <HeroStory />
            </div>
          </div>
        </section>

        {/* What it's used for */}
        <div className="border-y border-lp-line bg-lp-card">
          <ul
            aria-label="What businesses send"
            className="mx-auto flex max-w-7xl flex-wrap justify-center gap-x-8 gap-y-2 px-4 py-6 text-sm font-medium text-lp-muted sm:px-8"
          >
            {USES.map((use) => (
              <li key={use}>{use}</li>
            ))}
          </ul>
        </div>

        {/* Playground */}
        <section id="try" className="relative mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-8 sm:py-24">
          <div className="mb-12 max-w-2xl">
            <h2 className={H2}>Don&apos;t read about it. Send one.</h2>
            <p className="mt-5 text-lg leading-relaxed text-lp-muted">
              Type your business name, pick a moment, and watch your first WhatsApp campaign land and get a reply.
            </p>
          </div>
          <Playground />
        </section>

        {/* Pillars */}
        <section id="product" className="mx-auto max-w-7xl scroll-mt-20 border-t border-lp-line px-4 py-20 sm:px-8 sm:py-24">
          <div className="max-w-2xl">
            <h2 className={H2}>Turn customer conversations into business opportunities.</h2>
            <p className="mt-5 text-lg leading-relaxed text-lp-muted">
              Converszio brings campaigns, follow-ups and team conversations into one organized workflow, supported by clear
              reporting.
            </p>
          </div>
          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
            {PILLARS.map(({ icon: Icon, visual, t, d, points }) => (
              <div key={t} className={`${CARD} p-7`}>
                <PillarVisual kind={visual} />
                <div className="mt-6 flex items-center gap-3">
                  <IconTile icon={Icon} />
                  <h3 className="font-landing text-xl font-semibold text-lp-fg">{t}</h3>
                </div>
                <p className="mt-2 text-lp-muted">{d}</p>
                <ul className="mt-5 space-y-2.5">
                  {points.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 text-[0.95rem] text-lp-text">
                      <Check className="mt-0.5 size-4 shrink-0 text-lp-teal" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* AI */}
        <section id="ai" className="scroll-mt-20 border-t border-lp-line bg-lp-card">
          <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-20 sm:px-8 sm:py-24 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
            <div>
              <h2 className={H2}>AI answers the easy ones. Your team gets the rest.</h2>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-lp-muted">
                When a question needs a person, the AI passes the chat to your team with a short note on what the customer wants.
              </p>
              <ul className="mt-6 max-w-xl space-y-3">
                {AI_POINTS.map((p) => (
                  <li key={p} className="flex items-start gap-2.5 text-lp-text">
                    <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-lp-teal" />
                    {p}
                  </li>
                ))}
              </ul>
              <p className="mt-6 max-w-xl text-sm text-lp-subtle">
                AI auto-replies come with Growth and Pro, and with your first {TRIAL_DAYS} days.
              </p>
            </div>
            <div className="mx-auto w-full max-w-lg">
              <AiStory />
            </div>
          </div>
        </section>

        {/* Use cases */}
        <section id="use-cases" className="relative scroll-mt-20 border-t border-lp-line">
          <div className="mx-auto max-w-7xl px-4 py-20 sm:px-8 sm:py-24">
            <div className="max-w-2xl">
              <h2 className={H2}>Example campaigns, from first message to reply.</h2>
              <p className="mt-5 text-lg leading-relaxed text-lp-muted">
                Tap one and watch it play out. The businesses, people and prices are made up.
              </p>
              <Link
                href="/use-cases"
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-semibold text-lp-accent underline-offset-4 hover:underline"
              >
                Templates, Meta categories and costs for each
                <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="mt-14">
              <UseCases />
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-8 sm:pb-28">
          <div className="max-w-2xl">
            <h2 className={H2}>Set up today. Send once Meta approves.</h2>
          </div>
          <ol className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-3">
            {STEPS.map(({ when, t, d }) => (
              <li key={t} className="border-t-2 border-lp-accent pt-5">
                <p className="text-sm font-semibold text-lp-teal">{when}</p>
                <h3 className="font-landing mt-1 text-xl font-semibold text-lp-fg">{t}</h3>
                <p className="mt-2 text-lp-muted">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Pricing */}
        <section id="pricing" className="relative scroll-mt-20 border-y border-lp-line bg-lp-card">
          <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-8 sm:py-24">
            <div className="max-w-2xl">
              <h2 className={H2}>Meta&apos;s charges and our fee, kept separate.</h2>
              <p className="mt-5 text-lg leading-relaxed text-lp-muted">
                A WhatsApp tool&apos;s bill usually shows a plan and &ldquo;message charges&rdquo;. With many tools,
                those charges are Meta&apos;s price <em>plus</em> a markup. With Converszio, Meta bills you directly,
                no markup line. You pay us one flat price.
              </p>
            </div>
            <div className="mt-12">
              <Plans />
            </div>
            <h3 className="font-landing mt-20 text-center text-2xl font-semibold text-lp-fg">Converszio and other tools, side by side</h3>
            <div className="mt-8">
              <PriceComparison />
            </div>
            <p className="mx-auto mt-4 max-w-3xl text-xs leading-relaxed text-lp-subtle">
              Before GST. Totals are the plan plus marketing messages to India; Meta&apos;s own rate is ₹{META_RATES_INR.marketing} each.
              Other tools: the lowest paid WhatsApp plan of WATI, AiSensy, Interakt and Gallabox at its monthly price (Gallabox
              bills quarterly), from their own websites on {COMPETITORS_CHECKED}. Prices can change.{" "}
              <Link href="/whatsapp-api-pricing-india" className="underline underline-offset-4 hover:text-lp-fg">
                WhatsApp API pricing in India, explained
              </Link>
            </p>
          </div>
        </section>

        {/* Why */}
        <section id="why" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-8 sm:py-24">
          <h2 className={H2}>Clear costs. Shared work.</h2>

          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <div className={`${CARD} h-full p-7 sm:p-9`}>
                <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="font-landing text-[5rem] font-bold leading-none tracking-[-0.04em] text-lp-accent sm:text-[6.5rem]">0%</p>
                    <p className="font-landing mt-2 text-2xl font-semibold text-lp-fg">markup on Meta&apos;s message price</p>
                    <p className="mt-2 max-w-sm text-lp-muted">Meta bills your own card at Meta&apos;s price. We don&apos;t add anything on top of a message.</p>
                  </div>
                  <div className="font-lcd w-full max-w-[260px] rounded-2xl border border-lp-line bg-lp-elev p-4 text-xs">
                    <p className="tracking-[0.2em] text-lp-subtle">PER MARKETING MESSAGE</p>
                    <div className="mt-3 space-y-2 text-lp-text">
                      <div className="flex justify-between"><span>Meta charges</span><span>₹{META_RATES_INR.marketing}</span></div>
                      <div className="flex justify-between"><span>Converszio adds</span><span className="text-lp-teal">₹0.0000</span></div>
                      <div className="flex justify-between border-t border-dashed border-lp-line-strong pt-2 font-bold text-lp-fg"><span>You pay</span><span>₹{META_RATES_INR.marketing}</span></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className={`${CARD} h-full p-7 sm:p-9`}>
              <InfinityIcon className="size-14 text-lp-accent" strokeWidth={1.5} />
              <h3 className="font-landing mt-6 text-2xl font-semibold text-lp-fg">Unlimited seats</h3>
              <p className="mt-2 text-lp-muted">Your whole team in one inbox. Grow headcount without growing the bill.</p>
            </div>

            <div className={`${CARD} h-full p-7 sm:p-9`}>
              <CreditCard className="size-10 text-lp-accent" strokeWidth={1.5} />
              <h3 className="font-landing mt-6 text-2xl font-semibold text-lp-fg">Pay Meta directly</h3>
              <p className="mt-2 text-lp-muted">No prepaid wallets, no locked balances. Your messages, your card, Meta&apos;s invoice.</p>
            </div>

            <div className="md:col-span-2">
              <div className={`${CARD} h-full p-7 sm:p-9`}>
                <h3 className="font-landing text-2xl font-semibold text-lp-fg">Everything in one workflow</h3>
                <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-7 sm:grid-cols-2 xl:grid-cols-3">
                  {FEATURE_GROUPS.map(({ icon: Icon, t, items }) => (
                    <div key={t} >
                      <Icon className="size-5 text-lp-accent" />
                      <p className="mt-3 font-semibold text-lp-fg">{t}</p>
                      <ul className="mt-2 space-y-1 text-sm text-lp-muted">
                        {items.map(({ name, status }) => (
                          <li key={name}>
                            {name}
                            {status && (
                              <span className="ml-1.5 rounded-full border border-lp-line-strong px-1.5 py-px text-[0.7rem] font-semibold text-lp-subtle">
                                {status}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto grid max-w-7xl scroll-mt-20 grid-cols-1 gap-10 px-4 pb-24 sm:px-8 sm:pb-28 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <h2 className={H2}>Questions, answered plainly.</h2>
            <p className="mt-5 max-w-sm text-lg leading-relaxed text-lp-muted">
              Zero markup raises fair questions. Here are straight answers.
            </p>
            {supportEmail && (
              <a
                href={`mailto:${supportEmail}`}
                className="mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-lp-accent underline-offset-4 hover:underline"
              >
                <Mail className="size-4" />
                Something else? Write to us
              </a>
            )}
          </div>
          <div>
            <Faq />
            {/* The chat reveals answers only on tap, which crawlers and AI
                answer engines never do. This list puts every answer in the
                server HTML (and backs the FAQPage JSON-LD, which must match
                visible content) without changing the chat. */}
            <details className="group mt-4 rounded-2xl border border-lp-line bg-lp-card px-5 py-1">
              <summary className="cursor-pointer py-3 text-sm font-semibold text-lp-fg marker:text-lp-accent">
                Read every answer
              </summary>
              <dl className="space-y-4 pb-4 pt-1">
                {FAQ.map(({ q, a }) => (
                  <div key={q}>
                    <dt className="font-semibold text-lp-fg">{q}</dt>
                    <dd className="mt-1 text-sm leading-relaxed text-lp-muted">{a}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </section>

        {/* Join */}
        <section id="join" className="mx-auto max-w-7xl scroll-mt-20 px-4 pb-24 sm:px-8">
          <div className="rounded-[2rem] border border-lp-line bg-lp-card px-4 py-16 text-center sm:px-12 sm:py-20">
            <div className="relative">
              <h2 className="font-landing mx-auto max-w-3xl text-balance text-[clamp(2rem,4.4vw,3rem)] font-bold leading-[1.1] tracking-[-0.035em] text-lp-fg">
                Better conversations. More opportunities.
              </h2>
              <p className="mx-auto mt-5 max-w-md text-lp-muted">
                Create your account, connect your WhatsApp number and write your first message.
              </p>
              <div className="mx-auto mt-10 max-w-lg text-left">
                <SignupStart cta="Create your account" />
              </div>
              <ShareOnWhatsApp className="mt-8" />
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-lp-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 text-sm text-lp-subtle sm:px-8 md:flex-row md:items-center md:justify-between">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <a href="#faq" className="inline-flex min-h-11 items-center transition hover:text-lp-fg">FAQ</a>
            <Link href="/whatsapp-api-pricing-india" className="inline-flex min-h-11 items-center transition hover:text-lp-fg">WhatsApp API pricing India</Link>
            <Link href="/privacy" className="inline-flex min-h-11 items-center transition hover:text-lp-fg">Privacy</Link>
            <Link href="/terms" className="inline-flex min-h-11 items-center transition hover:text-lp-fg">Terms</Link>
            {supportEmail && (
              <a href={`mailto:${supportEmail}`} className="inline-flex min-h-11 items-center transition hover:text-lp-fg">Contact</a>
            )}
            <Link href="/login" className="inline-flex min-h-11 items-center transition hover:text-lp-fg">Log in</Link>
          </nav>
          <div className="md:text-right">
            <p>© {new Date().getFullYear()} Converszio. WhatsApp is a trademark of Meta Platforms, Inc.</p>
            <p className="mt-1 text-xs">Psst, type &ldquo;hello&rdquo; anywhere on this page.</p>
          </div>
        </div>
      </footer>
    </div>
  )
}

function IconTile({ icon: Icon }: { icon: typeof Megaphone }) {
  return (
    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-lp-accent-soft text-lp-accent">
      <Icon className="size-5" />
    </span>
  )
}
