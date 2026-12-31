import Link from "next/link"
import { Users } from "lucide-react"
import { RestPane } from "@/components/detail-pane"
import { Button } from "@/components/ui/button"

/** Nobody open yet. On a phone this address shows the list instead. */
export default function ContactsPage() {
  return (
    <RestPane
      icon={Users}
      title="Pick a customer"
      description="See their labels, their consent, and everything that has happened with them so far."
    >
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button variant="outline" asChild>
          <Link href="/dashboard/contacts?new=1">Add customer</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/dashboard/contacts?import=1">Import from CSV</Link>
        </Button>
      </div>
      <p className="mt-8 max-w-md text-xs text-foreground-secondary">
        You can only message people who agreed to it. Importing a list does not opt them in.
      </p>
    </RestPane>
  )
}
