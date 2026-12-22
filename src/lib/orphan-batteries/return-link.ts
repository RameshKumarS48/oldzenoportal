/**
 * The round trip from an Orphan Battery alert to a detail page and back.
 *
 * The Trail's buttons open a detail page with
 *   ?from=orphan-batteries&alert=OB-000123&back=<the list's own query>
 * and that page's "Back to alert" returns to
 *   /orphan-batteries?<the list's own query>&alert=OB-000123
 * so the list opens with the filters and page it had, on that alert.
 *
 * The list's query travels as one parameter (`back`) so it can't be mistaken
 * for the detail page's own (Battery Tracking reads its table state from the URL).
 */

export const FROM_ORPHAN = "orphan-batteries";

/** The Orphan Battery list's URL state. */
export const LIST_KEYS = ["q", "status", "date", "start", "end", "page", "per"] as const;

const ALERT_ID = /^OB-\d{6}$/;

/** An orphan battery alert ID ("OB-000123"). The format only: detail pages don't load alerts. */
export const isAlertId = (id: string | null | undefined): id is string => !!id && ALERT_ID.test(id);

/** Only the list's own keys: whatever else arrives in `back` is dropped. */
export function listQuery(params: URLSearchParams): URLSearchParams {
  const kept = new URLSearchParams();
  for (const k of LIST_KEYS) {
    const v = params.get(k);
    if (v) kept.set(k, v);
  }
  return kept;
}

/** The query a Trail button adds to a detail page's URL. */
export function detailQuery(alertId: string, list: URLSearchParams): string {
  const q = new URLSearchParams({ from: FROM_ORPHAN, alert: alertId });
  const back = listQuery(list).toString();
  if (back) q.set("back", back);
  return q.toString();
}

/** The alert a detail page was opened for, and the way back to it; null when it wasn't. */
export function alertContext(params: URLSearchParams): { alertId: string; backHref: string } | null {
  const alertId = params.get("alert");
  if (params.get("from") !== FROM_ORPHAN || !isAlertId(alertId)) return null;
  const back = listQuery(new URLSearchParams(params.get("back") ?? ""));
  back.set("alert", alertId);
  return { alertId, backHref: `/orphan-batteries?${back.toString()}` };
}
