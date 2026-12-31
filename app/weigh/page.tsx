"use client";

import { useEffect, useRef, useState } from "react";
import { usePlanner, logWeight, todayStr, parseDate } from "@/lib/store";
import { card, input, btn, eyebrow, MemberChip } from "@/components/ui";

const LAST_MEMBER_KEY = "family-planner-v1-weigh-member";

/**
 * /weigh: just the weigh-in form, for a bookmark or home-screen shortcut.
 * `?member=<id or first name>` preselects a person; otherwise the last one used here is remembered.
 */
export default function WeighPage() {
  const { state, update, sync } = usePlanner();
  const [memberId, setMemberId] = useState("");
  const [date, setDate] = useState(todayStr());
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState<{ name: string; weight: number; diff?: number } | null>(null);
  const field = useRef<HTMLInputElement>(null);

  // Choose the starting person once the planner has loaded.
  useEffect(() => {
    if (!state || memberId) return;
    const want = (new URLSearchParams(location.search).get("member") ?? localStorage.getItem(LAST_MEMBER_KEY) ?? "").toLowerCase();
    const m = state.members.find((x) => x.id.toLowerCase() === want || x.name.split(" ")[0].toLowerCase() === want) ?? state.members[0];
    if (m) setMemberId(m.id);
    field.current?.focus();
  }, [state, memberId]);

  if (!state) return <p className="p-8 text-dim">Loading…</p>;

  const unit = state.weightUnit ?? "lb";
  const member = state.members.find((m) => m.id === memberId);
  const history = (state.weights ?? []).filter((w) => w.memberId === memberId).sort((a, b) => a.date.localeCompare(b.date));
  const last = history[history.length - 1];
  const n = parseFloat(value);
  const valid = !!memberId && n > 0;

  const pick = (id: string) => { setMemberId(id); setSaved(null); localStorage.setItem(LAST_MEMBER_KEY, id); field.current?.focus(); };
  const save = () => {
    if (!valid || !member) return;
    const before = history.filter((w) => w.date < date).pop();
    update((p) => logWeight(p, memberId, date || todayStr(), n));
    localStorage.setItem(LAST_MEMBER_KEY, memberId);
    setSaved({ name: member.name.split(" ")[0], weight: Math.round(n * 10) / 10, diff: before ? Math.round((n - before.weight) * 10) / 10 : undefined });
    setValue("");
  };
  const syncText = { loading: "Connecting…", local: "Saved on this device", saving: "Saving…", saved: "Saved", offline: "Offline: will sync later", conflict: "Updated from another device", error: "Couldn't save to the server" }[sync];

  return (
    <main className="min-h-screen bg-cream flex items-start sm:items-center justify-center p-4">
      <div className={`${card} w-full max-w-sm`}>
        <h1 className="font-serif text-2xl text-ink mb-1">Log weight</h1>
        <p className="text-sm text-dim mb-5">{syncText}</p>

        {state.members.length === 0 ? (
          <p className="text-sm text-dim">Add family members in the planner first.</p>
        ) : (
          <>
            <p className={eyebrow}>Who</p>
            <div className="flex flex-wrap gap-2 mb-5">
              {state.members.map((m) => <MemberChip key={m.id} m={m} active={m.id === memberId} onClick={() => pick(m.id)} />)}
            </div>

            <p className={eyebrow}>Weight ({unit})</p>
            <input
              ref={field}
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              className={`${input} text-2xl py-3 mb-1`}
              placeholder={last ? String(last.weight) : "0.0"}
              value={value}
              onChange={(e) => { setValue(e.target.value); setSaved(null); }}
              onKeyDown={(e) => e.key === "Enter" && save()}
            />
            <p className="text-xs text-dim mb-4">
              {last ? `Last: ${last.weight} ${unit} on ${parseDate(last.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "No weigh-ins yet."}
            </p>

            <p className={eyebrow}>Date</p>
            <input type="date" className={`${input} mb-5`} value={date} onChange={(e) => setDate(e.target.value)} />

            <button className={`${btn} w-full justify-center py-3 disabled:opacity-50`} disabled={!valid} onClick={save}>Save</button>

            {saved && (
              <p className="mt-4 rounded-xl bg-accent-soft text-accent-dark text-sm px-3 py-2">
                Saved {saved.weight} {unit} for {saved.name}
                {saved.diff !== undefined && ` (${saved.diff > 0 ? "+" : ""}${saved.diff} ${unit})`}.
              </p>
            )}
          </>
        )}

        <a href="/?tab=selfcare" className="block text-center text-sm text-accent-dark underline mt-6">Open the planner</a>
      </div>
    </main>
  );
}
