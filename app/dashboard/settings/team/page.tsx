"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { getErrorMessage } from "@/lib/errors"
import { clearPendingInvite } from "@/lib/pending-invite"
import { ChevronDown, Loader2, Plus, Trash2, TriangleAlert, UserPlus, Users } from "lucide-react"
import { ChatAvatar } from "@/components/chat/chat-row"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EmptyState } from "@/components/empty-state"
import { DetailSection } from "@/components/detail-pane"
import { SettingsPage } from "@/components/settings/settings-page"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { toast } from "react-hot-toast"
import {
  updateTeamMember,
  createTeamInvite,
  listTeamInvites,
  revokeTeamInvite,
  acceptTeamInvite,
  deleteTeamMember,
  getUserDataFromCookie,
  type ConversationScope,
  type CreatedTeamInvite,
  type InviteStatus,
  type NumberAccess,
  type TeamInvite,
  type TeamMember,
  type TeamRole,
  type WhatsappContext,
} from "@/services/api"
import { useAccountId } from "@/hooks/use-account-id"
import { useTeamMembers } from "@/hooks/use-team-members"
import { useActiveNumber } from "@/hooks/use-active-number"

/**
 * How much of the shared inbox an agent sees. Phrased as what they *can* open
 * rather than as the stored enum — "unassigned_and_own" tells an owner nothing
 * about who will answer a new customer.
 */
/** The owner and each member, flattened into one displayable shape. */
type TeamRow = {
  key: string
  userId: string
  name: string
  email: string
  role: TeamRole
  joined?: string
  member?: TeamMember
}

const SCOPE_OPTIONS: { value: ConversationScope; label: string; hint: string }[] = [
  { value: "all", label: "All conversations", hint: "Everything on this account." },
  {
    value: "unassigned_and_own",
    label: "Queue + assigned to them",
    hint: "Unclaimed conversations plus their own. The usual setting for a shared queue.",
  },
  {
    value: "own",
    label: "Only assigned to them",
    hint: "Nothing until someone assigns it to them.",
  },
]

function scopeLabel(scope: ConversationScope | undefined): string {
  return SCOPE_OPTIONS.find((option) => option.value === scope)?.label ?? "All conversations"
}

function numberLabel(n: WhatsappContext): string {
  return n.displayPhoneNumber || n.verifiedName || `Number ending ${n.phoneNumberId.slice(-4)}`
}

function numberAccessLabel(access: NumberAccess | null | undefined, numbers: WhatsappContext[]): string {
  if (!access || access === "all") return "All numbers"
  if (access.length === 0) return "No numbers"
  const matched = access
    .map((id) => numbers.find((n) => n.phoneNumberId === id))
    .filter((n): n is WhatsappContext => Boolean(n))
  // An id with no match is a number this account no longer has — disconnected
  // since the access was granted. Say so rather than quietly dropping it from
  // the count, which would make a restricted agent look more restricted than
  // they are (or a stale grant look resolved).
  const staleCount = access.length - matched.length
  const staleSuffix = staleCount > 0 ? ` (+${staleCount} no longer connected)` : ""
  if (numbers.length > 0 && staleCount === 0 && numbers.every((n) => access.includes(n.phoneNumberId))) {
    return "All numbers"
  }
  if (access.length <= 2) {
    const names = matched.map(numberLabel).join(", ")
    return (names || `${access.length} number${access.length === 1 ? "" : "s"}`) + staleSuffix
  }
  return `${access.length} of ${numbers.length} numbers${staleSuffix}`
}

/**
 * Which numbers a row can switch to and act on. `"all"` (the master toggle)
 * tracks every number the account ever connects; unticking it pins the
 * current set instead of clearing it, so narrowing down doesn't start from
 * nothing.
 */
function NumberAccessPicker({
  value,
  onChange,
  numbers,
  disabled,
}: {
  value: NumberAccess
  onChange: (next: NumberAccess) => void
  numbers: WhatsappContext[]
  disabled?: boolean
}) {
  const isAll = value === "all"
  const selected = isAll ? numbers.map((n) => n.phoneNumberId) : value
  // Zero numbers isn't "restricted", it's "can't open the inbox at all" — no
  // UI should be able to reach that silently. Remove the member instead.
  const lastOne = !isAll && selected.length === 1

  const toggleNumber = (phoneNumberId: string, checked: boolean) => {
    if (!checked && lastOne) return
    const base = isAll ? numbers.map((n) => n.phoneNumberId) : value
    const next = checked ? [...base, phoneNumberId] : base.filter((id) => id !== phoneNumberId)
    onChange(next)
  }

  // Nothing connected yet — "All numbers" would be a toggle over an empty
  // set, choosing between numbers that don't exist. A disabled trigger says
  // why instead of opening a popover with one vacuous checkbox in it.
  if (numbers.length === 0) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-11 w-full justify-start sm:h-9 font-normal text-muted-foreground"
        disabled
        title="Connect a WhatsApp number first"
      >
        No numbers connected
      </Button>
    )
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-11 w-full justify-between font-normal sm:h-9" disabled={disabled}>
          <span className="truncate">{numberAccessLabel(value, numbers)}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3" align="start">
        <div className="flex items-start gap-2">
          <Checkbox
            id="number-access-all"
            checked={isAll}
            onCheckedChange={(checked) => onChange(checked ? "all" : numbers.map((n) => n.phoneNumberId))}
          />
          <Label htmlFor="number-access-all" className="text-sm font-normal leading-tight">
            All numbers
            <span className="block text-xs text-muted-foreground">Including any connected later.</span>
          </Label>
        </div>
        {numbers.length > 0 && (
          <div className="space-y-1.5 border-t pt-3">
            {numbers.map((n) => {
              const checked = selected.includes(n.phoneNumberId)
              return (
                <div key={n.phoneNumberId} className="flex items-center gap-2">
                  <Checkbox
                    id={`number-access-${n.phoneNumberId}`}
                    checked={checked}
                    disabled={checked && lastOne}
                    onCheckedChange={(c) => toggleNumber(n.phoneNumberId, c === true)}
                  />
                  <Label htmlFor={`number-access-${n.phoneNumberId}`} className="min-w-0 truncate text-sm font-normal">
                    {numberLabel(n)}
                  </Label>
                </div>
              )
            })}
            {lastOne && (
              <p className="pt-1 text-xs text-muted-foreground">
                At least one number is required. Remove them from the team instead.
              </p>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

function InviteStatusBadge({ status }: { status: InviteStatus }) {
  switch (status) {
    case "pending":
      return (
        <Badge className="bg-warning-soft text-warning hover:bg-warning-soft">
          Waiting
        </Badge>
      )
    case "accepted":
      return (
        <Badge className="bg-success-soft text-success hover:bg-success-soft">
          Accepted
        </Badge>
      )
    case "revoked":
      return <Badge variant="secondary">Revoked</Badge>
    case "expired":
      return <Badge variant="outline">Expired</Badge>
  }
}

function RoleBadge({ role }: { role: TeamRole }) {
  if (role === "owner")
    return (
      <Badge className="bg-primary-soft text-primary-emphasis hover:bg-primary-soft">
        Owner
      </Badge>
    )
  if (role === "admin")
    return (
      <Badge className="bg-info-soft text-info hover:bg-info-soft">
        Admin
      </Badge>
    )
  return <Badge variant="secondary">Agent</Badge>
}

/** One thing an agent is allowed, named above its control. */
function Access({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 flex-1 basis-44">
      <p className="mb-1 text-xs text-foreground-secondary">{label}</p>
      {children}
    </div>
  )
}

function RowsSkeleton({ rows, label }: { rows: number; label: string }) {
  return (
    <div aria-busy aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48 max-w-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function TeamSettingsPage() {
  const { accountId, resolved } = useAccountId()
  const { owner, members, canManage, currentUserId, loading, error, refetch } = useTeamMembers(accountId)

  const [showAdd, setShowAdd] = useState(false)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<"admin" | "agent">("agent")
  const [scope, setScope] = useState<ConversationScope>("all")
  const [numberAccess, setNumberAccess] = useState<NumberAccess>("all")
  const [addError, setAddError] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null)
  const [invites, setInvites] = useState<TeamInvite[]>([])
  const [invitesLoading, setInvitesLoading] = useState(false)
  const [invitesError, setInvitesError] = useState<string | null>(null)
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null)
  const [createdInvite, setCreatedInvite] = useState<CreatedTeamInvite | null>(null)
  // The same /invite link the email carries, for sending by hand.
  const createdInviteLink =
    createdInvite && typeof window !== "undefined"
      ? `${window.location.origin}/invite?code=${encodeURIComponent(createdInvite.token)}`
      : ""
  const [inviteCode, setInviteCode] = useState("")
  const [isAccepting, setIsAccepting] = useState(false)
  const [showInviteCode, setShowInviteCode] = useState(false)
  // Someone with no account of their own most likely arrived to accept an
  // invitation, so the code field starts open for them.
  const inviteCodeOpen = showInviteCode || (resolved && !accountId)
  const { switchToAccount, numbers } = useActiveNumber()
  // Read after mount: the session cookie isn't there during the server render.
  const [cookieEmail, setCookieEmail] = useState<string | null>(null)
  useEffect(() => {
    const email = getUserDataFromCookie()?.email
    setCookieEmail(typeof email === "string" && email ? email : null)
  }, [])
  // The cookie's copy can be missing on older sessions; the team list knows too.
  const signedInEmail =
    cookieEmail ??
    (currentUserId
      ? owner?.userId === currentUserId
        ? owner.email
        : members.find((m) => m.userId === currentUserId)?.email ?? null
      : null)

  const handleAdd = async () => {
    if (!accountId) return
    setAddError(null)
    if (!email.trim()) {
      setAddError("Enter an email address")
      return
    }
    setIsAdding(true)
    // Scope and number access are only sent for an agent — an admin resolves
    // to `all` server-side regardless, so sending a restriction here would
    // record one that isn't real.
    const conversationScope = role === "agent" ? scope : undefined
    const agentNumberAccess = role === "agent" ? numberAccess : undefined
    // Always an invitation, never a direct add: adding an existing user used to
    // drop them into the team unasked, with no email and no record of consent —
    // and a typo'd address added a stranger. Now everyone gets an email (sign
    // in, or sign up first) and joins by choosing to; the backend's direct-add
    // route stays only for older clients.
    try {
      const invite = await createTeamInvite({
        accountId,
        email: email.trim(),
        role,
        conversationScope,
        numberAccess: agentNumberAccess,
      })
      // The token is readable exactly once, in this response — only its hash
      // is stored. Hold it on screen until it's copied.
      setCreatedInvite(invite)
      setShowAdd(false)
      setEmail("")
      setRole("agent")
      setScope("all")
      setNumberAccess("all")
      fetchInvites()
    } catch (err) {
      // 409 already a member, 400 the owner: real answers, shown inline.
      setAddError(getErrorMessage(err) || "Failed to send the invitation")
    } finally {
      setIsAdding(false)
    }
  }

  const fetchInvites = useCallback(async () => {
    if (!accountId || !canManage) return
    setInvitesLoading(true)
    try {
      const res = await listTeamInvites(accountId)
      setInvites(Array.isArray(res) ? res : [])
      setInvitesError(null)
    } catch (err) {
      // Invites are secondary to the member list, so a failure here doesn't
      // replace the page with an error — but it isn't swallowed either. The
      // card renders with the failure inside it, because an admin whose
      // outstanding invites silently vanished has no way to revoke one.
      setInvites([])
      setInvitesError(getErrorMessage(err) || "Couldn't load the outstanding invitations")
    } finally {
      setInvitesLoading(false)
    }
  }, [accountId, canManage])

  useEffect(() => {
    fetchInvites()
  }, [fetchInvites])

  const handleRevokeInvite = async (invite: TeamInvite) => {
    if (!accountId) return
    setBusyInviteId(invite.id)
    try {
      await revokeTeamInvite(invite.id, accountId)
      toast.success("Invitation revoked")
      fetchInvites()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to revoke")
    } finally {
      setBusyInviteId(null)
    }
  }

  const handleAcceptInvite = async () => {
    if (!inviteCode.trim() || isAccepting) return
    setIsAccepting(true)
    try {
      const joined = await acceptTeamInvite(inviteCode.trim())
      // The dashboard banner may be holding the same code from /invite.
      clearPendingInvite()
      setInviteCode("")
      setShowInviteCode(false)
      const team = joined.accountName ? `“${joined.accountName}”` : "the team"
      // Accepting used to just refetch the members of the account on screen —
      // the one you were already in — so nothing visibly changed. Move to the
      // joined team instead, which also re-mounts this page on it.
      let switched = false
      try {
        switched = await switchToAccount(joined.accountId)
      } catch {
        // The membership exists either way; the switcher will pick it up.
      }
      toast.success(
        switched
          ? `You joined ${team}. You're now working in it.`
          : `You joined ${team}. It has no WhatsApp number connected yet, so there's nothing to switch to until its owner connects one.`,
        { duration: 6000 },
      )
      if (!switched) refetch()
    } catch (err) {
      // The server answers every rejection identically on purpose; pass its
      // message through rather than guessing at a more specific reason.
      toast.error(getErrorMessage(err) || "That invitation code didn't work")
    } finally {
      setIsAccepting(false)
    }
  }

  const handleRoleChange = async (member: TeamMember, newRole: "admin" | "agent") => {
    if (!accountId || newRole === member.role) return
    setBusyMemberId(member.id)
    try {
      await updateTeamMember(member.id, accountId, { role: newRole })
      // An admin's inbox/number scope is stored, not erased, while the
      // `all` resolution hides it — demoting back to agent reactivates
      // whatever was last saved (possibly from long before the promotion)
      // with no other signal that it just changed. Say what it reverted to.
      if (newRole === "agent" && member.role === "admin") {
        toast.success(
          `Role updated. Inbox access reverts to "${scopeLabel(member.conversationScope)}", numbers to "${numberAccessLabel(member.numberAccess, numbers)}". Worth checking before they're back in.`,
          { duration: 7000 },
        )
      } else {
        toast.success("Role updated")
      }
      refetch()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to update role")
    } finally {
      setBusyMemberId(null)
    }
  }

  const handleScopeChange = async (member: TeamMember, scope: ConversationScope) => {
    if (!accountId || scope === member.conversationScope) return
    setBusyMemberId(member.id)
    try {
      await updateTeamMember(member.id, accountId, { conversationScope: scope })
      toast.success("Inbox access updated")
      refetch()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to update inbox access")
    } finally {
      setBusyMemberId(null)
    }
  }

  const handleNumberAccessChange = async (member: TeamMember, access: NumberAccess) => {
    if (!accountId) return
    setBusyMemberId(member.id)
    try {
      await updateTeamMember(member.id, accountId, { numberAccess: access })
      toast.success("Number access updated")
      refetch()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to update number access")
    } finally {
      setBusyMemberId(null)
    }
  }

  const handleRemove = async (member: TeamMember) => {
    if (!accountId) return
    setBusyMemberId(member.id)
    try {
      await deleteTeamMember(member.id, accountId)
      toast.success("Member removed")
      refetch()
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to remove member")
    } finally {
      setBusyMemberId(null)
    }
  }

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })

  // owner + members flattened into displayable rows
  const rows: TeamRow[] = [
    ...(owner
      ? [{ key: "owner", userId: owner.userId, name: owner.name, email: owner.email, role: "owner" as TeamRole }]
      : []),
    ...members.map((m) => ({
      key: m.id,
      userId: m.userId,
      name: m.name,
      email: m.email,
      role: m.role as TeamRole,
      joined: m.createdAt,
      member: m,
    })),
  ]

  const memberRow = (row: TeamRow) => {
    const { member } = row
    const busy = member !== undefined && busyMemberId === member.id
    // The server lets an admin and the owner see everything whatever is
    // stored, so a choice here would be a control that does nothing.
    const limited = row.role === "agent"
    return (
      <li key={row.key} className="flex gap-3 py-4 first:pt-0 last:pb-0">
        <ChatAvatar name={row.name || row.email} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-0 flex-1 basis-40">
              <p className="break-words text-base">
                {row.name}
                {row.userId === currentUserId && <span className="text-sm text-foreground-secondary"> (you)</span>}
              </p>
              <p className="break-all text-sm text-foreground-secondary">{row.email}</p>
            </div>
            <div className="flex shrink-0 items-center">
              {canManage && member ? (
                <>
                  <Select
                    value={row.role}
                    onValueChange={(v) => handleRoleChange(member, v as "admin" | "agent")}
                    disabled={busy}
                  >
                    <SelectTrigger className="h-11 w-28 sm:h-9" aria-label={`Role of ${row.name}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="agent">Agent</SelectItem>
                    </SelectContent>
                  </Select>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label={`Remove ${row.name}`}
                        className="h-11 w-11 text-destructive hover:text-destructive"
                      >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remove {row.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          They lose access to this account&apos;s conversations. This can&apos;t be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleRemove(member)}>Remove</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </>
              ) : (
                <RoleBadge role={row.role} />
              )}
            </div>
          </div>

          {limited && canManage && member ? (
            <div className="mt-3 flex flex-wrap gap-3">
              <Access label="Inbox access">
                <Select
                  value={member.conversationScope ?? "all"}
                  onValueChange={(v) => handleScopeChange(member, v as ConversationScope)}
                  disabled={busy}
                >
                  <SelectTrigger className="h-11 w-full sm:h-9" aria-label={`Inbox access of ${row.name}`}>
                    <SelectValue placeholder="Inbox access" />
                  </SelectTrigger>
                  <SelectContent>
                    {SCOPE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Access>
              <Access label="Numbers">
                <NumberAccessPicker
                  value={member.numberAccess ?? "all"}
                  onChange={(access) => handleNumberAccessChange(member, access)}
                  numbers={numbers}
                  disabled={busy}
                />
              </Access>
            </div>
          ) : (
            <p className="mt-0.5 text-sm text-foreground-secondary">
              {limited
                ? `${scopeLabel(member?.conversationScope)}. ${numberAccessLabel(member?.numberAccess, numbers)}.`
                : "All conversations, all numbers."}
            </p>
          )}
          {row.joined && <p className="mt-2 text-xs text-muted-foreground">Joined {formatDate(row.joined)}</p>}
        </div>
      </li>
    )
  }

  const inviteRow = (invite: TeamInvite) => (
    <li key={invite.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
      <ChatAvatar name={invite.email} />
      <div className="min-w-0 flex-1">
        <p className="break-all text-base">{invite.email}</p>
        <p className="mt-0.5 text-sm text-foreground-secondary">
          {invite.role === "admin"
            ? "All conversations, all numbers."
            : `${scopeLabel(invite.conversationScope)}. ${numberAccessLabel(invite.numberAccess, numbers)}.`}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <RoleBadge role={invite.role} />
          <InviteStatusBadge status={invite.status} />
        </div>
      </div>
      {/* Only a live invite can be revoked. An accepted or expired one is
          history, kept so "who was invited" stays answerable. */}
      {invite.status === "pending" && (
        <Button
          variant="ghost"
          className="h-11 shrink-0 self-center"
          disabled={busyInviteId === invite.id}
          onClick={() => handleRevokeInvite(invite)}
        >
          {busyInviteId === invite.id ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Revoking" /> : "Revoke"}
        </Button>
      )}
    </li>
  )

  return (
    <SettingsPage
      needsAccount
      title="Team"
      intro="Who can sign in to this account, what they can do, and how much of the inbox they see."
      actions={
        canManage ? (
          <Button
            className="h-11 max-sm:w-11 max-sm:px-0 sm:h-10"
            aria-label="Invite member"
            onClick={() => setShowAdd(true)}
            disabled={!accountId}
          >
            <UserPlus className="h-4 w-4 sm:mr-2" /> <span className="max-sm:hidden">Invite member</span>
          </Button>
        ) : undefined
      }
    >
      <DetailSection
        title="Team members"
        description={
          <>
            Admins and the owner always see every conversation; an agent sees as much of the inbox as their access
            allows.
            {!canManage && !loading && " Only the owner and admins can manage the team."}
          </>
        }
      >
        {/* With no account the members are never asked for, so `loading` never ends. */}
        {!resolved || (accountId && loading && rows.length === 0) ? (
          <RowsSkeleton rows={3} label="Loading the team" />
        ) : error ? (
          <EmptyState plain icon={TriangleAlert} title="Couldn’t load the team" description={error} action={<Button variant="outline" onClick={() => void refetch()} disabled={loading}>Try again</Button>} />
        ) : rows.length > 0 ? (
          <ul aria-label="Team members" className="divide-y divide-border-subtle">
            {rows.map(memberRow)}
          </ul>
        ) : (
          <EmptyState
            plain
            icon={Users}
            title={accountId ? "No team members yet" : "No connected account yet"}
            description={
              accountId ? "Add a teammate to share this inbox." : "Link a WhatsApp account before inviting teammates."
            }
          />
        )}
      </DetailSection>

      {canManage && (invites.length > 0 || invitesError) && (
        <DetailSection
          title="Invitations"
          description="Everyone you invite appears here until they accept. Each invitation expires after seven days and works once, for the address it was sent to."
        >
          {invitesError ? (
            <EmptyState
              plain
              icon={TriangleAlert}
              title="Couldn't load the invitations"
              description={`${invitesError}. Any outstanding invitations are still valid. This is a connection problem, not a revocation.`}
              action={
                <Button variant="outline" onClick={fetchInvites} disabled={invitesLoading}>
                  Try again
                </Button>
              }
            />
          ) : (
            <ul aria-label="Invitations" className="divide-y divide-border-subtle">
              {invites.map(inviteRow)}
            </ul>
          )}
        </DetailSection>
      )}

      {/* Joining *another* team. Everyone on this page is already in this one,
          so a full card read as part of managing it — collapsed to one line
          until asked for. */}
      {!inviteCodeOpen ? (
        <DetailSection>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-foreground-secondary">Invited to join a different team?</span>
            <Button variant="outline" className="h-11 sm:h-9" onClick={() => setShowInviteCode(true)}>
              Enter invitation code
            </Button>
          </div>
        </DetailSection>
      ) : (
        <DetailSection
          title="Join another team"
          description="Paste the code from your invitation email. It only works for the address the invitation was sent to."
        >
          <div className="space-y-3">
            {/* Wrong address is the usual reason a code fails, and the server
                won't say so (it answers every failure the same way) — so show
                which address this is before they try. */}
            {signedInEmail ? (
              <p className="text-sm">
                You&apos;re signed in as <span className="font-medium">{signedInEmail}</span>. If
                the invitation went to a different address, sign in with that one instead.
              </p>
            ) : null}
            {/* A fixed w-80 field was wider than the card on a phone. */}
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid w-full gap-1.5 sm:w-80">
                <Label htmlFor="invite-code">Invitation code</Label>
                <Input
                  id="invite-code"
                  autoFocus
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleAcceptInvite()
                  }}
                  placeholder="Paste the code you were sent"
                  className="w-full font-mono md:text-xs"
                />
              </div>
              <Button onClick={handleAcceptInvite} disabled={!inviteCode.trim() || isAccepting}>
                {isAccepting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Join team
              </Button>
              {accountId ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setShowInviteCode(false)
                    setInviteCode("")
                  }}
                  disabled={isAccepting}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        </DetailSection>
      )}

      <Dialog open={!!createdInvite} onOpenChange={(open) => !open && setCreatedInvite(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invitation sent</DialogTitle>
            {/* The backend queues an email with the link and code (TeamService's
                team_invite notification), but the create response carries no
                delivery flag — it can bounce, land in spam, or never send on a
                deployment without mail configured. So the email is the default
                path and the link here is the fallback, not the other way round. */}
            <DialogDescription>
              We&apos;ve emailed {createdInvite?.email} a link to join. If they don&apos;t have an
              account yet, the link takes them to sign up with that address first. They join
              once they accept. Until then they&apos;re listed under Invitations as Waiting.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-1.5">
              <Label htmlFor="invite-link">Invitation link: send it yourself if the email doesn&apos;t arrive</Label>
              <div className="flex gap-2">
                <Input id="invite-link" readOnly value={createdInviteLink} className="text-xs" />
                <Button
                  variant="outline"
                  onClick={() => {
                    if (!createdInviteLink) return
                    navigator.clipboard?.writeText(createdInviteLink)
                    toast.success("Link copied")
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="invite-code-created">Or the code on its own</Label>
              <div className="flex gap-2">
                <Input
                  id="invite-code-created"
                  readOnly
                  value={createdInvite?.token ?? ""}
                  className="font-mono text-xs"
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    if (!createdInvite) return
                    navigator.clipboard?.writeText(createdInvite.token)
                    toast.success("Code copied")
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>
            {/* Only the hash is stored, so this really is the only time it can
                be read — saying so is the difference between someone copying it
                now and coming back for it later. */}
            <p className="text-xs text-muted-foreground">
              The link and code are shown once and can&apos;t be retrieved later. If they&apos;re
              lost, revoke the invitation and send a new one.
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setCreatedInvite(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={showAdd}
        onOpenChange={(open) => {
          setShowAdd(open)
          if (!open) {
            setEmail("")
            setRole("agent")
            setScope("all")
            setNumberAccess("all")
            setAddError(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite a team member</DialogTitle>
            <DialogDescription>
              We&apos;ll email them a link to join. They sign in, or create an account with this
              address first, and join once they accept. Invitations expire after 7 days.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="member-email">Email</Label>
              <Input
                id="member-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@example.com"
              />
            </div>
            <div className="grid gap-2">
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as "admin" | "agent")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agent">Agent: works conversations</SelectItem>
                  <SelectItem value="admin">Admin: also manages the team</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {role === "agent" && (
              <div className="grid gap-2">
                <Label>Inbox access</Label>
                <Select value={scope} onValueChange={(v) => setScope(v as ConversationScope)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SCOPE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {SCOPE_OPTIONS.find((option) => option.value === scope)?.hint}
                </p>
              </div>
            )}
            {role === "agent" && (
              <div className="grid gap-2">
                <Label>Numbers</Label>
                <NumberAccessPicker value={numberAccess} onChange={setNumberAccess} numbers={numbers} />
                <p className="text-xs text-muted-foreground">
                  Which connected WhatsApp numbers they can open and act on.
                </p>
              </div>
            )}
            {addError && <p role="alert" className="text-sm text-destructive">{addError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)} disabled={isAdding}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={isAdding}>
              {isAdding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Send invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsPage>
  )
}
