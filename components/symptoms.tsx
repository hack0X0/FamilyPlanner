"use client";

import { useState } from "react";
import type { PlannerState, SymptomEntry } from "@/lib/types";
import { uid, todayStr, addDays, dateAt, parseDate } from "@/lib/store";
import {
  COMMON, LEVELS, METHODS, SOURCES, TEMP_F, WARNING_SIGNS, feverLabel, fmtTemp, guidanceFor, isFever, isTooCold, isWarning, recentSymptoms, symptomsOf, timelineDays, toF,
  type Guidance, type TempUnit,
} from "@/lib/symptoms";
import { type Up, card, input, select, btn, pillBtn, ghostBtn, linkBtn, eyebrow, lbl, fmtTime, findMember, firstName, Icon, PageHeader, CardHeader, Field, MemberChip, MemberPill, IconButton, Badge } from "@/components/ui";

const nowTime = () => new Date().toTimeString().slice(0, 5);
const chip = (on: boolean, warn = false) =>
  `rounded-full border px-3 py-1.5 text-sm transition-colors ${on ? (warn ? "bg-danger border-danger text-white" : "bg-accent border-accent text-white") : `bg-white border-line text-ink ${warn ? "hover:border-danger/40" : "hover:border-accent/40"}`}`;

/* ---------- Timeline ---------- */

function describe(e: SymptomEntry, unit: TempUnit) {
  if (e.kind === "temperature") {
    const fever = isFever(e) || isTooCold(e);
    return { title: `${fmtTemp(e.tempF ?? 0, unit)} ${feverLabel(e)}`, dot: fever ? "bg-danger" : "bg-accent", text: fever ? "text-danger" : "text-accent-dark", detail: [e.method, e.note] };
  }
  if (e.kind === "medicine") return { title: `Gave ${e.name}`, dot: "bg-water", text: "text-ink", detail: [e.note] };
  if (e.kind === "clear") return { title: "No symptoms", dot: "bg-accent", text: "text-ink", detail: [e.note] };
  const warn = isWarning(e);
  return { title: e.name ?? "Symptom", dot: warn ? "bg-danger" : "bg-clay", text: warn ? "text-danger" : "text-ink", detail: [e.severity && e.severity[0].toUpperCase() + e.severity.slice(1), e.note] };
}

function Timeline({ entries, s, showMember, onDelete }: { entries: SymptomEntry[]; s: PlannerState; showMember?: boolean; onDelete?: (e: SymptomEntry) => void }) {
  const t = todayStr();
  const heading = (ds: string) =>
    ds === t ? "Today" : ds === addDays(t, -1) ? "Yesterday" : parseDate(ds).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return (
    <div className="space-y-4">
      {timelineDays(entries).map((day) => (
        <div key={day.date}>
          <p className={`${eyebrow} mb-2`}>{heading(day.date)}</p>
          <ol className="relative before:absolute before:left-[5px] before:top-3 before:bottom-3 before:w-px before:bg-line">
            {day.moments.map((moment) => (
              <li key={moment[0].id} className="flex items-start gap-3 py-1.5">
                <div className="flex-1 min-w-0 space-y-1">
                  {moment.map((e) => {
                    const d = describe(e, s.tempUnit ?? "F");
                    return (
                      <div key={e.id} className="flex items-start gap-3">
                        <span className={`relative w-[11px] h-[11px] mt-[5px] rounded-full shrink-0 ring-2 ring-white ${d.dot}`} />
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm break-words ${d.text} ${e.kind === "temperature" ? "font-medium" : ""}`}>{d.title}</p>
                          {d.detail.some(Boolean) && <p className="text-xs text-dim break-words">{d.detail.filter(Boolean).join(" · ")}</p>}
                        </div>
                        {onDelete && <IconButton icon="trash" label={`Delete ${d.title}`} onClick={() => onDelete(e)} />}
                      </div>
                    );
                  })}
                </div>
                {showMember && <MemberPill m={findMember(s, moment[0].memberId)} />}
                <span className="w-[68px] shrink-0 text-right text-xs text-dim mt-0.5">{fmtTime(moment[0].time)}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}

/* ---------- Guidance ---------- */

const LEVEL_COLOR = ["bg-accent", "bg-clay/50", "bg-clay", "bg-danger"];

function GuidanceCard({ g, s, memberId }: { g: Guidance; s: PlannerState; memberId: string }) {
  const doctor = s.infos.find((i) => i.category === "Doctor" && i.memberId === memberId);
  const phone = doctor?.detail.replace(/[^\d+]/g, "") ?? "";
  return (
    <section className={card} aria-label="Guidance">
      <p className={eyebrow}>Guidance</p>
      <h2 className="font-serif text-2xl text-ink mt-1">{g.title}</h2>
      <p className={`text-sm mt-1 mb-4 ${g.level >= 2 ? "text-danger font-medium" : "text-ink"}`}>{g.text}</p>
      <div className="grid grid-cols-4 gap-1" role="img" aria-label={`Level ${g.level + 1} of 4: ${LEVELS[g.level]}`}>
        {LEVELS.map((name, i) => (
          <div key={name} className="text-center">
            <div className={`h-2 ${i === 0 ? "rounded-l-full" : i === 3 ? "rounded-r-full" : ""} ${LEVEL_COLOR[i]} ${i === g.level ? "" : "opacity-30"}`} />
            <p className={`text-[11px] mt-1.5 ${i === g.level ? "text-ink font-medium" : "text-dim"}`}>{name}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-4">{g.reasons.map((r) => <Badge key={r}>{r}</Badge>)}</div>
      {doctor && g.level > 0 && g.level < 3 && (
        <p className="text-sm text-ink mt-4 flex items-center gap-2">
          <Icon name="phone" className="w-4 h-4 text-accent" />{doctor.label}: {phone.length >= 7 ? <a className={linkBtn} href={`tel:${phone}`}>{doctor.detail}</a> : doctor.detail}
        </p>
      )}
      {g.ageUnknown && <p className="text-sm text-danger mt-4">No birth date is set for this person. For a baby under 3 months, call the doctor right away for any fever.</p>}
      <p className="text-xs text-dim mt-4">
        Based only on what was logged in the last 24 hours. General information, not medical advice: call sooner for a baby, a long-term illness or a weak immune system, or whenever you&apos;re worried. From{" "}
        {SOURCES.map((x, i) => <span key={x.url}>{i > 0 && ", "}<a className="underline" href={x.url} target="_blank" rel="noreferrer">{x.name}</a></span>)}.
      </p>
    </section>
  );
}

/* ---------- Logging ---------- */

type Kind = SymptomEntry["kind"];
const KINDS: { id: Kind; label: string }[] = [{ id: "symptom", label: "Symptoms" }, { id: "temperature", label: "Temperature" }, { id: "medicine", label: "Medicine" }, { id: "clear", label: "No symptoms" }];

function LogForm({ s, up, memberId, onClose }: { s: PlannerState; up: Up; memberId: string; onClose: () => void }) {
  const unit = s.tempUnit ?? "F";
  const [kind, setKind] = useState<Kind>("symptom");
  const [when, setWhen] = useState<{ date: string; time: string } | null>(null); // null = now
  const [picked, setPicked] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [severity, setSeverity] = useState("");
  const [temp, setTemp] = useState("");
  const [method, setMethod] = useState("Ear");
  const [medicine, setMedicine] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const toggle = (name: string) => setPicked((l) => (l.includes(name) ? l.filter((x) => x !== name) : [...l, name]));
  const save = () => {
    const at = when ?? { date: todayStr(), time: nowTime() };
    if (!at.date || !at.time) return setError("Choose a date and time.");
    if (dateAt(at.date, at.time) > new Date()) return setError("That time is in the future.");
    let items: Partial<SymptomEntry>[];
    if (kind === "symptom") {
      const names = [...picked, other.trim()].filter((x, i, all) => x && all.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
      if (!names.length) return setError("Choose or type a symptom.");
      items = names.map((name) => ({ name, severity: (severity || undefined) as SymptomEntry["severity"] }));
    } else if (kind === "temperature") {
      const tempF = toF(parseFloat(temp), unit);
      if (!(tempF >= TEMP_F.min && tempF <= TEMP_F.max)) return setError(`Enter a temperature in °${unit}, such as ${fmtTemp(98.6, unit)}.`);
      items = [{ tempF, method: method as SymptomEntry["method"] }];
    } else if (kind === "medicine") {
      if (!medicine.trim()) return setError("Type the medicine's name.");
      items = [{ name: medicine.trim() }];
    } else items = [{}];

    up((p) => {
      (p.symptoms ??= []).push(...items.map((x) => ({ id: uid(), memberId, ...at, kind, ...x, note: note.trim() || undefined })));
      return p;
    });
    onClose();
  };

  return (
    <section className={card}>
      <CardHeader icon="plus" title={`Log for ${firstName(findMember(s, memberId))}`} />
      <div className="flex flex-wrap gap-2 mb-4">
        {KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} className={chip(kind === k.id)} onClick={() => { setKind(k.id); setError(""); }}>{k.label}</button>)}
      </div>

      {kind === "symptom" && (
        <div className="space-y-4 mb-4">
          <div className="flex flex-wrap gap-2">{COMMON.map((x) => <button key={x} aria-pressed={picked.includes(x)} className={chip(picked.includes(x))} onClick={() => toggle(x)}>{x}</button>)}</div>
          <div>
            <p className={`${lbl} !text-danger`}>Warning signs</p>
            <div className="flex flex-wrap gap-2">{WARNING_SIGNS.map((x) => <button key={x} aria-pressed={picked.includes(x)} className={chip(picked.includes(x), true)} onClick={() => toggle(x)}>{x}</button>)}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input className={`${input} basis-[160px] grow`} aria-label="Another symptom" placeholder="Another symptom" value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
            <select className={`${select} basis-[150px] grow-0`} aria-label="How bad" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="">How bad?</option><option value="mild">Mild</option><option value="moderate">Moderate</option><option value="severe">Severe</option>
            </select>
          </div>
        </div>
      )}
      {kind === "temperature" && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <input type="number" inputMode="decimal" step="0.1" className={`${input} basis-[120px] grow`} aria-label={`Temperature in °${unit}`} placeholder={fmtTemp(98.6, unit)} value={temp} onChange={(e) => setTemp(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
          <div className="flex rounded-full border border-line overflow-hidden text-xs">
            {(["F", "C"] as const).map((u) => <button key={u} aria-pressed={u === unit} onClick={() => up((p) => { p.tempUnit = u; return p; })} className={`px-2.5 py-1 ${u === unit ? "bg-accent-soft text-accent-dark" : "text-dim hover:text-ink"}`}>°{u}</button>)}
          </div>
          <select className={`${select} basis-[130px] grow-0`} aria-label="How it was taken" value={method} onChange={(e) => setMethod(e.target.value)}>{METHODS.map((x) => <option key={x}>{x}</option>)}</select>
        </div>
      )}
      {kind === "medicine" && (
        <div className="mb-4">
          <input className={input} list="symptom-medicines" aria-label="Medicine" placeholder="Medicine, e.g. Children's Tylenol" value={medicine} onChange={(e) => setMedicine(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
          <datalist id="symptom-medicines">
            {Array.from(new Set([...s.medications.filter((m) => m.memberId === memberId).map((m) => m.name), ...(s.symptoms ?? []).filter((e) => e.kind === "medicine").map((e) => e.name!)])).map((x) => <option key={x} value={x} />)}
          </datalist>
        </div>
      )}

      <Field label={kind === "medicine" ? "Dose or note" : "Note"} className="mb-3">
        <input className={input} placeholder={kind === "medicine" ? "e.g. 5 ml" : "Optional"} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {when ? (
          <>
            <input type="date" aria-label="Date" max={todayStr()} className={`${input} basis-[150px] grow-0`} value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} />
            <input type="time" aria-label="Time" className={`${input} basis-[120px] grow-0`} value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} />
            <button className={linkBtn} onClick={() => setWhen(null)}>Now</button>
          </>
        ) : (
          <button className={linkBtn} onClick={() => setWhen({ date: todayStr(), time: nowTime() })}>Now · change time</button>
        )}
        <button className={`${ghostBtn} ml-auto`} onClick={onClose}>Cancel</button>
        <button className={btn} onClick={save}>Log</button>
      </div>
      {error && <p role="alert" className="text-sm text-danger mt-3">{error}</p>}
    </section>
  );
}

/* ---------- Page and Today card ---------- */

const FIRST = 20;

/** Opens on everyone's timeline. Choosing a person shows theirs with the guidance, and "Log symptom" opens the form. */
export function Symptoms({ s, up }: { s: PlannerState; up: Up }) {
  const [who, setWho] = useState("");
  const [logging, setLogging] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const member = findMember(s, who);
  const entries = symptomsOf(s, member?.id).filter((e) => findMember(s, e.memberId));
  const g = member && guidanceFor(s, member.id);
  const choose = (id: string) => { setWho(id); setLogging(false); setShowAll(false); };

  if (!s.members.length)
    return (
      <div>
        <PageHeader title="Symptoms" />
        <p className="text-sm text-dim">Add family members on the Family page to track symptoms.</p>
      </div>
    );
  return (
    <div>
      <PageHeader title="Symptoms" subtitle={member ? `${firstName(member)}'s temperatures, symptoms and medicines.` : "Everyone's timeline. Choose a person to log a symptom."}
        right={member && !logging && <button className={pillBtn} onClick={() => setLogging(true)}><Icon name="plus" className="w-4 h-4" strokeWidth={2} />Log symptom</button>} />
      <div className="flex flex-wrap gap-2 mb-5">
        <button aria-pressed={!member} onClick={() => choose("")} className={chip(!member)}>Everyone</button>
        {s.members.map((m) => <MemberChip key={m.id} m={m} active={m.id === member?.id} onClick={() => choose(m.id === member?.id ? "" : m.id)} />)}
      </div>
      <div className="space-y-5">
        {member && logging && <LogForm key={member.id} s={s} up={up} memberId={member.id} onClose={() => setLogging(false)} />}
        {member && g && <GuidanceCard g={g} s={s} memberId={member.id} />}
        <section className={card}>
          <CardHeader icon="clock" title="Timeline" right={entries.length > 0 ? `${entries.length} logged` : undefined} />
          {entries.length === 0 && <p className="text-sm text-dim">Nothing logged{member ? ` for ${firstName(member)}` : ""} yet.</p>}
          <Timeline s={s} showMember={!member} entries={showAll ? entries : entries.slice(0, FIRST)} onDelete={(e) => { if (confirm("Delete this entry?")) up((p) => { p.symptoms = (p.symptoms ?? []).filter((x) => x.id !== e.id); return p; }); }} />
          {entries.length > FIRST && <button className={`${linkBtn} mt-4`} onClick={() => setShowAll(!showAll)}>{showAll ? "Show less" : `Show all ${entries.length}`}</button>}
        </section>
      </div>
    </div>
  );
}

/** On the Today page, only while someone had something logged in the last two days. */
export function SymptomsToday({ s, onOpen }: { s: PlannerState; onOpen: () => void }) {
  const recent = recentSymptoms(s, 48).filter((e) => findMember(s, e.memberId));
  if (!recent.length) return null;
  const calls = s.members.map((m) => ({ m, g: guidanceFor(s, m.id) })).filter((x) => x.g && x.g.level > 0);
  return (
    <section className={card}>
      <CardHeader icon="thermometer" title="Symptoms" />
      {calls.length > 0 && <div className="flex flex-wrap gap-2 mb-3">{calls.map(({ m, g }) => <Badge key={m.id} tone={g!.level >= 2 ? "danger" : "clay"} icon="alert">{firstName(m)}: {g!.title.toLowerCase()}</Badge>)}</div>}
      <Timeline s={s} entries={recent.slice(0, 5)} showMember />
      <button className={`${linkBtn} mt-4`} onClick={onOpen}>See full timeline →</button>
    </section>
  );
}
