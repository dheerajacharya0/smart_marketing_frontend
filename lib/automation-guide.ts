import { AUTOMATION_TOOL_ENDPOINTS, WHATSAPP_ENDPOINTS } from "@/config/api-config"
import { KEY_HEADER } from "@/lib/api-quickstart"

/**
 * Content for /dashboard/docs/automation: connecting Zapier, Make, Pabbly
 * Connect or n8n without an app in any of them.
 *
 * Every tool has a generic "catch a webhook" trigger and a generic "make an
 * HTTP request" action, and that pair is the whole integration: our webhook
 * endpoints deliver events, our API key routes take actions. The step names
 * below are each tool's own wording, so a customer can find them in its menus.
 *
 * Endpoint URLs come from `config/api-config.ts` and event names from
 * `lib/webhook-events.ts`, so neither is a second copy that can drift.
 */

export interface AutomationTool {
  id: string
  name: string
  /** Where the tool's generic webhook trigger lives, in its own words. */
  trigger: string
  /** Where its generic HTTP action lives. */
  action: string
  /** Anything about the tool a customer trips on. */
  note?: string
}

export const AUTOMATION_TOOLS: AutomationTool[] = [
  {
    id: "zapier",
    name: "Zapier",
    trigger: "Webhooks by Zapier, then Catch Hook",
    action: "Webhooks by Zapier, then POST",
    note: "Webhooks by Zapier needs a paid Zapier plan.",
  },
  {
    id: "make",
    name: "Make",
    trigger: "Webhooks, then Custom webhook",
    action: "HTTP, then Make a request",
  },
  {
    id: "pabbly",
    name: "Pabbly Connect",
    trigger: "Webhook by Pabbly",
    action: "API by Pabbly",
  },
  {
    id: "n8n",
    name: "n8n",
    trigger: "Webhook node (use its Production URL once the workflow is active)",
    action: "HTTP Request node",
  },
]

export interface AutomationAction {
  id: string
  title: string
  purpose: string
  url: string
  /** Body fields, in the order a form-style action builder asks for them. */
  fields: { name: string; detail: string }[]
}

export const AUTOMATION_ACTIONS: AutomationAction[] = [
  {
    id: "send-template",
    title: "Send an approved template",
    purpose: "Start a conversation, or message someone who hasn't written in 24 hours.",
    url: WHATSAPP_ENDPOINTS.SEND_TEMPLATE,
    fields: [
      { name: "accountId", detail: "Your account id, shown in the examples on API usage" },
      { name: "phoneNumberId", detail: "The number you send from, shown there too" },
      {
        name: "to",
        detail: "The customer's number with country code and no spaces, e.g. 919876543210; data.from from an event works as-is",
      },
      { name: "templateName", detail: "An approved template's name" },
      { name: "languageCode", detail: "The template's language, e.g. en" },
      { name: "components", detail: "Only if the template has variables; see the example on API usage" },
    ],
  },
  {
    id: "send",
    title: "Send a text message",
    purpose: "Reply to someone who wrote to you in the last 24 hours.",
    url: WHATSAPP_ENDPOINTS.SEND,
    fields: [
      { name: "accountId", detail: "Your account id" },
      { name: "phoneNumberId", detail: "The number you send from" },
      { name: "to", detail: "The customer's number with country code and no spaces; data.from works as-is" },
      { name: "message", detail: "The text, up to 4096 characters" },
    ],
  },
  {
    id: "contact",
    title: "Create or update a contact",
    purpose: "Add a lead from a form or CRM, or label a contact you already have.",
    url: AUTOMATION_TOOL_ENDPOINTS.CONTACTS,
    fields: [
      { name: "phone", detail: "The contact's number with country code; this is what matches an existing contact" },
      { name: "name", detail: "Optional. On an existing contact it replaces the name; leave it out to keep theirs" },
      { name: "tags", detail: "Optional list, added to the contact's tags (stored lowercase), never replacing them" },
      { name: "attributes", detail: "Optional fields, e.g. {\"city\": \"Pune\"}, added to the contact's own" },
      { name: "optedIn", detail: "Optional. Only used for a new contact; an existing contact's opt-in never changes" },
    ],
  },
]

/** Every action sends the key in this header. */
export const AUTOMATION_KEY_HEADER = KEY_HEADER
