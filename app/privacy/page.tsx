import type { Metadata } from "next"
import Link from "next/link"
import { LEGAL_ENTITY, LegalPage, LegalSection, MailLink, legalContactEmail } from "@/components/landing/legal-page"

export const metadata: Metadata = {
  title: "Privacy - Converszio",
  description: "How Converszio collects, uses and protects data, including data received from Meta and WhatsApp.",
  alternates: { canonical: "/privacy" },
}

/**
 * The privacy policy linked from the Meta app (Login dialog, App Review). It has
 * to say what we receive from Meta and what we do with it, so every claim here
 * should match the product: change the code, change this page.
 */
export default function PrivacyPage() {
  const contact = legalContactEmail()
  return (
    <LegalPage title="Privacy policy" updated="23 December 2026">
      <LegalSection title="Who we are">
        <p>
          Converszio is a WhatsApp Business messaging platform operated by {LEGAL_ENTITY}, India (&ldquo;we&rdquo;,
          &ldquo;us&rdquo;). Businesses use it to connect their WhatsApp Business account, talk to their customers, send
          approved message templates and run campaigns. This policy covers the Converszio website and dashboard.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <p>
          <strong>Account data.</strong> Your name, email address and password (stored only as a hash), and the team
          members you invite.
        </p>
        <p>
          <strong>Data from Meta, when you connect WhatsApp.</strong> When you sign in with Facebook to connect a WhatsApp
          Business account, Meta gives us an access token and the permissions you approve. With them we read your
          Facebook user ID and name, the businesses and WhatsApp Business accounts you choose to share, their phone
          numbers, display names, quality ratings and message templates.
        </p>
        <p>
          <strong>Messages and contacts.</strong> Messages and media sent and received through your connected numbers,
          delivery and read statuses, call events, and the contacts you import or that message you. If you connect a
          number that also runs the WhatsApp Business app, recent chat history and contacts you choose to sync.
        </p>
        <p>
          <strong>Billing data.</strong> Subscription plan, billing period and invoices. Card and bank details are
          handled by our payment provider; we never see or store them.
        </p>
        <p>
          <strong>Technical data.</strong> IP address, browser type and error reports, used to keep the service running
          and secure.
        </p>
      </LegalSection>

      <LegalSection title="How we use it">
        <p>
          Only to provide Converszio to you: to send and receive WhatsApp messages on your behalf, show your inbox and
          analytics, manage your templates and phone numbers, run the campaigns and automations you set up, bill for usage,
          and support you. Template drafts you ask our AI assistant to write are generated from the description you type
          and your existing approved templates. When you ask for suggested replies in a chat, the recent messages of that
          chat (up to 20) are sent to the AI provider to draft them; nothing is sent to your customer until you choose
          to send it. When you ask the AI to build a segment, your description and the names of your tags, contact
          details and recent campaigns are sent to the AI provider; no contact&apos;s own details are sent.
        </p>
        <p>
          We do not sell your data, use your customers&apos; messages or contacts for our own marketing, or share them
          with anyone except the service providers below. Data received from Meta is used only as Meta&apos;s Platform
          Terms allow.
        </p>
      </LegalSection>

      <LegalSection title="Google Sheets">
        <p>
          If you connect Google Sheets, you sign in with Google and allow Converszio to create and edit only the
          spreadsheets it creates for you (Google&apos;s <code>drive.file</code> permission), and to see your Google
          email address so the dashboard can show which account is connected. Converszio cannot see or open any other
          file in your Google Drive. We keep an access token from Google, encrypted, and use it only to write your
          contacts into that spreadsheet and keep it up to date. We do not read anything from your spreadsheet except
          its tab names and the contact ID column we write, which we use to find the rows to update.
        </p>
        <p>
          Converszio&apos;s use and transfer of information received from Google APIs to any other app will adhere to
          the{" "}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            className="underline underline-offset-4"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. We do not use Google user data for advertising, sell it, or use it
          to train AI models. Disconnecting Google Sheets in the dashboard deletes the token and revokes the access
          (unless the same Google account is still connected to another of your workspaces, which keeps it working);
          you can also remove it at any time at{" "}
          <a
            href="https://myaccount.google.com/permissions"
            className="underline underline-offset-4"
            target="_blank"
            rel="noopener noreferrer"
          >
            myaccount.google.com/permissions
          </a>
          . The spreadsheet stays in your Drive until you delete it.
        </p>
      </LegalSection>

      <LegalSection title="Service providers">
        <p>We share data only with providers that run part of the service for us:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Meta Platforms (WhatsApp Business Platform): sending and receiving messages</li>
          <li>Railway and Vercel: hosting and databases</li>
          <li>Amazon S3-compatible storage: keeping copies of message media</li>
          <li>Razorpay: payments</li>
          <li>Google (Sheets and Drive APIs): writing your contacts to a spreadsheet, only if you connect Google Sheets</li>
          <li>Resend: account and notification emails</li>
          <li>Sentry: error reports</li>
          <li>
            Google (Gemini) and Anthropic: drafting message templates, suggested chat replies and segment rules when you
            use the AI assistant
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          For as long as your account is active. When you delete a connected WhatsApp account or your Converszio account,
          or ask us to, we delete the related data within 30 days, except records we must keep by law (such as invoices).
        </p>
      </LegalSection>

      <LegalSection title="Your choices and rights">
        <p>
          You can disconnect WhatsApp at any time from the dashboard, and remove Converszio&apos;s access in your Facebook
          settings under Business Integrations. You can ask for a copy of your data, a correction, or deletion: see{" "}
          <Link href="/data-deletion" className="font-medium text-lp-accent underline-offset-4 hover:underline">
            data deletion
          </Link>{" "}
          or write to <MailLink email={contact} />.
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          Data is encrypted in transit, access tokens are kept on our servers and never sent to your browser, and access
          inside a workspace is limited by team roles.
        </p>
      </LegalSection>

      <LegalSection title="Cookies">
        <p>
          We use cookies only to keep you signed in. The public website sets no tracking cookies and remembers your
          light/dark choice in your own browser.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          We will post changes here and update the date above. Questions: <MailLink email={contact} />.
        </p>
      </LegalSection>
    </LegalPage>
  )
}
