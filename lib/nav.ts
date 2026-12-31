import type { ComponentType } from "react"
import {
  BarChart,
  Bell,
  BookOpen,
  Bot,
  CreditCard,
  Home,
  LifeBuoy,
  LineChart,
  Megaphone,
  MessageSquare,
  Phone,
  Plug,
  Settings,
  ShieldCheck,
  User,
  Users,
  Workflow,
} from "lucide-react"
import { isOpenItem } from "@/lib/two-pane-routes"

/**
 * Where everything lives. Six sections, each with the pages that belong to it
 * shown as tabs on the page itself, plus one list for setup and help. The
 * sidebar, the phone's More screen and the tabs all read this file, so a page
 * is added here once.
 */

export type NavBadge = "unread" | "missedCalls" | "alerts"

export interface NavPage {
  href: string
  label: string
  hint: string
  badge?: NavBadge
  /** Other addresses that are really this page. */
  also?: RegExp
}

export interface NavSection {
  id: string
  label: string
  icon: ComponentType<{ className?: string }>
  pages: NavPage[]
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: "home",
    label: "Home",
    icon: Home,
    pages: [{ href: "/dashboard", label: "Home", hint: "What needs you today" }],
  },
  {
    id: "inbox",
    label: "Inbox",
    icon: MessageSquare,
    pages: [
      { href: "/dashboard/chat", label: "Chats", hint: "Conversations with your customers", badge: "unread" },
      { href: "/dashboard/contacts", label: "Customers", hint: "Everyone you can message" },
      { href: "/dashboard/segments", label: "Segments", hint: "Saved groups of customers" },
      { href: "/dashboard/calls", label: "Calls", hint: "WhatsApp calls and missed calls", badge: "missedCalls" },
    ],
  },
  {
    id: "campaigns",
    label: "Campaigns",
    icon: Megaphone,
    pages: [
      { href: "/dashboard/campaigns", label: "Campaigns", hint: "Send one message to many people" },
      {
        href: "/dashboard/templates",
        label: "Templates",
        hint: "Messages Meta has approved",
        also: /^\/dashboard\/whatsapp\/[^/]+\/templates(\/|$)/,
      },
      { href: "/dashboard/links", label: "Links", hint: "Opt-in links and click tracking" },
    ],
  },
  {
    id: "ai",
    label: "AI assistant",
    icon: Bot,
    pages: [{ href: "/dashboard/ai", label: "AI assistant", hint: "Answers customers and sorts chats for you" }],
  },
  {
    id: "automate",
    label: "Automate",
    icon: Workflow,
    pages: [
      { href: "/dashboard/automation", label: "Rules", hint: "When something happens, do something" },
      { href: "/dashboard/flows", label: "Chatbots", hint: "Step-by-step conversations you draw" },
      { href: "/dashboard/drips", label: "Drip follow-ups", hint: "Messages sent over days or weeks" },
      { href: "/dashboard/whatsapp-flows", label: "Forms", hint: "Forms people fill in inside WhatsApp" },
    ],
  },
  {
    id: "results",
    label: "Results",
    icon: LineChart,
    pages: [
      { href: "/dashboard/results", label: "Overview", hint: "Delivered, read, replied and what it cost" },
      { href: "/dashboard/ads", label: "Ads", hint: "Chats started from Click-to-WhatsApp ads" },
      { href: "/dashboard/revenue", label: "Revenue", hint: "What WhatsApp cost and what it brought back" },
    ],
  },
]

export interface SetupLink extends NavPage {
  icon: ComponentType<{ className?: string }>
}

/** Things you set up once or look up, kept out of the daily menu. */
export const SETUP_LINKS: SetupLink[] = [
  { href: "/dashboard/whatsapp", label: "WhatsApp numbers", hint: "Connect and manage your numbers", icon: Phone },
  { href: "/dashboard/settings/team", label: "Team", hint: "Invite people and set what they can do", icon: Users },
  { href: "/dashboard/settings/plan", label: "Plan & billing", hint: "Starter, Growth or Pro", icon: CreditCard },
  { href: "/dashboard/integrations", label: "Integrations", hint: "Google Sheets and other connections", icon: Plug },
  { href: "/dashboard/notifications", label: "Alerts", hint: "Number health and delivery alerts", icon: Bell, badge: "alerts" },
  { href: "/dashboard/api-usage", label: "API", hint: "Keys and usage", icon: BarChart },
  { href: "/dashboard/settings", label: "Settings", hint: "Notifications and security", icon: Settings },
  { href: "/dashboard/profile", label: "Profile", hint: "Your name and email", icon: User },
  { href: "/dashboard/docs", label: "Help & guides", hint: "How-tos and what words mean", icon: BookOpen },
  { href: "/dashboard/support", label: "Contact support", hint: "Ask us for help", icon: LifeBuoy },
  { href: "/admin/accounts", label: "Admin", hint: "Accounts, number recovery, support tickets", icon: ShieldCheck },
]

const under = (pathname: string, page: NavPage) =>
  page.href === "/dashboard"
    ? pathname === page.href
    : pathname === page.href || pathname.startsWith(`${page.href}/`) || (page.also?.test(pathname) ?? false)

/** The section a page belongs to, deep pages included. Null for setup pages. */
export function sectionFor(pathname: string): NavSection | null {
  return NAV_SECTIONS.find((s) => s.pages.some((p) => under(pathname, p))) ?? null
}

export function isPageActive(pathname: string, page: NavPage): boolean {
  return under(pathname, page)
}

/**
 * Whether the section's tabs show here: on the section's own pages, not on a
 * page opened from one of them, which has its own way back.
 */
export function showsSectionTabs(pathname: string): boolean {
  const section = sectionFor(pathname)
  if (!section || section.pages.length < 2) return false
  return section.pages.some((p) => p.href === pathname || (p.also?.test(pathname) ?? false)) && !isOpenItem(pathname)
}
