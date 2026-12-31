import type { FamilyMember, PlannerState, SymptomEntry } from "./types";
import { dateAt, todayStr } from "./store";

/**
 * Symptom log: fever levels, the timeline, and "what to do" guidance.
 *
 * The guidance is general information, not a diagnosis. Its cut-offs come from the pages in SOURCES. Where they
 * differ it takes the more cautious one, or a level in between. Don't change a number here without a source.
 */

export const SOURCES = [
  { name: "American Academy of Pediatrics", url: "https://www.healthychildren.org/English/health-issues/conditions/fever/Pages/When-to-Call-the-Pediatrician.aspx" },
  { name: "MedlinePlus", url: "https://medlineplus.gov/ency/article/003090.htm" },
  { name: "MedlinePlus on hypothermia", url: "https://medlineplus.gov/hypothermia.html" },
];

export const COMMON = ["Runny nose", "Cough", "Sore throat", "Headache", "Earache", "Stomach ache", "Vomiting", "Diarrhea", "Rash", "Chills", "Body aches", "Tired", "Poor appetite"];
/** Signs that call for emergency help, whatever else is logged. */
export const WARNING_SIGNS = ["Trouble breathing", "Blue lips", "Hard to wake", "Confusion", "Seizure", "Stiff neck", "Very bad headache", "Can't walk", "Chest pain"];
export const METHODS = ["Ear", "Forehead", "Oral", "Armpit", "Rectal"] as const;

const has = (list: string[], name?: string) => !!name && list.some((x) => x.toLowerCase() === name.trim().toLowerCase());
export const isWarning = (e: SymptomEntry) => e.kind === "symptom" && has(WARNING_SIGNS, e.name);

/* ---------- Temperature: stored in °F, shown in the planner's unit ---------- */

export type TempUnit = "F" | "C";
export const TEMP_F = { min: 85, max: 115 };
export const toF = (v: number, unit: TempUnit) => Math.round((unit === "C" ? v * 1.8 + 32 : v) * 100) / 100;
export const fmtTemp = (f: number, unit: TempUnit) => `${(unit === "C" ? (f - 32) / 1.8 : f).toFixed(1)}°${unit}`;

/** Where a fever starts depends on where it's measured. */
const feverFrom = (method?: string) => (method === "Armpit" ? 99 : method === "Oral" ? 99.5 : 100.4);
export const isFever = (e: SymptomEntry) => e.kind === "temperature" && (e.tempF ?? 0) >= feverFrom(e.method);
export const isTooCold = (e: SymptomEntry) => e.kind === "temperature" && (e.tempF ?? 99) < 95;
export const feverLabel = (e: SymptomEntry) =>
  isTooCold(e) ? "Very low" : !isFever(e) ? "No fever" : e.tempF! >= 104 ? "High fever" : e.tempF! >= 102.2 ? "Moderate fever" : "Mild fever";

/* ---------- Timeline ---------- */

const at = (e: SymptomEntry) => dateAt(e.date, e.time).getTime();
const HOUR = 3600_000;

/** One person's entries (or everyone's), newest first. */
export const symptomsOf = (s: PlannerState, memberId?: string) =>
  (s.symptoms ?? []).filter((e) => !memberId || e.memberId === memberId).sort((a, b) => at(b) - at(a));

/** Entries from the last `hours`. */
export const recentSymptoms = (s: PlannerState, hours: number, memberId?: string, now = new Date()) =>
  symptomsOf(s, memberId).filter((e) => at(e) <= now.getTime() && at(e) > now.getTime() - hours * HOUR);

/** Newest-first entries as days, each with the entries logged for the same person and minute together. */
export function timelineDays(entries: SymptomEntry[]) {
  const days: { date: string; moments: SymptomEntry[][] }[] = [];
  for (const e of entries) {
    let day = days[days.length - 1];
    if (day?.date !== e.date) days.push((day = { date: e.date, moments: [] }));
    const same = day.moments.find((m) => m[0].time === e.time && m[0].memberId === e.memberId);
    if (same) same.push(e);
    else day.moments.push([e]);
  }
  return days;
}

/* ---------- Guidance ---------- */

export const LEVELS = ["Home care", "Call doctor", "Call now", "Emergency"] as const;
export type Guidance = { level: 0 | 1 | 2 | 3; title: string; text: string; reasons: string[]; ageUnknown: boolean };

const TEXT = [
  { title: "Home care", text: "Nothing logged matches a reason to call. Rest, fluids and another check later. Call the doctor if you're worried or things get worse." },
  { title: "Call the doctor", text: "Call the doctor today or tomorrow." },
  { title: "Call the doctor now", text: "Call the doctor right away, at any hour." },
  { title: "Get emergency help", text: "Call 911 or your local emergency number now." },
] as const;

/** Whole months from `dob` to now, or null when unknown. */
function ageInMonths(m: FamilyMember | undefined, now: Date) {
  if (!m?.dob || m.dob > todayStr(now)) return null;
  const [y, mo, d] = m.dob.split("-").map(Number);
  return (now.getFullYear() - y) * 12 + now.getMonth() + 1 - mo - (now.getDate() < d ? 1 : 0);
}

/** Hours since the current fever began: back through fever readings that are at most a day apart. */
function feverHours(s: PlannerState, memberId: string, now: Date) {
  let from = now.getTime();
  for (const e of symptomsOf(s, memberId)) {
    if (!isFever(e) || at(e) > now.getTime()) continue;
    if (from - at(e) > 24 * HOUR) break;
    from = at(e);
  }
  return (now.getTime() - from) / HOUR;
}

/** What to do about what was logged in the last 24 hours, or null when there's nothing to go on. */
export function guidanceFor(s: PlannerState, memberId: string, now = new Date()): Guidance | null {
  const recent = recentSymptoms(s, 24, memberId, now);
  if (!recent.some((e) => e.kind === "symptom" || e.kind === "temperature")) return null;

  const age = ageInMonths(s.members.find((m) => m.id === memberId), now);
  const unit = s.tempUnit ?? "F";
  const found: { level: Guidance["level"]; why: string }[] = [];
  const add = (level: Guidance["level"], why: string) => { if (!found.some((f) => f.why === why && f.level >= level)) found.push({ level, why }); };

  const fevers = recent.filter(isFever);
  const top = fevers.reduce<SymptomEntry | null>((a, e) => (a && a.tempF! >= e.tempF! ? a : e), null);
  if (top) {
    const why = `${fmtTemp(top.tempF!, unit)} ${feverLabel(top).toLowerCase()}`;
    const callNow = (age !== null && age < 3) || (age !== null && age < 12 && top.tempF! >= 102.2) || top.tempF! >= (age !== null && age < 216 ? 104 : 103);
    add(callNow ? 2 : 0, age !== null && age < 3 ? `${why} under 3 months old` : why);
    const hours = feverHours(s, memberId, now);
    if (hours > (age !== null && age < 24 ? 24 : 48)) add(1, `Fever for ${hours >= 48 ? `${Math.floor(hours / 24)} days` : "over a day"}`);
  }
  const cold = recent.find(isTooCold);
  if (cold) add(3, `${fmtTemp(cold.tempF!, unit)}, very low: measure again to be sure`);
  for (const e of recent) {
    if (e.kind !== "symptom" || !e.name) continue;
    const times = recent.filter((x) => x.kind === "symptom" && has([e.name!], x.name)).length;
    if (isWarning(e)) add(3, e.name);
    else if (e.severity === "severe") add(top ? 2 : 1, `Severe ${e.name.toLowerCase()}`);
    else if (top && has(["Rash"], e.name)) add(2, "Rash with a fever");
    else if (top && times > 1 && has(["Vomiting", "Diarrhea"], e.name)) add(2, `Repeated ${e.name.toLowerCase()} with a fever`);
    else if (top && has(["Cough", "Sore throat", "Earache"], e.name)) add(1, `${e.name} with a fever`);
    else add(0, e.name);
  }
  if (!found.length) return null; // only normal temperatures

  const level = Math.max(...found.map((f) => f.level)) as Guidance["level"];
  return { level, ...TEXT[level], reasons: found.sort((a, b) => b.level - a.level).map((f) => f.why), ageUnknown: age === null && !!top };
}
