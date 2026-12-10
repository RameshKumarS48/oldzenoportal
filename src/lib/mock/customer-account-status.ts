/**
 * A customer's account status, as Vehicle Tracking shows it against their
 * bike: Blacklisted or Whitelisted, nothing else. A bike with no customer has
 * no account, so it has no status.
 *
 * Sample data: the real status comes from the customer's account. Here a
 * fixed handful of seed bikes are blacklisted and every other customer is
 * whitelisted.
 */

export type CustomerAccountStatus = "Blacklisted" | "Whitelisted";

export const ACCOUNT_STATUS_LABEL = "Customer Account Status";

const BLACKLISTED_VINS = new Set([
  "ME92ZPSAB1J000542",
  "ME92ZPSCA1J001677",
  "ME92ZPSCD1J001556",
  "ME92ZPSCI1J002245",
]);

export function accountStatusFor(v: { vin: string; customerName: string; customerPhone: string }): CustomerAccountStatus | null {
  // Some customers are on record by phone only.
  if (!v.customerName.trim() && !v.customerPhone.trim()) return null;
  return BLACKLISTED_VINS.has(v.vin) ? "Blacklisted" : "Whitelisted";
}

/** Dot colours, as the other status columns use them: red for blacklisted, green for whitelisted. */
export const ACCOUNT_STATUS_DOT: Record<CustomerAccountStatus, string> = {
  Blacklisted: "bg-status-offline",
  Whitelisted: "bg-status-online",
};
