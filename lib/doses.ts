import { formatClock, parseClock } from "./clock";
import type { Database } from "./database.types";
import { formatSpokenDate } from "./dates";
import {
  dayKey,
  formatTimeOfDay,
  validateEvent,
  type CourseDaysReader,
  type PetEventRow,
} from "./events";
import {
  LATER_DOSE,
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
  /** Included. Null: by `totalDoses`, or until somebody ends it. */
  endsOn: string | null;
  /** How to give it. The course's own, not the note a dose is given with. */
  note: string | null;
  /** Over once this many have been given. Never set with `endsOn`. */
  totalDoses: number | null;
  /** The position the first day begins with; null for the whole day. */
  firstSlot: number | null;
  /** The position the last day ends with; null for the whole day. */
  lastSlot: number | null;
  /** Every dose given, on any day. */
  given: { day: string; slot: number }[];
};

/** The form: hours and the end as typed. */
export type MedicineDraft = {
  name: string;
  amount: string;
  times: (string | null)[];
  startsOn: string | null;
  /** What `count` counts. */
  span: "days" | "doses";
  /** Empty: no end. */
  count: string;
  note: string;
  firstSlot: number | null;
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
  medicineNote: string | null;
  /** A press still on its way to the server. Only the diary's hook sets it. */
  pending?: boolean;
};

/** Matches `0019`'s CHECK constraints. */
export const MEDICINE_NAME_LIMIT = 40;
export const MEDICINE_AMOUNT_LIMIT = 30;
export const MAX_DOSES = 4;
export const MEDICINE_NOTE_LIMIT = 500;
export const MAX_TOTAL_DOSES = 999;
/** The form's own: the table sets no end to a course. */
export const MAX_COURSE_DAYS = 365;

/** How far from the planned hour one tap still means «now». */
const ONE_TAP_MINUTES = 120;

export function draftFromMedicine(
  medicine: Medicine | null,
  /** Where a new one starts: the illness's day, which is the vet's visit. */
  startsOn: string,
): MedicineDraft {
  if (!medicine) {
    return {
      name: "",
      amount: "",
      // Empty, not proposed: an hour nobody wrote would become the course.
      times: [""],
      startsOn,
      span: "days",
      count: "",
      note: "",
      firstSlot: null,
    };
  }
  const { endsOn, totalDoses, firstSlot } = medicine;
  const start = fromDateKey(medicine.startsOn);
  const end = endsOn ? fromDateKey(endsOn) : null;
  const days = start && end ? String(daysBetween(start, end) + 1) : "";
  return {
    name: medicine.name,
    amount: medicine.amount ?? "",
    times: [...medicine.times],
    startsOn: medicine.startsOn,
    span: totalDoses === null ? "days" : "doses",
    count: totalDoses === null ? days : String(totalDoses),
    note: medicine.note ?? "",
    firstSlot: hourOf(medicine.times, firstSlot) === null ? null : firstSlot,
  };
}

function minutesOf(text: string): number | null {
  const clock = parseClock(text);
  return clock ? clock.hour * 60 + clock.minute : null;
}

/** The hour a position holds; null for none, a gap, or out of the hours. */
function hourOf(times: (string | null)[], slot: number | null): number | null {
  const time = slot === null ? null : times[slot - 1];
  return time ? minutesOf(time) : null;
}

function normalised(text: string): string {
  const clock = parseClock(text);
  return clock ? formatClock(clock) : text;
}

function countUpTo(text: string, max: number): number | null {
  const cleaned = text.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const count = Number(cleaned);
  return count >= 1 && count <= max ? count : null;
}

const BAD_TIME = "Escríbela como 09:15";

/** Keyed by field: `name`, `time-<index>`, `startsOn`, `count`. */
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
  const [max, unit] =
    draft.span === "days"
      ? [MAX_COURSE_DAYS, "días"]
      : [MAX_TOTAL_DOSES, "tomas"];
  if (draft.count.trim() && countUpTo(draft.count, max) === null) {
    errors.count = `De 1 a ${max} ${unit}`;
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
  const count = countUpTo(days, MAX_COURSE_DAYS);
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

/**
 * The doses given, in the order of the course: by day, then planned hour.
 *
 * One given at an hour since taken away still counts, and sorts first on its
 * day: asking for one too many is the worse mistake.
 */
function inOrder(medicine: Medicine) {
  return medicine.given
    .map((one) => ({ ...one, at: hourOf(medicine.times, one.slot) ?? -1 }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at);
}

/** The dose that completes a counted course, once it has been given. */
export function lastCountedDose(medicine: Medicine) {
  return medicine.totalDoses === null
    ? null
    : (inOrder(medicine)[medicine.totalDoses - 1] ?? null);
}

/** Whether nothing is left to ask for, or to end. */
export function isCourseOver(medicine: Medicine, today: string): boolean {
  const { endsOn, lastSlot } = medicine;
  if (endsOn && (endsOn < today || (endsOn === today && lastSlot !== null))) {
    return true;
  }
  return lastCountedDose(medicine) !== null;
}

/** A course's hours, in the order of the day, and how long it goes on. */
export function courseLine(
  medicine: Medicine,
  today: string,
  format: "24h" | "12h",
): string {
  const hours = medicine.times
    .flatMap((time) => minutesOf(time ?? "") ?? [])
    // The stored positions stay as they are: this order is for reading.
    .sort((a, b) => a - b)
    .map((at) => formatHour(at, format));
  const { endsOn, totalDoses, given } = medicine;
  const over = isCourseOver(medicine, today);
  let until = "sin fecha de fin";
  if (totalDoses !== null) {
    const unit = totalDoses === 1 ? "toma" : "tomas";
    until = `${totalDoses} ${unit}, ${over ? "terminada" : `van ${given.length}`}`;
  } else if (endsOn) {
    until = `${over ? "terminó el" : "hasta el"} ${formatSpokenDate(endsOn)}`;
  }
  return `${hours.join(", ")} · ${until}`;
}

function formatHour(minutes: number, format: "24h" | "12h"): string {
  return formatTimeOfDay(new Date(2000, 0, 1, 0, minutes), format);
}

/**
 * The dose that completes a counted course, with one day taken from `given`.
 * The day's own read is fresher than the course's, after a tap and after a
 * deletion, so it stands for that day in the count.
 */
function completingOn(medicine: Medicine, given: PetEventRow[], day: string) {
  if (medicine.totalDoses === null) return null;
  return lastCountedDose({
    ...medicine,
    given: [
      ...medicine.given.filter((one) => one.day !== day),
      ...givenDoses(
        given.filter((row) => row.medicine_id === medicine.id),
      ).filter((one) => one.day === day),
    ],
  });
}

/** A day's doses by hour, then name, each with the entry that answers it. */
export function dayDoses(
  medicines: Medicine[],
  given: PetEventRow[],
  day: string,
  /** For a caller with many days, which works it out once per course. */
  completing = (medicine: Medicine) => completingOn(medicine, given, day),
): Dose[] {
  const doses: Dose[] = [];
  for (const medicine of medicines) {
    if (day < medicine.startsOn) continue;
    if (medicine.endsOn && day > medicine.endsOn) continue;
    const { times } = medicine;
    const from =
      day === medicine.startsOn ? hourOf(times, medicine.firstSlot) : null;
    const to =
      day === medicine.endsOn ? hourOf(times, medicine.lastSlot) : null;
    const last = completing(medicine);
    times.forEach((time, index) => {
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
        medicineNote: medicine.note,
      };
      dose.given = given.find((row) => answers(row, dose)) ?? null;
      const outside =
        (from !== null && at < from) ||
        (to !== null && at > to) ||
        (last !== null &&
          (day > last.day || (day === last.day && at > last.at)));
      // A given one stays: hidden, it would be offered again or lost.
      if (dose.given || !outside) doses.push(dose);
    });
  }
  return doses.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
}

/**
 * What the calendar needs of the courses, over the days from `since` to
 * `today`: see `CourseDays`.
 *
 * **The entries are indexed once by `dose_day`**, and a counted course's
 * completing dose is found once: a year of a chronic course is a few hundred
 * days against over a thousand entries.
 */
export function courseDays(medicines: Medicine[]): CourseDaysReader {
  return (events, since, today) => {
    const ids = new Set(medicines.map((medicine) => medicine.id));
    const byDay = new Map<string, PetEventRow[]>();
    const answering: PetEventRow[] = [];
    const given = new Set<string>();
    for (const row of events) {
      const { medicine_id: id, dose_day: day } = row;
      if (!id || !day || !ids.has(id)) continue;
      answering.push(row);
      const rows = byDay.get(day);
      if (rows) rows.push(row);
      else byDay.set(day, [row]);
      if (day >= since && day <= today) given.add(day);
    }

    const pending = new Set<string>();
    for (const medicine of medicines) {
      // The window's days are the events' to say; older ones, the course's.
      const last =
        medicine.totalDoses === null
          ? null
          : lastCountedDose({
              ...medicine,
              given: [
                ...medicine.given.filter((one) => one.day < since),
                ...givenDoses(
                  answering.filter((row) => row.medicine_id === medicine.id),
                ),
              ],
            });
      const first = medicine.startsOn > since ? medicine.startsOn : since;
      const until =
        medicine.endsOn && medicine.endsOn < today ? medicine.endsOn : today;
      let at = fromDateKey(first);
      for (let day = first; at && day <= until; day = dateKey(at)) {
        const doses = dayDoses(
          [medicine],
          byDay.get(day) ?? [],
          day,
          () => last,
        );
        if (doses.some((dose) => !dose.given)) pending.add(day);
        at = addDays(at, 1);
      }
    }
    return { ids, given, pending };
  };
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

/** An entry that answers a course carries both, or neither. */
function givenDoses(
  rows: { dose_day: string | null; dose_slot: number | null }[],
): Medicine["given"] {
  return rows.flatMap(({ dose_day: day, dose_slot: slot }) =>
    day && slot ? [{ day, slot }] : [],
  );
}

type MedicineRow = Database["public"]["Tables"]["pet_illness_medicines"]["Row"];

function toMedicine(
  row: MedicineRow & {
    pet_events: { dose_day: string | null; dose_slot: number | null }[];
  },
): Medicine {
  return {
    id: row.id,
    illnessId: row.illness_id,
    name: row.name,
    amount: row.amount,
    // A Postgres `time` reads back with its seconds: "10:00:00".
    times: row.times.map((time) => time?.slice(0, 5) ?? null),
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    note: row.note,
    totalDoses: row.total_doses,
    firstSlot: row.first_slot,
    lastSlot: row.last_slot,
    given: givenDoses(row.pet_events),
  };
}

/** Every course the pet has had, in the order they were written down. */
export async function medicinesFor(
  petId: string,
): Promise<{ medicines: Medicine[]; error: string | null }> {
  const query = supabase
    .from("pet_illness_medicines")
    // A left join: a course with no dose given comes back all the same.
    .select("*, pet_events(dose_day, dose_slot)")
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
 * Writes a new course, or corrects the `stored` one.
 *
 * As `saveIllness`: the correction filters by `pet_id` too and reads the row
 * back, because RLS refuses an `update` by matching nothing.
 */
export async function saveMedicine(
  petId: string,
  illnessId: string,
  draft: MedicineDraft,
  stored?: Medicine,
): Promise<{ error: string | null }> {
  const firstError = Object.values(validateMedicine(draft))[0];
  if (firstError) return { error: firstError };

  // Not null: `validateMedicine` has just asked for it.
  const startsOn = draft.startsOn as string;
  const byDoses = draft.span === "doses";
  const endsOn = byDoses ? null : courseEnd(startsOn, draft.count);
  const earliest = Math.min(
    ...draft.times.flatMap((time) => minutesOf(time ?? "") ?? []),
  );
  const first = hourOf(draft.times, draft.firstSlot);
  const payload = {
    illness_id: illnessId,
    pet_id: petId,
    name: draft.name.trim(),
    amount: draft.amount.trim() || null,
    // In place, gaps included: the position is the dose's identity.
    times: draft.times.map((time) => (time === null ? null : normalised(time))),
    starts_on: startsOn,
    ends_on: endsOn,
    total_doses: byDoses ? countUpTo(draft.count, MAX_TOTAL_DOSES) : null,
    note: draft.note.trim() || null,
    // The earliest leaves nothing out: the whole day, which is null.
    first_slot: first === null || first === earliest ? null : draft.firstSlot,
    // It belongs to the last day it was chosen on.
    last_slot: stored && endsOn === stored.endsOn ? stored.lastSlot : null,
  };
  const table = supabase.from("pet_illness_medicines");
  const query = stored
    ? table
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", stored.id)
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

/** A dose named by where it stands: its course day and its position. */
type Position = { day: string; slot: number };

/**
 * Whether «Terminar con esta toma» says something: the dose is the last one
 * given, and the course would still ask for something after it.
 *
 * **Never a way to lengthen a course**: one that is counted out, or ends
 * before this dose, has nothing left to leave out.
 */
export function canEndAt(medicine: Medicine, dose: Position): boolean {
  const last = inOrder(medicine).at(-1);
  if (!last || last.day !== dose.day || last.slot !== dose.slot) return false;
  if (last.at < 0 || dose.day < medicine.startsOn) return false;
  if (lastCountedDose(medicine)) return false;

  const { endsOn, lastSlot, times } = medicine;
  if (!endsOn || endsOn > dose.day) return true;
  if (endsOn < dose.day) return false;
  const until =
    hourOf(times, lastSlot) ??
    Math.max(...times.flatMap((time) => minutesOf(time ?? "") ?? []));
  return until > last.at;
}

export type CourseEnding =
  | { kind: "last-dose"; day: string; slot: number; at: number }
  | { kind: "yesterday" }
  | { kind: "delete" };

/**
 * What ending a course leaves it as: its last dose given is its last one. With
 * none, yesterday is its last day, and one with no day before today goes.
 */
export function courseEnding(medicine: Medicine, today: Date): CourseEnding {
  // Not one from before the course, nor at an hour since taken away: neither
  // can be its last.
  const last = inOrder(medicine)
    .filter((one) => one.day >= medicine.startsOn && one.at >= 0)
    .at(-1);
  if (last) return { kind: "last-dose", ...last };
  return medicine.startsOn < dateKey(today)
    ? { kind: "yesterday" }
    : { kind: "delete" };
}

/** What the question says before ending, from the same answer. */
export function endingWords(
  medicine: Medicine,
  today: Date,
  format: "24h" | "12h",
): string {
  const ending = courseEnding(medicine, today);
  if (ending.kind === "last-dose") {
    const hour = formatHour(ending.at, format);
    // «p.m.» brings its own full stop.
    const stop = hour.endsWith(".") ? "" : ".";
    return `La última toma será la del ${formatSpokenDate(ending.day)} a las ${hour}${stop} Si le diste alguna después, márcala antes en el diario.`;
  }
  if (ending.kind === "yesterday") {
    return "Su último día habrá sido ayer. Las tomas dadas se quedan en el diario.";
  }
  // One given at an hour since taken away does not keep the course.
  return medicine.given.length > 0
    ? "Se borra de la enfermedad. Las tomas dadas se quedan en el diario. No se puede deshacer."
    : "Todavía no le has dado ninguna toma, así que se borra. No se puede deshacer.";
}

/**
 * Ends a course: see `courseEnding`. The doses given stay in the diary
 * whichever way it goes.
 *
 * **The doses are read again first**, since another phone may have given one,
 * and a read that fails writes nothing: it is not «none given».
 *
 * Read back like a correction, and one already over is left as it is, since
 * writing an end could lengthen it.
 *
 * **`at` names the dose that is the last one** (see `canEndAt`), and then a
 * course over by date is written too: it ends earlier. It never deletes.
 */
export async function endMedicine(
  medicine: Medicine,
  petId: string,
  today: Date,
  at?: Position,
): Promise<{ error: string | null; deleted?: boolean }> {
  if (!at && isCourseOver(medicine, dateKey(today))) return { error: null };

  try {
    const read = await withTimeout(
      supabase
        .from("pet_events")
        .select("dose_day, dose_slot")
        .eq("medicine_id", medicine.id)
        .eq("pet_id", petId)
        // Newest first, so that a cut answer still holds the last one.
        .order("dose_day", { ascending: false }),
      "dosesFor",
    );
    if (read.error) {
      return { error: describeFailure(read.error, "dosesFor") };
    }
    const fresh = { ...medicine, given: givenDoses(read.data ?? []) };
    if (at && givenAfter(fresh, at)) return { error: LATER_DOSE };
    const ending = at
      ? { kind: "last-dose" as const, ...at }
      : courseEnding(fresh, today);

    const table = supabase.from("pet_illness_medicines");
    const change =
      ending.kind === "delete"
        ? table.delete()
        : table.update({
            ends_on:
              ending.kind === "last-dose"
                ? ending.day
                : dateKey(addDays(today, -1)),
            last_slot: ending.kind === "last-dose" ? ending.slot : null,
            total_doses: null,
            updated_at: new Date().toISOString(),
          });
    const { error } = await writeCourse(
      change.eq("id", medicine.id).eq("pet_id", petId).select("id"),
      "endMedicine",
    );
    if (error) return { error };
    return ending.kind === "delete"
      ? { error: null, deleted: true }
      : { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "endMedicine") };
  }
}

/** Deletes a course written by mistake. The doses given stay in the diary. */
export async function deleteMedicine(
  id: string,
  petId: string,
): Promise<{ error: string | null }> {
  const query = supabase
    .from("pet_illness_medicines")
    .delete()
    .eq("id", id)
    .eq("pet_id", petId)
    .select("id");
  return writeCourse(query, "deleteMedicine");
}

/** Read back, because RLS refuses a write by matching nothing. */
async function writeCourse(
  query: PromiseLike<{
    data: { id: string }[] | null;
    error: { message: string } | null;
  }>,
  action: "endMedicine" | "deleteMedicine",
): Promise<{ error: string | null }> {
  try {
    const { data, error } = await withTimeout(query, action);
    if (error) return { error: describeFailure(error, action) };
    if (!data?.[0]) return { error: MEDICINE_GONE };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, action) };
  }
}

function givenAfter(medicine: Medicine, dose: Position): boolean {
  const from = hourOf(medicine.times, dose.slot) ?? -1;
  return inOrder(medicine).some(
    (one) => one.day > dose.day || (one.day === dose.day && one.at > from),
  );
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
