/**
 * Routes shown only to platform admins (`role = 'admin'`, read through
 * useIsPlatformAdmin in hooks/use-queries.ts): features still mid-build
 * (Revenue ledger) and the admin pages. Integrations is open to everyone for
 * Google Sheets; its store and payment cards are hidden inside the page. A nav/page visibility
 * switch, not a security boundary: AdminGuard gates app/admin/** on the
 * backend, and the mid-build routes aren't gated there at all. Drop a
 * mid-build entry once that feature ships for real.
 */
export const PLATFORM_ADMIN_ONLY_PREFIXES = [
  "/dashboard/revenue",
  // The platform-admin pages (accounts, number recovery, support queue). Here
  // only so their nav entry shows for admins alone; AdminGuard on every
  // backend call is what actually protects them.
  "/admin",
]

export function isPlatformAdminOnlyRoute(pathname: string): boolean {
  return PLATFORM_ADMIN_ONLY_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
}
