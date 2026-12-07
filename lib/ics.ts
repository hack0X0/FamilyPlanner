import type { CalEvent, FamilyMember } from "./types";
import { eventRange, todayStr, uid } from "./store";

const pad = (n: number) => String(n).padStart(2, "0");
/** Floating local time (no timezone), so the event lands at the same clock time anywhere. */
const local = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const unesc = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

/** Lines longer than 75 characters continue on the next line after a space (RFC 5545). */
function fold(line: string) {
  const out: string[] = [];
  while (line.length > 74) { out.push(line.slice(0, 74)); line = " " + line.slice(74); }
  out.push(line);
  return out.join("\r\n");
}

/** The UID an event is exported with: the original one if it was imported, so re-importing doesn't duplicate it. */
export const icsUidOf = (e: CalEvent) => e.icsUid ?? `${e.id}@family-planner`;

/** An iCalendar (.ics) file with the given events, importable into Google, Apple and Outlook calendars. */
export function eventsToIcs(events: CalEvent[], members: FamilyMember[], calName = "Family Planner") {
  const stamp = utc(new Date());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Family Planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(calName)}`];
  for (const e of events) {
    const { start, end } = eventRange(e);
    const who = members.find((m) => m.id === e.memberId)?.name;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${esc(icsUidOf(e))}`,
      `DTSTAMP:${stamp}`,
      ...(e.allDay
        ? [`DTSTART;VALUE=DATE:${local(start).slice(0, 8)}`, `DTEND;VALUE=DATE:${local(end).slice(0, 8)}`]
        : [`DTSTART:${local(start)}`, `DTEND:${local(end)}`]),
      `SUMMARY:${esc(e.title)}`,
      ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
      ...(who || e.notes ? [`DESCRIPTION:${esc([who && `For: ${who}`, e.notes].filter(Boolean).join("\n\n"))}`] : []),
      ...(who ? [`CATEGORIES:${esc(who)}`] : []),
      ...(e.done ? ["STATUS:CONFIRMED", "X-FAMILY-PLANNER-DONE:TRUE"] : []),
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/* ---------- Import ---------- */

type Prop = { value: string; params: Record<string, string> };

/** Splits a line like `DTSTART;TZID=Europe/Paris:20261207T090000` into name, params and value. */
function parseLine(line: string): [string, Prop] | null {
  let i = 0, quoted = false;
  for (; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ":" && !quoted) break;
  }
  if (i >= line.length) return null;
  const [name, ...rawParams] = line.slice(0, i).split(";");
  const params: Record<string, string> = {};
  for (const p of rawParams) { const [k, v = ""] = p.split("="); params[k.toUpperCase()] = v.replace(/^"|"$/g, ""); }
  return [name.toUpperCase(), { value: line.slice(i + 1), params }];
}

/** Minutes a time zone is ahead of UTC at instant `t` (throws for names the browser doesn't know). */
function tzOffset(t: number, tz: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(t)).map((p) => [p.type, p.value]));
  return (Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - t) / 60000;
}

/** An iCalendar date or date-time as a local Date; `allDay` when it has no time part. */
function toDate(p: Prop): { d: Date; allDay: boolean } | null {
  const m = p.value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined) return { d: new Date(+y, +mo - 1, +d), allDay: true };
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s || 0));
  if (z) return { d: new Date(wall), allDay: false };
  if (p.params.TZID) {
    try {
      let t = wall - tzOffset(wall, p.params.TZID) * 60000;
      t = wall - tzOffset(t, p.params.TZID) * 60000; // second pass settles daylight-saving edges
      return { d: new Date(t), allDay: false };
    } catch { /* unknown zone name (e.g. Outlook's "Eastern Standard Time"): use it as local time */ }
  }
  return { d: new Date(+y, +mo - 1, +d, +h, +mi, +(s || 0)), allDay: false };
}

/** "PT1H30M", "P1D" and the like, in milliseconds. */
function durationMs(v: string) {
  const m = v.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return 0;
  const [, sign, w, d, h, mi, s] = m;
  const ms = ((+(w || 0) * 7 + +(d || 0)) * 86400 + +(h || 0) * 3600 + +(mi || 0) * 60 + +(s || 0)) * 1000;
  return sign === "-" ? -ms : ms;
}

const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** A CalEvent from a start and end; all-day events run midnight to midnight. */
function makeEvent(title: string, start: Date, end: Date, extra: Partial<CalEvent>): CalEvent {
  if (extra.allDay) { // whole days: snap to midnight, which also absorbs daylight-saving hours
    start = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    end = new Date(end.getTime() + 12 * 3600000); end.setHours(0, 0, 0, 0);
    if (end <= start) end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  }
  if (end <= start) end = new Date(start.getTime() + 3600000);
  const date = todayStr(start), endDate = todayStr(end);
  return { id: uid(), title, date, time: hm(start), endTime: hm(end), endDate: endDate !== date ? endDate : undefined, ...extra };
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/**
 * Start times of a repeating event (RRULE): DAILY, WEEKLY (with BYDAY), MONTHLY and YEARLY, with INTERVAL, COUNT and UNTIL.
 * Kept to a window from a year ago to a year ahead, so "every week, forever" stays finite.
 */
function occurrences(start: Date, rule: string, exdates: Set<string>): Date[] {
  const r = Object.fromEntries(rule.split(";").map((p) => p.split("=")).map(([k, v]) => [k.toUpperCase(), v]));
  const interval = Math.max(1, +(r.INTERVAL || 1));
  const count = r.COUNT ? +r.COUNT : Infinity;
  const until = r.UNTIL ? toDate({ value: r.UNTIL, params: {} })?.d : undefined;
  const from = new Date(); from.setFullYear(from.getFullYear() - 1);
  const to = new Date(); to.setFullYear(to.getFullYear() + 1);
  const last = until && until < to ? until : to;
  const byDay = r.BYDAY ? r.BYDAY.split(",").map((x: string) => DAYS.indexOf(x.slice(-2))).filter((x: number) => x >= 0) : [];
  const out: Date[] = [];
  let n = 0;
  const take = (d: Date) => {
    if (d < start || d > last || n >= count) return;
    n++;
    if (d >= from && !exdates.has(local(d).slice(0, 8))) out.push(new Date(d));
  };
  const at = (base: Date, addDays_: number) => new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays_, start.getHours(), start.getMinutes(), start.getSeconds());

  for (let i = 0; out.length < 1000 && n < count; i++) {
    let probe: Date;
    if (r.FREQ === "DAILY") { probe = at(start, i * interval); take(probe); }
    else if (r.FREQ === "WEEKLY") {
      const weekStart = at(start, i * 7 * interval - start.getDay());
      probe = weekStart;
      for (const wd of (byDay.length ? [...byDay].sort() : [start.getDay()])) take(at(weekStart, wd));
    } else if (r.FREQ === "MONTHLY") {
      probe = new Date(start.getFullYear(), start.getMonth() + i * interval, start.getDate(), start.getHours(), start.getMinutes());
      if (probe.getDate() === start.getDate()) take(probe); // skip months without that day (e.g. the 31st)
    } else if (r.FREQ === "YEARLY") {
      probe = new Date(start.getFullYear() + i * interval, start.getMonth(), start.getDate(), start.getHours(), start.getMinutes());
      if (probe.getMonth() === start.getMonth()) take(probe);
    } else { take(start); break; }
    if (probe > last) break;
  }
  return out;
}

export interface IcsImport {
  events: CalEvent[];
  skipped: number; // already in the planner (same UID)
  repeating: number; // events with a repeat rule that were expanded
}

/**
 * Reads an .ics file into planner events. Handles UTC, floating and TZID times, all-day and multi-day events,
 * DURATION, repeating events (see occurrences), moved or cancelled single occurrences, and files this app exported
 * (the "For:" person, notes and the done flag come back too).
 */
export function icsToEvents(text: string, members: FamilyMember[], existing: CalEvent[]): IcsImport {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const blocks: Record<string, Prop[]>[] = [];
  let cur: Record<string, Prop[]> | null = null, depth = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { cur = {}; depth = 0; continue; }
    if (!cur) continue;
    if (/^BEGIN:/i.test(line)) { depth++; continue; } // e.g. VALARM inside the event
    if (/^END:/i.test(line)) {
      if (depth) { depth--; continue; }
      blocks.push(cur); cur = null; continue;
    }
    if (depth) continue;
    const p = parseLine(line);
    if (p) (cur[p[0]] ??= []).push(p[1]);
  }

  const have = new Set(existing.map(icsUidOf));
  const byName = (n: string) => members.find((m) => m.name.toLowerCase() === n.trim().toLowerCase());
  // Single occurrences that were moved or cancelled: "uid|YYYYMMDD".
  const overridden = new Set(blocks.filter((b) => b["RECURRENCE-ID"]).map((b) => `${b.UID?.[0]?.value}|${b["RECURRENCE-ID"][0].value.slice(0, 8)}`));

  const events: CalEvent[] = [];
  let skipped = 0, repeating = 0;
  for (const b of blocks) {
    const get = (k: string) => b[k]?.[0];
    if (get("STATUS")?.value.toUpperCase() === "CANCELLED") continue;
    const s = get("DTSTART") && toDate(get("DTSTART")!);
    if (!s) continue;
    const e = get("DTEND") && toDate(get("DTEND")!);
    const dur = get("DURATION") ? durationMs(get("DURATION")!.value) : 0;
    const length = e ? e.d.getTime() - s.d.getTime() : dur || (s.allDay ? 86400000 : 3600000);

    const baseUid = get("UID")?.value ? unesc(get("UID")!.value) : `${uid()}@imported`;
    const title = unesc(get("SUMMARY")?.value || "Untitled event").trim();
    let notes = unesc(get("DESCRIPTION")?.value || "").trim();
    let member: FamilyMember | undefined;
    const forLine = notes.match(/^For: (.+)$/m);
    if (forLine && (member = byName(forLine[1]))) notes = notes.replace(forLine[0], "").trim();
    member ??= (get("CATEGORIES")?.value || "").split(",").map((c) => byName(unesc(c))).find(Boolean);
    const extra: Partial<CalEvent> = {
      memberId: member?.id,
      location: unesc(get("LOCATION")?.value || "").trim() || undefined,
      notes: notes || undefined,
      done: get("X-FAMILY-PLANNER-DONE")?.value.toUpperCase() === "TRUE" || undefined,
      allDay: s.allDay || undefined,
    };

    const rule = get("RRULE")?.value;
    const recId = get("RECURRENCE-ID")?.value;
    if (rule && !recId) {
      repeating++;
      const ex = new Set((b.EXDATE ?? []).flatMap((p) => p.value.split(",")).map((v) => v.slice(0, 8)));
      for (const d of occurrences(s.d, rule, ex)) {
        const key = local(d).slice(0, 8);
        if (overridden.has(`${get("UID")?.value}|${key}`)) continue;
        const occUid = `${baseUid}#${key}`;
        if (have.has(occUid)) { skipped++; continue; }
        have.add(occUid);
        events.push(makeEvent(title, d, new Date(d.getTime() + length), { ...extra, icsUid: occUid }));
      }
      continue;
    }

    const id = recId ? `${baseUid}#${recId.slice(0, 8)}` : baseUid;
    if (have.has(id)) { skipped++; continue; }
    have.add(id);
    events.push(makeEvent(title, s.d, new Date(s.d.getTime() + length), { ...extra, icsUid: id }));
  }
  events.sort((a, b) => eventRange(a).start.getTime() - eventRange(b).start.getTime());
  return { events, skipped, repeating };
}

/** The first and last day the imported events cover, for the preview. */
export const importSpan = (events: CalEvent[]) =>
  events.length ? [events[0].date, events.reduce((m, e) => { const end = todayStr(eventRange(e).end); return end > m ? end : m; }, events[0].date)] as const : null;

