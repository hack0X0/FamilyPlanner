"use client";

import { useState } from "react";
import type { FamilyMember, ImportantInfo, InsurancePolicy, Medication, PlannerState } from "@/lib/types";
import { uid, todayStr, addDays, daysUntil, fmtDate, parseDate, isDriver, vehicleTitle } from "@/lib/store";
import {
  type Up, card, input, select, btn, ghostBtn, pillBtn, fmtTime, findMember,
  Icon, type IconName, PageHeader, SectionHeader, CardHeader, Field, Avatar, MemberPill, MemberChip, IconButton, DueBadge, CopyButton, MemberSelect,
} from "@/components/ui";
import { DoseList, dosesOn } from "@/components/doses";

const RELATIONSHIPS = ["Parent", "Child", "Partner", "Grandparent", "Other"];
const COLORS = ["#5f7a6b", "#c47f5a", "#7a8fb5", "#9b7aa8", "#b5975a", "#7a9ea0"];
const POLICY_TYPES: InsurancePolicy["type"][] = ["Health", "Dental", "Vision", "Auto", "Home", "Life", "Other"];
const INFO_TYPES: ImportantInfo["category"][] = ["Emergency Contact", "Doctor", "Pharmacy", "School", "Document", "Other"];
const INFO_LABEL: Record<ImportantInfo["category"], string> = {
  "Emergency Contact": "Emergency contact", Doctor: "Doctor & clinic", Pharmacy: "Pharmacy", School: "School", Document: "Document", Other: "Other",
};
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const looksLikePhone = (txt: string) => /^[\d\s()+\-.]{7,}$/.test(txt.trim());

function ageText(dob: string) {
  const b = parseDate(dob), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return `${a} ${a === 1 ? "year" : "years"} old`;
}

function Chip({ icon, children }: { icon: IconName; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 bg-sand rounded-full px-2.5 py-1 text-xs text-ink">
      <Icon name={icon} className="w-3 h-3 text-dim" />{children}
    </span>
  );
}

export function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-sm min-w-0">
      <span className="font-medium text-ink shrink-0">{label}</span>
      <span className="text-ink/90 min-w-0 flex items-center gap-1">{children}</span>
    </div>
  );
}

export function FormActions({ onSave, onCancel, saveLabel }: { onSave: () => void; onCancel: () => void; saveLabel: string }) {
  return (
    <div className="flex gap-2 mt-4">
      <button className={btn} onClick={onSave}>{saveLabel}</button>
      <button className={ghostBtn} onClick={onCancel}>Cancel</button>
    </div>
  );
}

/* ================= Family ================= */

function MemberForm({ initial, onSave, onCancel }: { initial?: FamilyMember; onSave: (m: Omit<FamilyMember, "id">) => void; onCancel: () => void }) {
  const [f, setF] = useState<Omit<FamilyMember, "id">>(() => initial
    ? { ...initial, isDriver: isDriver(initial) }
    : { name: "", relationship: "Child", dob: "", allergies: "", bloodType: "", phone: "", email: "", color: COLORS[0], notes: "", isDriver: false });
  const [driverTouched, setDriverTouched] = useState(!!initial);
  const setDriver = (v: boolean) => { setDriverTouched(true); setF({ ...f, isDriver: v }); };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <section className={`${card} mb-4`}>
      <CardHeader icon="users" title={initial ? `Edit ${initial.name}` : "Add a family member"} />
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Name"><input autoFocus className={input} value={f.name} onChange={set("name")} /></Field>
        <Field label="Role"><select className={select} value={f.relationship}
          onChange={(e) => setF({ ...f, relationship: e.target.value, isDriver: driverTouched ? f.isDriver : e.target.value !== "Child" })}>{RELATIONSHIPS.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Date of birth"><input type="date" className={input} value={f.dob} onChange={set("dob")} /></Field>
        <Field label="Blood type"><input className={input} value={f.bloodType} onChange={set("bloodType")} /></Field>
        <Field label="Allergies"><input className={input} value={f.allergies} onChange={set("allergies")} /></Field>
        <Field label="Phone"><input className={input} value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><input className={input} value={f.email} onChange={set("email")} /></Field>
        <Field label="Colour">
          <div className="flex gap-1.5 py-1.5">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => setF({ ...f, color: c })}
                className={`w-6 h-6 rounded-full ${f.color === c ? "ring-2 ring-offset-2 ring-ink/40" : ""}`} style={{ background: c }} />
            ))}
          </div>
        </Field>
        <Field label="Driver">
          <div className="inline-flex rounded-xl bg-sand p-1 w-full" role="radiogroup" aria-label="Driver">
            {[true, false].map((v) => (
              <button key={String(v)} type="button" role="radio" aria-checked={f.isDriver === v} onClick={() => setDriver(v)}
                className={`flex-1 rounded-lg py-1 text-sm transition-colors ${f.isDriver === v ? "bg-white text-ink shadow-sm font-medium" : "text-dim hover:text-ink"}`}>{v ? "Yes" : "No"}</button>
            ))}
          </div>
        </Field>
        {f.isDriver && <>
          <Field label="Driver's licence #"><input className={input} value={f.licenseNumber ?? ""} onChange={set("licenseNumber")} /></Field>
          <Field label="Licence expires"><input type="date" className={input} value={f.licenseExpiry ?? ""} onChange={set("licenseExpiry")} /></Field>
        </>}
        <Field label="Notes" className={f.isDriver ? "" : "md:col-span-3"}><input className={input} value={f.notes} onChange={set("notes")} /></Field>
      </div>
      <FormActions saveLabel={initial ? "Save changes" : "Add member"} onCancel={onCancel} onSave={() => f.name.trim() && onSave({ ...f, name: f.name.trim(), licenseNumber: f.isDriver ? f.licenseNumber?.trim() || undefined : undefined, licenseExpiry: f.isDriver ? f.licenseExpiry || undefined : undefined })} />
    </section>
  );
}

export function PolicyForm({ s, initial, defaults, onSave, onCancel }: { s: PlannerState; initial?: InsurancePolicy; defaults?: Partial<InsurancePolicy>; onSave: (p: Omit<InsurancePolicy, "id">) => void; onCancel: () => void }) {
  const [f, setF] = useState({
    type: initial?.type ?? defaults?.type ?? "Health", provider: initial?.provider ?? "", plan: initial?.plan ?? "", policyNumber: initial?.policyNumber ?? "", groupNumber: initial?.groupNumber ?? "",
    premium: initial?.premium ? String(initial.premium) : "", startDate: initial?.startDate ?? "", renewalDate: initial?.renewalDate ?? "", phone: initial?.phone ?? "", notes: initial?.notes ?? "",
    coveredMemberIds: initial?.coveredMemberIds ?? defaults?.coveredMemberIds ?? s.members.map((m) => m.id),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const toggle = (id: string) => setF({ ...f, coveredMemberIds: f.coveredMemberIds.includes(id) ? f.coveredMemberIds.filter((x) => x !== id) : [...f.coveredMemberIds, id] });
  return (
    <section className={`${card} mb-4`}>
      <CardHeader icon="shield" title={initial ? `Edit ${initial.provider}` : "Add an insurance policy"} />
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Type"><select className={select} value={f.type} onChange={set("type")}>{POLICY_TYPES.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Provider"><input autoFocus className={input} value={f.provider} onChange={set("provider")} /></Field>
        <Field label="Plan"><input className={input} placeholder="Family PPO" value={f.plan} onChange={set("plan")} /></Field>
        <Field label="Phone"><input className={input} value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Policy #"><input className={input} value={f.policyNumber} onChange={set("policyNumber")} /></Field>
        <Field label="Group #"><input className={input} value={f.groupNumber} onChange={set("groupNumber")} /></Field>
        <Field label="Premium $/mo"><input type="number" className={input} value={f.premium} onChange={set("premium")} /></Field>
        <div />
        <Field label="Term starts"><input type="date" className={input} value={f.startDate} onChange={set("startDate")} /></Field>
        <Field label="Renews on"><input type="date" className={input} value={f.renewalDate} onChange={set("renewalDate")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><input className={input} value={f.notes} onChange={set("notes")} /></Field>
        <div className="sm:col-span-2 md:col-span-4">
          <span className="text-xs text-dim block mb-1.5">Covered</span>
          <div className="flex flex-wrap gap-2">{s.members.map((m) => <MemberChip key={m.id} m={m} active={f.coveredMemberIds.includes(m.id)} onClick={() => toggle(m.id)} />)}</div>
        </div>
      </div>
      <FormActions saveLabel={initial ? "Save changes" : "Add policy"} onCancel={onCancel}
        onSave={() => f.provider.trim() && onSave({ ...f, provider: f.provider.trim(), type: f.type as InsurancePolicy["type"], premium: Number(f.premium) || 0 })} />
    </section>
  );
}

function InfoForm({ s, initial, onSave, onCancel }: { s: PlannerState; initial?: ImportantInfo; onSave: (i: Omit<ImportantInfo, "id">) => void; onCancel: () => void }) {
  const [f, setF] = useState({ category: initial?.category ?? "Doctor", label: initial?.label ?? "", detail: initial?.detail ?? "", memberId: initial?.memberId ?? "", expiryDate: initial?.expiryDate ?? "", notes: initial?.notes ?? "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <section className={`${card} mb-4`}>
      <CardHeader icon="stethoscope" title={initial ? `Edit ${initial.label || "info"}` : "Add important info"} />
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Category"><select className={select} value={f.category} onChange={set("category")}>{INFO_TYPES.map((r) => <option key={r} value={r}>{INFO_LABEL[r]}</option>)}</select></Field>
        <Field label="Name"><input autoFocus className={input} placeholder="Sam's pediatrician" value={f.label} onChange={set("label")} /></Field>
        <Field label="Phone / address / number"><input className={input} value={f.detail} onChange={set("detail")} /></Field>
        <Field label="For"><MemberSelect s={s} value={f.memberId} onChange={(id) => setF({ ...f, memberId: id })} /></Field>
        <Field label="Expires (documents)"><input type="date" className={input} value={f.expiryDate} onChange={set("expiryDate")} /></Field>
        <Field label="Notes" className="md:col-span-3"><input className={input} value={f.notes} onChange={set("notes")} /></Field>
      </div>
      <FormActions saveLabel={initial ? "Save changes" : "Add info"} onCancel={onCancel}
        onSave={() => f.label.trim() && onSave({ ...f, label: f.label.trim(), category: f.category as ImportantInfo["category"], memberId: f.memberId || undefined, expiryDate: f.expiryDate || undefined })} />
    </section>
  );
}

export function Family({ s, up }: { s: PlannerState; up: Up }) {
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ kind: "member" | "policy" | "info"; id: string } | null>(null);
  const match = (...parts: (string | undefined)[]) => parts.join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const isEditing = (kind: "member" | "policy" | "info") => editing?.kind === kind;
  const close = () => setEditing(null);

  const members = s.members.filter((m) => match(m.name, m.relationship, m.allergies, m.phone, m.email, m.notes));
  const policies = s.policies.filter((p) => match(p.provider, p.type, p.plan, p.policyNumber, p.groupNumber, p.phone, p.notes));
  const infos = s.infos.filter((i) => match(i.label, INFO_LABEL[i.category], i.detail, i.notes));
  const covers = (p: InsurancePolicy, id: string) => p.coveredMemberIds.length === 0 || p.coveredMemberIds.includes(id);

  const removeMember = (m: FamilyMember) => {
    const meds = s.medications.filter((x) => x.memberId === m.id).length;
    const logged = (s.symptoms ?? []).filter((x) => x.memberId === m.id).length;
    const also = [meds && plural(meds, "medication", "medications"), logged && plural(logged, "symptom entry", "symptom entries")].filter(Boolean).join(" and ");
    if (!confirm(`Remove ${m.name}${also ? ` with ${also}` : ""}?`)) return;
    up((p) => {
      const medIds = new Set(p.medications.filter((x) => x.memberId === m.id).map((x) => x.id));
      p.members = p.members.filter((x) => x.id !== m.id);
      p.medications = p.medications.filter((x) => !medIds.has(x.id));
      p.doseLogs = p.doseLogs.filter((l) => !medIds.has(l.medicationId));
      p.symptoms = p.symptoms?.filter((x) => x.memberId !== m.id);
      p.policies.forEach((x) => { x.coveredMemberIds = x.coveredMemberIds.filter((id) => id !== m.id); });
      p.vehicles?.forEach((v) => { v.driverIds = v.driverIds.filter((id) => id !== m.id); });
      [...p.tasks, ...p.events, ...p.infos].forEach((x) => { if (x.memberId === m.id) x.memberId = undefined; });
      return p;
    });
  };

  return (
    <div>
      <PageHeader title="Family" subtitle="Everyone's details in one place — members, insurance, doctors, and emergency contacts." />

      <div className="relative mb-8">
        <Icon name="search" className="w-4 h-4 text-dim absolute left-4 top-1/2 -translate-y-1/2" />
        <input className="w-full bg-white border border-line rounded-xl pl-11 pr-4 py-2.5 text-sm outline-none placeholder:text-dim/80 focus:ring-1 focus:ring-accent/30"
          placeholder="Search members, insurance, doctors, phone numbers…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {/* Members */}
      <SectionHeader icon="users" title="Family members" count={s.members.length}
        action={<button className={pillBtn} onClick={() => setEditing({ kind: "member", id: "new" })}><Icon name="plus" className="w-4 h-4" strokeWidth={2} />Add member</button>} />
      {isEditing("member") && (
        <MemberForm key={editing!.id} initial={s.members.find((m) => m.id === editing!.id)} onCancel={close}
          onSave={(m) => { up((p) => { if (editing!.id === "new") p.members.push({ id: uid(), ...m }); else Object.assign(p.members.find((x) => x.id === editing!.id)!, m); return p; }); close(); }} />
      )}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
        {members.map((m) => {
          const medCount = s.medications.filter((x) => x.memberId === m.id).length;
          const polCount = s.policies.filter((p) => covers(p, m.id)).length;
          return (
            <div key={m.id} className={`${card} flex flex-col`}>
              <div className="flex items-start gap-3">
                <Avatar m={m} size="lg" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-ink truncate" title={m.name}>{m.name}</p>
                  <p className="text-xs text-dim">{m.relationship}{m.dob ? ` · ${ageText(m.dob)}` : ""}</p>
                  {m.dob && <p className="text-xs text-dim flex items-center gap-1 mt-0.5"><Icon name="cake" className="w-3 h-3" />{fmtDate(m.dob)}</p>}
                </div>
                <IconButton icon="pencil" label={`Edit ${m.name}`} onClick={() => setEditing({ kind: "member", id: m.id })} />
                <IconButton icon="trash" label={`Remove ${m.name}`} onClick={() => removeMember(m)} />
              </div>
              <div className="mt-3 space-y-1.5 text-sm">
                {m.allergies && <p><span className="text-danger">Allergies</span><span className="text-ink ml-2">{m.allergies}</span></p>}
                {m.bloodType && <p><span className="font-medium text-ink">Blood type</span><span className="text-ink ml-2">{m.bloodType}</span></p>}
                {m.phone && <p className="flex items-center gap-2 text-dim"><Icon name="phone" className="w-3.5 h-3.5" />{m.phone}</p>}
                {m.email && <p className="flex items-center gap-2 text-dim truncate"><Icon name="mail" className="w-3.5 h-3.5" />{m.email}</p>}
                {isDriver(m) && m.licenseNumber && (
                  <p className="flex items-center gap-2 text-dim"><Icon name="car" className="w-3.5 h-3.5" /><span className="font-mono text-[13px]">{m.licenseNumber}</span><CopyButton text={m.licenseNumber} /></p>
                )}
                {isDriver(m) && m.licenseExpiry && (
                  <p className="flex flex-wrap items-center gap-2 text-dim">Licence expires {fmtDate(m.licenseExpiry)}{daysUntil(m.licenseExpiry) <= 60 && <DueBadge verb="Expires" days={daysUntil(m.licenseExpiry)} urgentWithin={30} />}</p>
                )}
                {m.notes && <p className="text-dim">{m.notes}</p>}
              </div>
              {(medCount > 0 || polCount > 0 || isDriver(m)) && (
                <div className="mt-auto pt-3">
                  <div className="border-t border-line pt-3 flex flex-wrap gap-2">
                    {medCount > 0 && <Chip icon="pill">{plural(medCount, "medication", "medications")}</Chip>}
                    {polCount > 0 && <Chip icon="shield">{plural(polCount, "insurance policy", "insurance policies")}</Chip>}
                    {isDriver(m) && (() => {
                      const cars = (s.vehicles ?? []).filter((v) => v.driverIds.includes(m.id));
                      return <Chip icon="car">{cars.length ? `Drives ${cars.map((v) => v.name || vehicleTitle(v)).join(", ")}` : "Driver"}</Chip>;
                    })()}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {members.length === 0 && <p className="text-sm text-dim">No members match.</p>}
      </div>

      {/* Insurance */}
      <SectionHeader icon="shield" title="Insurance" count={s.policies.length}
        action={<button className={pillBtn} onClick={() => setEditing({ kind: "policy", id: "new" })}><Icon name="plus" className="w-4 h-4" strokeWidth={2} />Add policy</button>} />
      {isEditing("policy") && (
        <PolicyForm key={editing!.id} s={s} initial={s.policies.find((x) => x.id === editing!.id)} onCancel={close}
          onSave={(pol) => { up((p) => { if (editing!.id === "new") p.policies.push({ id: uid(), ...pol }); else Object.assign(p.policies.find((x) => x.id === editing!.id)!, pol); return p; }); close(); }} />
      )}
      <div className="grid md:grid-cols-2 gap-4 mb-10">
        {policies.map((p) => {
          const covered = p.coveredMemberIds.length ? p.coveredMemberIds.map((id) => findMember(s, id)).filter(Boolean) : s.members;
          return (
            <div key={p.id} className={`${card} flex flex-col`}>
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0"><Icon name="shield" className="w-5 h-5" /></span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-ink">{p.provider}</p>
                  <p className="text-xs text-dim">{[p.type, p.plan].filter(Boolean).join(" · ")}</p>
                </div>
                {p.renewalDate && <DueBadge verb="Renews" days={daysUntil(p.renewalDate)} />}
                <IconButton icon="pencil" label={`Edit ${p.provider}`} onClick={() => setEditing({ kind: "policy", id: p.id })} />
                <IconButton icon="trash" label={`Delete ${p.provider}`} onClick={() => confirm(`Delete ${p.provider}?`) && up((x) => { x.policies = x.policies.filter((y) => y.id !== p.id); x.vehicles?.forEach((v) => { if (v.policyId === p.id) v.policyId = undefined; }); return x; })} />
              </div>
              <div className="mt-4 space-y-1.5">
                {p.policyNumber && <Detail label="Policy #"><span className="font-mono text-[13px]">{p.policyNumber}</span><CopyButton text={p.policyNumber} /></Detail>}
                {p.groupNumber && <Detail label="Group #"><span className="font-mono text-[13px]">{p.groupNumber}</span><CopyButton text={p.groupNumber} /></Detail>}
                {p.premium > 0 && <Detail label="Premium">${p.premium}/mo</Detail>}
                {(p.startDate || p.renewalDate) && <Detail label="Term">{p.startDate ? `${fmtDate(p.startDate)} → ` : "Renews "}{fmtDate(p.renewalDate)}</Detail>}
                {p.phone && <p className="flex items-center gap-2 text-sm text-dim"><Icon name="phone" className="w-3.5 h-3.5" />{p.phone}</p>}
                {p.notes && <p className="text-sm text-dim">{p.notes}</p>}
              </div>
              <div className="mt-auto pt-3">
                <div className="border-t border-line pt-3 flex flex-wrap items-center gap-1.5 text-xs text-dim">
                  Covered:{covered.map((m) => <MemberPill key={m!.id} m={m} />)}
                </div>
              </div>
            </div>
          );
        })}
        {policies.length === 0 && <p className="text-sm text-dim">No policies{q ? " match" : " yet"}.</p>}
      </div>

      {/* Important info */}
      <SectionHeader icon="stethoscope" title="Important info" count={s.infos.length}
        action={<button className={pillBtn} onClick={() => setEditing({ kind: "info", id: "new" })}><Icon name="plus" className="w-4 h-4" strokeWidth={2} />Add info</button>} />
      <p className="text-sm text-dim -mt-1 mb-4">Emergency contacts, doctors, pharmacy, school, and documents with expiry dates.</p>
      {isEditing("info") && (
        <InfoForm key={editing!.id} s={s} initial={s.infos.find((x) => x.id === editing!.id)} onCancel={close}
          onSave={(info) => { up((p) => { if (editing!.id === "new") p.infos.push({ id: uid(), ...info }); else Object.assign(p.infos.find((x) => x.id === editing!.id)!, info); return p; }); close(); }} />
      )}
      <div className="grid md:grid-cols-2 gap-4">
        {infos.map((i) => (
          <div key={i.id} className={card}>
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-[11px] tracking-[0.1em] uppercase text-dim">{INFO_LABEL[i.category]}</p>
                <p className="font-medium text-ink mt-0.5">{i.label || "Untitled"}</p>
              </div>
              <MemberPill m={findMember(s, i.memberId)} />
              <IconButton icon="pencil" label="Edit" onClick={() => setEditing({ kind: "info", id: i.id })} />
              <IconButton icon="trash" label="Delete" onClick={() => up((p) => { p.infos = p.infos.filter((x) => x.id !== i.id); return p; })} />
            </div>
            {i.detail && (
              <p className="flex items-center gap-2 text-sm text-dim mt-2">
                {looksLikePhone(i.detail) && <Icon name="phone" className="w-3.5 h-3.5" />}{i.detail}<CopyButton text={i.detail} />
              </p>
            )}
            {i.expiryDate && <p className="flex items-center gap-2 text-sm text-dim mt-1.5">Expires {fmtDate(i.expiryDate)} <DueBadge verb="Expires" days={daysUntil(i.expiryDate)} urgentWithin={30} /></p>}
            {i.notes && <p className="text-sm text-dim mt-1.5">{i.notes}</p>}
          </div>
        ))}
        {infos.length === 0 && <p className="text-sm text-dim">Nothing{q ? " matches" : " here yet"}.</p>}
      </div>
    </div>
  );
}

/* ================= Medications ================= */

function scheduleLabel(m: Medication) {
  if (m.schedule === "daily") return "Every day";
  if (m.schedule === "weekdays") return "Weekdays";
  return (m.customDays ?? []).slice().sort().map((d) => DAY_NAMES[d]).join(", ") || "No days set";
}

function MedForm({ s, initial, defaultMember, onSave, onCancel }: { s: PlannerState; initial?: Medication; defaultMember: string; onSave: (m: Omit<Medication, "id">) => void; onCancel: () => void }) {
  const [f, setF] = useState({
    memberId: initial?.memberId ?? defaultMember, name: initial?.name ?? "", dosage: initial?.dosage ?? "", times: initial?.times.join(", ") ?? "08:00",
    schedule: initial?.schedule ?? "daily", customDays: initial?.customDays ?? [1, 3, 5], instructions: initial?.instructions ?? "", prescriber: initial?.prescriber ?? "",
    pharmacy: initial?.pharmacy ?? "", startDate: initial?.startDate ?? todayStr(), endDate: initial?.endDate ?? "", refillDate: initial?.refillDate ?? "", quantityLeft: String(initial?.quantityLeft ?? 30),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const toggleDay = (d: number) => setF({ ...f, customDays: f.customDays.includes(d) ? f.customDays.filter((x) => x !== d) : [...f.customDays, d] });
  const save = () => {
    if (!f.name.trim() || !f.memberId) return;
    onSave({
      memberId: f.memberId, name: f.name.trim(), dosage: f.dosage.trim(), times: f.times.split(",").map((x) => x.trim()).filter(Boolean).sort(),
      schedule: f.schedule as Medication["schedule"], customDays: f.schedule === "custom" ? f.customDays : undefined, instructions: f.instructions, prescriber: f.prescriber,
      pharmacy: f.pharmacy, startDate: f.startDate || undefined, endDate: f.endDate || undefined, refillDate: f.refillDate, quantityLeft: Number(f.quantityLeft) || 0,
    });
  };
  return (
    <section className={`${card} mb-5`}>
      <CardHeader icon="pill" title={initial ? `Edit ${initial.name}` : "Add a medication"} />
      <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="For">
          <select className={select} value={f.memberId} onChange={set("memberId")}>{s.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </Field>
        <Field label="Medication"><input autoFocus className={input} value={f.name} onChange={set("name")} /></Field>
        <Field label="Dosage"><input className={input} placeholder="10 mg · 1 tablet" value={f.dosage} onChange={set("dosage")} /></Field>
        <Field label="Times (comma separated)"><input className={input} placeholder="08:00, 20:00" value={f.times} onChange={set("times")} /></Field>
        <Field label="Schedule">
          <select className={select} value={f.schedule} onChange={set("schedule")}>
            <option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="custom">Certain days</option>
          </select>
        </Field>
        {f.schedule === "custom" ? (
          <div className="sm:col-span-1 md:col-span-3">
            <span className="text-xs text-dim block mb-1">Days</span>
            <div className="flex gap-1.5 py-0.5">
              {DAY_NAMES.map((d, i) => (
                <button key={d} type="button" onClick={() => toggleDay(i)}
                  className={`w-10 h-9 rounded-lg text-xs ${f.customDays.includes(i) ? "bg-accent text-white" : "bg-sand text-dim"}`}>{d.slice(0, 2)}</button>
              ))}
            </div>
          </div>
        ) : <div className="hidden md:block md:col-span-3" />}
        <Field label="Instructions"><input className={input} placeholder="With food" value={f.instructions} onChange={set("instructions")} /></Field>
        <Field label="Prescriber"><input className={input} value={f.prescriber} onChange={set("prescriber")} /></Field>
        <Field label="Pharmacy"><input className={input} value={f.pharmacy} onChange={set("pharmacy")} /></Field>
        <Field label="Quantity left"><input type="number" className={input} value={f.quantityLeft} onChange={set("quantityLeft")} /></Field>
        <Field label="Course starts"><input type="date" className={input} value={f.startDate} onChange={set("startDate")} /></Field>
        <Field label="Course ends (optional)"><input type="date" className={input} value={f.endDate} onChange={set("endDate")} /></Field>
        <Field label="Refill by"><input type="date" className={input} value={f.refillDate} onChange={set("refillDate")} /></Field>
      </div>
      <FormActions saveLabel={initial ? "Save changes" : "Add medication"} onCancel={onCancel} onSave={save} />
    </section>
  );
}

export function Medications({ s, up }: { s: PlannerState; up: Up }) {
  const t = todayStr();
  const [who, setWho] = useState("");
  const [date, setDate] = useState(t);
  const [editing, setEditing] = useState<string | null>(null);

  const meds = s.medications.filter((m) => !who || m.memberId === who);
  const activeCount = meds.filter((m) => !m.endDate || m.endDate >= t).length;
  const week = Array.from({ length: 7 }, (_, i) => {
    const ds = addDays(t, i - 6);
    const d = dosesOn(s, ds, who || undefined);
    return { ds, due: d.length, taken: d.filter((x) => x.log?.status === "taken").length };
  });
  const due7 = week.reduce((a, d) => a + d.due, 0), taken7 = week.reduce((a, d) => a + d.taken, 0);
  const pct7 = due7 ? Math.round((taken7 / due7) * 100) : 100;
  const dayDoses = dosesOn(s, date, who || undefined);
  const dayTaken = dayDoses.filter((d) => d.log?.status === "taken").length;
  const refills = meds.filter((m) => m.refillDate).sort((a, b) => a.refillDate.localeCompare(b.refillDate));
  const people = s.members.filter((m) => (!who || m.id === who) && meds.some((x) => x.memberId === m.id));

  return (
    <div>
      <PageHeader title="Medications"
        subtitle={`${plural(activeCount, "active medication", "active medications")} · ${pct7}% of doses taken in the last 7 days`}
        right={<button className={pillBtn} onClick={() => setEditing("new")}><Icon name="plus" className="w-4 h-4" strokeWidth={2} />Add medication</button>} />

      <div className="flex flex-wrap gap-2 mb-5">
        <button onClick={() => setWho("")} className={`rounded-full px-4 py-1.5 text-sm border transition-colors ${!who ? "bg-accent border-accent text-white" : "bg-white border-line text-ink hover:border-accent/40"}`}>Everyone</button>
        {s.members.map((m) => <MemberChip key={m.id} m={m} active={who === m.id} onClick={() => setWho(who === m.id ? "" : m.id)} />)}
      </div>

      {editing && (
        <MedForm key={editing} s={s} initial={s.medications.find((m) => m.id === editing)} defaultMember={who || s.members[0]?.id || ""} onCancel={() => setEditing(null)}
          onSave={(m) => { up((p) => { if (editing === "new") p.medications.push({ id: uid(), ...m }); else Object.assign(p.medications.find((x) => x.id === editing)!, m); return p; }); setEditing(null); }} />
      )}

      <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-5 items-start mb-10">
        <section className={card}>
          <CardHeader icon="pill" title={date === t ? "Today's doses" : parseDate(date).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })} right={`${dayTaken}/${dayDoses.length} taken`} />
          <div className="flex items-center gap-1 mb-3">
            <IconButton icon="left" label="Previous day" onClick={() => setDate(addDays(date, -1))} />
            <input type="date" className={`${input} basis-[170px] grow-0`} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <IconButton icon="right" label="Next day" onClick={() => setDate(addDays(date, 1))} />
            {date !== t && <button className="text-xs text-accent ml-2" onClick={() => setDate(t)}>Back to today</button>}
          </div>
          <div className="h-1.5 bg-accent-soft rounded-full overflow-hidden mb-2">
            <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${dayDoses.length ? (dayTaken / dayDoses.length) * 100 : 0}%` }} />
          </div>
          <DoseList s={s} up={up} date={date} memberId={who || undefined} divided empty="No doses due this day." />
        </section>

        <div className="space-y-5">
          <section className={card}>
            <CardHeader icon="check" title="Last 7 days" />
            <p className="mb-3"><span className="text-2xl text-ink">{pct7}%</span> <span className="text-sm text-dim">taken ({taken7} of {due7} doses due)</span></p>
            <div className="flex gap-1.5">
              {week.map((d) => (
                <div key={d.ds} className="flex-1 flex flex-col items-center gap-1" title={`${fmtDate(d.ds)}: ${d.taken} of ${d.due}`}>
                  <div className="w-full h-16 rounded-lg bg-accent-soft overflow-hidden flex items-end">
                    <div className="w-full bg-accent rounded-lg" style={{ height: `${d.due ? (d.taken / d.due) * 100 : 0}%` }} />
                  </div>
                  <span className="text-[10px] text-dim">{parseDate(d.ds).toLocaleDateString(undefined, { weekday: "narrow" })}</span>
                </div>
              ))}
            </div>
          </section>

          <section className={card}>
            <CardHeader icon="refresh" title="Refills" />
            {refills.length === 0 && <p className="text-sm text-dim">No refill dates set.</p>}
            <div className="space-y-3">
              {refills.map((m) => {
                const owner = findMember(s, m.memberId);
                return (
                  <div key={m.id} className="flex items-center gap-3">
                    <Avatar m={owner} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-ink truncate">{m.name}</p>
                      <p className="text-xs text-dim truncate">{[owner?.name, m.pharmacy, `${m.quantityLeft} left`].filter(Boolean).join(" · ")}</p>
                    </div>
                    <DueBadge verb="Refill" days={daysUntil(m.refillDate)} />
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      <SectionHeader icon="pill" title="All medications" />
      {people.length === 0 && <p className="text-sm text-dim">No medications yet.</p>}
      {people.map((person) => (
        <div key={person.id} className="mb-6">
          <div className="flex items-center gap-2 mb-3 mt-4">
            <Avatar m={person} size="sm" />
            <p className="text-sm font-medium text-ink">{person.name}</p>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {meds.filter((m) => m.memberId === person.id).map((m) => (
              <div key={m.id} className={`${card} flex flex-col`}>
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-water-soft text-accent flex items-center justify-center shrink-0"><Icon name="pill" className="w-5 h-5" /></span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-ink">{m.name}</p>
                    <p className="text-xs text-dim">{[m.dosage, scheduleLabel(m), m.times.map(fmtTime).join(", ")].filter(Boolean).join(" · ")}</p>
                  </div>
                  <IconButton icon="pencil" label={`Edit ${m.name}`} onClick={() => setEditing(m.id)} />
                  <IconButton icon="trash" label={`Delete ${m.name}`} onClick={() => confirm(`Delete ${m.name}?`) && up((p) => { p.medications = p.medications.filter((x) => x.id !== m.id); p.doseLogs = p.doseLogs.filter((l) => l.medicationId !== m.id); return p; })} />
                </div>
                <div className="mt-4 space-y-1.5">
                  {m.instructions && <Detail label="Instructions">{m.instructions}</Detail>}
                  {m.prescriber && <Detail label="Prescriber">{m.prescriber}</Detail>}
                  {m.pharmacy && <Detail label="Pharmacy">{m.pharmacy}</Detail>}
                  {m.startDate && <Detail label="Course">{fmtDate(m.startDate)} → {m.endDate ? fmtDate(m.endDate) : "ongoing"}</Detail>}
                  <Detail label="Left">{m.quantityLeft}</Detail>
                </div>
                {m.refillDate && (
                  <div className="mt-auto pt-3">
                    <div className="border-t border-line pt-3 flex items-center gap-2 text-sm text-dim">
                      Refill by {fmtDate(m.refillDate)} <DueBadge verb="Refill" days={daysUntil(m.refillDate)} />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
