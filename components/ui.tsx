"use client";

import { useEffect, useState } from "react";
import type { FamilyMember, PlannerState } from "@/lib/types";

export type Up = (fn: (s: PlannerState) => PlannerState) => void;

/* ---------- Shared style tokens ---------- */
export const card = "bg-white rounded-2xl border border-line shadow-card p-5";
export const input = "bg-sand rounded-xl px-3 py-2 text-sm w-full outline-none placeholder:text-dim/80 focus:bg-white focus:ring-1 focus:ring-line";
export const select = `${input} appearance-none pr-8 bg-no-repeat bg-[right_0.6rem_center] bg-[url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23747a72' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='m6 9 6 6 6-6'/></svg>")]`;
export const btn = "bg-accent hover:bg-accent-dark text-white text-sm font-medium rounded-xl px-4 py-2 transition-colors";
export const pillBtn = "inline-flex items-center gap-1.5 bg-accent hover:bg-accent-dark text-white text-sm font-medium rounded-full px-4 py-2 transition-colors";
export const ghostBtn = "text-sm text-dim hover:text-ink px-3 py-2 rounded-xl hover:bg-sand transition-colors";
export const plusBtn = "w-10 h-10 shrink-0 rounded-xl bg-accent hover:bg-accent-dark text-white flex items-center justify-center transition-colors";
export const linkBtn = "text-accent hover:text-accent-dark font-medium text-sm";
export const lbl = "text-xs text-dim block mb-1";
export const eyebrow = "text-[11px] font-medium tracking-[0.12em] uppercase text-dim";

/* ---------- Helpers ---------- */
export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  return `${h % 12 || 12}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

export const firstName = (m?: FamilyMember) => m?.name.split(" ")[0] ?? "";

export function findMember(s: PlannerState, id?: string) {
  return id ? s.members.find((m) => m.id === id) : undefined;
}

/* ---------- Icons (line style) ---------- */
const P = {
  sun: ["M12 2v2", "M12 20v2", "m4.93 4.93 1.41 1.41", "m17.66 17.66 1.41 1.41", "M2 12h2", "M20 12h2", "m6.34 17.66-1.41 1.41", "m19.07 4.93-1.41 1.41", "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0"],
  users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  pill: ["m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z", "m8.5 8.5 7 7"],
  calendar: ["M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z", "M16 2v4", "M8 2v4", "M3 10h18", "M8 14h.01", "M12 14h.01", "M16 14h.01", "M8 18h.01", "M12 18h.01", "M16 18h.01"],
  basket: ["m15 11-1 9", "m19 11-4-7", "M2 11h20", "m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4", "M4.5 15.5h15", "m5 11 4-7", "m9 11 1 9"],
  heart: ["M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"],
  dumbbell: ["m6.5 6.5 11 11", "m21 21-1-1", "m3 3 1 1", "m18 22 4-4", "m2 6 4-4", "m3 10 7-7", "m14 21 7-7"],
  notes: ["M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7", "M18.4 2.6a2.12 2.12 0 1 1 3 3L12 15l-4 1 1-4Z"],
  wallet: ["M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1", "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"],
  settings: ["M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z", "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0"],
  clock: ["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0", "M12 6v6l4 2"],
  check: ["M20 6 9 17l-5-5"],
  pencil: ["M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z", "m15 5 4 4"],
  trash: ["M3 6h18", "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6", "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2", "M10 11v6", "M14 11v6"],
  plus: ["M5 12h14", "M12 5v14"],
  flame: ["M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"],
  drops: ["M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z", "M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"],
  quote: ["M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z", "M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"],
  download: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5", "M12 15V3"],
  upload: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m17 8-5-5-5 5", "M12 3v12"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  refresh: ["M3 12a9 9 0 0 1 15-6.7L21 8", "M21 3v5h-5", "M21 12a9 9 0 0 1-15 6.7L3 16", "M8 16H3v5"],
  left: ["m15 18-6-6 6-6"],
  panel: ["M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z", "M9 3v18"],
  right: ["m9 18 6-6-6-6"],
  search: ["m21 21-4.3-4.3", "M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0"],
  cake: ["M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8", "M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1", "M2 21h20", "M7 8v3", "M12 8v3", "M17 8v3", "M7 4h.01", "M12 4h.01", "M17 4h.01"],
  phone: ["M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"],
  mail: ["M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z", "m22 7-10 5L2 7"],
  shield: ["M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z", "m9 12 2 2 4-4"],
  copy: ["M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z", "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"],
  alert: ["m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3", "M12 9v4", "M12 17h.01"],
  x: ["M18 6 6 18", "m6 6 12 12"],
  car: ["M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2", "M7 17h8", "M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0", "M19 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0"],
  wrench: ["M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"],
  gauge: ["m12 14 4-4", "M3.34 19a10 10 0 1 1 17.32 0"],
  pin: ["M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z", "M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0"],
  thermometer: ["M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"],
  stethoscope: ["M11 2v2", "M5 2v2", "M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1", "M8 15a6 6 0 0 0 12 0v-3", "M22 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0"],
} satisfies Record<string, string[]>;
export type IconName = keyof typeof P;

export function Icon({ name, className = "w-4 h-4", strokeWidth = 1.6 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {P[name].map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

/* ---------- Page structure ---------- */
export function PageHeader({ title, sub, subtitle, right }: { title: string; sub?: string; subtitle?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 mb-6">
      <div className="flex-1 min-w-0">
        <h1 className="font-serif text-[40px] leading-tight text-ink">
          {title}{sub && <span className="text-dim"> {sub}</span>}
        </h1>
        {subtitle && <p className="text-sm text-dim mt-1">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0 pt-2 flex items-center gap-2">{right}</div>}
    </div>
  );
}

export function SectionHeader({ icon, title, count, action }: { icon: IconName; title: string; count?: number; action?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon name={icon} className="w-[18px] h-[18px] text-dim" />
      <h2 className="text-lg text-ink">{title}</h2>
      {count !== undefined && <span className="text-sm text-dim">({count})</span>}
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}

export function CardHeader({ icon, title, right }: { icon: IconName; title: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <Icon name={icon} className="w-4 h-4 text-dim" />
      <h3 className="text-[15px] font-medium text-ink">{title}</h3>
      {right && <div className="ml-auto text-xs text-dim">{right}</div>}
    </div>
  );
}

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className={lbl}>{label}</span>
      {children}
    </label>
  );
}

/* ---------- People ---------- */
export function Avatar({ m, size = "md" }: { m?: FamilyMember; size?: "xs" | "sm" | "md" | "lg" }) {
  if (!m) return null;
  const cls = { xs: "w-5 h-5 text-[7px]", sm: "w-6 h-6 text-[8px]", md: "w-8 h-8 text-[10px]", lg: "w-12 h-12 text-sm" }[size];
  return (
    <span className={`${cls} rounded-full text-white font-semibold flex items-center justify-center shrink-0`} style={{ background: m.color }} title={m.name}>
      {initials(m.name)}
    </span>
  );
}

/** Small grey pill with avatar + first name (rows, "Covered:" lists). */
export function MemberPill({ m }: { m?: FamilyMember }) {
  if (!m) return null;
  return (
    <span className="inline-flex items-center gap-1.5 bg-sand rounded-full pl-0.5 pr-2.5 py-0.5 text-xs text-ink shrink-0">
      <Avatar m={m} size="xs" />
      {firstName(m)}
    </span>
  );
}

/** White bordered chip: avatar + first name (+ role). Used for the family strip and filters. */
export function MemberChip({ m, role, active, onClick }: { m: FamilyMember; role?: boolean; active?: boolean; onClick?: () => void }) {
  const Tag = onClick ? "button" : "span";
  return (
    <Tag onClick={onClick} className={`inline-flex items-center gap-2 rounded-full border pl-1 pr-3.5 py-1 text-sm transition-colors ${active ? "bg-accent-soft border-accent/40" : "bg-white border-line hover:border-accent/40"}`}>
      <Avatar m={m} size="sm" />
      <span className="text-ink">{firstName(m)}</span>
      {role && <span className="text-xs text-dim">{m.relationship}</span>}
    </Tag>
  );
}

/* ---------- Controls ---------- */
export function CheckCircle({ checked, onClick, label }: { checked: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={checked}
      aria-label={label}
      className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center border-[1.5px] transition-colors ${checked ? "bg-accent border-accent text-white" : "border-stone-300 hover:border-accent"}`}
    >
      {checked && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.6} />}
    </button>
  );
}

export function IconButton({ icon, label, onClick, active }: { icon: IconName; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={`p-1.5 rounded-lg shrink-0 transition-colors hover:bg-sand ${active ? "text-accent" : "text-dim hover:text-ink"}`}>
      <Icon name={icon} className="w-4 h-4" />
    </button>
  );
}

export function Badge({ tone = "neutral", icon, children }: { tone?: "danger" | "clay" | "accent" | "neutral"; icon?: IconName; children: React.ReactNode }) {
  const cls = { danger: "bg-danger-soft text-danger", clay: "bg-clay-soft text-clay", accent: "bg-accent-soft text-accent-dark", neutral: "bg-sand text-dim" }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls}`}>
      {icon && <Icon name={icon} className="w-3 h-3" strokeWidth={2} />}
      {children}
    </span>
  );
}

/** "Refill in 5d" / "Renews in 45d". Red when two weeks or less away (or overdue), peach otherwise. */
export function DueBadge({ verb, days, urgentWithin = 14 }: { verb: string; days: number; urgentWithin?: number }) {
  const urgent = days <= urgentWithin;
  return (
    <Badge tone={urgent ? "danger" : "clay"} icon={urgent ? "alert" : undefined}>
      {days < 0 ? `${verb} overdue` : days === 0 ? `${verb} today` : `${verb} in ${days}d`}
    </Badge>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title="Copy"
      aria-label="Copy"
      className="p-1 rounded-md text-dim hover:text-ink hover:bg-sand"
      onClick={() => { navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1200); }}
    >
      <Icon name={done ? "check" : "copy"} className="w-3.5 h-3.5" />
    </button>
  );
}

/** Text that turns into an input while `editing`. Enter/blur saves, Escape cancels. */
export function EditableText({ value, editing, onDone, className = "" }: { value: string; editing: boolean; onDone: (v: string | null) => void; className?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value, editing]);
  if (!editing) return <span className={`block truncate ${className}`} title={value}>{value}</span>;
  return (
    <input
      autoFocus
      className="bg-sand rounded-lg px-2 py-1 text-sm w-full outline-none focus:ring-1 focus:ring-line"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onDone(v)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(v);
        if (e.key === "Escape") onDone(null);
      }}
    />
  );
}

export function MemberSelect({ s, value, onChange, className = "", allLabel = "Whole family" }: { s: PlannerState; value: string; onChange: (id: string) => void; className?: string; allLabel?: string }) {
  return (
    <select className={`${select} ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allLabel}</option>
      {s.members.map((m) => <option key={m.id} value={m.id}>{firstName(m)}</option>)}
    </select>
  );
}

export function PlusButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className={plusBtn} onClick={onClick} aria-label={label} title={label}>
      <Icon name="plus" className="w-4 h-4" strokeWidth={2.2} />
    </button>
  );
}
