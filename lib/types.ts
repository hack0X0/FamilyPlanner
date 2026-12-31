export type ID = string;

export interface FamilyMember {
  id: ID;
  name: string;
  relationship: string; // Parent, Child, Partner, Grandparent, Other
  dob: string; // YYYY-MM-DD
  allergies: string;
  bloodType: string;
  phone: string;
  email: string;
  color: string; // hex used for avatars/tags
  notes: string;
  isDriver?: boolean; // unset (older data) = see isDriver() in store.ts
  licenseNumber?: string;
  licenseExpiry?: string;
}

export interface InsurancePolicy {
  id: ID;
  type: "Health" | "Dental" | "Vision" | "Auto" | "Home" | "Life" | "Other";
  provider: string;
  policyNumber: string;
  groupNumber: string;
  coveredMemberIds: ID[]; // empty = whole family
  premium: number; // monthly
  renewalDate: string; // YYYY-MM-DD, end of the current term
  notes: string;
  plan?: string; // e.g. "Family PPO"
  startDate?: string; // start of the current term
  phone?: string;
}

export interface ImportantInfo {
  id: ID;
  category: "Emergency Contact" | "Doctor" | "Pharmacy" | "School" | "Document" | "Other";
  label: string;
  detail: string; // phone, address, or doc number
  expiryDate?: string; // for documents
  notes: string;
  memberId?: ID; // who it belongs to, e.g. a child's pediatrician
}

export interface Medication {
  id: ID;
  memberId: ID;
  name: string;
  dosage: string; // e.g. "10 mg, 1 tablet"
  times: string[]; // ["08:00", "20:00"]
  schedule: "daily" | "weekdays" | "custom";
  customDays?: number[]; // 0=Sun..6=Sat when schedule === "custom"
  instructions: string; // e.g. "with food"
  prescriber: string;
  pharmacy: string;
  refillDate: string; // YYYY-MM-DD
  quantityLeft: number;
  startDate?: string; // course start
  endDate?: string; // course end; empty = ongoing
}

export type DoseStatus = "taken" | "skipped";
export interface DoseLog {
  id: ID;
  medicationId: ID;
  date: string; // YYYY-MM-DD
  time: string; // scheduled time
  status: DoseStatus;
}

export interface Task {
  id: ID;
  title: string;
  date: string; // YYYY-MM-DD
  memberId?: ID;
  done: boolean;
  doneOn?: string; // YYYY-MM-DD the task was ticked off (so an overdue task stays on that day's list)
}

export interface Habit {
  id: ID;
  name: string;
  log: Record<string, boolean>; // date -> done
}

export interface CalEvent {
  id: ID;
  title: string;
  date: string;
  time: string; // HH:MM start
  memberId?: ID;
  endTime?: string; // HH:MM; added later, so older events have none: treat as one hour
  endDate?: string; // YYYY-MM-DD when the event ends on a later day; see eventRange()
  location?: string;
  notes?: string;
  done?: boolean; // ticked off as completed
  allDay?: boolean; // runs from midnight on `date` to midnight on `endDate` (exclusive); times are 00:00
  icsUid?: string; // UID from an imported .ics file, so importing the same file twice doesn't duplicate events
}

export interface GroceryItem {
  id: ID;
  name: string;
  category: "Produce" | "Dairy" | "Pantry" | "Meat" | "Frozen" | "Other";
  qty: number;
  done: boolean;
}

export interface RoutineItem {
  id: ID;
  label: string;
  period: "morning" | "night";
  log: Record<string, boolean>;
}

export interface WorkoutEntry {
  id: ID;
  date: string;
  type: string; // Upper Body, Cardio, Rest...
  exercise: string;
  sets: string;
  reps: string;
  done: boolean;
}

export interface WeightEntry {
  id: ID;
  memberId: ID;
  date: string;
  weight: number; // in the planner's weightUnit
  note?: string;
}

/** Something on a person's symptom timeline. */
export interface SymptomEntry {
  id: ID;
  memberId: ID;
  date: string;
  time: string; // HH:MM
  kind: "symptom" | "temperature" | "medicine" | "clear"; // clear = "no symptoms" at that moment
  name?: string; // the symptom or the medicine
  severity?: "mild" | "moderate" | "severe"; // of a symptom
  tempF?: number; // of a temperature; always °F, shown in the planner's tempUnit
  method?: "Ear" | "Forehead" | "Oral" | "Armpit" | "Rectal"; // how the temperature was taken
  note?: string;
}

export interface Note {
  id: ID;
  title: string;
  body: string;
  updatedAt: string;
}

export interface Bill {
  id: ID;
  name: string;
  amount: number;
  dueDay: number; // day of month
  paidMonths: string[]; // "YYYY-MM" entries
}

export interface Expense {
  id: ID;
  label: string;
  amount: number;
  category: string;
  date: string;
}

export type ServiceKind = "Oil change" | "Tires" | "Brakes" | "Battery" | "Inspection" | "Registration" | "Repair" | "Car wash" | "Other";

export interface Vehicle {
  id: ID;
  name: string; // nickname, e.g. "Family SUV"
  make: string;
  model: string;
  year: string;
  color: string;
  plate: string;
  vin: string;
  fuel: "Gas" | "Diesel" | "Hybrid" | "Electric";
  driverIds: ID[];
  mileage: number; // odometer, miles
  mileageDate?: string; // when the odometer was last read
  policyId?: ID; // its InsurancePolicy (shared with the Family page)
  registrationExpiry?: string;
  inspectionDue?: string;
  oilEveryMiles?: number; // oil change interval; unset or Electric = no oil reminders
  oilEveryMonths?: number;
  tireSize?: string;
  roadsidePhone?: string;
  notes: string;
}

export interface ServiceRecord {
  id: ID;
  vehicleId: ID;
  date: string;
  kind: ServiceKind;
  mileage?: number;
  cost?: number;
  shop: string;
  notes: string;
}

export interface PlannerState {
  members: FamilyMember[];
  policies: InsurancePolicy[];
  infos: ImportantInfo[];
  medications: Medication[];
  doseLogs: DoseLog[];
  tasks: Task[];
  habits: Habit[];
  events: CalEvent[];
  groceries: GroceryItem[];
  routines: RoutineItem[];
  workouts: WorkoutEntry[];
  notes: Note[];
  income: number; // monthly
  bills: Bill[];
  expenses: Expense[];
  water: Record<string, number>; // date -> glasses
  // Added later: older saved data may not have these, so read them with `??`.
  waterGoal?: number; // glasses per day, default 8
  quotes?: Record<string, string>; // date -> the family's own quote for that day
  introDismissed?: boolean; // the "these are starter examples" banner
  vehicles?: Vehicle[];
  serviceRecords?: ServiceRecord[];
  weights?: WeightEntry[];
  weightUnit?: "lb" | "kg"; // default "lb"
  symptoms?: SymptomEntry[];
  tempUnit?: "F" | "C"; // for showing temperatures; default "F"
}
