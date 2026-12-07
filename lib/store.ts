"use client";

import { useEffect, useState } from "react";
import type { DoseLog, Medication, PlannerState } from "./types";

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

const KEY = "family-planner-v1";

export function seedState(): PlannerState {
  const t = todayStr();
  const m1 = uid(), m2 = uid(), m3 = uid();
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
      { id: m1, name: "Alex Morgan", relationship: "Parent", dob: "1991-04-12", allergies: "None known", bloodType: "O+", phone: "(555) 010-1001", email: "", color: "#5f7a6b", notes: "Example member — edit or delete." },
      { id: m2, name: "Jordan Morgan", relationship: "Parent", dob: "1993-09-03", allergies: "Seasonal pollen", bloodType: "", phone: "(555) 010-1002", email: "", color: "#c47f5a", notes: "" },
      { id: m3, name: "Sam Morgan", relationship: "Child", dob: "2020-10-29", allergies: "Peanuts", bloodType: "", phone: "", email: "", color: "#7a8fb5", notes: "Carries an EpiPen in the school bag." },
    ],
    policies: [
      { id: uid(), type: "Health", provider: "Example Health Plan", plan: "Family PPO", policyNumber: "EXAMPLE-001", groupNumber: "GRP-EXAMPLE", coveredMemberIds: [m1, m2, m3], premium: 420, startDate: addDays(healthRenews, -365), renewalDate: healthRenews, phone: "(555) 010-2000", notes: "Example policy — replace with your real plan details." },
      { id: uid(), type: "Auto", provider: "Example Auto Insurance", plan: "Two cars, full coverage", policyNumber: "EXAMPLE-AUTO-002", groupNumber: "", coveredMemberIds: [m1, m2], premium: 165, startDate: addDays(autoRenews, -300), renewalDate: autoRenews, phone: "(555) 010-2001", notes: "" },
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
      { id: uid(), title: "Morning focus block", date: t, time: "09:00", memberId: m2 },
      { id: uid(), title: "Lunch walk", date: t, time: "12:30" },
      { id: uid(), title: "Evening wind-down", date: t, time: "20:00" },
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
    notes: [{ id: uid(), title: "Welcome", body: "Your family planner. Everything saves automatically on this device.", updatedAt: t }],
    income: 0,
    bills: [{ id: uid(), name: "Rent / Mortgage", amount: 0, dueDay: 1, paidMonths: [] }],
    expenses: [],
    water: {},
    waterGoal: 8,
    quotes: {},
    introDismissed: false,
  };
}

export function usePlanner() {
  const [state, setState] = useState<PlannerState | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      setState(raw ? (JSON.parse(raw) as PlannerState) : seedState());
    } catch {
      setState(seedState());
    }
  }, []);

  useEffect(() => {
    if (state) localStorage.setItem(KEY, JSON.stringify(state));
  }, [state]);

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
        setState(JSON.parse(txt) as PlannerState);
      } catch {
        alert("That file could not be read as a planner backup.");
      }
    });
  };

  const resetToSample = () => setState(seedState());

  return { state, update, exportJson, importJson, resetToSample };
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
