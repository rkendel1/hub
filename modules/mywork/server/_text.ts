/**
 * Locale-free formatting and ordering for server code. These replace `toLocaleString("en-US")` and
 * `localeCompare` where the output is a machine value or a fixed English message, so the result is the
 * same in Node and in an AppBoundry artifact (whose engine has no locale data). Text that a person reads
 * in their own locale is formatted in the frontend.
 */

/** A non-negative or negative integer with "," between groups of three digits: 12400 → "12,400" (en-US grouping). */
export function grouped(n: number): string {
  if (!Number.isSafeInteger(n)) return String(n);
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, ",");
  return n < 0 ? `-${digits}` : digits;
}

/**
 * Code-unit order for sort tie-breaks on machine values (domains, URLs, ISO dates, extracted keywords):
 * deterministic and runtime-independent, unlike `localeCompare`, whose order depends on the collator.
 */
export function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
