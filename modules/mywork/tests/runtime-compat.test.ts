/**
 * The server's time-zone, number and ordering code runs the same in Node and in an AppBoundry artifact
 * (whose engine has Temporal and IANA time zones but no Intl). Each helper is checked here against
 * the Intl-based code it replaced, which Node still has, so the change is shown not to alter results.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clockFor, localParts, offsetAt, offsetFor, validTimeZone } from "../server/_clock.js";
import { describeEvent } from "../server/_google.js";
import { byCodeUnit, grouped } from "../server/_text.js";

const ZONES = ["UTC", "America/New_York", "America/Los_Angeles", "America/Sao_Paulo", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Kathmandu", "Asia/Tokyo", "Australia/Sydney", "Australia/Lord_Howe", "Pacific/Chatham", "Pacific/Apia"];

// The replaced implementation, verbatim: Intl's parts for a zone.
function intlParts(at: number, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long" });
  const p = Object.fromEntries(f.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute), weekday: String(p.weekday) };
}
function intlOffsetAt(at: number, timeZone: string): number {
  const p = intlParts(at, timeZone);
  return Math.round((Math.floor(at / 60_000) * 60_000 - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min)) / 60_000);
}

/** Every 7 hours through 2024–2027, plus the minute before and after each offset change. */
function instants(zone: string): number[] {
  const out: number[] = [];
  const start = Date.UTC(2024, 0, 1), end = Date.UTC(2028, 0, 1);
  let previous = intlOffsetAt(start, zone);
  for (let t = start; t < end; t += 7 * 3_600_000) {
    out.push(t);
    const now = intlOffsetAt(t, zone);
    if (now !== previous) {
      // Find the change within the last step to the minute.
      let lo = t - 7 * 3_600_000, hi = t;
      while (hi - lo > 60_000) { const mid = lo + Math.floor((hi - lo) / 120_000) * 60_000; if (intlOffsetAt(mid, zone) === previous) lo = mid; else hi = mid; }
      out.push(lo, hi, hi - 1, hi + 59_999);
      previous = now;
    }
  }
  return out;
}

test("local date, time, weekday and offset match the Intl implementation across zones, years and DST changes", () => {
  let compared = 0, transitions = 0;
  for (const zone of ZONES) {
    for (const at of instants(zone)) {
      assert.deepEqual(localParts(at, zone), intlParts(at, zone), `${zone} at ${new Date(at).toISOString()}`);
      assert.equal(offsetAt(at, zone), intlOffsetAt(at, zone), `${zone} offset at ${new Date(at).toISOString()}`);
      compared += 1;
    }
    transitions += instants(zone).length;
  }
  assert.ok(compared > 50_000 && transitions === compared);
  // Known edges, by value: New York's spring-forward and fall-back, Kathmandu's +5:45, Lord Howe's 30-minute DST.
  assert.equal(offsetAt(Date.UTC(2026, 2, 8, 6, 59), "America/New_York"), 300);
  assert.equal(offsetAt(Date.UTC(2026, 2, 8, 7, 0), "America/New_York"), 240);
  assert.equal(offsetAt(Date.UTC(2026, 10, 1, 6, 0), "America/New_York"), 300);
  assert.equal(offsetAt(Date.UTC(2026, 5, 1), "Asia/Kathmandu"), -345);
  assert.equal(offsetAt(Date.UTC(2026, 0, 15), "Australia/Lord_Howe"), -660);
  assert.equal(offsetAt(Date.UTC(2026, 6, 15), "Australia/Lord_Howe"), -630);
});

test("clockFor and offsetFor give the same local calendar and reminder offsets as before", () => {
  const now = Date.UTC(2026, 2, 8, 6, 30);
  assert.deepEqual(clockFor("America/New_York", now), { timeZone: "America/New_York", today: "2026-03-08", time: "01:30", weekday: "Sunday", tzOffset: 300 });
  assert.deepEqual(clockFor(null, now), { timeZone: "UTC", today: "2026-03-08", time: "06:30", weekday: "Sunday", tzOffset: 0 });
  assert.deepEqual(clockFor("Asia/Kathmandu", now), { timeZone: "Asia/Kathmandu", today: "2026-03-08", time: "12:15", weekday: "Sunday", tzOffset: -345 });
  // A reminder set on a day across a DST change takes that day's offset.
  assert.equal(offsetFor("2026-03-09", "09:00", "America/New_York"), 240);
  assert.equal(offsetFor("2026-03-07", "09:00", "America/New_York"), 300);
  assert.equal(offsetFor("2026-10-26", "09:00", "Europe/London"), 0);
  assert.equal(offsetFor("2026-10-24", "09:00", "Europe/London"), -60);
  assert.throws(() => clockFor("Mars/Olympus", now), RangeError);
});

test("an event's description is the same text Intl gave", () => {
  const intl = (start: string, end: string, zone: string) => {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const g = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return `${f.format(Date.parse(start))}–${g.format(Date.parse(end))} Standup (Room 4)`;
  };
  for (const zone of ZONES) {
    for (let day = 0; day < 14; day += 1) {
      const start = new Date(Date.UTC(2026, 2, 1 + day, 13, 30)).toISOString();
      const end = new Date(Date.UTC(2026, 2, 1 + day, 23, 45)).toISOString();
      const event = { id: "e", title: "Standup", start, end, allDay: false, location: "Room 4" } as never;
      assert.equal(describeEvent(event, zone), intl(start, end, zone), `${zone} ${start}`);
    }
  }
  assert.equal(describeEvent({ id: "e", title: "Standup", start: "2026-03-10T13:30:00Z", end: "2026-03-10T14:00:00Z", allDay: false } as never, "America/New_York"), "Tue 09:30–10:00 Standup");
  assert.equal(describeEvent({ id: "e", title: "Offsite", start: "2026-03-10", end: "2026-03-11", allDay: true } as never, "UTC"), "2026-03-10 all day: Offsite");
});

test("a time zone is valid exactly when Intl accepted it", () => {
  for (const zone of [...ZONES, "america/new_york", "US/Eastern", "EST", "Etc/GMT+5", "+05:30", "Asia/Calcutta", "Mars/Olympus", "New York", "", "UTC+1", "GMT", "Europe/Kyiv", "Europe/Kiev"]) {
    let intl: string | null;
    try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); intl = zone || null; } catch { intl = null; }
    assert.equal(validTimeZone(zone), intl, JSON.stringify(zone));
  }
  assert.equal(validTimeZone(undefined), null);
});

test("digit grouping matches toLocaleString(\"en-US\") for integers", () => {
  const samples = [0, 1, 12, 999, 1_000, 12_400, 100_000, 999_999, 1_000_000, 12_345_678, 2 ** 31, Number.MAX_SAFE_INTEGER, -1, -1_000, -12_345_678];
  for (let n = 0; n < 2_000_000; n += 997) samples.push(n);
  for (const n of samples) assert.equal(grouped(n), n.toLocaleString("en-US"), String(n));
});

test("tie-breaks on machine values order by code unit, the same everywhere", () => {
  // ISO due dates and the "no date" sentinel: code-unit order is date order.
  assert.deepEqual(["9999", "2026-12-01", "2026-01-15", "2025-12-31"].sort(byCodeUnit), ["2025-12-31", "2026-01-15", "2026-12-01", "9999"]);
  // Domains and URLs: lowercase ASCII after normalization; punctuation and digits sort by code point.
  assert.deepEqual(["example.org", "a-b.com", "ab.com", "9to5.dev", "a.b.com"].sort(byCodeUnit), ["9to5.dev", "a-b.com", "a.b.com", "ab.com", "example.org"]);
  assert.deepEqual(["https://b.example/x", "https://a.example/y", "https://a.example/x"].sort(byCodeUnit), ["https://a.example/x", "https://a.example/y", "https://b.example/x"]);
  // Keywords: a deterministic order for any text, including non-ASCII (where localeCompare's collator would decide otherwise).
  assert.deepEqual(["zebra", "éclair", "eclair", "apple"].sort(byCodeUnit), ["apple", "eclair", "zebra", "éclair"]);
  assert.equal(byCodeUnit("same", "same"), 0);
});
