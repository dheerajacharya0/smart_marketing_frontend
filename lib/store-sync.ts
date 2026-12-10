/**
 * What the owner is told when a Shopify connection comes back failed. The
 * backend's callback redirects here with `?shopify=error&error=<code>`; each
 * code names something the owner can act on.
 */
export function describeShopifyError(
  code: string | null,
  ctx: { storeCurrency?: string | null; accountCurrency?: string | null } = {}
): string {
  switch (code) {
    case "currency_mismatch":
      return ctx.storeCurrency && ctx.accountCurrency
        ? `Your store sells in ${ctx.storeCurrency} but this account bills in ${ctx.accountCurrency}. Sales in another currency can't be added up, so the store wasn't connected.`
        : "Your store sells in a different currency from this account, so it wasn't connected."
    case "store_taken":
      return "That store is already connected to another account. Disconnect it there first."
    case "expired":
      return "The connection took too long to approve. Start again from this page."
    case "shopify_refused":
      return "Shopify didn't grant access. Try connecting again, and approve the request on Shopify."
    case "invalid_request":
      return "That approval couldn't be verified. Start the connection again from this page."
    default:
      return "Couldn't connect to Shopify. Try again in a minute."
  }
}

/**
 * The same for a WooCommerce connection (`?woocommerce=error&error=<code>`).
 * Shares the codes that mean the same thing; adds the ones only WooCommerce's
 * approval screen can produce.
 */
export function describeWooCommerceError(
  code: string | null,
  ctx: { storeCurrency?: string | null; accountCurrency?: string | null } = {}
): string {
  switch (code) {
    case "currency_mismatch":
    case "store_taken":
    case "invalid_request":
      return describeShopifyError(code, ctx)
    case "expired":
      return "The approval took too long or the link was already used. Start again from this page."
    case "declined":
      return "The connection was declined on your store. Start again and click Approve to connect."
    case "read_only":
      return "Your store only granted read access. We need Read/Write to set up order updates, so the store wasn't connected. Start again and approve as asked."
    case "woocommerce_refused":
      return "Your store didn't accept the new API key. Check that you're signed in as an administrator, then try again."
    default:
      return "Couldn't connect to your WooCommerce store. Try again in a minute."
  }
}

/** Where an owner revokes our WooCommerce key; the REST API cannot do it for us. */
export const WOOCOMMERCE_KEY_LOCATION = "WooCommerce → Settings → Advanced → REST API"
