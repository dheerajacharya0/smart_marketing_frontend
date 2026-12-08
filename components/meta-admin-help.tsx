"use client"

import { Copy, MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { copyToClipboard } from "@/lib/copy-to-clipboard"
import { whatsappShareUrl } from "@/lib/meta-admin-message"

/**
 * Under a Meta fix that only a full admin of the Meta business can do
 * (billing, business verification): what it looks like when you aren't one,
 * how to get access, and a ready message to send to whoever is.
 *
 * Seen 2026-12-09: the customer's Facebook login had partial access, the
 * full admin was their Instagram login on the same email, and Meta answered
 * "Access required" / "Permissions needed" with no hint why.
 */
export function MetaAdminHelp({ message }: { message: string }) {
  return (
    <div className="mt-3 space-y-2 text-xs">
      <p>
        If Meta says <span className="font-medium">Access required</span> or{" "}
        <span className="font-medium">Permissions needed</span>, the Facebook login you&apos;re
        using isn&apos;t a full admin of this business. Facebook and Instagram logins count as
        different people, even with the same email.
      </p>
      <details className="group">
        <summary className="cursor-pointer font-medium underline underline-offset-4">How to get access</summary>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5">
          <li>
            Log in to business.facebook.com as a full admin of the business (it may be your Instagram
            login: choose &quot;Log in with Instagram&quot;).
          </li>
          <li>Open Settings, then People, and pick the login that needs access.</li>
          <li>Click Manage next to the business and choose Full control.</li>
          <li>Log back in with that login and use the links above.</li>
        </ol>
        <p className="mt-1.5">Or send your admin a ready-made message with the buttons below, and they can fix it directly.</p>
      </details>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => void copyToClipboard(message, "Message for your admin")}>
          <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden />
          Copy message for my admin
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={whatsappShareUrl(message)} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            Send on WhatsApp
          </a>
        </Button>
      </div>
    </div>
  )
}
