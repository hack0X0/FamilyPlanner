"use client";

import { useEffect, useState } from "react";
import { usePlanner } from "@/lib/store";
import { Dashboard, Groceries, SelfCare, Workouts, Notes, Money, Settings } from "@/components/sections";
import { Family, Medications } from "@/components/family";
import { Calendar } from "@/components/calendar";
import { Cars } from "@/components/cars";
import { Icon, type IconName } from "@/components/ui";

const TABS = [
  { id: "today", label: "Today", short: "Today", icon: "sun" },
  { id: "family", label: "Family", short: "Family", icon: "users" },
  { id: "medications", label: "Medications", short: "Meds", icon: "pill" },
  { id: "calendar", label: "Calendar", short: "Calendar", icon: "calendar" },
  { id: "cars", label: "Cars", short: "Cars", icon: "car" },
  { id: "groceries", label: "Groceries", short: "Shop", icon: "basket" },
  { id: "selfcare", label: "Self-Care", short: "Care", icon: "heart" },
  { id: "workouts", label: "Workouts", short: "Gym", icon: "dumbbell" },
  { id: "notes", label: "Notes", short: "Notes", icon: "notes" },
  { id: "money", label: "Money", short: "Money", icon: "wallet" },
] as const satisfies readonly { id: string; label: string; short: string; icon: IconName }[];

type TabId = (typeof TABS)[number]["id"] | "settings";

export default function Home() {
  const { state, update, exportJson, importJson, resetToSample, sync } = usePlanner();
  const [tab, setTab] = useState<TabId>("today");

  // Allow linking straight to a page, e.g. /?tab=medications
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("tab");
    if (want && (want === "settings" || TABS.some((t) => t.id === want))) setTab(want as TabId);
  }, []);

  if (!state) return <p className="p-8 text-dim">Loading your planner…</p>;

  const go = (id: TabId) => { setTab(id); window.scrollTo({ top: 0 }); };

  const navItem = (id: TabId, label: string, icon: IconName) => (
    <button
      key={id}
      onClick={() => go(id)}
      className={`flex items-center gap-3 w-full text-left px-3 py-2.5 rounded-xl text-sm transition-colors ${
        tab === id ? "bg-accent-soft text-accent-dark font-medium" : "text-dim hover:bg-sand hover:text-ink"
      }`}
    >
      <Icon name={icon} className="w-[18px] h-[18px]" />
      {label}
    </button>
  );

  return (
    <div className="min-h-screen">
      {/* Sidebar (desktop) */}
      <aside className="hidden md:flex md:flex-col fixed inset-y-0 left-0 w-60 bg-white border-r border-line px-4 pb-5 z-40">
        <div className="px-2 pt-6 pb-5">
          <p className="font-serif text-[22px] leading-tight text-ink">Family Planner</p>
          <p className="text-xs text-dim mt-1">
            {new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
          </p>
        </div>
        <nav className="space-y-1">{TABS.map((t) => navItem(t.id, t.label, t.icon))}</nav>
        <div className="mt-auto">{navItem("settings", "Settings", "settings")}</div>
      </aside>

      {/* Main */}
      <main className="md:ml-60">
        <div className={`${tab === "calendar" ? "max-w-[1600px] lg:px-8" : "max-w-[960px] lg:px-10"} mx-auto px-4 sm:px-6 pt-5 md:pt-8 pb-28 md:pb-12`}>
          <p className="font-serif text-xl mb-4 md:hidden">Family Planner</p>
          {tab === "today" && <Dashboard s={state} up={update} go={go} />}
          {tab === "family" && <Family s={state} up={update} />}
          {tab === "medications" && <Medications s={state} up={update} />}
          {tab === "calendar" && <Calendar s={state} up={update} />}
          {tab === "cars" && <Cars s={state} up={update} />}
          {tab === "groceries" && <Groceries s={state} up={update} />}
          {tab === "selfcare" && <SelfCare s={state} up={update} />}
          {tab === "workouts" && <Workouts s={state} up={update} />}
          {tab === "notes" && <Notes s={state} up={update} />}
          {tab === "money" && <Money s={state} up={update} />}
          {tab === "settings" && <Settings onExport={exportJson} onImport={importJson} onReset={resetToSample} sync={sync} />}
        </div>
      </main>

      {/* Bottom tab bar (mobile) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-line flex overflow-x-auto">
        {[...TABS, { id: "settings", label: "Settings", short: "Settings", icon: "settings" } as const].map((t) => (
          <button
            key={t.id}
            onClick={() => go(t.id)}
            className={`flex-1 min-w-[60px] py-2 text-[10px] flex flex-col items-center gap-0.5 ${tab === t.id ? "text-accent font-medium" : "text-dim"}`}
          >
            <Icon name={t.icon} className="w-[18px] h-[18px]" />
            {t.short}
          </button>
        ))}
      </nav>
    </div>
  );
}
