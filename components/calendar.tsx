"use client";

import { useEffect, useRef, useState } from "react";
import type { CalEvent, FamilyMember, PlannerState, Task } from "@/lib/types";
import { todayStr, tasksDueOn, parseDate, addDays, eventRange, eventOnDate, eventMinutesOn, fmtDate } from "@/lib/store";
import { eventsToIcs, icsToEvents, importSpan, type IcsImport } from "@/lib/ics";
import { type Up, card, eyebrow, pillBtn, btn, ghostBtn, fmtTime, findMember, firstName, Icon, IconButton, Avatar, MemberSelect, CheckCircle } from "@/components/ui";
import { DoseList, dosesOn } from "@/components/doses";
import { EventList, TaskList, EventEditor, mapsUrl } from "@/components/sections";

type View = "day" | "week" | "month";
type Open = { date: string; time?: string; eventId?: string }; // eventId: an event was clicked, show just that one

const HOUR = 52; // px per hour in the day and week grids
const NONE = "#a89f8f"; // colour of events not assigned to anyone
const VIEWS: { id: View; label: string }[] = [{ id: "day", label: "Day" }, { id: "week", label: "Week" }, { id: "month", label: "Month" }];

/* ---------- Helpers ---------- */

const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
/** "9:00 AM – 10:30 AM", or with weekdays when the event spans days: "Tue 6:00 PM – Wed 6:00 AM". */
function rangeLabel(e: CalEvent) {
  const { start, end } = eventRange(e);
  const t = (d: Date) => fmtTime(hhmm(d.getHours() * 60 + d.getMinutes()));
  const wd = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short" });
  return todayStr(start) === todayStr(end) ? `${t(start)} – ${t(end)}` : `${wd(start)} ${t(start)} – ${wd(end)} ${t(end)}`;
}
const colorOf = (s: PlannerState, id?: string) => findMember(s, id)?.color ?? NONE;
/** A pale fill of a member colour (#rrggbb plus alpha). */
const tint = (c: string, alpha = "2e") => (/^#[0-9a-f]{6}$/i.test(c) ? c + alpha : "#eef0ec");
const startOfWeek = (ds: string) => addDays(ds, -parseDate(ds).getDay()); // Sunday first
const isBirthday = (m: FamilyMember, ds: string) => !!m.dob && m.dob.slice(5) === ds.slice(5);
const short = (ds: string, o: Intl.DateTimeFormatOptions) => parseDate(ds).toLocaleDateString(undefined, o);

/** Side-by-side columns for overlapping events, like a paper diary. */
function layout(evts: CalEvent[], ds: string) {
  const items = evts.filter((e) => !e.allDay && eventOnDate(e, ds)).map((e) => { const [a, b] = eventMinutesOn(e, ds); return { e, a, b, col: 0, cols: 1 }; })
    .sort((x, y) => x.a - y.a || y.b - x.b);
  let group: typeof items = [], groupEnd = -1;
  const colEnds: number[] = [];
  const flush = () => { group.forEach((g) => (g.cols = Math.max(1, colEnds.length))); group = []; colEnds.length = 0; };
  for (const it of items) {
    if (it.a >= groupEnd) { flush(); groupEnd = -1; }
    let c = colEnds.findIndex((end) => end <= it.a);
    if (c === -1) { c = colEnds.length; colEnds.push(it.b); } else colEnds[c] = it.b;
    it.col = c; group.push(it); groupEnd = Math.max(groupEnd, it.b);
  }
  flush();
  return items;
}

function downloadIcs(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Calendar ---------- */

export function Calendar({ s, up }: { s: PlannerState; up: Up }) {
  const t = todayStr();
  const [view, setView] = useState<View>("week");
  const [anchor, setAnchor] = useState(t);
  const [hidden, setHidden] = useState<string[]>([]); // member ids switched off; "" = family events
  const [open, setOpen] = useState<Open | null>(null);
  const [preview, setPreview] = useState<{ file: string; result: IcsImport | null } | null>(null);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  // `?view=day|week|month` opens a view directly; otherwise phones get the day view, as seven columns don't fit.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "day" || v === "week" || v === "month") setView(v);
    else if (window.innerWidth < 640) setView("day");
  }, []);

  const shown = (id?: string) => !hidden.includes(id ?? "");
  const events = s.events.filter((e) => shown(e.memberId));
  const tasks = s.tasks.filter((x) => shown(x.memberId));
  const toggle = (id: string) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));

  const move = (dir: -1 | 1) => {
    if (view === "day") setAnchor(addDays(anchor, dir));
    else if (view === "week") setAnchor(addDays(anchor, 7 * dir));
    else { const d = parseDate(anchor); setAnchor(todayStr(new Date(d.getFullYear(), d.getMonth() + dir, 1))); }
  };

  const weekStart = startOfWeek(anchor);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const year = parseDate(anchor).getFullYear();
  const title =
    view === "month" ? short(anchor, { month: "long" })
    : view === "day" ? short(anchor, { weekday: "long", month: "long", day: "numeric" })
    : weekDays[0].slice(5, 7) === weekDays[6].slice(5, 7)
      ? `${short(weekDays[0], { month: "long", day: "numeric" })} – ${parseDate(weekDays[6]).getDate()}`
      : `${short(weekDays[0], { month: "short", day: "numeric" })} – ${short(weekDays[6], { month: "short", day: "numeric" })}`;

  const exportAll = () => downloadIcs("family-calendar.ics", eventsToIcs(events, s.members));

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    let result: IcsImport | null = null;
    try { result = icsToEvents(await f.text(), s.members, s.events); } catch { /* shown as "couldn't read" */ }
    setPreview({ file: f.name, result });
    if (fileRef.current) fileRef.current.value = ""; // so picking the same file again still fires
  };
  const doImport = (memberId: string) => {
    const evts = preview?.result?.events ?? [];
    up((p) => { p.events.push(...evts.map((e) => ({ ...e, memberId: e.memberId ?? (memberId || undefined) }))); return p; });
    const next = evts.find((e) => todayStr(eventRange(e).end) >= t) ?? evts[0];
    if (next) setAnchor(next.date);
    setNotice(`Imported ${evts.length} event${evts.length === 1 ? "" : "s"} from ${preview?.file}.`);
    setPreview(null);
    setTimeout(() => setNotice(""), 6000);
  };

  return (
    <div>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-5">
        <h1 className="font-serif text-[34px] md:text-[40px] leading-tight text-ink flex-1 min-w-[220px]">
          {title}<span className="text-dim"> {year}</span>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-line bg-white p-0.5" role="tablist" aria-label="Calendar view">
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)}
                className={`rounded-full px-3.5 py-1 text-sm transition-colors ${view === v.id ? "bg-accent text-white" : "text-dim hover:text-ink"}`}>{v.label}</button>
            ))}
          </div>
          <button onClick={() => setAnchor(t)} className="rounded-full border border-line bg-white px-4 py-1.5 text-sm text-ink hover:bg-sand">Today</button>
          <IconButton icon="left" label={`Previous ${view}`} onClick={() => move(-1)} />
          <IconButton icon="right" label={`Next ${view}`} onClick={() => move(1)} />
          <input ref={fileRef} type="file" accept=".ics,text/calendar" className="hidden" onChange={(x) => pickFile(x.target.files?.[0])} />
          <button onClick={() => fileRef.current?.click()} title="Add events from an .ics file exported from Google, Apple or Outlook Calendar"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-ink hover:bg-sand">
            <Icon name="upload" className="w-4 h-4" />Import .ics
          </button>
          <button onClick={exportAll} title="Download the events shown as an .ics file for Google, Apple or Outlook Calendar"
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-ink hover:bg-sand">
            <Icon name="download" className="w-4 h-4" />Export .ics
          </button>
          <button className={pillBtn} onClick={() => setOpen({ date: view === "month" && anchor.slice(0, 7) !== t.slice(0, 7) ? anchor : t })}>
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.2} />Event
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-accent-soft px-4 py-2.5 text-sm text-ink">
          <Icon name="check" className="w-4 h-4 text-accent-dark" /><span className="flex-1">{notice}</span>
          <IconButton icon="x" label="Dismiss" onClick={() => setNotice("")} />
        </div>
      )}

      {/* People: colour key, today's tasks, and show/hide */}
      <div className="flex flex-wrap gap-2 mb-5">
        {s.members.map((m) => {
          const mine = tasksDueOn(s, t).filter((x) => x.memberId === m.id);
          const done = mine.filter((x) => x.done).length;
          const on = shown(m.id);
          return (
            <button key={m.id} onClick={() => toggle(m.id)} aria-pressed={on} title={on ? `Hide ${firstName(m)}'s events` : `Show ${firstName(m)}'s events`}
              className={`flex items-center gap-2.5 rounded-2xl border bg-white pl-1.5 pr-3.5 py-1.5 min-w-[150px] text-left transition ${on ? "border-line hover:border-accent/40" : "border-dashed border-line opacity-45"}`}>
              <Avatar m={m} size="md" />
              <span className="flex-1 min-w-0">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-ink truncate">{firstName(m)}</span>
                  <span className="text-[11px] text-dim">{mine.length ? `${done}/${mine.length}` : "—"}</span>
                </span>
                <span className="block h-1.5 mt-1 rounded-full overflow-hidden" style={{ background: tint(m.color, "26") }}>
                  <span className="block h-full rounded-full" style={{ width: `${mine.length ? (done / mine.length) * 100 : 0}%`, background: m.color }} />
                </span>
              </span>
            </button>
          );
        })}
        <button onClick={() => toggle("")} aria-pressed={shown()} title="Events not assigned to anyone"
          className={`flex items-center gap-2 rounded-2xl border bg-white px-3.5 py-1.5 text-sm text-ink transition ${shown() ? "border-line hover:border-accent/40" : "border-dashed border-line opacity-45"}`}>
          <span className="w-3 h-3 rounded-full" style={{ background: NONE }} />Family
        </button>
      </div>

      {view === "month" && <MonthView s={s} anchor={anchor} today={t} events={events} tasks={tasks} onOpen={setOpen} />}
      {view === "week" && <TimeGrid s={s} days={weekDays} today={t} events={events} tasks={tasks} onOpen={setOpen} />}
      {view === "day" && (
        <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
          <TimeGrid s={s} days={[anchor]} today={t} events={events} tasks={tasks} onOpen={setOpen} />
          <section className={card}>
            <p className={eyebrow}>Tasks</p>
            <TaskList key={`t${anchor}`} s={s} up={up} date={anchor} memberPicker placeholder="Add a task for this day…" empty="No tasks due this day." />
            <p className={`${eyebrow} mt-6 flex items-center gap-1.5`}><Icon name="pill" className="w-3.5 h-3.5" />Medications</p>
            <DoseList s={s} up={up} date={anchor} empty="No doses this day." />
          </section>
        </div>
      )}

      {preview && <ImportModal s={s} file={preview.file} result={preview.result} onCancel={() => setPreview(null)} onImport={doImport} />}

      {open?.eventId && (
        <EventModal s={s} up={up} id={open.eventId} onClose={() => setOpen(null)} onShowDay={(d) => setOpen({ date: d })} />
      )}
      {open && !open.eventId && (
        <DayModal s={s} up={up} open={open} onClose={() => setOpen(null)}
          onNav={(d) => setOpen({ date: d })}
          onDayView={() => { setAnchor(open.date); setView("day"); setOpen(null); }} />
      )}
    </div>
  );
}

/* ---------- Month ---------- */

function MonthView({ s, anchor, today, events, tasks, onOpen }: { s: PlannerState; anchor: string; today: string; events: CalEvent[]; tasks: Task[]; onOpen: (o: Open) => void }) {
  const month = anchor.slice(0, 7);
  const first = startOfWeek(`${month}-01`);
  const days: string[] = [];
  for (let d = first; d.slice(0, 7) <= month || days.length % 7; d = addDays(d, 1)) days.push(d);
  const rows = days.length / 7;

  return (
    <section className={`${card} !p-0 overflow-hidden flex flex-col md:h-[calc(100vh-230px)] md:min-h-[560px]`}>
      <div className="grid grid-cols-7 border-b border-line">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="text-center text-[11px] font-medium tracking-[0.1em] uppercase text-dim py-2.5">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 flex-1" style={{ gridTemplateRows: `repeat(${rows}, minmax(110px, 1fr))` }}>
        {days.map((ds, i) => {
          const inMonth = ds.slice(0, 7) === month, isToday = ds === today;
          const items = [
            ...s.members.filter((m) => isBirthday(m, ds)).map((m) => ({ key: m.id, node: <span className="block truncate rounded-md px-1.5 py-0.5 text-[11px] bg-accent-soft text-ink">🎂 {firstName(m)}</span> })),
            ...events.filter((e) => eventOnDate(e, ds)).sort((a, b) => eventRange(a).start.getTime() - eventRange(b).start.getTime()).map((e) => {
              const c = colorOf(s, e.memberId);
              return {
                key: e.id,
                node: (
                  <button onClick={(x) => { x.stopPropagation(); onOpen({ date: ds, eventId: e.id }); }} title={`${e.allDay ? "All day" : fmtTime(e.time)} ${e.title}`}
                    className={`w-full flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[11px] text-left hover:brightness-95 ${e.done ? "opacity-60" : "text-ink"}`} style={{ background: tint(c), borderLeft: `3px solid ${c}` }}>
                    <span className="text-dim shrink-0">{e.allDay ? "" : e.date === ds ? fmtTime(e.time).replace(":00", "").replace(" AM", "a").replace(" PM", "p") : "↳"}</span>
                    <span className={`truncate ${e.done ? "line-through" : ""}`}>{e.done && "✓ "}{e.title}</span>
                  </button>
                ),
              };
            }),
            ...tasks.filter((x) => x.date === ds).map((x) => ({
              key: x.id,
              node: (
                <span className={`flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[11px] border border-line ${x.done ? "line-through text-dim" : "text-ink"}`}>
                  <span className="w-2 h-2 rounded-full border shrink-0" style={{ borderColor: colorOf(s, x.memberId), background: x.done ? colorOf(s, x.memberId) : "transparent" }} />
                  <span className="truncate">{x.title}</span>
                </span>
              ),
            })),
          ];
          return (
            <div key={ds} onClick={() => onOpen({ date: ds })}
              className={`min-w-0 p-1.5 flex flex-col gap-1 cursor-pointer border-line transition-colors hover:bg-sand/60 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} ${inMonth ? "" : "bg-cream/70"}`}>
              <button onClick={(x) => { x.stopPropagation(); onOpen({ date: ds }); }} aria-label={short(ds, { weekday: "long", month: "long", day: "numeric" })}
                className={`self-start text-sm flex items-center justify-center w-7 h-7 rounded-full ${isToday ? "bg-accent text-white font-medium" : inMonth ? "text-ink hover:bg-sand" : "text-dim/60"}`}>
                {Number(ds.slice(8))}
              </button>
              {items.slice(0, 3).map((it) => <div key={it.key} className="min-w-0">{it.node}</div>)}
              {items.length > 3 && <span className="text-[11px] text-dim px-1.5">+{items.length - 3} more</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Day and week ---------- */

function TimeGrid({ s, days, today, events, tasks, onOpen }: { s: PlannerState; days: string[]; today: string; events: CalEvent[]; tasks: Task[]; onOpen: (o: Open) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: 7 * HOUR - 8 }); }, []);
  useEffect(() => { setNow(new Date()); const i = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(i); }, []);

  const cols = { gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` };
  const nowMin = now ? now.getHours() * 60 + now.getMinutes() : -1;

  return (
    <section className={`${card} !p-0 overflow-hidden flex flex-col h-[calc(100vh-230px)] min-h-[520px]`}>
      {/* Day headings */}
      <div className="grid border-b border-line" style={cols}>
        <div />
        {days.map((ds) => (
          <button key={ds} onClick={() => onOpen({ date: ds })} className="py-2 flex flex-col items-center hover:bg-sand/60 transition-colors">
            <span className="text-[11px] font-medium tracking-[0.1em] uppercase text-dim">{short(ds, { weekday: "short" })}</span>
            <span className={`mt-0.5 w-8 h-8 flex items-center justify-center rounded-full text-lg font-serif ${ds === today ? "bg-accent text-white" : "text-ink"}`}>{Number(ds.slice(8))}</span>
          </button>
        ))}
      </div>

      {/* All-day strip: birthdays, all-day events and tasks */}
      <div className="grid border-b border-line" style={cols}>
        <div className="text-[10px] text-dim text-right pr-2 pt-2 leading-tight">all day</div>
        {days.map((ds) => {
          const items = [
            ...s.members.filter((m) => isBirthday(m, ds)).map((m) => <span key={m.id} className="block truncate rounded-md px-1.5 py-0.5 text-[11px] bg-accent-soft text-ink">🎂 {firstName(m)}</span>),
            ...events.filter((e) => e.allDay && eventOnDate(e, ds)).map((e) => {
              const c = colorOf(s, e.memberId);
              return (
                <span key={e.id} role="button" tabIndex={0} title={e.title}
                  onClick={(x) => { x.stopPropagation(); onOpen({ date: ds, eventId: e.id }); }}
                  onKeyDown={(x) => { if (x.key === "Enter") { x.stopPropagation(); onOpen({ date: ds, eventId: e.id }); } }}
                  className={`block truncate rounded-md px-1.5 py-0.5 text-[11px] hover:brightness-95 ${e.done ? "line-through opacity-60" : "text-ink"}`} style={{ background: tint(c, "33"), borderLeft: `3px solid ${c}` }}>
                  {e.done && "✓ "}{e.title}
                </span>
              );
            }),
            ...tasks.filter((x) => x.date === ds).map((x) => (
              <span key={x.id} className={`flex items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[11px] bg-white border border-line ${x.done ? "line-through text-dim" : "text-ink"}`}>
                <span className="w-2 h-2 rounded-full border shrink-0" style={{ borderColor: colorOf(s, x.memberId), background: x.done ? colorOf(s, x.memberId) : "transparent" }} />
                <span className="truncate">{x.title}</span>
              </span>
            )),
          ];
          const limit = days.length === 1 ? 6 : 2;
          return (
            <button key={ds} onClick={() => onOpen({ date: ds })} className={`border-l border-line p-1 min-h-[34px] min-w-0 text-left hover:bg-sand/60 ${days.length === 1 ? "flex flex-wrap gap-1" : "space-y-1"}`}>
              {items.slice(0, limit)}
              {items.length > limit && <span className="block text-[11px] text-dim px-1">+{items.length - limit} more</span>}
            </button>
          );
        })}
      </div>

      {/* Hours */}
      <div ref={scroller} className="flex-1 overflow-y-auto">
        <div className="grid relative" style={{ ...cols, height: 24 * HOUR }}>
          <div className="relative">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span key={h} className="absolute right-2 text-[11px] text-dim -translate-y-1/2" style={{ top: h * HOUR }}>
                {h % 12 || 12} {h < 12 ? "am" : "pm"}
              </span>
            ))}
          </div>
          {days.map((ds) => (
            <div key={ds} className={`relative border-l border-line cursor-pointer ${ds === today && days.length > 1 ? "bg-accent-soft/25" : ""}`}
              style={{ backgroundImage: "linear-gradient(to bottom, #e6e2d9 1px, transparent 1px)", backgroundSize: `100% ${HOUR}px` }}
              title="Click to add an event"
              onClick={(x) => {
                const y = x.clientY - x.currentTarget.getBoundingClientRect().top;
                onOpen({ date: ds, time: hhmm(Math.min(23 * 60 + 30, Math.floor((y / HOUR) * 2) * 30)) });
              }}>
              {layout(events, ds).map(({ e, a, b, col, cols: n }) => {
                const c = colorOf(s, e.memberId), m = findMember(s, e.memberId);
                const h = Math.max(((b - a) / 60) * HOUR, 22);
                return (
                  <button key={e.id} onClick={(x) => { x.stopPropagation(); onOpen({ date: ds, eventId: e.id }); }}
                    className={`absolute flex flex-col justify-start rounded-lg px-2 py-1 text-left overflow-hidden hover:brightness-95 hover:z-10 transition ${e.done ? "opacity-60" : ""}`}
                    style={{ top: (a / 60) * HOUR + 1, height: h - 2, left: `calc(${(col / n) * 100}% + 3px)`, width: `calc(${100 / n}% - 6px)`, background: tint(c, "33"), borderLeft: `3px solid ${c}` }}
                    title={`${e.title}, ${rangeLabel(e)}${m ? `, ${m.name}` : ""}`}>
                    <p className={`text-xs font-medium text-ink truncate leading-snug ${e.done ? "line-through" : ""}`}>{e.done && "✓ "}{e.title}</p>
                    {h > 36 && <p className="text-[11px] text-dim truncate">{rangeLabel(e)}</p>}
                    {e.location && h > 54 && <p className="text-[11px] text-dim truncate flex items-center gap-0.5"><Icon name="pin" className="w-3 h-3 shrink-0" />{e.location}</p>}
                    {m && h > 52 && <span className="absolute right-1.5 bottom-1.5"><Avatar m={m} size="xs" /></span>}
                  </button>
                );
              })}
              {ds === today && nowMin >= 0 && (
                <div className="absolute left-0 right-0 pointer-events-none z-20" style={{ top: (nowMin / 60) * HOUR }}>
                  <div className="h-0.5 bg-danger" />
                  <div className="absolute -left-1 -top-1 w-2.5 h-2.5 rounded-full bg-danger" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Import preview (modal) ---------- */

function ImportModal({ s, file, result, onCancel, onImport }: { s: PlannerState; file: string; result: IcsImport | null; onCancel: () => void; onImport: (memberId: string) => void }) {
  const [memberId, setMemberId] = useState("");
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);
  const evts = result?.events ?? [];
  const range = importSpan(evts);
  const unassigned = evts.filter((e) => !e.memberId).length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/30 sm:p-4" onClick={onCancel} role="dialog" aria-modal="true" aria-label="Import calendar file">
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2 mb-4">
          <div className="flex-1 min-w-0">
            <p className={eyebrow}>Import .ics</p>
            <h2 className="font-serif text-[26px] leading-tight text-ink truncate" title={file}>{file}</h2>
          </div>
          <IconButton icon="x" label="Close" onClick={onCancel} />
        </div>

        {!result ? (
          <p className="text-sm text-danger bg-danger-soft rounded-xl px-3 py-2">This file couldn&apos;t be read. Check that it&apos;s an .ics calendar file.</p>
        ) : (
          <>
            <p className="text-sm text-ink">
              {evts.length ? <><strong className="font-medium">{evts.length} event{evts.length === 1 ? "" : "s"}</strong> to add</> : "No new events to add"}
              {range && <span className="text-dim"> · {fmtDate(range[0])}{range[1] !== range[0] ? ` – ${fmtDate(range[1])}` : ""}</span>}
            </p>
            {result.skipped > 0 && <p className="text-xs text-dim mt-1">{result.skipped} already in your calendar will be skipped.</p>}
            {result.repeating > 0 && <p className="text-xs text-dim mt-1">Repeating events are added for the year before and after today.</p>}

            {evts.length > 0 && (
              <>
                <ul className="mt-4 max-h-[260px] overflow-y-auto rounded-xl border border-line divide-y divide-line">
                  {evts.slice(0, 50).map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="w-[96px] shrink-0 text-xs text-dim leading-tight">
                        {short(e.date, { month: "short", day: "numeric", year: "numeric" })}<br />{e.allDay ? "All day" : fmtTime(e.time)}
                      </span>
                      <span className="flex-1 min-w-0 truncate text-ink" title={e.title}>{e.title}</span>
                      {findMember(s, e.memberId) && <Avatar m={findMember(s, e.memberId)} size="xs" />}
                    </li>
                  ))}
                  {evts.length > 50 && <li className="px-3 py-2 text-xs text-dim">and {evts.length - 50} more…</li>}
                </ul>
                {unassigned > 0 && s.members.length > 0 && (
                  <label className="flex flex-wrap items-center gap-2 mt-4 text-sm text-ink">
                    <span className="shrink-0">Assign {unassigned === evts.length ? "them" : `the ${unassigned} without a person`} to</span>
                    <MemberSelect s={s} value={memberId} onChange={setMemberId} allLabel="No one (family)" className="!w-auto basis-[180px] grow" />
                  </label>
                )}
              </>
            )}
          </>
        )}

        <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-line">
          <button className={ghostBtn} onClick={onCancel}>Cancel</button>
          {evts.length > 0 && <button className={btn} onClick={() => onImport(memberId)}>Import {evts.length} event{evts.length === 1 ? "" : "s"}</button>}
        </div>
      </div>
    </div>
  );
}

/* ---------- One event (modal) ---------- */

/** "Monday, December 7 · 9:00 AM – 10:30 AM"; spells out both days when the event crosses midnight. */
function whenLabel(e: CalEvent) {
  const { start, end } = eventRange(e);
  const day = (d: Date) => d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  const t = (d: Date) => fmtTime(hhmm(d.getHours() * 60 + d.getMinutes()));
  if (e.allDay) {
    const last = new Date(end.getTime() - 12 * 3600000);
    return todayStr(last) === e.date ? `${day(start)} · All day` : `${day(start)} – ${day(last)} · All day`;
  }
  return todayStr(start) === todayStr(end) ? `${day(start)} · ${t(start)} – ${t(end)}` : `${day(start)}, ${t(start)} – ${day(end)}, ${t(end)}`;
}

function EventModal({ s, up, id, onClose, onShowDay }: { s: PlannerState; up: Up; id: string; onClose: () => void; onShowDay: (date: string) => void }) {
  const [editing, setEditing] = useState(false);
  const e = s.events.find((x) => x.id === id);
  useEffect(() => {
    const k = (x: KeyboardEvent) => { if (x.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => { if (!e) onClose(); }, [e, onClose]); // deleted
  if (!e) return null;

  const m = findMember(s, e.memberId), c = colorOf(s, e.memberId);
  const toggleDone = () => up((p) => { const y = p.events.find((z) => z.id === id)!; y.done = !y.done; return p; });
  const remove = () => { up((p) => { p.events = p.events.filter((z) => z.id !== id); return p; }); onClose(); };
  const row = "flex items-start gap-3 py-2.5 text-sm text-ink";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/30 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={e.title}>
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl" onClick={(x) => x.stopPropagation()}>
        <div className="h-2 rounded-t-2xl" style={{ background: c }} />
        <div className="p-6">
          <div className="flex items-start gap-3">
            <span className="pt-1.5"><CheckCircle checked={!!e.done} label={e.done ? "Mark not done" : "Mark done"} onClick={toggleDone} /></span>
            <h2 className={`flex-1 min-w-0 font-serif text-[28px] leading-tight break-words ${e.done ? "line-through text-dim" : "text-ink"}`}>{e.title}</h2>
            {!editing && <IconButton icon="pencil" label="Edit event" onClick={() => setEditing(true)} />}
            <IconButton icon="trash" label="Delete event" onClick={remove} />
            <IconButton icon="x" label="Close" onClick={onClose} />
          </div>

          {editing ? (
            <div className="mt-3"><EventEditor s={s} up={up} e={e} onClose={() => setEditing(false)} /></div>
          ) : (
            <div className="mt-3 divide-y divide-line">
              <p className={row}><Icon name="clock" className="w-4 h-4 mt-0.5 text-dim shrink-0" /><span>{whenLabel(e)}</span></p>
              <p className={row}>
                <Icon name="users" className="w-4 h-4 mt-0.5 text-dim shrink-0" />
                {m ? <span className="flex items-center gap-2"><Avatar m={m} size="xs" />{m.name}</span> : <span className="text-dim">Whole family</span>}
              </p>
              {e.location && (
                <p className={row}>
                  <Icon name="pin" className="w-4 h-4 mt-0.5 text-dim shrink-0" />
                  <a href={mapsUrl(e.location)} target="_blank" rel="noopener noreferrer" className="text-accent-dark hover:underline break-words" title="Open in Google Maps">{e.location}</a>
                </p>
              )}
              {e.notes && <p className={row}><Icon name="notes" className="w-4 h-4 mt-0.5 text-dim shrink-0" /><span className="whitespace-pre-line break-words">{e.notes}</span></p>}
              {e.done && <p className={`${row} text-accent-dark`}><Icon name="check" className="w-4 h-4 mt-0.5 shrink-0" />Done</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 mt-5 pt-4 border-t border-line">
            <button onClick={() => downloadIcs(`${e.title.replace(/[^\w-]+/g, "-").slice(0, 40) || "event"}.ics`, eventsToIcs([e], s.members))}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-ink hover:bg-sand">
              <Icon name="download" className="w-4 h-4" />Download (.ics)
            </button>
            <span className="flex-1" />
            <button onClick={() => onShowDay(e.date)} className="text-accent hover:text-accent-dark font-medium text-sm">See the whole day →</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Day details (modal) ---------- */

function DayModal({ s, up, open, onClose, onNav, onDayView }: { s: PlannerState; up: Up; open: Open; onClose: () => void; onNav: (date: string) => void; onDayView: () => void }) {
  const { date } = open;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const dayEvents = s.events.filter((e) => eventOnDate(e, date));
  const birthdays = s.members.filter((m) => isBirthday(m, date));
  const doses = dosesOn(s, date).length;
  const label = short(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/30 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={label}>
      <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2 mb-4">
          <div className="flex-1 min-w-0">
            <p className={eyebrow}>{short(date, { weekday: "long" })}{date === todayStr() ? " · Today" : ""}</p>
            <h2 className="font-serif text-[30px] leading-tight text-ink">
              {short(date, { month: "long", day: "numeric" })}<span className="text-dim"> {parseDate(date).getFullYear()}</span>
            </h2>
          </div>
          <IconButton icon="left" label="Previous day" onClick={() => onNav(addDays(date, -1))} />
          <IconButton icon="right" label="Next day" onClick={() => onNav(addDays(date, 1))} />
          <IconButton icon="x" label="Close" onClick={onClose} />
        </div>

        {birthdays.map((m) => <p key={m.id} className="text-sm text-ink bg-accent-soft rounded-xl px-3 py-2 mb-3">🎂 {m.name}&apos;s birthday</p>)}

        <p className={eyebrow}>Events</p>
        <EventList key={`${date}|${open.time ?? ""}`} s={s} up={up} date={date} defaultTime={open.time} />

        <p className={`${eyebrow} mt-6`}>Tasks</p>
        <TaskList key={`t${date}`} s={s} up={up} date={date} memberPicker placeholder="Add a task for this day…" empty="No tasks due this day." />

        {doses > 0 && (
          <>
            <p className={`${eyebrow} mt-6 flex items-center gap-1.5`}><Icon name="pill" className="w-3.5 h-3.5" />Medications</p>
            <DoseList s={s} up={up} date={date} empty="No doses this day." />
          </>
        )}

        <div className="flex flex-wrap items-center gap-2 mt-6 pt-4 border-t border-line">
          <button disabled={!dayEvents.length} onClick={() => downloadIcs(`events-${date}.ics`, eventsToIcs(dayEvents, s.members))}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3.5 py-1.5 text-sm text-ink hover:bg-sand disabled:opacity-40 disabled:hover:bg-white">
            <Icon name="download" className="w-4 h-4" />Download this day (.ics)
          </button>
          <span className="flex-1" />
          <button onClick={onDayView} className="text-accent hover:text-accent-dark font-medium text-sm">Open day view →</button>
        </div>
      </div>
    </div>
  );
}
