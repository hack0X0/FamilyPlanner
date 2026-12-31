"use client";

import { useEffect, useRef, useState } from "react";
import type { CalEvent, PlannerState } from "@/lib/types";
import { uid, logWeight, todayStr, monthStr, buildAlerts, tasksDueOn, daysUntil, fmtDate, parseDate, addDays, eventRange, eventOnDate } from "@/lib/store";
import type { SyncStatus } from "@/lib/store";
import {
  type Up, card, input, select, btn, ghostBtn, linkBtn, eyebrow, fmtTime, findMember,
  Icon, PageHeader, CardHeader, MemberPill, MemberChip, CheckCircle, IconButton, EditableText, MemberSelect, PlusButton, Badge, DueBadge,
} from "@/components/ui";
import { DoseList, dosesOn } from "@/components/doses";
import { SymptomsToday } from "@/components/symptoms";

const QUOTES = [
  "The secret of getting ahead is getting started.",
  "Small steps every day add up.",
  "Done is better than perfect.",
  "Slow progress is still progress.",
  "Rest is part of the plan.",
  "Do what you can, with what you have, where you are.",
  "A calm home starts with one small thing.",
];

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/** Dates (YYYY-MM-DD) of the current week, Monday first. */
function weekDates() {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => todayStr(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)));
}

/** Consecutive days done, counting back from today (or from yesterday if today isn't done yet). */
function streak(log: Record<string, boolean>) {
  const d = new Date();
  if (!log[todayStr(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (log[todayStr(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ---------- Shared lists (Today + Calendar) ---------- */

/** One hour after "HH:MM", capped at 23:59. */
export function plusHour(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h >= 23 ? "23:59" : `${String(h + 1).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}`;
}

type Range = { date: string; time: string; endDate: string; endTime: string; allDay?: boolean }; // endDate is inclusive for all-day ranges

/** Keeps a start/end pair sensible as the user edits it: an end time before the start rolls the end over to the next day. */
function nextRange(r: Range, k: "date" | "time" | "endDate" | "endTime", v: string): Range {
  const n = { ...r, [k]: v };
  if (k === "date" && v) {
    const shift = Math.round((parseDate(v).getTime() - parseDate(r.date).getTime()) / 86400000);
    n.endDate = addDays(r.endDate || r.date, shift);
  }
  if (!n.endDate || n.endDate < n.date) n.endDate = n.date;
  if (n.allDay) return n;
  if (k === "time" && n.endDate === n.date && n.endTime <= v) n.endTime = plusHour(v);
  if (k === "endTime" && n.endDate === n.date && v && v <= n.time) n.endDate = addDays(n.date, 1);
  if (k === "endDate" && n.endDate === n.date && n.endTime <= n.time) n.endTime = plusHour(n.time);
  return n;
}

const rangeToEvent = (r: Range) => r.allDay
  ? { date: r.date, time: "00:00", endTime: "00:00", endDate: addDays(r.endDate > r.date ? r.endDate : r.date, 1), allDay: true }
  : { date: r.date, time: r.time || "09:00", endTime: r.endTime || undefined, endDate: r.endDate && r.endDate !== r.date ? r.endDate : undefined, allDay: undefined };

/** The editable range for an event; all-day events show their last day rather than the midnight they end at. */
function rangeOf(e: CalEvent): Range {
  const { end } = eventRange(e);
  if (e.allDay) return { date: e.date, time: "09:00", endDate: addDays(todayStr(end), -1) < e.date ? e.date : addDays(todayStr(end), -1), endTime: "10:00", allDay: true };
  return { date: e.date, time: e.time, endDate: todayStr(end), endTime: `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}` };
}

const dayShort = (ds: string) => parseDate(ds).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

/** Start date + time → end date + time. */
function RangeFields({ r, set }: { r: Range; set: (r: Range) => void }) {
  const f = `${input} !w-auto min-w-0`;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 basis-full">
      <div className="flex items-center gap-2">
        <span className="text-xs text-dim w-9 shrink-0">Starts</span>
        <input type="date" aria-label="Start date" className={f} value={r.date} onChange={(x) => set(nextRange(r, "date", x.target.value))} />
        {!r.allDay && <input type="time" aria-label="Start time" className={f} value={r.time} onChange={(x) => set(nextRange(r, "time", x.target.value))} />}
      </div>
      <div className="flex items-center gap-2">
        <span className="text-xs text-dim w-9 shrink-0">Ends</span>
        <input type="date" aria-label="End date" min={r.date} className={f} value={r.endDate} onChange={(x) => set(nextRange(r, "endDate", x.target.value))} />
        {!r.allDay && <input type="time" aria-label="End time" className={f} value={r.endTime} onChange={(x) => set(nextRange(r, "endTime", x.target.value))} />}
      </div>
      <label className="flex items-center gap-1.5 text-sm text-ink cursor-pointer select-none">
        <input type="checkbox" checked={!!r.allDay} onChange={(x) => set({ ...r, allDay: x.target.checked })} />All day
      </label>
    </div>
  );
}

/** Location and notes inputs, shared by the editor and the add row. */
function DetailFields({ location, notes, set }: { location: string; notes: string; set: (d: { location: string; notes: string }) => void }) {
  return (
    <div className="flex flex-col gap-2 basis-full">
      <div className="relative">
        <Icon name="pin" className="w-4 h-4 text-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input aria-label="Location" placeholder="Location (address or place)" className={`${input} pl-9`} value={location} onChange={(x) => set({ location: x.target.value, notes })} />
      </div>
      <textarea aria-label="Notes" placeholder="Notes" rows={2} className={`${input} resize-y min-h-[64px]`} value={notes} onChange={(x) => set({ location, notes: x.target.value })} />
    </div>
  );
}

export const mapsUrl = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;

export function EventEditor({ s, up, e, onClose }: { s: PlannerState; up: Up; e: CalEvent; onClose: () => void }) {
  const [title, setTitle] = useState(e.title);
  const [memberId, setMemberId] = useState(e.memberId ?? "");
  const [det, setDet] = useState({ location: e.location ?? "", notes: e.notes ?? "" });
  const [r, setR] = useState<Range>(() => rangeOf(e));
  const save = () => {
    if (!title.trim()) return;
    up((p) => {
      const y = p.events.find((z) => z.id === e.id)!;
      Object.assign(y, { title: title.trim(), memberId: memberId || undefined, location: det.location.trim() || undefined, notes: det.notes.trim() || undefined }, rangeToEvent(r));
      return p;
    });
    onClose();
  };
  return (
    <div className="flex flex-wrap gap-2 py-3 border-b border-line last:border-0">
      <input autoFocus aria-label="Event title" className={`${input} basis-[200px] grow`} value={title} onChange={(x) => setTitle(x.target.value)}
        onKeyDown={(x) => { if (x.key === "Enter") save(); if (x.key === "Escape") onClose(); }} />
      <MemberSelect s={s} value={memberId} onChange={setMemberId} className="basis-[140px] grow-0 shrink-0" />
      <RangeFields r={r} set={setR} />
      <DetailFields location={det.location} notes={det.notes} set={setDet} />
      <div className="flex gap-2 basis-full">
        <button className={btn} onClick={save}>Save</button>
        <button className={ghostBtn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

export function EventList({ s, up, date, defaultTime = "09:00", initialEditId }: { s: PlannerState; up: Up; date: string; defaultTime?: string; initialEditId?: string }) {
  const [editId, setEditId] = useState<string | null>(initialEditId ?? null);
  const blank = (): Range => ({ date, time: defaultTime, endDate: defaultTime >= "23:00" ? addDays(date, 1) : date, endTime: defaultTime >= "23:00" ? "00:00" : plusHour(defaultTime) });
  const [r, setR] = useState<Range>(blank);
  const [ev, setEv] = useState({ title: "", memberId: "" });
  const [det, setDet] = useState({ location: "", notes: "" });
  const [more, setMore] = useState(false);
  const events = s.events.filter((x) => eventOnDate(x, date)).sort((a, b) => eventRange(a).start.getTime() - eventRange(b).start.getTime());
  const add = () => {
    if (!ev.title.trim()) return;
    up((p) => {
      p.events.push({ id: uid(), title: ev.title.trim(), memberId: ev.memberId || undefined, location: det.location.trim() || undefined, notes: det.notes.trim() || undefined, ...rangeToEvent(r) });
      return p;
    });
    setEv({ ...ev, title: "" }); setDet({ location: "", notes: "" });
  };
  return (
    <>
      {events.length === 0 && <p className="text-sm text-dim py-2">Nothing scheduled.</p>}
      <div>
        {events.map((e) => {
          if (editId === e.id) return <EventEditor key={e.id} s={s} up={up} e={e} onClose={() => setEditId(null)} />;
          const m = findMember(s, e.memberId);
          const { end } = eventRange(e);
          const endDs = todayStr(end), endHm = `${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`;
          return (
            <div key={e.id} className="flex items-start gap-3 py-3 border-b border-line last:border-0">
              <span className="w-1 self-stretch rounded-full shrink-0" style={{ background: m?.color ?? "#cfd4cd" }} />
              <span className="pt-0.5"><CheckCircle checked={!!e.done} label={e.done ? `Mark "${e.title}" not done` : `Mark "${e.title}" done`}
                onClick={() => up((p) => { const y = p.events.find((z) => z.id === e.id)!; y.done = !y.done; return p; })} /></span>
              <span className={`w-[88px] shrink-0 leading-tight pt-0.5 ${e.done ? "opacity-60" : ""}`}>
                {e.allDay ? (() => {
                  const lastDay = addDays(endDs, -1);
                  return <>
                    <span className="block text-sm text-accent-dark">All day</span>
                    {lastDay > e.date && <span className="block text-xs text-dim">{dayShort(e.date)} – {dayShort(lastDay)}</span>}
                  </>;
                })() : <>
                  <span className="block text-sm text-accent-dark">{e.date === date ? fmtTime(e.time) : <>from <span className="text-xs">{dayShort(e.date)}</span></>}</span>
                  {(e.endTime || endDs !== e.date) && <span className="block text-xs text-dim">to {endDs !== date ? `${dayShort(endDs)}, ` : ""}{fmtTime(endHm)}</span>}
                </>}
              </span>
              <span className="flex-1 min-w-0 pt-0.5">
                <span className={`block truncate text-sm ${e.done ? "line-through text-dim" : "text-ink"}`} title={e.title}>{e.title}</span>
                {m && <span className="mt-1 block"><MemberPill m={m} /></span>}
                {e.location && (
                  <a href={mapsUrl(e.location)} target="_blank" rel="noopener noreferrer" className="mt-0.5 flex items-center gap-1 text-xs text-dim hover:text-accent-dark min-w-0" title="Open in Google Maps">
                    <Icon name="pin" className="w-3.5 h-3.5 shrink-0" /><span className="truncate">{e.location}</span>
                  </a>
                )}
                {e.notes && <span className="mt-0.5 block text-xs text-dim whitespace-pre-line line-clamp-3">{e.notes}</span>}
              </span>
              <IconButton icon="pencil" label="Edit event" onClick={() => setEditId(e.id)} />
              <IconButton icon="trash" label="Delete event" onClick={() => up((p) => { p.events = p.events.filter((y) => y.id !== e.id); return p; })} />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <input className={`${input} basis-[180px] grow`} placeholder="Add an event…" value={ev.title} onChange={(e) => setEv({ ...ev, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
        <MemberSelect s={s} value={ev.memberId} onChange={(id) => setEv({ ...ev, memberId: id })} className="basis-[140px] grow-0 shrink-0" />
        <PlusButton label="Add event" onClick={add} />
        <RangeFields r={r} set={setR} />
        {more ? <DetailFields location={det.location} notes={det.notes} set={setDet} />
          : <button type="button" onClick={() => setMore(true)} className={`${linkBtn} inline-flex items-center gap-1`}><Icon name="plus" className="w-3.5 h-3.5" />Location &amp; notes</button>}
      </div>
    </>
  );
}

export function TaskList({ s, up, date, memberPicker, placeholder = "Add a task…", empty = "No tasks." }: { s: PlannerState; up: Up; date: string; memberPicker?: boolean; placeholder?: string; empty?: string }) {
  const [editId, setEditId] = useState<string | null>(null);
  const [task, setTask] = useState({ title: "", memberId: "" });
  const tasks = tasksDueOn(s, date);
  const add = () => {
    if (!task.title.trim()) return;
    up((p) => { p.tasks.push({ id: uid(), title: task.title.trim(), date, memberId: task.memberId || undefined, done: false }); return p; });
    setTask({ ...task, title: "" });
  };
  return (
    <>
      {tasks.length === 0 && <p className="text-sm text-dim py-2">{empty}</p>}
      <div>
        {tasks.map((x) => {
          const editing = editId === x.id;
          const who = findMember(s, x.memberId)?.name;
          return (
            <div key={x.id} className="flex items-center gap-3 py-2">
              <CheckCircle checked={x.done} label={`Mark "${x.title}" done`} onClick={() => up((p) => { const y = p.tasks.find((z) => z.id === x.id)!; y.done = !y.done; y.doneOn = y.done ? todayStr() : undefined; return p; })} />
              <div className="flex-1 min-w-0">
                <EditableText value={x.title} editing={editing} className={`text-sm ${x.done ? "line-through text-dim" : "text-ink"}`}
                  onDone={(v) => { if (v !== null && v.trim()) up((p) => { p.tasks.find((z) => z.id === x.id)!.title = v.trim(); return p; }); setEditId(null); }} />
                {!editing && (who || x.date < date || (x.done && x.doneOn)) && (
                  <div className="flex items-center gap-2 mt-0.5">
                    {x.date < date && !x.done && <DueBadge verb="Due" days={daysUntil(x.date)} />}
                    {x.done && (x.date < date || x.doneOn) && (
                      <span className="text-xs text-dim">
                        {x.date < date && `Added ${fmtDate(x.date)}`}{x.date < date && x.doneOn && " · "}{x.doneOn && `Closed ${fmtDate(x.doneOn)}`}
                      </span>
                    )}
                    {who && <p className="text-xs text-dim truncate">{who}</p>}
                  </div>
                )}
              </div>
              <IconButton icon="pencil" label="Edit task" active={editing} onClick={() => setEditId(editing ? null : x.id)} />
              <IconButton icon="trash" label="Delete task" onClick={() => up((p) => { p.tasks = p.tasks.filter((z) => z.id !== x.id); return p; })} />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <input className={`${input} basis-[150px] grow`} placeholder={placeholder} value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
        {memberPicker && <MemberSelect s={s} value={task.memberId} onChange={(id) => setTask({ ...task, memberId: id })} className="basis-[150px] grow-0 shrink-0" />}
        <PlusButton label="Add task" onClick={add} />
      </div>
    </>
  );
}

function Ring({ pct }: { pct: number }) {
  return (
    <div className="relative w-[120px] h-[120px] shrink-0" aria-label={`${pct}% of today done`}>
      <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
        <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e3ece6" strokeWidth="2.4" />
        {pct > 0 && <circle cx="18" cy="18" r="15.9" fill="none" stroke="#5f7a6b" strokeWidth="2.4" strokeLinecap="round" strokeDasharray={`${pct} 100`} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[28px] font-semibold text-ink leading-none">{pct}%</span>
        <span className="text-[9px] tracking-[0.14em] text-dim mt-1">TODAY</span>
      </div>
    </div>
  );
}

/* ---------- Today ---------- */

export function Dashboard({ s, up, go }: { s: PlannerState; up: Up; go: (tab: "calendar" | "medications" | "symptoms" | "family") => void }) {
  const t = todayStr();
  const week = weekDates();
  const [habit, setHabit] = useState("");
  const [editHabit, setEditHabit] = useState<string | null>(null);
  const [writingQuote, setWritingQuote] = useState(false);

  const dayTasks = tasksDueOn(s, t);
  const doses = dosesOn(s, t);
  const taken = doses.filter((d) => d.log?.status === "taken").length;
  const total = dayTasks.length + s.habits.length + doses.length;
  const done = dayTasks.filter((x) => x.done).length + s.habits.filter((h) => h.log[t]).length + taken;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const alerts = buildAlerts(s);
  const water = s.water[t] ?? 0;
  const goal = s.waterGoal ?? 8;
  const now = new Date();
  const dayOfYear = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000);
  const quote = s.quotes?.[t] || QUOTES[dayOfYear % QUOTES.length];
  const cheer = done === 0 ? "a fresh start." : done === total ? "all done, nice work!" : "keep going.";

  const addHabit = () => {
    if (!habit.trim()) return;
    up((p) => { p.habits.push({ id: uid(), name: habit.trim(), log: {} }); return p; });
    setHabit("");
  };

  return (
    <div>
      {!s.introDismissed && (
        <div className="bg-clay-soft border border-clay/15 rounded-2xl pl-4 pr-2 py-2.5 flex items-center gap-3 mb-6">
          <p className="text-sm text-ink flex-1">These are starter examples (including the example family) so you can see how it works — edit or delete anything to make it yours.</p>
          <IconButton icon="x" label="Dismiss" onClick={() => up((p) => { p.introDismissed = true; return p; })} />
        </div>
      )}

      <div className="flex items-center gap-6 mb-5">
        <div className="flex-1 min-w-0">
          <p className={eyebrow}>{now.toLocaleDateString(undefined, { weekday: "long" })}</p>
          <h1 className="font-serif text-[40px] md:text-[52px] leading-tight text-ink mt-1">
            {now.toLocaleDateString(undefined, { month: "long", day: "numeric" })}, <span className="text-dim">{now.getFullYear()}</span>
          </h1>
          <p className="text-sm text-dim mt-1">{done} of {total} tasks, habits &amp; doses done — {cheer}</p>
        </div>
        <Ring pct={pct} />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-5">
        {s.members.map((m) => <MemberChip key={m.id} m={m} role />)}
        <button className={`${linkBtn} ml-2`} onClick={() => go("family")}>Family info →</button>
      </div>

      {alerts.length > 0 && (
        <div className="bg-clay-soft border border-clay/15 rounded-2xl px-4 py-3 mb-6">
          <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.12em] uppercase text-clay">
            <Icon name="alert" className="w-3.5 h-3.5" />Coming up
          </p>
          <div className="mt-2 space-y-2">
            {alerts.map((a, i) => <p key={i} className="text-sm text-ink">{a.text}</p>)}
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <section className={card}>
          <CardHeader icon="clock" title="Today's schedule" />
          <EventList s={s} up={up} date={t} />
          <button className={`${linkBtn} mt-4`} onClick={() => go("calendar")}>Open calendar →</button>
        </section>

        <section className={card}>
          <CardHeader icon="check" title="Family tasks" />
          <TaskList s={s} up={up} date={t} memberPicker placeholder="Add a task for today…" empty="No tasks for today." />
        </section>

        <section className={card}>
          <CardHeader icon="pill" title="Medications today" right={`${taken}/${doses.length} taken`} />
          <DoseList s={s} up={up} date={t} empty="No doses due today." />
          <button className={`${linkBtn} mt-4`} onClick={() => go("medications")}>Open medication tracker →</button>
        </section>

        <SymptomsToday s={s} onOpen={() => go("symptoms")} />

        <section className={card}>
          <CardHeader icon="flame" title="Habits" />
          <div className="space-y-4">
            {s.habits.map((h) => {
              const editing = editHabit === h.id;
              const n = streak(h.log);
              const toggle = (ds: string) => up((p) => { const hh = p.habits.find((y) => y.id === h.id)!; hh.log[ds] = !hh.log[ds]; return p; });
              return (
                <div key={h.id}>
                  <div className="flex items-center gap-3">
                    <CheckCircle checked={!!h.log[t]} label={`Mark ${h.name} done today`} onClick={() => toggle(t)} />
                    <div className="min-w-0 flex-1 flex items-center gap-1">
                      <EditableText value={h.name} editing={editing} className="text-sm text-ink"
                        onDone={(v) => { if (v !== null && v.trim()) up((p) => { p.habits.find((y) => y.id === h.id)!.name = v.trim(); return p; }); setEditHabit(null); }} />
                      {!editing && <IconButton icon="pencil" label="Rename habit" onClick={() => setEditHabit(h.id)} />}
                    </div>
                    {n > 0 && <Badge tone="clay" icon="flame">{n}d</Badge>}
                    <IconButton icon="trash" label="Delete habit" onClick={() => up((p) => { p.habits = p.habits.filter((y) => y.id !== h.id); return p; })} />
                  </div>
                  <div className="flex gap-1.5 mt-2 pl-9">
                    {week.map((ds, i) => {
                      const isToday = ds === t, future = ds > t, on = !!h.log[ds];
                      const cls = on
                        ? `bg-accent text-white ${isToday ? "ring-2 ring-offset-1 ring-clay/50" : ""}`
                        : isToday ? "bg-clay-soft text-ink border-[1.5px] border-clay/50"
                        : future ? "bg-sand/60 text-stone-300" : "bg-sand text-dim hover:bg-accent-soft";
                      return (
                        <button key={ds} disabled={future} onClick={() => toggle(ds)} title={ds}
                          className={`w-7 h-7 rounded-full text-[10px] font-medium flex items-center justify-center transition-colors ${cls}`}>
                          {WEEK[i]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex gap-2 mt-5">
            <input className={input} placeholder="Add a habit…" value={habit} onChange={(e) => setHabit(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addHabit()} />
            <PlusButton label="Add habit" onClick={addHabit} />
          </div>
        </section>

        <section className={card}>
          <CardHeader icon="drops" title="Water" />
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: goal }).map((_, i) => (
              <button key={i} aria-label={`${i + 1} glasses`}
                onClick={() => up((p) => { p.water[t] = water === i + 1 ? i : i + 1; return p; })}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${i < water ? "bg-water text-white" : "bg-water-soft text-water hover:bg-water/30"}`}>
                <Icon name="drops" className="w-4 h-4" />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 mt-4 text-sm text-dim">
            <span>{water} of {goal} glasses</span>
            <label className="flex items-center gap-2 ml-1">Goal
              <input type="number" min={1} max={16} className="bg-sand rounded-lg px-2 py-1 w-14 outline-none text-ink" value={goal}
                onChange={(e) => up((p) => { p.waterGoal = Math.min(16, Math.max(1, Number(e.target.value) || 1)); return p; })} />
            </label>
            <button className={`${linkBtn} ml-1`} onClick={() => up((p) => { p.water[t] = 0; return p; })}>Reset</button>
          </div>
        </section>

        <section className={card}>
          <div className="flex gap-3">
            <Icon name="quote" className="w-5 h-5 text-clay/70 shrink-0 mt-1" />
            <div className="flex-1">
              {writingQuote ? (
                <input autoFocus className={`${input} font-serif italic text-lg`} defaultValue={s.quotes?.[t] ?? ""} placeholder={quote}
                  onBlur={(e) => { const v = e.target.value.trim(); up((p) => { p.quotes = { ...(p.quotes ?? {}), [t]: v }; return p; }); setWritingQuote(false); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setWritingQuote(false); }} />
              ) : (
                <p className="font-serif italic text-xl text-ink leading-snug">{quote}</p>
              )}
              <button className="text-xs text-dim hover:text-ink mt-3" onClick={() => setWritingQuote(true)}>
                {s.quotes?.[t] ? "Edit today's quote" : "Write your own for today"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------- Groceries ---------- */

export function Groceries({ s, up }: { s: PlannerState; up: Up }) {
  const [name, setName] = useState("");
  const cats = ["Produce", "Dairy", "Pantry", "Meat", "Frozen", "Other"] as const;
  const [cat, setCat] = useState<(typeof cats)[number]>("Produce");
  const left = s.groceries.filter((g) => !g.done).length;
  const add = () => { if (name.trim()) { up((p) => { p.groceries.push({ id: uid(), name: name.trim(), category: cat, qty: 1, done: false }); return p; }); setName(""); } };
  return (
    <div>
      <PageHeader title="Groceries" subtitle={`${left} item${left === 1 ? "" : "s"} left to buy`} />
      <section className={`${card} max-w-2xl`}>
        <div className="flex gap-2 mb-4">
          <input className={input} placeholder="Add an item…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <select className={`${select} basis-36 grow-0 shrink-0`} value={cat} onChange={(e) => setCat(e.target.value as typeof cat)}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          <PlusButton label="Add item" onClick={add} />
        </div>
        {s.groceries.length === 0 && <p className="text-sm text-dim">Your list is empty.</p>}
        {cats.map((c) => {
          const items = s.groceries.filter((g) => g.category === c);
          if (!items.length) return null;
          return (
            <div key={c} className="mb-3">
              <p className={eyebrow}>{c}</p>
              {items.map((g) => (
                <div key={g.id} className="flex items-center gap-3 py-1.5">
                  <CheckCircle checked={g.done} label={`Got ${g.name}`} onClick={() => up((p) => { p.groceries.find((x) => x.id === g.id)!.done = !g.done; return p; })} />
                  <span className={`flex-1 text-sm ${g.done ? "line-through text-dim" : "text-ink"}`}>{g.name}{g.qty > 1 ? ` ×${g.qty}` : ""}</span>
                  <IconButton icon="trash" label="Remove" onClick={() => up((p) => { p.groceries = p.groceries.filter((x) => x.id !== g.id); return p; })} />
                </div>
              ))}
            </div>
          );
        })}
        {s.groceries.some((g) => g.done) && (
          <button className={linkBtn} onClick={() => up((p) => { p.groceries = p.groceries.filter((g) => !g.done); return p; })}>Clear checked</button>
        )}
      </section>
    </div>
  );
}

/* ---------- Self-Care ---------- */

export function SelfCare({ s, up }: { s: PlannerState; up: Up }) {
  const t = todayStr();
  const [label, setLabel] = useState("");
  const [period, setPeriod] = useState<"morning" | "night">("morning");
  const add = () => { if (label.trim()) { up((p) => { p.routines.push({ id: uid(), label: label.trim(), period, log: {} }); return p; }); setLabel(""); } };
  return (
    <div>
      <PageHeader title="Self-Care" subtitle="Routines and weigh-ins for the whole family." />
      <div className="grid md:grid-cols-2 gap-5">
        {(["morning", "night"] as const).map((per) => (
          <section key={per} className={card}>
            <CardHeader icon={per === "morning" ? "sun" : "heart"} title={per === "morning" ? "Morning routine" : "Night routine"} />
            {s.routines.filter((r) => r.period === per).length === 0 && <p className="text-sm text-dim">Nothing here yet.</p>}
            {s.routines.filter((r) => r.period === per).map((r) => (
              <div key={r.id} className="flex items-center gap-3 py-1.5">
                <CheckCircle checked={!!r.log[t]} label={`Done: ${r.label}`} onClick={() => up((p) => { const rr = p.routines.find((x) => x.id === r.id)!; rr.log[t] = !rr.log[t]; return p; })} />
                <span className={`flex-1 text-sm ${r.log[t] ? "line-through text-dim" : "text-ink"}`}>{r.label}</span>
                <IconButton icon="trash" label="Remove" onClick={() => up((p) => { p.routines = p.routines.filter((x) => x.id !== r.id); return p; })} />
              </div>
            ))}
          </section>
        ))}
        <section className={`${card} md:col-span-2 flex gap-2`}>
          <input className={input} placeholder="New routine item…" value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <select className={`${select} basis-36 grow-0 shrink-0`} value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            <option value="morning">Morning</option><option value="night">Night</option>
          </select>
          <PlusButton label="Add routine item" onClick={add} />
        </section>
        <WeightTracker s={s} up={up} />
      </div>
    </div>
  );
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Gridline values for the y axis: a "nice" step (1, 2, 2.5, 5 × 10ⁿ) giving about five lines around [min, max]. */
function weightTicks(min: number, max: number) {
  const raw = Math.max(max - min, 1) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw)!;
  const lo = Math.floor(min / step) * step - step, hi = Math.ceil(max / step) * step + step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(round1(v));
  return ticks;
}

/** A member's last weigh-ins as a line: evenly spaced points, each labelled with its value, dates underneath. */
function WeightChart({ points, max = 10 }: { points: { date: string; weight: number }[]; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (points.length < 2) return <div ref={ref} />;

  const shown = points.slice(-max);
  const ticks = weightTicks(Math.min(...shown.map((p) => p.weight)), Math.max(...shown.map((p) => p.weight)));
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const H = 240, left = 40, right = 24, top = 16, bottom = 32;
  const x = (i: number) => left + 12 + (i / (shown.length - 1)) * (W - left - right - 24);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const line = shown.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.weight).toFixed(1)}`).join(" ");
  // Skip date labels when they would overlap (about 44px each).
  const every = Math.ceil(shown.length / Math.max(1, Math.floor((W - left - right) / 44)));
  const md = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;

  return (
    <div ref={ref} className="mb-3 overflow-hidden">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label="Weight over time">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={W - right + 8} y1={y(t)} y2={y(t)} className="stroke-line" strokeDasharray="3 4" />
            <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" className="fill-dim text-[11px]">{t}</text>
          </g>
        ))}
        <path d={line} fill="none" className="stroke-accent" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        {shown.map((p, i) => (
          <g key={p.date}>
            <circle cx={x(i)} cy={y(p.weight)} r={5} className="fill-white stroke-accent" strokeWidth={2.5} />
            <text x={x(i)} y={y(p.weight) - 12} textAnchor="middle" className="fill-ink text-[11px] font-medium">{p.weight}</text>
            {(shown.length - 1 - i) % every === 0 && (
              <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-dim text-[11px]">{md(p.date)}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function WeightTracker({ s, up }: { s: PlannerState; up: Up }) {
  const weights = s.weights ?? [];
  const unit = s.weightUnit ?? "lb";
  const [memberId, setMemberId] = useState(() => weights[0]?.memberId ?? s.members[0]?.id ?? "");
  const [date, setDate] = useState(todayStr());
  const [value, setValue] = useState("");
  const [showAll, setShowAll] = useState(false);
  const m = findMember(s, memberId);
  const mine = weights.filter((w) => w.memberId === memberId).sort((a, b) => a.date.localeCompare(b.date));
  const latest = mine[mine.length - 1], prev = mine[mine.length - 2];
  const monthAgo = [...mine].reverse().find((w) => w.date <= addDays(todayStr(), -30)) ?? mine[0];
  const delta = (a?: { weight: number }, b?: { weight: number }) => {
    if (!a || !b || a === b) return "—";
    const d = round1(a.weight - b.weight);
    return `${d > 0 ? "+" : ""}${d} ${unit}`;
  };

  const add = () => {
    const n = parseFloat(value);
    if (!memberId || !(n > 0)) return;
    up((p) => logWeight(p, memberId, date || todayStr(), n));
    setValue("");
  };
  const setUnit = (u: "lb" | "kg") => {
    if (u === unit) return;
    const f = u === "kg" ? 0.45359237 : 1 / 0.45359237;
    up((p) => { p.weightUnit = u; (p.weights ?? []).forEach((w) => { w.weight = round1(w.weight * f); }); return p; });
  };

  const unitToggle = (
    <div className="flex rounded-full border border-line overflow-hidden text-xs">
      {(["lb", "kg"] as const).map((u) => (
        <button key={u} onClick={() => setUnit(u)} className={`px-2.5 py-1 ${u === unit ? "bg-accent-soft text-accent-dark" : "text-dim hover:text-ink"}`}>{u}</button>
      ))}
    </div>
  );
  const history = [...mine].reverse();

  return (
    <section className={`${card} md:col-span-2`}>
      <CardHeader icon="gauge" title="Weight" right={unitToggle} />
      <p className="text-xs text-dim -mt-2 mb-3">
        Quick entry: <a href="/weigh" className="text-accent-dark underline">/weigh</a> opens just the weigh-in form. Bookmark it or add it to your phone&apos;s home screen.
      </p>
      {s.members.length === 0 ? (
        <p className="text-sm text-dim">Add family members on the Family page to track weight.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {s.members.map((mm) => <MemberChip key={mm.id} m={mm} active={mm.id === memberId} onClick={() => setMemberId(mm.id)} />)}
          </div>
          <div className="flex flex-wrap gap-2 mb-4">
            <input type="date" className={`${input} basis-[150px] grow-0`} value={date} onChange={(e) => setDate(e.target.value)} />
            <input type="number" inputMode="decimal" step="0.1" min="0" className={`${input} basis-[120px] grow`} placeholder={`Weight (${unit})`} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
            <PlusButton label="Log weight" onClick={add} />
          </div>
          {mine.length === 0 ? (
            <p className="text-sm text-dim">No weigh-ins for {m?.name.split(" ")[0] ?? "this person"} yet.</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div><p className={eyebrow}>Latest</p><p className="text-lg text-ink">{latest.weight} <span className="text-sm text-dim">{unit}</span></p></div>
                <div><p className={eyebrow}>Since last</p><p className="text-lg text-ink">{delta(latest, prev)}</p></div>
                <div><p className={eyebrow}>30 days</p><p className="text-lg text-ink">{delta(latest, monthAgo)}</p></div>
              </div>
              <WeightChart points={mine} />
              {(showAll ? history : history.slice(0, 5)).map((w) => (
                <div key={w.id} className="flex items-center gap-3 py-1.5 border-b border-line last:border-0">
                  <span className="w-28 shrink-0 text-sm text-accent-dark">{parseDate(w.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
                  <span className="flex-1 text-sm text-ink">{w.weight} {unit}</span>
                  <IconButton icon="trash" label="Delete" onClick={() => up((p) => { p.weights = (p.weights ?? []).filter((x) => x.id !== w.id); return p; })} />
                </div>
              ))}
              {history.length > 5 && <button className={`${linkBtn} mt-2`} onClick={() => setShowAll(!showAll)}>{showAll ? "Show less" : `Show all ${history.length}`}</button>}
            </>
          )}
        </>
      )}
    </section>
  );
}

/* ---------- Workouts ---------- */

export function Workouts({ s, up }: { s: PlannerState; up: Up }) {
  const [form, setForm] = useState({ date: todayStr(), type: "Upper Body", exercise: "", sets: "3", reps: "10" });
  const sorted = [...s.workouts].sort((a, b) => b.date.localeCompare(a.date));
  const add = () => {
    if (!form.exercise.trim()) return;
    const { date, ...rest } = form;
    up((p) => { p.workouts.push({ id: uid(), date: date || todayStr(), ...rest, done: false }); return p; });
    setForm({ ...form, exercise: "" });
  };
  return (
    <div>
      <PageHeader title="Workouts" subtitle={`${s.workouts.filter((w) => w.done).length} of ${s.workouts.length} logged sessions done`} />
      <section className={card}>
        <div className="flex flex-wrap gap-2 mb-4">
          <input type="date" className={`${input} basis-[150px] grow-0`} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          <input className={`${input} basis-[140px] grow`} placeholder="Type (e.g. Cardio)" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} />
          <input className={`${input} basis-[160px] grow`} placeholder="Exercise" value={form.exercise} onChange={(e) => setForm({ ...form, exercise: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
          <input className={`${input} basis-[64px] grow-0`} placeholder="Sets" value={form.sets} onChange={(e) => setForm({ ...form, sets: e.target.value })} />
          <input className={`${input} basis-[64px] grow-0`} placeholder="Reps" value={form.reps} onChange={(e) => setForm({ ...form, reps: e.target.value })} />
          <PlusButton label="Add workout" onClick={add} />
        </div>
        {sorted.length === 0 && <p className="text-sm text-dim">No workouts logged yet.</p>}
        {sorted.map((w) => (
          <div key={w.id} className="flex items-center gap-3 py-2 border-b border-line last:border-0">
            <CheckCircle checked={w.done} label={`Done: ${w.exercise}`} onClick={() => up((p) => { p.workouts.find((x) => x.id === w.id)!.done = !w.done; return p; })} />
            <span className="w-28 shrink-0 text-sm text-accent-dark">{parseDate(w.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
            <span className="flex-1 text-sm text-ink">{w.exercise} <span className="text-dim">· {w.type} · {w.sets}×{w.reps}</span></span>
            <IconButton icon="trash" label="Delete" onClick={() => up((p) => { p.workouts = p.workouts.filter((x) => x.id !== w.id); return p; })} />
          </div>
        ))}
      </section>
    </div>
  );
}

/* ---------- Notes ---------- */

export function Notes({ s, up }: { s: PlannerState; up: Up }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const list = s.notes.filter((n) => (n.title + n.body).toLowerCase().includes(q.toLowerCase()));
  const active = s.notes.find((n) => n.id === sel) ?? list[0];
  return (
    <div>
      <PageHeader title="Notes" right={
        <button className={btn} onClick={() => { const id = uid(); up((p) => { p.notes.unshift({ id, title: "", body: "", updatedAt: todayStr() }); return p; }); setSel(id); }}>New note</button>
      } />
      <div className="grid md:grid-cols-3 gap-5">
        <section className={card}>
          <input className={`${input} mb-3`} placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
          {list.map((n) => (
            <button key={n.id} onClick={() => setSel(n.id)} className={`block w-full text-left text-sm py-2 px-3 rounded-xl ${active?.id === n.id ? "bg-accent-soft text-accent-dark" : "hover:bg-sand"}`}>{n.title || "Untitled"}</button>
          ))}
        </section>
        <section className={`${card} md:col-span-2`}>
          {active ? (
            <>
              <input className="w-full font-serif text-2xl outline-none mb-2 placeholder:text-dim/60" placeholder="Title" value={active.title} onChange={(e) => up((p) => { p.notes.find((x) => x.id === active.id)!.title = e.target.value; return p; })} />
              <textarea className="w-full h-72 outline-none text-sm resize-none placeholder:text-dim/60" placeholder="Write…" value={active.body} onChange={(e) => up((p) => { const n = p.notes.find((x) => x.id === active.id)!; n.body = e.target.value; n.updatedAt = todayStr(); return p; })} />
              <button className="text-sm text-danger" onClick={() => up((p) => { p.notes = p.notes.filter((x) => x.id !== active.id); return p; })}>Delete note</button>
            </>
          ) : <p className="text-sm text-dim">No notes yet.</p>}
        </section>
      </div>
    </div>
  );
}

/* ---------- Money ---------- */

export function Money({ s, up }: { s: PlannerState; up: Up }) {
  const mk = monthStr();
  const [bill, setBill] = useState({ name: "", amount: "", dueDay: "1" });
  const [exp, setExp] = useState({ label: "", amount: "", category: "Food" });
  const billsTotal = s.bills.reduce((a, b) => a + b.amount, 0);
  const expTotal = s.expenses.filter((e) => e.date.startsWith(mk)).reduce((a, e) => a + e.amount, 0);
  const spent = billsTotal + expTotal;
  const pct = s.income > 0 ? Math.min(100, Math.round((spent / s.income) * 100)) : 0;
  return (
    <div>
      <PageHeader title="Money" subtitle={new Date().toLocaleDateString(undefined, { month: "long", year: "numeric" })} />
      <div className="space-y-5">
        <section className={card}>
          <label className="flex items-center gap-2 text-sm text-dim">Monthly income $
            <input type="number" className="bg-sand rounded-lg px-2 py-1 w-32 outline-none text-ink" value={s.income || ""} onChange={(e) => up((p) => { p.income = Number(e.target.value) || 0; return p; })} />
          </label>
          <div className="mt-4 h-2.5 bg-accent-soft rounded-full overflow-hidden"><div className="h-full bg-accent rounded-full" style={{ width: `${pct}%` }} /></div>
          <p className="text-sm text-dim mt-2">Spent <span className="text-ink">${spent.toFixed(2)}</span> of ${s.income.toFixed(2)} ({pct}%) — bills ${billsTotal.toFixed(2)} + expenses ${expTotal.toFixed(2)}</p>
        </section>
        <div className="grid md:grid-cols-2 gap-5">
          <section className={card}>
            <CardHeader icon="calendar" title="Monthly bills" />
            {s.bills.map((b) => (
              <div key={b.id} className="flex items-center gap-3 py-2">
                <CheckCircle checked={b.paidMonths.includes(mk)} label={`Paid ${b.name}`} onClick={() => up((p) => { const bb = p.bills.find((x) => x.id === b.id)!; bb.paidMonths = bb.paidMonths.includes(mk) ? bb.paidMonths.filter((x) => x !== mk) : [...bb.paidMonths, mk]; return p; })} />
                <span className="flex-1 text-sm text-ink">{b.name} <span className="text-dim">· due day {b.dueDay}</span></span>
                <span className="text-sm text-ink">${b.amount.toFixed(2)}</span>
                <IconButton icon="trash" label="Delete bill" onClick={() => up((p) => { p.bills = p.bills.filter((x) => x.id !== b.id); return p; })} />
              </div>
            ))}
            <div className="flex flex-wrap gap-2 mt-3">
              <input className={`${input} basis-[140px] grow`} placeholder="Bill name" value={bill.name} onChange={(e) => setBill({ ...bill, name: e.target.value })} />
              <input type="number" className={`${input} basis-[80px] grow-0`} placeholder="$" value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value })} />
              <input type="number" className={`${input} basis-[64px] grow-0`} placeholder="Day" value={bill.dueDay} onChange={(e) => setBill({ ...bill, dueDay: e.target.value })} />
              <PlusButton label="Add bill" onClick={() => { if (bill.name.trim()) { up((p) => { p.bills.push({ id: uid(), name: bill.name.trim(), amount: Number(bill.amount) || 0, dueDay: Number(bill.dueDay) || 1, paidMonths: [] }); return p; }); setBill({ name: "", amount: "", dueDay: "1" }); } }} />
            </div>
          </section>
          <section className={card}>
            <CardHeader icon="wallet" title="Expenses this month" />
            {s.expenses.filter((e) => e.date.startsWith(mk)).length === 0 && <p className="text-sm text-dim py-2">No expenses yet.</p>}
            {s.expenses.filter((e) => e.date.startsWith(mk)).map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-2">
                <span className="w-16 text-sm text-accent-dark">{parseDate(e.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                <span className="flex-1 text-sm text-ink">{e.label} <span className="text-dim">· {e.category}</span></span>
                <span className="text-sm text-ink">${e.amount.toFixed(2)}</span>
                <IconButton icon="trash" label="Delete expense" onClick={() => up((p) => { p.expenses = p.expenses.filter((x) => x.id !== e.id); return p; })} />
              </div>
            ))}
            <div className="flex flex-wrap gap-2 mt-3">
              <input className={`${input} basis-[140px] grow`} placeholder="Expense" value={exp.label} onChange={(e) => setExp({ ...exp, label: e.target.value })} />
              <input type="number" className={`${input} basis-[80px] grow-0`} placeholder="$" value={exp.amount} onChange={(e) => setExp({ ...exp, amount: e.target.value })} />
              <PlusButton label="Add expense" onClick={() => { if (exp.label.trim()) { up((p) => { p.expenses.push({ id: uid(), label: exp.label.trim(), amount: Number(exp.amount) || 0, category: exp.category, date: todayStr() }); return p; }); setExp({ ...exp, label: "", amount: "" }); } }} />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ---------- Settings ---------- */

const SYNC_TEXT: Record<SyncStatus, string> = {
  loading: "Connecting…",
  local: "Everything saves on this device automatically. Keep a backup file in case you clear your browser.",
  saving: "Saving to the family database…",
  saved: "Saved to the family database, and shared with every device that opens this planner. A copy is also kept on this device.",
  offline: "Can't reach the server right now. Changes are kept on this device and will be saved when it's back.",
  conflict: "Another device saved changes first, so their version was loaded. Your previous copy is backed up on this device.",
  error: "The server couldn't save your last change. It's kept on this device; try again later or export a backup.",
};

export function Settings({ onExport, onImport, onReset, onSignOut, sync = "local" }: { onExport: () => void; onImport: (f: File) => void; onReset: () => void; onSignOut: () => void; sync?: SyncStatus }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [hasLogin, setHasLogin] = useState(false);
  useEffect(() => {
    fetch("/api/login", { cache: "no-store" }).then((r) => r.json()).then((d) => setHasLogin(!!d.enabled)).catch(() => { /* offline */ });
  }, []);
  const item = "flex items-center gap-3 w-full text-left text-sm px-3 py-3 rounded-xl hover:bg-sand transition-colors";
  return (
    <div className="max-w-xl">
      <PageHeader title="Settings" />
      <section className={card}>
        <CardHeader icon="settings" title="Your data" />
        <p className={`text-sm mb-3 ${sync === "error" || sync === "conflict" ? "text-danger" : "text-dim"}`}>{SYNC_TEXT[sync]}</p>
        <button className={item} onClick={onExport}><Icon name="download" className="w-4 h-4 text-accent" />Export backup (JSON)</button>
        <button className={item} onClick={() => fileRef.current?.click()}><Icon name="upload" className="w-4 h-4 text-accent" />Import backup</button>
        <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
        <button className={`${item} text-danger`} onClick={() => { if (confirm(sync === "local" ? "Replace everything with the sample planner? Export a backup first if you want to keep your data." : "Replace everything with the sample planner, for every device that uses it? Export a backup first if you want to keep your data.")) onReset(); }}>
          <Icon name="refresh" className="w-4 h-4" />Reset to sample data
        </button>
      </section>
      {hasLogin && (
        <section className={`${card} mt-4`}>
          <CardHeader icon="shield" title="Account" />
          <button className={item} onClick={onSignOut}><Icon name="logout" className="w-4 h-4 text-accent" />Sign out</button>
        </section>
      )}
    </div>
  );
}
