import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import {
  AUTOMATION_ACTIONS,
  AUTOMATION_KEY_HEADER,
  AUTOMATION_TOOLS,
} from "@/lib/automation-guide"
import { WEBHOOK_EVENT_GROUPS, WEBHOOK_EVENT_LABELS } from "@/lib/webhook-events"

/**
 * Connecting Zapier, Make, Pabbly Connect or n8n. There is no app in any of
 * them: each has a generic webhook trigger and a generic HTTP action, and that
 * pair covers everything. Content lives in `lib/automation-guide.ts`.
 */

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-muted px-1 py-0.5 text-xs break-all">{children}</code>
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </li>
  )
}

const SAMPLE_EVENT = `{
  "id": "4f1c…",
  "event": "message.received",
  "occurredAt": "2026-12-15T15:08:56.993Z",
  "data": {
    "messageId": "wamid.HBg…",
    "from": "919876543210",
    "contactName": "Priya",
    "type": "text",
    "text": "Is the blue kurta in stock?",
    "receivedAt": "2026-12-15T15:08:55.000Z",
    "…": "…"
  }
}`

export default function AutomationGuidePage() {
  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-2 -ml-2">
          <Link href="/dashboard/docs">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to documentation
          </Link>
        </Button>
        <PageHeader
          title="Connect Zapier, Make, Pabbly or n8n"
          description="Send WhatsApp events to thousands of apps, and let them send messages and add contacts here. No app to install: every one of these tools has a webhook trigger and an HTTP action, and that is all it takes."
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Where to find things in your tool</CardTitle>
          <CardDescription>The same two building blocks, named differently in each</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {AUTOMATION_TOOLS.map((tool) => (
              <div key={tool.id} className="rounded-lg border p-4 text-sm">
                <h3 className="font-medium">{tool.name}</h3>
                <p className="mt-2 text-muted-foreground">
                  <span className="font-medium text-foreground">Trigger:</span> {tool.trigger}
                </p>
                <p className="mt-1 text-muted-foreground">
                  <span className="font-medium text-foreground">Action:</span> {tool.action}
                </p>
                {tool.note && <p className="mt-2 text-xs text-muted-foreground">{tool.note}</p>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>When something happens here, start a workflow</CardTitle>
          <CardDescription>A new message, contact, payment or order runs your Zap, scenario or workflow</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <ol className="space-y-4">
            <Step n={1} title="Get a webhook URL from your tool">
              Add its webhook trigger (see above) and copy the URL it gives you.
            </Step>
            <Step n={2} title="Add it as a webhook endpoint">
              In <Link href="/dashboard/api-usage" className="underline">API usage</Link>, under Webhook
              endpoints, choose New endpoint, paste the URL and tick the events you want. Untick the four
              message statuses if you don&apos;t need them: each one is a run in your tool.
            </Step>
            <Step n={3} title="Make one real event happen">
              Your tool needs a sample before you can map fields. For <Code>message.received</Code>, send
              your business number a WhatsApp message from your phone. It arrives within about 10 seconds.
            </Step>
            <Step n={4} title="Map the fields and turn it on">
              Everything about the event is under <Code>data</Code>. Use it in the next steps of your
              workflow.
            </Step>
          </ol>

          <div>
            <p className="mb-2 text-sm font-medium">What arrives</p>
            <pre className="overflow-x-auto rounded-lg bg-muted p-4 text-xs">{SAMPLE_EVENT}</pre>
            <p className="mt-2 text-xs text-muted-foreground">
              Each event is sent once per endpoint. If your tool doesn&apos;t answer, we retry for a while; a
              retry keeps the same <Code>id</Code>, so you can skip one you have already handled.
            </p>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Events you can pick</p>
            <div className="space-y-3">
              {WEBHOOK_EVENT_GROUPS.map((group) => (
                <div key={group.title} className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">{group.title}</p>
                  {group.hint && <p className="text-xs text-muted-foreground">{group.hint}</p>}
                  <ul className="mt-2 space-y-1">
                    {group.events.map((event) => (
                      <li key={event} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                        <Code>{event}</Code>
                        <span className="text-muted-foreground">{WEBHOOK_EVENT_LABELS[event]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Send messages and add contacts from your tool</CardTitle>
          <CardDescription>A form submission, a paid invoice or a new CRM lead can message the customer here</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <ol className="space-y-4">
            <Step n={1} title="Create an API key">
              In <Link href="/dashboard/api-usage" className="underline">API usage</Link>, choose New key. It is
              shown once: paste it straight into your tool.
            </Step>
            <Step n={2} title="Add your tool's HTTP action">
              Method POST, body type JSON, and one header: <Code>{AUTOMATION_KEY_HEADER}</Code> with your key as
              its value.
            </Step>
            <Step n={3} title="Fill in the URL and body for what you want to do">
              Below. API usage also shows each one as a ready-made request with your own account and number
              ids filled in.
            </Step>
          </ol>

          <div className="space-y-4">
            {AUTOMATION_ACTIONS.map((action) => (
              <div key={action.id} className="rounded-lg border p-4 text-sm">
                <h3 className="font-medium">{action.title}</h3>
                <p className="mt-1 text-muted-foreground">{action.purpose}</p>
                <p className="mt-3">
                  <span className="font-medium">POST</span> <Code>{action.url}</Code>
                </p>
                <ul className="mt-3 space-y-1.5">
                  {action.fields.map((field) => (
                    <li key={field.name} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                      <Code>{field.name}</Code>
                      <span className="text-muted-foreground">{field.detail}</span>
                    </li>
                  ))}
                </ul>
                {action.id === "contact" && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Leave out <Code>accountId</Code> here: this one uses the key&apos;s own account, and refuses
                    fields it doesn&apos;t list.
                  </p>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Example: save every WhatsApp message to Google Sheets</CardTitle>
          <CardDescription>About five minutes, in any of the four tools</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            <Step n={1} title="Make a sheet">
              Columns: Time, From, Name, Message.
            </Step>
            <Step n={2} title="Trigger">
              Your tool&apos;s webhook trigger. Add its URL as an endpoint with only{" "}
              <Code>message.received</Code> ticked.
            </Step>
            <Step n={3} title="Send yourself a test">
              Message your business number from your phone, so your tool has a sample.
            </Step>
            <Step n={4} title="Action: add a row in Google Sheets">
              Map Time to <Code>data.receivedAt</Code>, From to <Code>data.from</Code>, Name to{" "}
              <Code>data.contactName</Code> and Message to <Code>data.text</Code>. A photo or file sent
              without a caption has no text; its <Code>data.type</Code> says what it is.
            </Step>
          </ol>
        </CardContent>
      </Card>
    </div>
  )
}
