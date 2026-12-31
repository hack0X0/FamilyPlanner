import type { PlannerState } from "./types";

/**
 * What the API accepts: every list in PlannerState with the fields of its items, and the settings.
 * Framework-agnostic. The types make the compiler complain when a field in lib/types.ts is missing here.
 */

type Rule = { want: string; ok: (v: unknown) => boolean; optional?: boolean; fallback?: unknown };
type Fields<T> = { [K in Exclude<keyof T, "id">]-?: Rule };

const rule = (want: string, ok: Rule["ok"]): Rule => ({ want, ok });
/** May be left out. */
const opt = (r: Rule): Rule => ({ ...r, optional: true });
/** Filled in when left out of a new item. */
const or = (r: Rule, fallback: unknown): Rule => ({ ...r, fallback });

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isDate = (v: unknown) => {
  if (!isStr(v) || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v); // no 30 February
};

const str = rule("text", isStr);
const text = rule("text that isn't empty", (v) => isStr(v) && v.trim() !== "");
const num = rule("a number, 0 or more", (v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
const bool = rule("true or false", (v) => typeof v === "boolean");
const date = rule("a date (YYYY-MM-DD)", isDate);
const anyDate = rule('a date (YYYY-MM-DD) or ""', (v) => v === "" || isDate(v));
const time = rule("a time (HH:MM)", (v) => isStr(v) && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
const month = rule("a month (YYYY-MM)", (v) => isStr(v) && /^\d{4}-(0[1-9]|1[0-2])$/.test(v));
const color = rule("a colour (#rrggbb)", (v) => isStr(v) && /^#[0-9a-f]{6}$/i.test(v));
const whole = (lo: number, hi: number) => rule(`a whole number from ${lo} to ${hi}`, (v) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi);
const oneOf = (...options: string[]) => rule(`one of: ${options.join(", ")}`, (v) => isStr(v) && options.includes(v));
const listOf = (r: Rule) => rule(`a list, each ${r.want}`, (v) => Array.isArray(v) && v.every(r.ok));
const byDate = (r: Rule) => rule(`an object of date (YYYY-MM-DD) to ${r.want}`, (v) => isObject(v) && Object.entries(v).every(([k, x]) => isDate(k) && r.ok(x)));

type Lists = { [K in keyof PlannerState as NonNullable<PlannerState[K]> extends { id: string }[] ? K : never]-?: NonNullable<PlannerState[K]> };
export type ListKey = keyof Lists;

const LISTS: { [K in ListKey]: Fields<Lists[K][number]> } = {
  members: {
    name: text, relationship: or(str, "Other"), dob: or(anyDate, ""), allergies: or(str, ""), bloodType: or(str, ""), phone: or(str, ""),
    email: or(str, ""), color: or(color, "#5f7a6b"), notes: or(str, ""), isDriver: opt(bool), licenseNumber: opt(str), licenseExpiry: opt(anyDate),
  },
  policies: {
    type: oneOf("Health", "Dental", "Vision", "Auto", "Home", "Life", "Other"), provider: text, policyNumber: or(str, ""), groupNumber: or(str, ""),
    coveredMemberIds: or(listOf(text), []), premium: or(num, 0), renewalDate: or(anyDate, ""), notes: or(str, ""), plan: opt(str), startDate: opt(anyDate), phone: opt(str),
  },
  infos: {
    category: oneOf("Emergency Contact", "Doctor", "Pharmacy", "School", "Document", "Other"), label: text, detail: or(str, ""),
    expiryDate: opt(anyDate), notes: or(str, ""), memberId: opt(str),
  },
  medications: {
    memberId: text, name: text, dosage: or(str, ""), times: listOf(time), schedule: or(oneOf("daily", "weekdays", "custom"), "daily"),
    customDays: opt(listOf(whole(0, 6))), instructions: or(str, ""), prescriber: or(str, ""), pharmacy: or(str, ""), refillDate: or(anyDate, ""),
    quantityLeft: num, startDate: opt(anyDate), endDate: opt(anyDate),
  },
  doseLogs: { medicationId: text, date, time, status: oneOf("taken", "skipped") },
  tasks: { title: text, date, memberId: opt(str), done: or(bool, false), doneOn: opt(date) },
  habits: { name: text, log: or(byDate(bool), {}) },
  events: {
    title: text, date, time, memberId: opt(str), endTime: opt(time), endDate: opt(date), location: opt(str), notes: opt(str),
    done: opt(bool), allDay: opt(bool), icsUid: opt(str),
  },
  groceries: { name: text, category: or(oneOf("Produce", "Dairy", "Pantry", "Meat", "Frozen", "Other"), "Other"), qty: or(num, 1), done: or(bool, false) },
  routines: { label: text, period: oneOf("morning", "night"), log: or(byDate(bool), {}) },
  workouts: { date, type: or(str, ""), exercise: text, sets: or(str, ""), reps: or(str, ""), done: or(bool, false) },
  weights: { memberId: text, date, weight: rule("a number above 0", (v) => num.ok(v) && v !== 0), note: opt(str) },
  symptoms: {
    memberId: text, date, time, kind: oneOf("symptom", "temperature", "medicine", "clear"), name: opt(text), severity: opt(oneOf("mild", "moderate", "severe")),
    tempF: opt(rule("a temperature in °F, from 85 to 115", (v) => num.ok(v) && (v as number) >= 85 && (v as number) <= 115)),
    method: opt(oneOf("Ear", "Forehead", "Oral", "Armpit", "Rectal")), note: opt(str),
  },
  notes: { title: or(str, ""), body: or(str, ""), updatedAt: date },
  bills: { name: text, amount: num, dueDay: whole(1, 31), paidMonths: or(listOf(month), []) },
  expenses: { label: text, amount: num, category: or(str, "Other"), date },
  vehicles: {
    name: text, make: or(str, ""), model: or(str, ""), year: or(str, ""), color: or(str, ""), plate: or(str, ""), vin: or(str, ""),
    fuel: or(oneOf("Gas", "Diesel", "Hybrid", "Electric"), "Gas"), driverIds: or(listOf(text), []), mileage: or(num, 0), mileageDate: opt(anyDate),
    policyId: opt(str), registrationExpiry: opt(anyDate), inspectionDue: opt(anyDate), oilEveryMiles: opt(num), oilEveryMonths: opt(num),
    tireSize: opt(str), roadsidePhone: opt(str), notes: or(str, ""),
  },
  serviceRecords: {
    vehicleId: text, date, kind: oneOf("Oil change", "Tires", "Brakes", "Battery", "Inspection", "Registration", "Repair", "Car wash", "Other"),
    mileage: opt(num), cost: opt(num), shop: or(str, ""), notes: or(str, ""),
  },
};

const SETTINGS: Fields<Omit<PlannerState, ListKey>> = {
  income: num, water: byDate(num), waterGoal: opt(num), quotes: opt(byDate(str)), introDismissed: opt(bool), weightUnit: opt(oneOf("lb", "kg")), tempUnit: opt(oneOf("F", "C")),
};

/** Checks that involve more than one field of an item. */
const WHOLE_ITEM: { [K in ListKey]?: (item: Json) => string | null } = {
  symptoms: ({ kind, name, tempF }) =>
    kind === "temperature" ? (tempF === undefined ? 'A temperature needs "tempF"' : null)
    : tempF !== undefined ? '"tempF" is only for kind "temperature"'
    : kind !== "clear" && name === undefined ? `A ${kind} needs a "name"`
    : null,
};

export const LIST_KEYS = Object.keys(LISTS) as ListKey[];
export const isListKey = (k: string): k is ListKey => Object.prototype.hasOwnProperty.call(LISTS, k);
export const fieldsOf = (key: ListKey | "settings"): Record<string, Rule> => (key === "settings" ? SETTINGS : LISTS[key]);

export type Json = Record<string, unknown>;

/** Applies a JSON merge patch (RFC 7396): objects merge, null removes, anything else replaces. */
export function mergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const merged = new Map(Object.entries(isObject(target) ? target : {}));
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) merged.delete(k);
    else merged.set(k, mergePatch(merged.get(k), v));
  }
  return Object.fromEntries(merged); // unlike assignment, safe for a key like "__proto__"
}

/** The problem with `value`'s fields, or null. Only looks at `keys`, so older data elsewhere in an item can't block an edit. */
export function findProblem(key: ListKey | "settings", value: Json, keys: string[]): string | null {
  const fields = fieldsOf(key);
  for (const k of keys) {
    const r = Object.prototype.hasOwnProperty.call(fields, k) ? fields[k] : undefined;
    if (!r) return `Unknown field "${k}"`;
    if (value[k] === undefined ? !r.optional : !r.ok(value[k])) return `"${k}" must be ${r.want}`;
  }
  return key === "settings" ? null : WHOLE_ITEM[key]?.(value) ?? null;
}

/** A new item with the defaults filled in (its `id` is left to the caller), or the problem with it. */
export function newItem(key: ListKey, input: Json): { item: Json } | { problem: string } {
  const item: Json = {};
  for (const [k, r] of Object.entries(fieldsOf(key))) if (r.fallback !== undefined) item[k] = structuredClone(r.fallback);
  const { id: _id, ...given } = input;
  const all = { ...item, ...given };
  const problem = findProblem(key, all, Array.from(new Set([...Object.keys(given), ...Object.keys(fieldsOf(key))])));
  return problem ? { problem } : { item: all };
}

/** The problem with a whole planner about to replace the stored one, or null. Every list must be there: a missing one would be deleted. */
export function plannerProblem(data: unknown): string | null {
  if (!isObject(data)) return '"data" must be the planner object';
  for (const key of LIST_KEYS) {
    const list = data[key];
    if (!Array.isArray(list)) return `"data.${key}" must be a list (send the complete planner)`;
    if (!list.every((x) => isObject(x) && text.ok(x.id))) return `Every item in "data.${key}" must be an object with an "id"`;
  }
  return findProblem("settings", data, ["income", "water"]);
}

/** A planner from an older version or a backup with the parts added since filled in, or null when it isn't a planner. */
export function completePlanner(data: unknown): PlannerState | null {
  if (!isObject(data)) return null;
  const full = { ...data, vehicles: data.vehicles ?? [], serviceRecords: data.serviceRecords ?? [], weights: data.weights ?? [], symptoms: data.symptoms ?? [], income: data.income ?? 0, water: data.water ?? {} };
  return plannerProblem(full) ? null : (full as unknown as PlannerState);
}
