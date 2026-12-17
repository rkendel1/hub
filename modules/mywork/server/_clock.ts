/**
 * The caller's local calendar, from the IANA time zone FeltKit reports for the request
 * (`ctx.auth.context.timeZone`), computed on the server so no client has to send its date.
 * Temporal, not Intl: the zone arithmetic is the same in Node and in an AppBoundry artifact,
 * whose engine has IANA time zones but no locale data. Names are spelled out here, not
 * formatted, so they do not depend on a locale either.
 */
export interface Clock {
  timeZone: string;
  today: string; // YYYY-MM-DD
  time: string; // HH:MM
  weekday: string;
  /** Date#getTimezoneOffset() semantics: minutes, UTC − local, at `now`. */
  tzOffset: number;
}

/** ISO weekday order (Temporal's dayOfWeek: 1 is Monday). */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** The local date and time at instant `at` (milliseconds) in `timeZone`; throws a RangeError for an unknown zone. */
export function localParts(at: number, timeZone: string) {
  const z = Temporal.Instant.fromEpochMilliseconds(Math.trunc(at)).toZonedDateTimeISO(timeZone);
  return { y: z.year, m: z.month, d: z.day, h: z.hour, min: z.minute, weekday: WEEKDAYS[z.dayOfWeek - 1]! };
}
const parts = localParts;

/** `zone` when it names a time zone (IANA name, alias or offset, any case), else null. */
export function validTimeZone(zone: string | null | undefined): string | null {
  if (!zone) return null;
  try {
    localParts(0, zone);
    return zone;
  } catch {
    return null;
  }
}

/** Minutes UTC − local for `timeZone` at instant `at` (DST-aware). */
export function offsetAt(at: number, timeZone: string): number {
  const p = parts(at, timeZone);
  const local = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  return Math.round((Math.floor(at / 60_000) * 60_000 - local) / 60_000);
}

/** The offset that applies to a local date and time in `timeZone` (for a reminder set on another day). */
export function offsetFor(day: string, time: string, timeZone: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const [h, min] = time.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, m - 1, d, h, min);
  return offsetAt(guess + offsetAt(guess, timeZone) * 60_000, timeZone);
}

export function clockFor(timeZone: string | null | undefined, now = Date.now()): Clock {
  const zone = timeZone || "UTC";
  const p = parts(now, zone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { timeZone: zone, today: `${p.y}-${pad(p.m)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.min)}`, weekday: p.weekday, tzOffset: offsetAt(now, zone) };
}
