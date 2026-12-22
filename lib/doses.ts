import { formatClock, parseClock } from "./clock";
import type { Database } from "./database.types";
import {
  dayKey,
  formatTimeOfDay,
  validateEvent,
  type PetEventRow,
} from "./events";
import {
  MARK_MEAL_REFUSED,
  MEDICINE_GONE,
  describeFailure,
  isAccessRefusal,
  withTimeout,
} from "./failures";
import { GRACE_MINUTES, MEAL_UNCONFIRMED } from "./meals";
import { forgetReads } from "./searchCache";
import { supabase } from "./supabase";
import { addDays, dateKey, daysBetween, fromDateKey } from "./treatments";

/**
 * The course of a medicine, and the doses given (`0019`). The spec is
 * `docs/specs/2026-12-22-tomas-de-medicacion-design.md`.
 *
 * **A dose is a position of a course on a day**, and what answers it is an
 * ordinary `medication` entry carrying `medicine_id`, `dose_slot` and
 * `dose_day`. A dose wrongly shown as pending invites giving it twice, and one
 * wrongly shown as given invites skipping it: where this file is in doubt it
 * claims neither.
 */

export type Medicine = {
  id: string;
  illnessId: string;
  name: string;
  amount: string | null;
  /** «HH:MM» by position; null is an hour taken away. */
  times: (string | null)[];
  startsOn: string;
  /** Included. Null: until somebody ends it. */
  endsOn: string | null;
};

/** The form: hours and days as typed. */
export type MedicineDraft = {
  name: string;
  amount: string;
  times: (string | null)[];
  startsOn: string | null;
  days: string;
};

export type Dose = {
  medicineId: string;
  /** The position in `times`, plus one. */
  slot: number;
  name: string;
  amount: string | null;
  /** The course's day, which is not always the day it was given. */
  day: string;
  /** The planned hour, in minutes from midnight. */
  at: number;
  given: PetEventRow | null;
  /** A press still on its way to the server. Only the diary's hook sets it. */
  pending?: boolean;
};

/** Matches `0019`'s CHECK constraints. */
export const MEDICINE_NAME_LIMIT = 40;
export const MEDICINE_AMOUNT_LIMIT = 30;
export const MAX_DOSES = 4;
/** The form's own: the table sets no end to a course. */
export const MAX_COURSE_DAYS = 365;

/** How far from the planned hour one tap still means «now». */
const ONE_TAP_MINUTES = 120;

export function draftFromMedicine(
  medicine: Medicine | null,
  today: Date,
): MedicineDraft {
  if (!medicine) {
    return {
      name: "",
      amount: "",
      // Empty, not proposed: an hour nobody wrote would become the course.
      times: [""],
      startsOn: dateKey(today),
      days: "",
    };
  }
  const { startsOn, endsOn } = medicine;
  const start = fromDateKey(startsOn);
  const end = endsOn ? fromDateKey(endsOn) : null;
  return {
    name: medicine.name,
    amount: medicine.amount ?? "",
    times: [...medicine.times],
    startsOn,
    days: start && end ? String(daysBetween(start, end) + 1) : "",
  };
}

function minutesOf(text: string): number | null {
  const clock = parseClock(text);
  return clock ? clock.hour * 60 + clock.minute : null;
}

function normalised(text: string): string {
  const clock = parseClock(text);
  return clock ? formatClock(clock) : text;
}

function courseDays(text: string): number | null {
  const cleaned = text.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const days = Number(cleaned);
  return days >= 1 && days <= MAX_COURSE_DAYS ? days : null;
}

const BAD_TIME = "Escríbela como 09:15";

/** Keyed by field: `name`, `time-<index>`, `startsOn`, `days`. */
export function validateMedicine(draft: MedicineDraft): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!draft.name.trim()) errors.name = "¿Qué medicación es?";

  const seen = new Set<number>();
  draft.times.forEach((time, index) => {
    if (time === null) return;
    const minutes = minutesOf(time);
    if (minutes === null) errors[`time-${index}`] = BAD_TIME;
    else if (seen.has(minutes)) {
      errors[`time-${index}`] = "Ya hay otra toma a esa hora";
    } else seen.add(minutes);
  });
  // The table asks for at least one hour.
  if (draft.times.every((time) => time === null)) errors["time-0"] = BAD_TIME;

  if (!draft.startsOn) errors.startsOn = "¿Desde qué día?";
  if (draft.days.trim() && courseDays(draft.days) === null) {
    errors.days = `De 1 a ${MAX_COURSE_DAYS} días`;
  }
  return errors;
}

/**
 * The form's hours with one more.
 *
 * **A position never changes hands**, because a given dose points at it. So the
 * new hour goes at the end, even past a gap, which may have been given today at
 * the hour it had; only a full course reuses one.
 */
export function addTime(
  times: (string | null)[],
  at: string,
): (string | null)[] {
  if (times.length < MAX_DOSES) return [...times, at];
  const gap = times.indexOf(null);
  return times.map((time, index) => (index === gap ? at : time));
}

/** Leaves a gap, so the ones after it keep their position. */
export function removeTime(
  times: (string | null)[],
  index: number,
): (string | null)[] {
  return times.map((time, position) => (position === index ? null : time));
}

/** The last day, the first one counted; null for a course with no end. */
export function courseEnd(startsOn: string, days: string): string | null {
  const start = fromDateKey(startsOn);
  const count = courseDays(days);
  return start && count ? dateKey(addDays(start, count - 1)) : null;
}

export function doseLabel(medicine: Pick<Medicine, "name" | "amount">): string {
  return [medicine.name, medicine.amount].filter(Boolean).join(" · ");
}

/** Whether an entry answers this dose: its course, its position, its day. */
function answers(row: PetEventRow, dose: Dose): boolean {
  return (
    row.medicine_id === dose.medicineId &&
    row.dose_slot === dose.slot &&
    row.dose_day === dose.day
  );
}

/** A day's doses by hour, then name, each with the entry that answers it. */
export function dayDoses(
  medicines: Medicine[],
  given: PetEventRow[],
  day: string,
): Dose[] {
  const doses: Dose[] = [];
  for (const medicine of medicines) {
    if (day < medicine.startsOn) continue;
    if (medicine.endsOn && day > medicine.endsOn) continue;
    medicine.times.forEach((time, index) => {
      const at = time === null ? null : minutesOf(time);
      if (at === null) return;
      const dose: Dose = {
        medicineId: medicine.id,
        slot: index + 1,
        name: medicine.name,
        amount: medicine.amount,
        day,
        at,
        given: null,
      };
      dose.given = given.find((row) => answers(row, dose)) ?? null;
      doses.push(dose);
    });
  }
  return doses.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
}

/**
 * What the day's log shows of its doses: the entries, and the rows that stand
 * at their planned hour.
 *
 * **The two reads arrive apart, so either may bring a given dose first.** A
 * dose is looked for in both, and shows once: as an entry when it was given on
 * the page's day, as its own row otherwise — pending, or given on another day,
 * whose entry belongs to that other day's page.
 */
export function settleDoses(
  doses: Dose[],
  events: PetEventRow[],
  day: string,
): { events: PetEventRow[]; rows: Dose[] } {
  let settled = events;
  const rows: Dose[] = [];

  for (const dose of doses) {
    const read = events.find((event) => answers(event, dose));
    const row = read ?? dose.given;
    if (!row) rows.push(dose);
    else if (dayKey(new Date(row.occurred_at)) !== day) {
      rows.push({ ...dose, given: row });
      settled = settled.filter((event) => event.id !== row.id);
    } else if (!settled.some((event) => event.id === row.id)) {
      settled = [...settled, row].sort(
        (a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at),
      );
    }
  }
  return { events: settled, rows };
}

/** An hour of a local day. By calendar parts, so a clock change cannot move it. */
function instantOn(day: Date, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
}

/** A dose's day is always a date key: it came from the calendar. */
const courseDay = (dose: Dose) => fromDateKey(dose.day) as Date;

/** One tap near the planned hour, whatever page it is pressed on. */
export function doseTap(dose: Dose, now: Date): "now" | "sheet" {
  const planned = instantOn(courseDay(dose), dose.at);
  const away = Math.abs(now.getTime() - planned.getTime());
  return away <= ONE_TAP_MINUTES * 60_000 ? "now" : "sheet";
}

/**
 * The instant a typed hour means: on the course's day or the next, whichever is
 * nearer the planned one.
 *
 * **The next day is never picked for an instant still to come.** The course's
 * own may be one, and the sheet refuses it.
 */
export function doseInstant(
  text: string,
  dose: Dose,
  now: Date,
): { at: Date; nextDay: boolean } | null {
  const minutes = minutesOf(text);
  if (minutes === null) return null;

  const day = courseDay(dose);
  const planned = instantOn(day, dose.at).getTime();
  const same = instantOn(day, minutes);
  const next = instantOn(addDays(day, 1), minutes);
  const nextDay =
    next <= now &&
    Math.abs(next.getTime() - planned) < Math.abs(same.getTime() - planned);
  return { at: nextDay ? next : same, nextDay };
}

/**
 * The words beside a dose's name, or null for none.
 *
 * A dose given past midnight says so on its course's page; one given the night
 * before, on the page of a course's day that had not begun.
 */
export function doseState(
  dose: Dose,
  when: { past: boolean; nowMinutes: number },
  format: "24h" | "12h",
): string | null {
  if (dose.given) {
    const at = new Date(dose.given.occurred_at);
    const on = dayKey(at);
    if (on === dose.day) return null;
    const which = on > dose.day ? "siguiente" : "anterior";
    return `dada a las ${formatTimeOfDay(at, format)} del día ${which}`;
  }
  return when.past || when.nowMinutes >= dose.at + GRACE_MINUTES
    ? MEAL_UNCONFIRMED.toLowerCase()
    : null;
}

type MedicineRow = Database["public"]["Tables"]["pet_illness_medicines"]["Row"];

function toMedicine(row: MedicineRow): Medicine {
  return {
    id: row.id,
    illnessId: row.illness_id,
    name: row.name,
    amount: row.amount,
    // A Postgres `time` reads back with its seconds: "10:00:00".
    times: row.times.map((time) => time?.slice(0, 5) ?? null),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
  };
}

/** Every course the pet has had, in the order they were written down. */
export async function medicinesFor(
  petId: string,
): Promise<{ medicines: Medicine[]; error: string | null }> {
  const query = supabase
    .from("pet_illness_medicines")
    .select("*")
    .eq("pet_id", petId)
    .order("created_at", { ascending: true });

  try {
    const { data, error } = await withTimeout(query, "medicinesFor");
    if (error) {
      return { medicines: [], error: describeFailure(error, "medicinesFor") };
    }
    return { medicines: (data ?? []).map(toMedicine), error: null };
  } catch (cause) {
    return { medicines: [], error: describeFailure(cause, "medicinesFor") };
  }
}

/**
 * The entries that answer one course day, whenever they were given.
 *
 * **An error is not «nothing given»**: the caller draws no pending dose on it.
 */
export async function dosesFor(
  petId: string,
  day: string,
): Promise<{ given: PetEventRow[]; error: string | null }> {
  const query = supabase
    .from("pet_events")
    .select("*")
    .eq("pet_id", petId)
    .eq("dose_day", day);

  try {
    const { data, error } = await withTimeout(query, "dosesFor");
    if (error) return { given: [], error: describeFailure(error, "dosesFor") };
    return { given: data ?? [], error: null };
  } catch (cause) {
    return { given: [], error: describeFailure(cause, "dosesFor") };
  }
}

/**
 * Writes a new course, or corrects the one `id` names.
 *
 * As `saveIllness`: the correction filters by `pet_id` too and reads the row
 * back, because RLS refuses an `update` by matching nothing.
 */
export async function saveMedicine(
  petId: string,
  illnessId: string,
  draft: MedicineDraft,
  id?: string,
): Promise<{ error: string | null }> {
  const firstError = Object.values(validateMedicine(draft))[0];
  if (firstError) return { error: firstError };

  // Not null: `validateMedicine` has just asked for it.
  const startsOn = draft.startsOn as string;
  const payload = {
    illness_id: illnessId,
    pet_id: petId,
    name: draft.name.trim(),
    amount: draft.amount.trim() || null,
    // In place, gaps included: the position is the dose's identity.
    times: draft.times.map((time) => (time === null ? null : normalised(time))),
    starts_on: startsOn,
    ends_on: courseEnd(startsOn, draft.days),
  };
  const table = supabase.from("pet_illness_medicines");
  const query = id
    ? table
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("pet_id", petId)
        .select("*")
    : table.insert(payload).select("*");

  try {
    const { data, error } = await withTimeout(query, "saveMedicine");
    if (error) return { error: describeFailure(error, "saveMedicine") };
    if (!data?.[0]) return { error: MEDICINE_GONE };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "saveMedicine") };
  }
}

/**
 * Ends a course from today: yesterday is its last day. One that had no day
 * before today is deleted; the doses given stay in the diary either way.
 *
 * Read back like a correction, and one already over is left as it is, since
 * writing yesterday would lengthen it.
 */
export async function endMedicine(
  medicine: Medicine,
  petId: string,
  today: Date,
): Promise<{ error: string | null }> {
  const yesterday = dateKey(addDays(today, -1));
  if (medicine.endsOn && medicine.endsOn <= yesterday) return { error: null };

  const table = supabase.from("pet_illness_medicines");
  const change =
    medicine.startsOn < dateKey(today)
      ? table.update({
          ends_on: yesterday,
          updated_at: new Date().toISOString(),
        })
      : table.delete();
  const query = change.eq("id", medicine.id).eq("pet_id", petId).select("id");

  try {
    const { data, error } = await withTimeout(query, "endMedicine");
    if (error) return { error: describeFailure(error, "endMedicine") };
    if (!data?.[0]) return { error: MEDICINE_GONE };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "endMedicine") };
  }
}

/** The entry another phone wrote for a dose, or null when it cannot be read. */
async function givenAlready(dose: Dose): Promise<PetEventRow | null> {
  const query = supabase
    .from("pet_events")
    .select("*")
    .eq("medicine_id", dose.medicineId)
    .eq("dose_day", dose.day)
    .eq("dose_slot", dose.slot);

  try {
    const { data, error } = await withTimeout(query, "dosesFor");
    if (error) {
      describeFailure(error, "dosesFor");
      return null;
    }
    return data?.[0] ?? null;
  } catch (cause) {
    describeFailure(cause, "dosesFor");
    return null;
  }
}

/**
 * Writes a dose as a medication entry, copying the words so that a change to
 * the course does not reword what was given.
 *
 * **A conflict is not a failure, and it is not silent either** (`markMeal` is):
 * whoever arrives second may have given another dose, so `already` carries the
 * first one for the screen to say when. It forgets the search's read too.
 */
export async function giveDose(
  petId: string,
  dose: Dose,
  at: Date,
  note: string | null,
): Promise<{
  error: string | null;
  already: PetEventRow | null;
  conflict: boolean;
}> {
  const failed = (error: string) => ({
    error,
    already: null,
    conflict: false,
  });
  const future = validateEvent({ kind: "medication", occurredAt: at });
  if (future.occurredAt) return failed(future.occurredAt);

  const query = supabase.from("pet_events").insert({
    pet_id: petId,
    kind: "medication",
    occurred_at: at.toISOString(),
    note: note?.trim() || null,
    details: { what: doseLabel(dose) },
    medicine_id: dose.medicineId,
    dose_slot: dose.slot,
    dose_day: dose.day,
  });

  try {
    const { error } = await withTimeout(query, "giveDose");
    if (!error) {
      forgetReads();
      return { error: null, already: null, conflict: false };
    }
    if (error.code === "23505") {
      forgetReads();
      return {
        error: null,
        already: await givenAlready(dose),
        conflict: true,
      };
    }
    // The course this dose points at was taken away from another phone.
    if (error.code === "23503") return failed(MEDICINE_GONE);
    if (isAccessRefusal(error)) return failed(MARK_MEAL_REFUSED);
    return failed(describeFailure(error, "giveDose"));
  } catch (cause) {
    return failed(describeFailure(cause, "giveDose"));
  }
}
