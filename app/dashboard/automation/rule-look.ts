import {
  Bot,
  Clock,
  CreditCard,
  Globe,
  MessageSquareText,
  MousePointerClick,
  Pencil,
  ShoppingBag,
  Tag,
  Target,
  UserCheck,
  UserPlus,
  type LucideIcon,
} from "lucide-react"
import type { AutomationAction, AutomationTrigger } from "@/services/api"

export const TRIGGER_ICON: Record<AutomationTrigger["type"], LucideIcon> = {
  keyword: MessageSquareText,
  button: MousePointerClick,
  new_contact: UserPlus,
  tag_added: Tag,
  no_reply: Clock,
  ad_click: Target,
  store_order: ShoppingBag,
  payment_received: CreditCard,
}

/** What is done without sending a message of its own. */
export const ACTION_ICON: Record<Exclude<AutomationAction["type"], "send_text" | "send_template">, LucideIcon> = {
  add_tag: Tag,
  remove_tag: Tag,
  set_attribute: Pencil,
  assign_agent: UserCheck,
  start_flow: Bot,
  call_webhook: Globe,
  send_payment_link: CreditCard,
}
