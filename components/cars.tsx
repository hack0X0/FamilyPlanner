"use client";

import { useState } from "react";
import type { PlannerState, ServiceKind, ServiceRecord, Vehicle } from "@/lib/types";
import { uid, todayStr, daysUntil, fmtDate, nextOilChange, vehicleTitle, isDriver } from "@/lib/store";
import {
  type Up, card, input, select, btn, ghostBtn, pillBtn, linkBtn, eyebrow, findMember,
  Icon, PageHeader, CardHeader, Field, Avatar, MemberChip, IconButton, Badge, DueBadge, CopyButton, PlusButton,
} from "@/components/ui";
import { Detail, FormActions, PolicyForm } from "@/components/family";

const FUELS: Vehicle["fuel"][] = ["Gas", "Diesel", "Hybrid", "Electric"];
const KINDS: ServiceKind[] = ["Oil change", "Tires", "Brakes", "Battery", "Inspection", "Registration", "Repair", "Car wash", "Other"];
const miles = (n: number) => `${n.toLocaleString()} mi`;
const money = (n: number) => `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

/* ---------- Add / edit a vehicle ---------- */

function VehicleForm({ s, initial, onSave, onCancel }: { s: PlannerState; initial?: Vehicle; onSave: (v: Omit<Vehicle, "id">) => void; onCancel: () => void }) {
  const [f, setF] = useState({
    name: initial?.name ?? "", year: initial?.year ?? "", make: initial?.make ?? "", model: initial?.model ?? "", color: initial?.color ?? "",
    plate: initial?.plate ?? "", vin: initial?.vin ?? "", fuel: initial?.fuel ?? "Gas",
    mileage: initial ? String(initial.mileage) : "", registrationExpiry: initial?.registrationExpiry ?? "", inspectionDue: initial?.inspectionDue ?? "",
    oilEveryMiles: initial?.oilEveryMiles != null ? String(initial.oilEveryMiles) : initial ? "" : "5000",
    oilEveryMonths: initial?.oilEveryMonths != null ? String(initial.oilEveryMonths) : initial ? "" : "6",
    tireSize: initial?.tireSize ?? "", roadsidePhone: initial?.roadsidePhone ?? "", notes: initial?.notes ?? "",
    driverIds: initial?.driverIds ?? [],
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const toggle = (id: string) => setF({ ...f, driverIds: f.driverIds.includes(id) ? f.driverIds.filter((x) => x !== id) : [...f.driverIds, id] });
  // Members marked as drivers, plus anyone already assigned to this car.
  const drivers = s.members.filter((m) => isDriver(m) || f.driverIds.includes(m.id));
  const ok = f.name.trim() || f.make.trim() || f.model.trim();
  const save = () => {
    if (!ok) return;
    const mileage = num(f.mileage) ?? 0;
    onSave({
      name: f.name.trim(), year: f.year.trim(), make: f.make.trim(), model: f.model.trim(), color: f.color.trim(),
      plate: f.plate.trim().toUpperCase(), vin: f.vin.trim().toUpperCase(), fuel: f.fuel as Vehicle["fuel"],
      driverIds: f.driverIds, mileage,
      mileageDate: initial && initial.mileage === mileage ? initial.mileageDate : todayStr(),
      policyId: initial?.policyId,
      registrationExpiry: f.registrationExpiry || undefined, inspectionDue: f.inspectionDue || undefined,
      oilEveryMiles: num(f.oilEveryMiles), oilEveryMonths: num(f.oilEveryMonths),
      tireSize: f.tireSize.trim() || undefined, roadsidePhone: f.roadsidePhone.trim() || undefined, notes: f.notes.trim(),
    });
  };
  return (
    <section className={`${card} mb-5`}>
      <CardHeader icon="car" title={initial ? `Edit ${initial.name || vehicleTitle(initial)}` : "Add a vehicle"} />
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Nickname"><input autoFocus className={input} placeholder="Family SUV" value={f.name} onChange={set("name")} /></Field>
        <Field label="Year"><input className={input} inputMode="numeric" placeholder="2020" value={f.year} onChange={set("year")} /></Field>
        <Field label="Make"><input className={input} placeholder="Toyota" value={f.make} onChange={set("make")} /></Field>
        <Field label="Model"><input className={input} placeholder="RAV4" value={f.model} onChange={set("model")} /></Field>
        <Field label="Licence plate"><input className={input} value={f.plate} onChange={set("plate")} /></Field>
        <Field label="VIN"><input className={input} value={f.vin} onChange={set("vin")} /></Field>
        <Field label="Colour"><input className={input} value={f.color} onChange={set("color")} /></Field>
        <Field label="Fuel"><select className={select} value={f.fuel} onChange={set("fuel")}>{FUELS.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Mileage (odometer)"><input type="number" min={0} className={input} value={f.mileage} onChange={set("mileage")} /></Field>
        <Field label="Registration expires"><input type="date" className={input} value={f.registrationExpiry} onChange={set("registrationExpiry")} /></Field>
        <Field label="Inspection due"><input type="date" className={input} value={f.inspectionDue} onChange={set("inspectionDue")} /></Field>
        <Field label="Tire size"><input className={input} placeholder="225/65R17" value={f.tireSize} onChange={set("tireSize")} /></Field>
        {f.fuel !== "Electric" && <>
          <Field label="Oil change every (miles)"><input type="number" min={0} className={input} value={f.oilEveryMiles} onChange={set("oilEveryMiles")} /></Field>
          <Field label="…or every (months)"><input type="number" min={0} className={input} value={f.oilEveryMonths} onChange={set("oilEveryMonths")} /></Field>
        </>}
        <Field label="Roadside assistance phone"><input className={input} value={f.roadsidePhone} onChange={set("roadsidePhone")} /></Field>
        <Field label="Notes" className={f.fuel !== "Electric" ? "" : "md:col-span-3"}><input className={input} placeholder="Where the spare key is, lease details…" value={f.notes} onChange={set("notes")} /></Field>
        <div className="sm:col-span-2 md:col-span-4">
          <span className="text-xs text-dim block mb-1.5">Drivers</span>
          {drivers.length ? (
            <div className="flex flex-wrap gap-2">{drivers.map((m) => <MemberChip key={m.id} m={m} active={f.driverIds.includes(m.id)} onClick={() => toggle(m.id)} />)}</div>
          ) : <p className="text-sm text-dim">No one in the family is marked as a driver yet. Set &quot;Driver: Yes&quot; on the Family page.</p>}
        </div>
      </div>
      <FormActions saveLabel={initial ? "Save changes" : "Add vehicle"} onCancel={onCancel} onSave={save} />
    </section>
  );
}

/* ---------- Pieces of a vehicle card ---------- */

function MileageField({ v, up }: { v: Vehicle; up: Up }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(String(v.mileage));
  const save = () => {
    const n = num(val);
    if (n != null && n >= 0) up((p) => { const y = p.vehicles!.find((x) => x.id === v.id)!; y.mileage = n; y.mileageDate = todayStr(); return p; });
    setEdit(false);
  };
  if (edit) return (
    <span className="flex items-center gap-1.5">
      <input autoFocus type="number" min={0} aria-label="Current mileage" className="bg-sand rounded-lg px-2 py-1 text-sm w-[110px] outline-none" value={val}
        onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEdit(false); }} />
      <button className={linkBtn} onClick={save}>Save</button>
    </span>
  );
  return (
    <span className="flex items-center gap-2">
      {miles(v.mileage)}
      {v.mileageDate && <span className="text-xs text-dim">· {fmtDate(v.mileageDate)}</span>}
      <button className="text-xs text-accent hover:text-accent-dark font-medium" onClick={() => { setVal(String(v.mileage)); setEdit(true); }}>Update</button>
    </span>
  );
}

/** Registration, inspection, oil change and insurance: one row each with a due badge. */
function DueList({ s, v }: { s: PlannerState; v: Vehicle }) {
  const pol = s.policies.find((p) => p.id === v.policyId);
  const oil = nextOilChange(s, v);
  const rows: { label: string; when: React.ReactNode; badge?: React.ReactNode }[] = [];
  if (v.registrationExpiry) rows.push({ label: "Registration", when: fmtDate(v.registrationExpiry), badge: <DueBadge verb="Renews" days={daysUntil(v.registrationExpiry)} urgentWithin={30} /> });
  if (v.inspectionDue) rows.push({ label: "Inspection", when: fmtDate(v.inspectionDue), badge: <DueBadge verb="Due" days={daysUntil(v.inspectionDue)} urgentWithin={30} /> });
  if (oil && !oil.last) rows.push({ label: "Oil change", when: <span className="text-dim">Log an oil change below to start reminders</span> });
  if (oil?.last) {
    const byMiles = oil.milesLeft != null && (oil.days == null || oil.milesLeft <= 500);
    rows.push({
      label: "Oil change",
      when: [oil.date && fmtDate(oil.date), oil.miles != null && miles(oil.miles)].filter(Boolean).join(" or "),
      badge: byMiles
        ? <Badge tone={oil.milesLeft! <= 500 ? "danger" : "clay"} icon={oil.milesLeft! <= 500 ? "alert" : undefined}>{oil.milesLeft! < 0 ? `${miles(-oil.milesLeft!)} over` : `In ${miles(oil.milesLeft!)}`}</Badge>
        : oil.days != null ? <DueBadge verb="Due" days={oil.days} /> : undefined,
    });
  }
  if (pol?.renewalDate) rows.push({ label: "Insurance", when: fmtDate(pol.renewalDate), badge: <DueBadge verb="Renews" days={daysUntil(pol.renewalDate)} urgentWithin={30} /> });
  if (!rows.length) return <p className="text-sm text-dim">Add registration and inspection dates to get reminders.</p>;
  return (
    <div className="divide-y divide-line">
      {rows.map((r) => (
        <div key={r.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
          <span className="w-[92px] shrink-0 font-medium text-ink">{r.label}</span>
          <span className="flex-1 min-w-[120px] text-ink/90">{r.when}</span>
          {r.badge}
        </div>
      ))}
    </div>
  );
}

function InsuranceBlock({ s, up, v }: { s: PlannerState; up: Up; v: Vehicle }) {
  const [mode, setMode] = useState<"view" | "pick" | "new">("view");
  const pol = s.policies.find((p) => p.id === v.policyId);
  const link = (id?: string) => up((p) => { p.vehicles!.find((x) => x.id === v.id)!.policyId = id; return p; });
  const options = [...s.policies].sort((a, b) => Number(b.type === "Auto") - Number(a.type === "Auto"));

  if (mode === "new") return (
    <PolicyForm s={s} defaults={{ type: "Auto", coveredMemberIds: v.driverIds }} onCancel={() => setMode("view")}
      onSave={(data) => {
        const id = uid();
        up((p) => { p.policies.push({ id, ...data }); p.vehicles!.find((x) => x.id === v.id)!.policyId = id; return p; });
        setMode("view");
      }} />
  );

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Icon name="shield" className="w-4 h-4 text-dim" />
        <p className={`${eyebrow} flex-1`}>Insurance</p>
        {pol && mode === "view" && <button className="text-xs text-accent hover:text-accent-dark font-medium" onClick={() => setMode("pick")}>Change</button>}
      </div>
      {pol && mode === "view" ? (
        <div className="rounded-xl bg-sand/60 p-3.5 space-y-1.5">
          <p className="text-sm font-medium text-ink">{pol.provider}{pol.plan && <span className="font-normal text-dim"> · {pol.plan}</span>}</p>
          {pol.policyNumber && <Detail label="Policy #"><span className="font-mono text-[13px]">{pol.policyNumber}</span><CopyButton text={pol.policyNumber} /></Detail>}
          {pol.premium > 0 && <Detail label="Premium">{money(pol.premium)}/mo</Detail>}
          {(pol.startDate || pol.renewalDate) && <Detail label="Term">{pol.startDate ? `${fmtDate(pol.startDate)} → ` : "Renews "}{fmtDate(pol.renewalDate)}</Detail>}
          {pol.phone && <a href={`tel:${pol.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2 text-sm text-dim hover:text-ink"><Icon name="phone" className="w-3.5 h-3.5" />{pol.phone}</a>}
          <p className="text-xs text-dim pt-1">Edit the policy itself on the Family page.</p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {options.length > 0 && (
            <select aria-label="Insurance policy" className={`${select} basis-[220px] grow`} value={pol?.id ?? ""} onChange={(e) => { link(e.target.value || undefined); setMode("view"); }}>
              <option value="">{pol ? "No insurance linked" : "Choose an existing policy…"}</option>
              {options.map((p) => <option key={p.id} value={p.id}>{p.provider}{p.plan ? ` · ${p.plan}` : ""} ({p.type})</option>)}
            </select>
          )}
          <button className={`${ghostBtn} border border-line`} onClick={() => setMode("new")}>+ New policy</button>
          {mode === "pick" && <button className={ghostBtn} onClick={() => setMode("view")}>Cancel</button>}
        </div>
      )}
    </div>
  );
}

function ServiceLog({ s, up, v }: { s: PlannerState; up: Up; v: Vehicle }) {
  const [all, setAll] = useState(false);
  const [f, setF] = useState({ date: todayStr(), kind: "Oil change" as ServiceKind, mileage: "", cost: "", shop: "", notes: "" });
  const records = (s.serviceRecords ?? []).filter((r) => r.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date));
  const year = todayStr().slice(0, 4);
  const spent = records.filter((r) => r.date.startsWith(year)).reduce((t, r) => t + (r.cost ?? 0), 0);
  const shown = all ? records : records.slice(0, 4);

  const add = () => {
    const rec: ServiceRecord = { id: uid(), vehicleId: v.id, date: f.date || todayStr(), kind: f.kind, mileage: num(f.mileage), cost: num(f.cost), shop: f.shop.trim(), notes: f.notes.trim() };
    up((p) => {
      (p.serviceRecords ??= []).push(rec);
      const y = p.vehicles!.find((x) => x.id === v.id)!;
      if (rec.mileage != null && rec.mileage > y.mileage) { y.mileage = rec.mileage; y.mileageDate = rec.date; }
      return p;
    });
    setF({ ...f, mileage: "", cost: "", shop: "", notes: "" });
  };

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <Icon name="wrench" className="w-4 h-4 text-dim" />
        <p className={`${eyebrow} flex-1`}>Service history</p>
        {spent > 0 && <span className="text-xs text-dim">{money(spent)} spent in {year}</span>}
      </div>
      {records.length === 0 && <p className="text-sm text-dim py-1">No service logged yet.</p>}
      <div className="divide-y divide-line">
        {shown.map((r) => (
          <div key={r.id} className="flex items-start gap-3 py-2.5 text-sm">
            <span className="w-[86px] shrink-0 text-xs text-dim pt-0.5">{fmtDate(r.date)}</span>
            <span className="flex-1 min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-medium text-ink">{r.kind}</span>
                {r.mileage != null && <span className="text-xs text-dim">{miles(r.mileage)}</span>}
                {r.shop && <span className="text-xs text-dim truncate">· {r.shop}</span>}
              </span>
              {r.notes && <span className="block text-xs text-dim mt-0.5">{r.notes}</span>}
            </span>
            {r.cost != null && <span className="text-ink shrink-0">{money(r.cost)}</span>}
            <IconButton icon="trash" label={`Delete ${r.kind} record`} onClick={() => up((p) => { p.serviceRecords = (p.serviceRecords ?? []).filter((x) => x.id !== r.id); return p; })} />
          </div>
        ))}
      </div>
      {records.length > 4 && <button className={`${linkBtn} mt-1`} onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${records.length}`}</button>}

      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-line">
        <input type="date" aria-label="Service date" className={`${input} basis-[150px] grow-0 shrink-0`} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        <select aria-label="Service type" className={`${select} basis-[140px] grow`} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ServiceKind })}>
          {KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
        <input type="number" min={0} aria-label="Mileage" placeholder="Mileage" className={`${input} basis-[110px] grow`} value={f.mileage} onChange={(e) => setF({ ...f, mileage: e.target.value })} />
        <input type="number" min={0} step="0.01" aria-label="Cost" placeholder="Cost $" className={`${input} basis-[90px] grow`} value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />
        <input aria-label="Shop" placeholder="Shop" className={`${input} basis-[140px] grow`} value={f.shop} onChange={(e) => setF({ ...f, shop: e.target.value })} />
        <input aria-label="Notes" placeholder="Notes" className={`${input} basis-[160px] grow`} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} onKeyDown={(e) => e.key === "Enter" && add()} />
        <PlusButton label="Log service" onClick={add} />
      </div>
    </div>
  );
}

/* ---------- Page ---------- */

export function Cars({ s, up }: { s: PlannerState; up: Up }) {
  const [editing, setEditing] = useState<string | null>(null); // vehicle id, or "new"
  const vehicles = s.vehicles ?? [];
  const close = () => setEditing(null);

  const remove = (v: Vehicle) => {
    const n = (s.serviceRecords ?? []).filter((r) => r.vehicleId === v.id).length;
    if (!confirm(`Remove ${v.name || vehicleTitle(v)}${n ? ` and its ${n} service record${n === 1 ? "" : "s"}` : ""}? Its insurance policy stays on the Family page.`)) return;
    up((p) => { p.vehicles = (p.vehicles ?? []).filter((x) => x.id !== v.id); p.serviceRecords = (p.serviceRecords ?? []).filter((r) => r.vehicleId !== v.id); return p; });
  };

  return (
    <div>
      <PageHeader title="Cars" subtitle="Vehicles, insurance, registration and service history in one place."
        right={<button className={pillBtn} onClick={() => setEditing("new")}><Icon name="plus" className="w-4 h-4" strokeWidth={2} />Add vehicle</button>} />

      {editing && (
        <VehicleForm key={editing} s={s} initial={vehicles.find((v) => v.id === editing)} onCancel={close}
          onSave={(data) => {
            up((p) => {
              p.vehicles ??= [];
              if (editing === "new") p.vehicles.push({ id: uid(), ...data });
              else Object.assign(p.vehicles.find((x) => x.id === editing)!, data);
              return p;
            });
            close();
          }} />
      )}

      {vehicles.length === 0 && !editing && (
        <section className={`${card} text-center py-12`}>
          <span className="mx-auto w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center"><Icon name="car" className="w-6 h-6" /></span>
          <p className="mt-3 text-ink">No vehicles yet</p>
          <p className="text-sm text-dim mt-1">Add a car to keep its plate, VIN, insurance, registration and service history handy.</p>
          <button className={`${btn} mt-4`} onClick={() => setEditing("new")}>Add your first vehicle</button>
        </section>
      )}

      <div className="space-y-5">
        {vehicles.map((v) => {
          const drivers = v.driverIds.map((id) => findMember(s, id)).filter(Boolean);
          const sub = [v.color, v.fuel].filter(Boolean).join(" · ");
          return (
            <section key={v.id} className={card}>
              {/* Header */}
              <div className="flex items-start gap-3">
                <span className="w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center shrink-0"><Icon name="car" className="w-6 h-6" /></span>
                <div className="flex-1 min-w-0">
                  <p className={eyebrow}>{v.name || "Vehicle"}</p>
                  <h2 className="font-serif text-[26px] leading-tight text-ink">{vehicleTitle(v)}</h2>
                  {sub && <p className="text-xs text-dim mt-0.5">{sub}</p>}
                </div>
                {drivers.length > 0 && (
                  <div className="hidden sm:flex items-center gap-1 pt-1" title={`Drivers: ${drivers.map((m) => m!.name).join(", ")}`}>
                    {drivers.map((m) => <Avatar key={m!.id} m={m} size="sm" />)}
                  </div>
                )}
                <IconButton icon="pencil" label={`Edit ${v.name || vehicleTitle(v)}`} onClick={() => setEditing(v.id)} />
                <IconButton icon="trash" label={`Remove ${v.name || vehicleTitle(v)}`} onClick={() => remove(v)} />
              </div>

              <div className="grid lg:grid-cols-2 gap-x-8 gap-y-6 mt-5">
                {/* Left: details and what's due */}
                <div className="space-y-6 min-w-0">
                  <div className="space-y-2">
                    {v.plate && <Detail label="Plate"><span className="font-mono text-[13px] bg-sand rounded px-1.5 py-0.5">{v.plate}</span><CopyButton text={v.plate} /></Detail>}
                    {v.vin && <Detail label="VIN"><span className="font-mono text-[13px] truncate">{v.vin}</span><CopyButton text={v.vin} /></Detail>}
                    <Detail label="Mileage"><MileageField v={v} up={up} /></Detail>
                    {v.tireSize && <Detail label="Tires">{v.tireSize}</Detail>}
                    {v.roadsidePhone && (
                      <Detail label="Roadside">
                        <a href={`tel:${v.roadsidePhone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1.5 hover:text-accent-dark"><Icon name="phone" className="w-3.5 h-3.5 text-dim" />{v.roadsidePhone}</a>
                      </Detail>
                    )}
                    {drivers.length > 0 && (
                      <Detail label="Drivers">{drivers.map((m) => m!.name.split(" ")[0]).join(", ")}</Detail>
                    )}
                    {v.notes && <p className="text-sm text-dim pt-1">{v.notes}</p>}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1"><Icon name="gauge" className="w-4 h-4 text-dim" /><p className={eyebrow}>Coming up</p></div>
                    <DueList s={s} v={v} />
                  </div>
                </div>

                {/* Right: insurance and service */}
                <div className="space-y-6 min-w-0">
                  <InsuranceBlock s={s} up={up} v={v} />
                  <ServiceLog s={s} up={up} v={v} />
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
