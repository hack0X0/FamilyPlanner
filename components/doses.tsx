"use client";

import type { DoseLog, Medication, PlannerState } from "@/lib/types";
import { uid, medDueOn } from "@/lib/store";
import { type Up, Avatar, CheckCircle, findMember, fmtTime } from "@/components/ui";

export type Dose = { m: Medication; time: string; log?: DoseLog };

/** Every scheduled dose on `date`, sorted by time, optionally for one person. */
export function dosesOn(s: PlannerState, date: string, memberId?: string): Dose[] {
  return s.medications
    .filter((m) => (!memberId || m.memberId === memberId) && medDueOn(m, date))
    .flatMap((m) => m.times.map((time) => ({ m, time, log: s.doseLogs.find((l) => l.medicationId === m.id && l.date === date && l.time === time) })))
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** Circle = taken; clicking again undoes it and gives the pill back to the count. */
function toggleTaken(up: Up, medId: string, date: string, time: string) {
  up((p) => {
    const i = p.doseLogs.findIndex((l) => l.medicationId === medId && l.date === date && l.time === time);
    const med = p.medications.find((x) => x.id === medId);
    if (i >= 0 && p.doseLogs[i].status === "taken") {
      p.doseLogs.splice(i, 1);
      if (med) med.quantityLeft++;
    } else {
      if (i >= 0) p.doseLogs.splice(i, 1);
      p.doseLogs.push({ id: uid(), medicationId: medId, date, time, status: "taken" });
      if (med && med.quantityLeft > 0) med.quantityLeft--;
    }
    return p;
  });
}

/** Skip; clicking again on a skipped dose clears it. */
function toggleSkip(up: Up, medId: string, date: string, time: string) {
  up((p) => {
    const i = p.doseLogs.findIndex((l) => l.medicationId === medId && l.date === date && l.time === time);
    const med = p.medications.find((x) => x.id === medId);
    if (i >= 0) {
      const wasTaken = p.doseLogs[i].status === "taken";
      p.doseLogs.splice(i, 1);
      if (wasTaken && med) med.quantityLeft++;
      if (!wasTaken) return p;
    }
    p.doseLogs.push({ id: uid(), medicationId: medId, date, time, status: "skipped" });
    return p;
  });
}

export function DoseList({ s, up, date, memberId, divided, empty = "No doses due." }: { s: PlannerState; up: Up; date: string; memberId?: string; divided?: boolean; empty?: string }) {
  const doses = dosesOn(s, date, memberId);
  if (!doses.length) return <p className="text-sm text-dim py-2">{empty}</p>;
  return (
    <div>
      {doses.map(({ m, time, log }) => {
        const who = findMember(s, m.memberId);
        const taken = log?.status === "taken", skipped = log?.status === "skipped";
        return (
          <div key={m.id + time} className={`flex items-center gap-3 py-2.5 ${divided ? "border-b border-line last:border-0" : ""} ${skipped ? "opacity-50" : ""}`}>
            <CheckCircle checked={taken} label={`Mark ${m.name} taken`} onClick={() => toggleTaken(up, m.id, date, time)} />
            <span className="w-[68px] shrink-0 text-sm text-accent-dark">{fmtTime(time)}</span>
            <div className="flex-1 min-w-0">
              <p className={`text-sm truncate ${taken ? "line-through text-dim" : "text-ink"}`} title={`${m.name} · ${m.dosage}`}>
                {m.name}{m.dosage ? ` · ${m.dosage}` : ""}
              </p>
              <p className="text-xs text-dim truncate">{[who?.name, m.instructions].filter(Boolean).join(" · ")}</p>
            </div>
            <Avatar m={who} size="sm" />
            <button className="w-10 text-right text-xs text-dim hover:text-ink shrink-0" onClick={() => toggleSkip(up, m.id, date, time)}>
              {skipped ? "Undo" : "Skip"}
            </button>
          </div>
        );
      })}
    </div>
  );
}
