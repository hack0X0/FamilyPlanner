"use client";

import { useEffect, useRef, useState } from "react";
import type { CalEvent, DoseLog, FamilyMember, Medication, PlannerState, Task, Vehicle } from "./types";
import { completePlanner } from "./schema";

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

export const todayStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;

export const monthStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Parse YYYY-MM-DD at local noon, which avoids timezone off-by-one errors. */
export const parseDate = (ds: string) => new Date(ds + "T12:00:00");

export const addDays = (ds: string, n: number) => {
  const d = parseDate(ds);
  d.setDate(d.getDate() + n);
  return todayStr(d);
};

/** Whole days from today to `ds` (negative = in the past). */
export const daysUntil = (ds: string) =>
  Math.round((parseDate(ds).getTime() - parseDate(todayStr()).getTime()) / 86400000);

/** "Dec 12, 2026" */
export const fmtDate = (ds: string) =>
  ds ? parseDate(ds).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";

/** A local Date for "YYYY-MM-DD" at "HH:MM", plus `plusMin` minutes. */
export function dateAt(ds: string, hhmm = "00:00", plusMin = 0) {
  const [y, mo, d] = ds.split("-").map(Number);
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(y, mo - 1, d, h || 0, (m || 0) + plusMin);
}

/**
 * When an event starts and ends. No end time: one hour.
 * With `endDate` it can span days; without one, an end time before the start means the next morning
 * (6:00 PM to 6:00 AM is overnight).
 */
export function eventRange(e: CalEvent) {
  const start = dateAt(e.date, e.time);
  let end: Date;
  if (e.endDate && e.endDate !== e.date) end = dateAt(e.endDate, e.endTime || e.time);
  else if (e.endTime) {
    end = dateAt(e.date, e.endTime);
    if (end < start) end = dateAt(addDays(e.date, 1), e.endTime);
  } else end = dateAt(e.date, e.time, 60);
  if (end <= start) end = dateAt(e.date, e.time, 60);
  return { start, end };
}

/** Whether any part of the event falls on day `ds`. */
export function eventOnDate(e: CalEvent, ds: string) {
  const { start, end } = eventRange(e);
  return start < dateAt(addDays(ds, 1)) && end > dateAt(ds);
}

/** The part of the event on day `ds`, in minutes after midnight (0–1440). */
export function eventMinutesOn(e: CalEvent, ds: string): [number, number] {
  const { start, end } = eventRange(e);
  const a = start < dateAt(ds) ? 0 : start.getHours() * 60 + start.getMinutes();
  const b = end >= dateAt(addDays(ds, 1)) ? 24 * 60 : end.getHours() * 60 + end.getMinutes();
  return [a, Math.max(b, a + 1)];
}

/** "YYYY-MM-DD" plus whole months (clamped to the month's last day). */
export function addMonths(ds: string, n: number) {
  const d = parseDate(ds);
  const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return todayStr(d);
}

/**
 * When a vehicle's next oil change is due, from its last logged oil change and its interval (months and/or miles),
 * whichever comes first. `null` when it has no interval or is electric; `last` is undefined when none is logged yet.
 */
export function nextOilChange(s: PlannerState, v: Vehicle) {
  if (v.fuel === "Electric" || (!v.oilEveryMiles && !v.oilEveryMonths)) return null;
  const last = (s.serviceRecords ?? []).filter((r) => r.vehicleId === v.id && r.kind === "Oil change").sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!last) return { last: undefined };
  const date = v.oilEveryMonths ? addMonths(last.date, v.oilEveryMonths) : undefined;
  const miles = v.oilEveryMiles && last.mileage != null ? last.mileage + v.oilEveryMiles : undefined;
  return { last, date, days: date ? daysUntil(date) : undefined, miles, milesLeft: miles != null ? miles - v.mileage : undefined };
}

/** Whether a member drives. Older saved data has no answer, so adults count as drivers and children don't. */
export const isDriver = (m: FamilyMember) => m.isDriver ?? m.relationship !== "Child";

/** A vehicle's display name: "2019 Example Crossover". */
export const vehicleTitle = (v: Vehicle) => [v.year, v.make, v.model].filter(Boolean).join(" ") || v.name || "Vehicle";

/** Record a weigh-in (rounded to 0.1). A second entry for the same person and day replaces the first. */
export function logWeight(p: PlannerState, memberId: string, date: string, weight: number): PlannerState {
  const list = (p.weights ??= []);
  const w = Math.round(weight * 10) / 10;
  const same = list.find((x) => x.memberId === memberId && x.date === date);
  if (same) same.weight = w;
  else list.push({ id: uid(), memberId, date, weight: w });
  return p;
}

const KEY = "family-planner-v1";

export function seedState(): PlannerState {
  const t = todayStr();
  const m1 = uid(), m2 = uid(), m3 = uid();
  const autoPolicy = uid(), car1 = uid(), car2 = uid();
  const healthRenews = addDays(t, 45), autoRenews = addDays(t, 120);

  const medications: Medication[] = [
    { id: uid(), memberId: m1, name: "Multivitamin", dosage: "1 tablet", times: ["08:00"], schedule: "daily", instructions: "With food", prescriber: "", pharmacy: "", startDate: addDays(t, -60), refillDate: addDays(t, 5), quantityLeft: 6 },
    { id: uid(), memberId: m2, name: "Allergy medicine", dosage: "10 mg · 1 tablet", times: ["20:00"], schedule: "weekdays", instructions: "At night — may cause drowsiness", prescriber: "Dr. Example", pharmacy: "Example Pharmacy", startDate: addDays(t, -14), refillDate: addDays(t, 40), quantityLeft: 24 },
    { id: uid(), memberId: m3, name: "Vitamin D gummies", dosage: "1 gummy", times: ["08:00"], schedule: "daily", instructions: "With breakfast", prescriber: "", pharmacy: "Example Pharmacy", startDate: addDays(t, -30), refillDate: addDays(t, 12), quantityLeft: 18 },
  ];

  // A week of history so the 7-day adherence chart has something to show (a couple of missed doses).
  const doseLogs: DoseLog[] = [];
  for (let i = 6; i >= 1; i--) {
    const ds = addDays(t, -i);
    medications.forEach((m, j) => {
      if (!medDueOn(m, ds) || (i + j) % 7 === 0) return;
      m.times.forEach((time) => doseLogs.push({ id: uid(), medicationId: m.id, date: ds, time, status: "taken" }));
    });
  }

  return {
    members: [
      { id: m1, name: "Alex Morgan", relationship: "Parent", dob: "1991-04-12", allergies: "None known", bloodType: "O+", phone: "(555) 010-1001", email: "", color: "#5f7a6b", notes: "Example member — edit or delete.", isDriver: true, licenseNumber: "D123-4567-8901", licenseExpiry: addDays(t, 400) },
      { id: m2, name: "Jordan Morgan", relationship: "Parent", dob: "1993-09-03", allergies: "Seasonal pollen", bloodType: "", phone: "(555) 010-1002", email: "", color: "#c47f5a", notes: "", isDriver: true, licenseNumber: "D987-6543-2109", licenseExpiry: addDays(t, 50) },
      { id: m3, name: "Sam Morgan", relationship: "Child", dob: "2020-10-29", allergies: "Peanuts", bloodType: "", phone: "", email: "", color: "#7a8fb5", notes: "Carries an EpiPen in the school bag.", isDriver: false },
    ],
    policies: [
      { id: uid(), type: "Health", provider: "Example Health Plan", plan: "Family PPO", policyNumber: "EXAMPLE-001", groupNumber: "GRP-EXAMPLE", coveredMemberIds: [m1, m2, m3], premium: 420, startDate: addDays(healthRenews, -365), renewalDate: healthRenews, phone: "(555) 010-2000", notes: "Example policy — replace with your real plan details." },
      { id: autoPolicy, type: "Auto", provider: "Example Auto Insurance", plan: "Two cars, full coverage", policyNumber: "EXAMPLE-AUTO-002", groupNumber: "", coveredMemberIds: [m1, m2], premium: 165, startDate: addDays(autoRenews, -300), renewalDate: autoRenews, phone: "(555) 010-2001", notes: "" },
    ],
    infos: [
      { id: uid(), category: "Doctor", label: "Sam's pediatrician (example)", detail: "(555) 010-3000", memberId: m3, notes: "" },
      { id: uid(), category: "Emergency Contact", label: "Grandma (example)", detail: "(555) 010-3001", notes: "" },
      { id: uid(), category: "Pharmacy", label: "Example Pharmacy", detail: "(555) 010-3002", notes: "" },
    ],
    medications,
    doseLogs,
    tasks: [
      { id: uid(), title: "Review today's priorities", date: t, done: false },
      { id: uid(), title: "Reply to important emails", date: t, memberId: m1, done: false },
      { id: uid(), title: "Plan tomorrow's top 3", date: t, done: false },
    ],
    habits: [
      { id: uid(), name: "Read 10 minutes", log: {} },
      { id: uid(), name: "Move / stretch", log: {} },
      { id: uid(), name: "No phone first hour", log: {} },
      { id: uid(), name: "Journal", log: {} },
    ],
    events: [
      { id: uid(), title: "Morning focus block", date: t, time: "09:00", endTime: "10:30", memberId: m2 },
      { id: uid(), title: "Lunch walk", date: t, time: "12:30", endTime: "13:15" },
      { id: uid(), title: "Evening wind-down", date: t, time: "20:00", endTime: "21:00" },
      { id: uid(), title: "Grocery run", date: addDays(t, -1), time: "10:00", endTime: "11:30", memberId: m1, done: true },
      { id: uid(), title: "Swim lesson", date: addDays(t, 1), time: "16:00", endTime: "17:00", memberId: m3 },
      { id: uid(), title: "Dentist check-up", date: addDays(t, 2), time: "11:00", endTime: "12:00", memberId: m2, location: "Example Dental, 12 Main St", notes: "Bring the insurance card. Ask about the night guard." },
      { id: uid(), title: "Parent–teacher meeting", date: addDays(t, 2), time: "15:30", endTime: "16:30", memberId: m1 },
      { id: uid(), title: "Playdate at the park", date: addDays(t, 3), time: "14:00", endTime: "16:00", memberId: m3 },
      { id: uid(), title: "Family movie night", date: addDays(t, 4), time: "19:00", endTime: "21:00" },
      { id: uid(), title: "Night shift", date: addDays(t, 1), time: "18:00", endDate: addDays(t, 2), endTime: "06:00", memberId: m2 },
      { id: uid(), title: "Coffee with a friend", date: addDays(t, 5), time: "10:30", endTime: "11:30", memberId: m1 },
    ],
    groceries: [
      { id: uid(), name: "Milk", category: "Dairy", qty: 1, done: false },
      { id: uid(), name: "Eggs", category: "Dairy", qty: 1, done: false },
    ],
    routines: [
      { id: uid(), label: "Brush teeth (kids)", period: "morning", log: {} },
      { id: uid(), label: "Story time", period: "night", log: {} },
    ],
    workouts: [],
    weights: [42, 35, 28, 21, 14, 7, 0].map((d, i) => ({ id: uid(), memberId: m1, date: addDays(t, -d), weight: [182.4, 181.6, 181.9, 180.8, 180.2, 179.6, 179.1][i] })),
    weightUnit: "lb",
    symptoms: ([
      [1, { kind: "medicine", name: "Children's Tylenol", note: "5 ml" }],
      [2, { kind: "temperature", tempF: 101.3, method: "Ear" }],
      [2, { kind: "symptom", name: "Stomach ache", severity: "mild" }],
      [9, { kind: "symptom", name: "Runny nose" }],
      [20, { kind: "temperature", tempF: 98.7, method: "Ear" }],
      [30, { kind: "clear" }],
    ] as const).map(([hoursAgo, e]) => {
      const d = new Date(Date.now() - hoursAgo * 3600_000);
      return { id: uid(), memberId: m3, date: todayStr(d), time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, ...e };
    }),
    tempUnit: "F",
    notes: [{ id: uid(), title: "Welcome", body: "Your family planner. Everything saves automatically on this device.", updatedAt: t }],
    income: 0,
    bills: [{ id: uid(), name: "Rent / Mortgage", amount: 0, dueDay: 1, paidMonths: [] }],
    expenses: [],
    water: {},
    waterGoal: 8,
    quotes: {},
    introDismissed: false,
    vehicles: [
      { id: car1, name: "Family SUV", make: "Example", model: "Crossover", year: "2019", color: "Silver", plate: "EXA-1001", vin: "1EXAMPLE0VIN00001", fuel: "Gas",
        driverIds: [m1, m2], mileage: 48210, mileageDate: addDays(t, -3), policyId: autoPolicy, registrationExpiry: addDays(t, 24), inspectionDue: addDays(t, 75),
        oilEveryMiles: 5000, oilEveryMonths: 6, tireSize: "225/65R17", roadsidePhone: "(555) 010-2002", notes: "Spare key in the kitchen drawer." },
      { id: car2, name: "Commuter", make: "Example", model: "Hatchback", year: "2022", color: "Blue", plate: "EXA-2002", vin: "1EXAMPLE0VIN00002", fuel: "Hybrid",
        driverIds: [m2], mileage: 21480, mileageDate: addDays(t, -10), policyId: autoPolicy, registrationExpiry: addDays(t, 190), inspectionDue: addDays(t, 210),
        oilEveryMiles: 7500, oilEveryMonths: 12, tireSize: "205/55R16", roadsidePhone: "(555) 010-2002", notes: "" },
    ],
    serviceRecords: [
      { id: uid(), vehicleId: car1, date: addDays(t, -170), kind: "Oil change", mileage: 43600, cost: 79, shop: "Example Auto Care", notes: "Synthetic 0W-20" },
      { id: uid(), vehicleId: car1, date: addDays(t, -95), kind: "Tires", mileage: 45900, cost: 640, shop: "Example Tire Shop", notes: "Four new all-season tires" },
      { id: uid(), vehicleId: car1, date: addDays(t, -20), kind: "Car wash", cost: 18, shop: "", notes: "" },
      { id: uid(), vehicleId: car2, date: addDays(t, -60), kind: "Oil change", mileage: 18900, cost: 85, shop: "Example Auto Care", notes: "" },
    ],
  };
}

/** Sync bookkeeping kept next to the cached state: the server version it was based on, and whether it has unsaved edits. */
const SYNC_KEY = KEY + "-sync";
/** The local copy that lost a save conflict, kept so nothing is silently thrown away. */
const CONFLICT_KEY = KEY + "-conflict-backup";
const API = "/api/planner";
const SAVE_DELAY_MS = 700;

/**
 * - `local`: no database configured; this browser only (the original behaviour).
 * - `saving` / `saved`: synced with the PostgreSQL database.
 * - `offline`: the server can't be reached; changes stay on this device and are sent later.
 * - `conflict`: another device saved first; their version was loaded (this device's copy is backed up locally).
 * - `error`: the server refused the save.
 */
export type SyncStatus = "loading" | "local" | "saving" | "saved" | "offline" | "conflict" | "error";

/** The session ended: sign in again, then come back here. Unsaved edits wait in localStorage and are sent after that. */
const toLogin = () => window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);

type SyncMeta = { version: number; dirty: boolean };

export function usePlanner() {
  const [state, setState] = useState<PlannerState | null>(null);
  const [sync, setSync] = useState<SyncStatus>("loading");

  const stateRef = useRef<PlannerState | null>(null);
  const version = useRef(0); // server version the current state is based on (0 = nothing stored yet)
  const remote = useRef(false); // a database is configured
  const dirty = useRef(false); // edits not yet saved to the server
  const inFlight = useRef(false);
  const fromServer = useRef<PlannerState | null>(null); // the state object last loaded from the server: don't echo it back
  const replacing = useRef(false); // a reset or import is waiting to be saved: it wins over whatever the server has
  const timer = useRef<ReturnType<typeof setTimeout>>();
  stateRef.current = state;

  const writeMeta = () => {
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify({ version: version.current, dirty: dirty.current } satisfies SyncMeta));
    } catch { /* storage full or blocked */ }
  };

  const adopt = (data: PlannerState, v: number) => {
    version.current = v;
    dirty.current = false;
    fromServer.current = data;
    setState(data);
    writeMeta();
  };

  const flush = async (keepalive = false): Promise<void> => {
    clearTimeout(timer.current);
    const sent = stateRef.current;
    if (!remote.current || !dirty.current || inFlight.current || !sent) return;
    inFlight.current = true;
    setSync("saving");
    let retry = false;
    try {
      // The server refuses an incomplete planner, and this copy may predate a section.
      const body = JSON.stringify({ data: completePlanner(sent) ?? sent, version: version.current });
      const res = await fetch(API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: keepalive && body.length < 60_000, // browsers cap keepalive bodies at 64 KB
      });
      if (res.ok) {
        version.current = (await res.json()).version;
        if (stateRef.current === sent) dirty.current = false;
        replacing.current = false;
        retry = dirty.current; // edited again while saving
        setSync(dirty.current ? "saving" : "saved");
      } else if (res.status === 409) {
        const row = await res.json();
        if (row?.data && replacing.current) {
          // A deliberate reset/import: overwrite the newer server copy instead of giving way to it.
          version.current = row.version;
          retry = true;
        } else if (row?.data) {
          try { localStorage.setItem(CONFLICT_KEY, JSON.stringify(sent)); } catch { /* ignore */ }
          adopt(row.data as PlannerState, row.version);
          setSync("conflict");
        } else {
          version.current = 0; // the stored row is gone: create it again
          retry = true;
        }
      } else if (res.status === 503) {
        remote.current = false;
        setSync("local");
      } else if (res.status === 401) {
        setSync("offline");
        toLogin();
      } else setSync("error");
    } catch {
      setSync("offline");
    } finally {
      inFlight.current = false;
      writeMeta();
    }
    if (retry) void flush();
  };

  const schedule = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  // Load: the server copy when there is a database, else (or when unreachable) the copy cached in this browser.
  useEffect(() => {
    let cancelled = false;
    let cached: PlannerState | null = null;
    let meta: SyncMeta = { version: 0, dirty: false };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) cached = JSON.parse(raw) as PlannerState;
      const m = localStorage.getItem(SYNC_KEY);
      if (m) meta = JSON.parse(m) as SyncMeta;
    } catch { /* fall back to the sample */ }

    const useLocal = (status: SyncStatus) => {
      setState(cached ?? seedState());
      setSync(status);
    };

    (async () => {
      try {
        const res = await fetch(API, { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 503) return useLocal("local");
        if (res.status === 401) return toLogin();
        remote.current = true;
        if (res.status === 404) {
          // Empty database: upload what this browser has (or the sample) as the first version.
          version.current = 0;
          dirty.current = true;
          setState(cached ?? seedState());
          setSync("saving");
          return;
        }
        if (!res.ok) throw new Error(String(res.status));
        const row = (await res.json()) as { data: PlannerState; version: number };
        if (cancelled) return;
        if (cached && meta.dirty && meta.version === row.version) {
          // Edits made offline on top of the latest server copy: keep them and send them.
          version.current = row.version;
          dirty.current = true;
          setState(cached);
          setSync("saving");
        } else {
          adopt(row.data, row.version);
          setSync("saved");
        }
      } catch {
        if (cancelled) return;
        // Server unreachable: work from the cache and try to save later.
        remote.current = true;
        version.current = meta.version;
        dirty.current = meta.dirty;
        useLocal("offline");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Every change: cache it in this browser, and queue a save to the server unless it just came from there.
  useEffect(() => {
    if (!state) return;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
    if (state === fromServer.current) return;
    if (remote.current) {
      dirty.current = true;
      writeMeta();
      schedule();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // Pick up other devices' changes on return to the tab, retry when back online, and flush before the page goes away.
  useEffect(() => {
    const refresh = async () => {
      if (!remote.current) return;
      if (dirty.current) return void flush();
      if (inFlight.current) return;
      try {
        const res = await fetch(API, { cache: "no-store" });
        if (res.status === 401) return toLogin();
        if (!res.ok) return;
        const row = (await res.json()) as { data: PlannerState; version: number };
        if (row.version !== version.current && !dirty.current && !inFlight.current) adopt(row.data, row.version);
        setSync("saved");
      } catch {
        setSync("offline");
      }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    const onHide = () => { if (dirty.current) void flush(true); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refresh);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pagehide", onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (fn: (s: PlannerState) => PlannerState) =>
    setState((s) => (s ? fn(structuredClone(s)) : s));

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "family-planner-backup.json";
    a.click();
  };

  const importJson = (file: File) => {
    file.text().then((txt) => {
      try {
        const data = completePlanner(JSON.parse(txt));
        if (!data) throw new Error("Not a complete planner");
        replacing.current = true;
        setState(data);
      } catch {
        alert("That file could not be read as a planner backup.");
      }
    });
  };

  const resetToSample = () => {
    replacing.current = true;
    setState(seedState());
  };

  const signOut = async () => {
    await flush();
    try {
      const res = await fetch("/api/login", { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      alert("Couldn't sign out: the server can't be reached. Please try again.");
      return;
    }
    // Don't leave the planner readable in this browser, unless this is the only copy (no database, or unsaved edits).
    if (remote.current && !dirty.current) {
      try {
        localStorage.removeItem(KEY);
        localStorage.removeItem(SYNC_KEY);
      } catch { /* storage blocked */ }
    }
    window.location.assign("/login");
  };

  return { state, update, exportJson, importJson, resetToSample, signOut, sync };
}

/** Is a medication scheduled on a given date (inside its course, on a scheduled weekday)? */
export function medDueOn(med: { schedule: string; customDays?: number[]; startDate?: string; endDate?: string }, dateStr: string) {
  if (med.startDate && dateStr < med.startDate) return false;
  if (med.endDate && dateStr > med.endDate) return false;
  const day = parseDate(dateStr).getDay();
  if (med.schedule === "daily") return true;
  if (med.schedule === "weekdays") return day >= 1 && day <= 5;
  return (med.customDays ?? []).includes(day);
}

/** "Coming up" alerts: refills within a week or running low, renewals and expiring documents within 60 days, birthdays within 2 weeks. */
export function buildAlerts(s: PlannerState) {
  const out: { kind: string; text: string }[] = [];
  const first = (id?: string) => s.members.find((x) => x.id === id)?.name.split(" ")[0] ?? "";
  const within = (ds: string | undefined, days: number) => {
    if (!ds) return false;
    const d = daysUntil(ds);
    return d >= 0 && d <= days;
  };
  s.medications.forEach((m) => {
    if (within(m.refillDate, 7)) out.push({ kind: "Refill", text: `Refill soon: ${m.name} (${first(m.memberId)}) by ${fmtDate(m.refillDate)}` });
    else if (m.quantityLeft <= 5) out.push({ kind: "Low stock", text: `Running low: ${m.name} (${first(m.memberId)}) — ${m.quantityLeft} left` });
  });
  s.policies.forEach((p) => {
    if (within(p.renewalDate, 60)) out.push({ kind: "Renewal", text: `${p.type} insurance (${p.provider}) renews ${fmtDate(p.renewalDate)}` });
  });
  s.infos.forEach((i) => {
    if (within(i.expiryDate, 60)) out.push({ kind: "Expiring", text: `${i.label} expires ${fmtDate(i.expiryDate!)}` });
  });
  s.members.forEach((m) => {
    if (isDriver(m) && m.licenseExpiry && daysUntil(m.licenseExpiry) <= 60)
      out.push({ kind: "Licence", text: `${m.name.split(" ")[0]}'s driver's licence ${daysUntil(m.licenseExpiry) < 0 ? "expired" : "expires"} ${fmtDate(m.licenseExpiry)}` });
  });
  (s.vehicles ?? []).forEach((v) => {
    const car = v.name || vehicleTitle(v);
    const soon = (ds?: string) => !!ds && daysUntil(ds) <= 30; // includes overdue
    if (soon(v.registrationExpiry)) out.push({ kind: "Car", text: `${car}: registration ${daysUntil(v.registrationExpiry!) < 0 ? "expired" : "renews"} ${fmtDate(v.registrationExpiry!)}` });
    if (soon(v.inspectionDue)) out.push({ kind: "Car", text: `${car}: inspection due ${fmtDate(v.inspectionDue!)}` });
    const oil = nextOilChange(s, v);
    if (oil?.last && ((oil.days ?? 99) <= 14 || (oil.milesLeft ?? 9999) <= 500))
      out.push({ kind: "Car", text: `${car}: oil change due ${[oil.date && fmtDate(oil.date), oil.miles != null && `${oil.miles.toLocaleString()} mi`].filter(Boolean).join(" or ")}` });
  });
  const now = parseDate(todayStr());
  s.members.forEach((m) => {
    if (!m.dob) return;
    const b = parseDate(m.dob);
    const next = new Date(now.getFullYear(), b.getMonth(), b.getDate(), 12);
    if (next < now) next.setFullYear(now.getFullYear() + 1);
    const diff = Math.round((next.getTime() - now.getTime()) / 86400000);
    if (diff <= 14) out.push({ kind: "Birthday", text: `${m.name.split(" ")[0]}'s birthday ${diff === 0 ? "is today" : `in ${diff} day${diff === 1 ? "" : "s"}`}` });
  });
  return out;
}

/** Tasks to show on a day: those dated that day, plus (on today) overdue
 *  tasks that are still open or were ticked off today. */
export function tasksDueOn(s: PlannerState, date: string): Task[] {
  const today = todayStr();
  return s.tasks.filter((x) =>
    x.date === date || (date === today && x.date < date && (!x.done || x.doneOn === date)));
}
