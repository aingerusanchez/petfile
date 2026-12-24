import type { Database } from "./database.types";
import {
  CLOSE_SHARED_WALK_REFUSED,
  describeFailure,
  isAccessRefusal,
  START_WALK_REFUSED,
  withTimeout,
} from "./failures";
import { readAllPages } from "./paging";
import { forgetReads } from "./searchCache";
import type { PendingStop, StopOutcome } from "./pending";
import { supabase } from "./supabase";
import { illnessesSince, type PetIllnessRow } from "./illnesses";
import { treatmentsSince, type PetTreatmentRow } from "./treatments";

/**
 * The day's log: walks, meals, medication and incidents.
 *
 * One table for all four because they are the same kind of fact — something
 * happened at a time, and the day view reads it back as a list. What separates
 * them from weights and treatments is not the subject matter but that nothing
 * is computed from them; the one exception is a walk's minutes, which the
 * exercise goal is measured against, and that is why `duration_minutes` is a
 * column rather than a key in `details`. See
 * `0006_events_weights_treatments.sql`.
 */

export type PetEventRow = Database["public"]["Tables"]["pet_events"]["Row"];

export type EventKind = "walk" | "meal" | "medication" | "incident";

/** The word for each kind, as the diary and the search both say it. */
export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  walk: "Paseo",
  meal: "Comida",
  medication: "Medicación",
  incident: "Incidencia",
};

export type NewEvent = {
  kind: EventKind;
  /** When it happened, which is rarely when it is logged. */
  occurredAt: Date;
  /** Walks only, in minutes. */
  durationMinutes?: number | null;
  note?: string | null;
  /** Per-kind specifics the app lists rather than calculates from. */
  details?: Record<string, unknown>;
};

/** The longest a single walk can be logged as, matching the CHECK constraint. */
export const MAX_WALK_MINUTES = 1440;

export function validateEvent(event: NewEvent): Record<string, string> {
  const errors: Record<string, string> = {};

  if (event.kind === "walk") {
    const minutes = event.durationMinutes;
    if (minutes !== undefined && minutes !== null) {
      if (!Number.isInteger(minutes) || minutes <= 0) {
        errors.durationMinutes = "¿Cuánto duró?";
      } else if (minutes > MAX_WALK_MINUTES) {
        errors.durationMinutes = "Eso son más de 24 horas";
      }
    }
  }

  // A future entry is almost always a mistyped time rather than a plan, and
  // the day view would file it under a day that has not happened.
  if (event.occurredAt.getTime() > Date.now() + 60_000) {
    errors.occurredAt = "¿Todavía no ha pasado?";
  }

  return errors;
}

/**
 * The local day's bounds, as instants.
 *
 * Local, not UTC: "today" is the tutor's day. A walk logged at 00:30 belongs
 * to the night that just ended in their head and to the calendar day the
 * device shows, and building the range from `setHours` is what keeps those two
 * the same thing across the whole timezone offset — including the offsets that
 * are not whole hours.
 */
export function dayBounds(day: Date): { from: string; to: string } {
  const from = new Date(day);
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/**
 * The local month's bounds, as instants. Same reasoning as `dayBounds`.
 *
 * `setDate(1)` before `setMonth(+1)` on purpose: incrementing the month from
 * the 31st lands on a date the next month does not have, and the runtime
 * rolls it forward — asking for a month from the 31st of March would have
 * returned a range starting in March and ending in May.
 */
export function monthBounds(day: Date): { from: string; to: string } {
  const from = new Date(day);
  from.setDate(1);
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setMonth(to.getMonth() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/**
 * The bounds covering `months` whole months back through the end of `day`'s.
 *
 * **The calendar reads a window, not a month, and the library is why.** Its
 * header arrows change the displayed month by dispatching internal state and
 * calling nobody — `onMonthChange` fires only from the month *list* — so a
 * per-month fetch could not know it had to run again. Paging back one month
 * left every cell falling through to the unlogged branch, which had the
 * calendar asserting that nothing happened all August. Measured: one seeded
 * incident, zero marks after one tap.
 *
 * A year of one dog's entries is a few thousand rows at the very most and one
 * request, so the window is the cheap fix and the honest one. Past its edge
 * the marks stop, which is a bounded limit rather than a lie that moves.
 */
export function monthsBackBounds(
  day: Date,
  months: number,
): { from: string; to: string } {
  const from = new Date(day);
  from.setDate(1);
  from.setMonth(from.getMonth() - months);
  from.setHours(0, 0, 0, 0);
  return { from: from.toISOString(), to: monthBounds(day).to };
}

/**
 * The first day `monthsBackBounds` reaches, as `YYYY-MM-DD`.
 *
 * For whatever is read from somewhere else but has to be drawn on the same
 * grid: it must stop where the events do. See `treatmentsSince`.
 */
export function monthsBackStart(day: Date, months: number): string {
  return dayKey(new Date(monthsBackBounds(day, months).from));
}

/** The local calendar day an instant falls on, as `YYYY-MM-DD`. */
export function dayKey(at: Date): string {
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

/**
 * What a calendar cell needs to know about one day.
 *
 * **It does not know about the exercise goal**, and that is the point: the
 * goal is a single current value on the pet, so whether a day "met" it is a
 * question about today's target rather than a fact about that day. The
 * aggregate reports minutes; the caller compares. See PRODUCT.md.
 */
export type MedicationState = "none" | "partial" | "full";

/**
 * What the courses say about each day, from `courseDays` in `lib/doses.ts`,
 * which imports this file and so cannot be imported by it.
 */
export type CourseDays = {
  /** The known courses: an entry of one counts on its course's day. */
  ids: ReadonlySet<string>;
  /** Days with a dose of theirs given. */
  given: ReadonlySet<string>;
  /** Days with a dose still unanswered. */
  pending: ReadonlySet<string>;
};

export type CourseDaysReader = (
  events: PetEventRow[],
  since: string,
  today: string,
) => CourseDays;

const NO_COURSES: CourseDays = {
  ids: new Set(),
  given: new Set(),
  pending: new Set(),
};

export type DaySummary = {
  /** `YYYY-MM-DD`, local. */
  day: string;
  /** Minutes walked, for the caller to measure against the current goal. */
  walkedMinutes: number;
  hasIncident: boolean;
  /** Null: no medication that day. */
  medication: MedicationState | null;
  /** An illness started this day. */
  hasIllness: boolean;
  /**
   * Something was written down. **False on a day that is here only for its
   * pending doses**, which is still «sin registros».
   */
  logged: boolean;
};

/**
 * A month of entries, reduced to one summary per day that has any.
 *
 * A day with no entries is **absent from the map**, not present with zeroes:
 * "nothing was logged" and "logged, and he did not walk enough" are different
 * things on the calendar, and a zero would collapse them. A day with a dose
 * still to give is in it, with `logged` false.
 *
 * **A treatment is medication for the grid's purposes.** It lives in Salud
 * because the app computes a due date from it, but to a cell it is the same
 * fact a Medicación entry is, so it counts as a dose given on its day rather
 * than earning a mark of its own. It also makes the day *logged*, so a day
 * whose only record is a treatment is not drawn as "sin registros" while the
 * log lists it. The vaccine watermark is a separate thing and stays as it is.
 *
 * **A day is `full` with something given and nothing pending**, `partial` with
 * both and `none` with only the pending. An entry of a known course counts on
 * its `dose_day`, which `courses` has already worked out.
 *
 * Only the day is read from a treatment: `administered_on` is a `date`, so
 * there is no instant to convert and no timezone to land on the wrong cell.
 *
 * **An illness marks the day it started and no other**: nobody writes down
 * when it ends. `started_on` is a `date` too.
 */
export function summariseMonth(
  events: PetEventRow[],
  treatments: Pick<PetTreatmentRow, "administered_on">[] = [],
  illnesses: Pick<PetIllnessRow, "started_on">[] = [],
  courses: CourseDays = NO_COURSES,
): Map<string, DaySummary> {
  const days = new Map<string, DaySummary>();
  const given = new Set(courses.given);
  const summaryFor = (key: string): DaySummary => {
    const summary = days.get(key) ?? {
      day: key,
      walkedMinutes: 0,
      hasIncident: false,
      medication: null,
      hasIllness: false,
      logged: false,
    };
    days.set(key, summary);
    return summary;
  };
  const loggedOn = (key: string): DaySummary => {
    const summary = summaryFor(key);
    summary.logged = true;
    return summary;
  };

  for (const day of courses.given) loggedOn(day);
  for (const day of courses.pending) summaryFor(day);

  for (const treatment of treatments) {
    loggedOn(treatment.administered_on);
    given.add(treatment.administered_on);
  }

  for (const illness of illnesses) {
    loggedOn(illness.started_on).hasIllness = true;
  }

  for (const event of events) {
    const key = dayKey(new Date(event.occurred_at));
    const summary = loggedOn(key);

    if (event.kind === "walk") {
      summary.walkedMinutes += event.duration_minutes ?? 0;
    } else if (event.kind === "incident") {
      summary.hasIncident = true;
    } else if (
      event.kind === "medication" &&
      !(event.medicine_id && courses.ids.has(event.medicine_id))
    ) {
      given.add(key);
    }
  }

  for (const summary of days.values()) {
    const done = given.has(summary.day);
    summary.medication = courses.pending.has(summary.day)
      ? done
        ? "partial"
        : "none"
      : done
        ? "full"
        : null;
  }

  return days;
}

/**
 * The rows the grid may be drawn from, out of one answer from
 * `eventsForMonths` — or null when that answer was a failure.
 *
 * **A failed read is "not read", not "none".** `eventsForMonths` resolves
 * with `events: []` and an `error` rather than rejecting, and storing that
 * empty array would make `marksForMonths` fold the treatments in over a
 * window nobody looked at: every treatment day drawn as "objetivo sin
 * conseguir, con medicación dada", beneath the very line saying the marks could not
 * be read. The same falsehood `marksForMonths` refuses for the opening frame,
 * arriving through the error path instead. A grid that cannot say what was
 * walked marks nothing and says so.
 *
 * Only a read that failed gets this. A reopen keeps the previous window's rows
 * until the new answer lands, which is harmless — they were read — and it is
 * the caller's job not to clear them.
 */
export function marksWindowRows(read: {
  events: PetEventRow[];
  error: string | null;
}): PetEventRow[] | null {
  return read.error ? null : read.events;
}

/**
 * Everything the calendar's grid is drawn from: a window of events, and the
 * treatments and illnesses that fall inside the same window.
 *
 * **The clipping is a policy, and a policy belongs where it can be tested.**
 * `summariseMonth` and `treatmentsSince` are each correct on their own, and
 * composing them in a screen's JSX meant the rule they add up to — *a mark
 * stops where the events stop* — was asserted nowhere: dropping the
 * `treatmentsSince` call left every test green and drew days the grid had
 * never read as "logged, and short of the goal".
 *
 * **A null `events` is "not read yet", which is not the same as "none".** The
 * window is fetched when the calendar opens, so for one frame the screen has
 * the treatments and not the events, and folding them in then would draw a
 * treatment day as goal-unmet before anything knew what was walked — the same
 * false claim `treatmentsSince` exists to prevent, arriving through the time
 * axis instead of the date axis. No marks at all is the honest frame: a day
 * with nothing logged is how the grid already draws what it has not got.
 *
 * **Null `courses` waits the same way**: without them a day with half its
 * doses given would read as complete. A read of them that failed is not null
 * but empty, and then no day says «sin dar»: only what the events hold.
 * Medication is said up to today and never after.
 */
export function marksForMonths(
  events: PetEventRow[] | null,
  treatments: PetTreatmentRow[],
  illnesses: PetIllnessRow[],
  day: Date,
  months: number,
  courses: CourseDaysReader | null,
): Map<string, DaySummary> {
  if (!events || !courses) return new Map();
  const since = monthsBackStart(day, months);
  const today = dayKey(day);
  const days = summariseMonth(
    events,
    treatmentsSince(treatments, since),
    illnessesSince(illnesses, since),
    courses(events, since, today),
  );
  for (const summary of days.values()) {
    if (summary.day > today) summary.medication = null;
  }
  return days;
}

/**
 * "09:15" on a given day, as an instant — or null when it is not a time.
 *
 * **Permissive on purpose, because the keyboard is not.** Android's number pad
 * offers digits and nothing else — `decimal-pad` would add only a full stop —
 * so a tutor cannot type the colon the field displays. `900` and `0900` are
 * therefore first-class input, and the last two digits are always the minutes.
 *
 * A live mask that inserted the colon as the digits arrived was written, tested
 * and removed: **a focused `TextInput` on Android ignores a value the JS layer
 * rewrites.** Typing `9000` left `9000` on screen while state held `90:00`.
 * The browser applies the correction, so it worked on web and in the e2e suite
 * and not on the phone. The field normalises on blur instead, which the
 * platform does honour.
 *
 * A typed time rather than a picker: the entry sheet opens with the current
 * time already in the field, so the common case is confirming it and the
 * retrospective case is changing two digits. A wheel would be more taps for
 * both. Spanish writes 24-hour time, which is also the only way to say 21:00
 * without a meridiem control.
 */
export function parseTimeOfDay(text: string, day: Date): Date | null {
  const match = /^\s*(\d{1,2})[:.]?(\d{2})\s*$/.exec(text);
  if (!match) return null;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  const at = new Date(day);
  at.setHours(hours, minutes, 0, 0);
  return at;
}

/**
 * The time of day a stored instant happened.
 *
 * **`"12h"` is for reading, never for a field.** Spanish writes 24-hour time
 * and Android's number pad cannot express a meridiem, so the two time fields
 * always speak `"24h"` — the preference changes how a time is written down,
 * not how it is typed. Ajustes says so under the option.
 */
export function formatTimeOfDay(
  at: Date,
  format: "24h" | "12h" = "24h",
): string {
  const hours = at.getHours();
  const minutes = String(at.getMinutes()).padStart(2, "0");

  if (format === "12h") {
    // Midnight and noon are 12, not 0 — the one place a modulo needs help.
    return `${hours % 12 || 12}:${minutes} ${hours < 12 ? "a.m." : "p.m."}`;
  }
  return `${String(hours).padStart(2, "0")}:${minutes}`;
}

/**
 * Minutes from one time to another, or null when the second is not after the
 * first.
 *
 * Null rather than a negative number or an assumed midnight crossing: a
 * "HASTA" before its "DESDE" is a mistyped digit far more often than a walk
 * that ran past midnight, and guessing which would file the entry on a day the
 * tutor did not choose. The form says so instead.
 */
export function minutesBetween(from: Date, to: Date): number | null {
  const minutes = Math.round((to.getTime() - from.getTime()) / 60_000);
  return minutes > 0 ? minutes : null;
}

/** The time `minutes` after `at`. */
export function shiftMinutes(at: Date, minutes: number): Date {
  return new Date(at.getTime() + minutes * 60_000);
}

/**
 * The start `minutes` before `end`, or null when that start is another day.
 *
 * **The day boundary is the whole point.** A walk's DESDE is shown as a time
 * of day with no date, so a start computed on the previous day comes back —
 * when that text is re-parsed against the day on screen — as the same clock
 * time *after* the end. Stepping a walk that finished at 00:20 up to 45
 * minutes produced exactly that, and the entry sheet then emptied its own
 * duration field. Null is the honest answer: there is no time of day that
 * means "23:35 yesterday" on today's form.
 *
 * Here rather than in the screen because it is arithmetic about a boundary,
 * and arithmetic can be checked without a screen.
 */
export function startWithinDay(end: Date, minutes: number): Date | null {
  const start = shiftMinutes(end, -minutes);
  return dayKey(start) === dayKey(end) ? start : null;
}

/**
 * The end `minutes` after `start`, or null when that end is another day.
 *
 * The mirror of `startWithinDay`, and here for the same reason: HASTA is a
 * time of day with no date, so an end computed on the *next* day comes back —
 * when that text is re-parsed against the day on screen — as a clock time
 * *before* its start. A walk from 23:40 to 00:10 has no HASTA the form can
 * hold, and null is the honest answer. The duration carries the walk instead,
 * which is the same answer `startWithinDay` gives in the other direction.
 */
export function endWithinDay(start: Date, minutes: number): Date | null {
  const end = shiftMinutes(start, minutes);
  return dayKey(end) === dayKey(start) ? end : null;
}

/** Minutes walked across a set of entries. Pure, so the day view can trust it. */
export function walkedMinutes(events: PetEventRow[]): number {
  return events.reduce(
    (total, event) =>
      event.kind === "walk" ? total + (event.duration_minutes ?? 0) : total,
    0,
  );
}

/**
 * How many walks those minutes came in.
 *
 * **It counts exactly the rows `walkedMinutes` adds up**, which is the whole
 * contract: the measure says "these minutes, in this many walks", so a walk
 * that contributes no minutes contributes no count either. A walk with no
 * length is one of three things — still running, abandoned past the column's
 * ceiling, or one nobody timed — and none of them is a walk the minutes came
 * from. `lib/__tests__/events.test.ts` pins the pairing rather than trusting
 * two functions to go on agreeing about what a walk is.
 */
export function walkCount(events: PetEventRow[]): number {
  return events.reduce(
    (count, event) =>
      event.kind === "walk" && event.duration_minutes !== null
        ? count + 1
        : count,
    0,
  );
}

/**
 * Each of those walks on its own, in the order the day happened: the third
 * reading of the very rows `walkedMinutes` sums and `walkCount` counts.
 *
 * **It exists because the goal bar now says what the measure says, in
 * trozos.** "1h 25m en 3 paseos" is two scalars; the cuts on the bar need the
 * three lengths behind them, and a list built from a different idea of what a
 * walk is would draw a mark where no walk ended. So the rule is the one the
 * other two keep — a walk contributes when it has minutes to contribute — and
 * `lib/__tests__/events.test.ts` pins the three together rather than trusting
 * them to go on agreeing: the sum of this is `walkedMinutes` and its length is
 * `walkCount`, by test and not by eye.
 *
 * **`queued` is how a stop the server has not heard about keeps its place.**
 * The day's total adds `pendingMinutes` on the end and nobody can tell; a list
 * cannot, because a queued walk is a walk that happened at an hour, between
 * two others. Its row already exists with no length — that is what makes it
 * queueable at all — so the length is substituted in the row's own position
 * and the order stays the order of the day. The map is `id → minutes`, plain
 * data, so this module goes on knowing nothing about the queue.
 */
export function walkLengths(
  events: PetEventRow[],
  queued?: ReadonlyMap<string, number>,
): number[] {
  const lengths: number[] = [];
  for (const event of events) {
    if (event.kind !== "walk") continue;
    const minutes = event.duration_minutes ?? queued?.get(event.id) ?? null;
    if (minutes === null) continue;
    lengths.push(minutes);
  }
  return lengths;
}

export async function logEvent(
  petId: string,
  event: NewEvent,
): Promise<{ error: string | null }> {
  const errors = validateEvent(event);
  const firstError = Object.values(errors)[0];
  if (firstError) return { error: firstError };

  const query = supabase.from("pet_events").insert({
    pet_id: petId,
    kind: event.kind,
    occurred_at: event.occurredAt.toISOString(),
    duration_minutes: event.durationMinutes ?? null,
    note: event.note?.trim() || null,
    details: (event.details ??
      {}) as Database["public"]["Tables"]["pet_events"]["Insert"]["details"],
  });

  try {
    const { error } = await withTimeout(query, "logEvent");
    if (error) return { error: describeFailure(error, "logEvent") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "logEvent") };
  }
}

/**
 * Rewrites one entry.
 *
 * A correction, not a new fact: the row keeps its id, so the day's list does
 * not gain a duplicate and `created_by` still says who logged it. Everything
 * the sheet can ask for is sent, including the nulls — a tutor clearing the
 * duration means the walk has no duration, not that the old one should stay.
 */
export async function updateEvent(
  id: string,
  event: NewEvent,
): Promise<{ error: string | null }> {
  const errors = validateEvent(event);
  const firstError = Object.values(errors)[0];
  if (firstError) return { error: firstError };

  const query = supabase
    .from("pet_events")
    .update({
      occurred_at: event.occurredAt.toISOString(),
      duration_minutes: event.durationMinutes ?? null,
      note: event.note?.trim() || null,
      details: (event.details ??
        {}) as Database["public"]["Tables"]["pet_events"]["Update"]["details"],
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  try {
    const { error } = await withTimeout(query, "updateEvent");
    if (error) return { error: describeFailure(error, "updateEvent") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "updateEvent") };
  }
}

/**
 * Opens a walk: a start, and no length yet.
 *
 * **Not `logEvent`, because the id has to come back.** The device remembers
 * which walk is running, and it can only do that if the insert says which row
 * it made. The rest of the shape is the same row `logEvent` would write.
 *
 * `validateEvent` is not consulted: there is nothing to validate. The start is
 * now, which is never in the future, and there is no duration yet.
 */
export async function startWalk(
  petId: string,
): Promise<{ id: string | null; error: string | null }> {
  const query = supabase
    .from("pet_events")
    .insert({
      pet_id: petId,
      kind: "walk",
      occurred_at: new Date().toISOString(),
      duration_minutes: null,
    })
    .select("id")
    .single();

  try {
    const { data, error } = await withTimeout(query, "startWalk");
    if (error) {
      return {
        id: null,
        error: isAccessRefusal(error)
          ? START_WALK_REFUSED
          : describeFailure(error, "startWalk"),
      };
    }
    forgetReads();
    return { id: data?.id ?? null, error: null };
  } catch (cause) {
    return { id: null, error: describeFailure(cause, "startWalk") };
  }
}

/**
 * Closes a walk by giving it its length.
 *
 * **Only the duration, which is why this is not `updateEvent`.** That function
 * sends every field the sheet can ask for, nulls included, on purpose — a
 * tutor clearing a field means the field is empty. Closing a walk is not that:
 * the note and the stool chips written at 09:45 are exactly what a walk in
 * progress is for, and a full update would wipe them on the way home.
 */
export async function closeWalk(
  id: string,
  minutes: number,
): Promise<{ error: string | null }> {
  const query = supabase
    .from("pet_events")
    .update({
      duration_minutes: minutes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  try {
    const { error } = await withTimeout(query, "closeWalk");
    if (error) return { error: describeFailure(error, "closeWalk") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "closeWalk") };
  }
}

/**
 * Closes the walk somebody else left open, for the shared-walk dialog, and
 * says whether it is closed now — not whether this call closed it.
 *
 * **Conditional on the walk still being open**, as `replayStop`'s close is:
 * both tutors confirming at once write once, and the second close finds the
 * first one's length and leaves it. That is `done`, not an error — what the
 * press asked for is true — and so is a row deleted on the other phone.
 *
 * **What `replayStop` cannot tell apart, this has to.** A write that matches
 * nothing is also what RLS does to a sitter closing a walk it did not write:
 * no error, no row. So the row is read again, and one still open is a
 * refusal. Only that read costs a round trip, and neither ordinary case
 * reaches it.
 */
export async function closeSharedWalk(
  id: string,
  minutes: number,
): Promise<{ outcome: "done" | "refused" | "failed"; error: string | null }> {
  try {
    const { data, error } = await withTimeout(
      supabase
        .from("pet_events")
        .update({
          duration_minutes: minutes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .is("duration_minutes", null)
        .select("id"),
      "closeWalk",
    );
    if (error)
      return { outcome: "failed", error: describeFailure(error, "closeWalk") };
    if ((data?.length ?? 0) > 0) {
      forgetReads();
      return { outcome: "done", error: null };
    }

    const { data: rows, error: unreadable } = await withTimeout(
      supabase.from("pet_events").select("id, duration_minutes").eq("id", id),
      "closeWalk",
    );
    if (unreadable)
      return {
        outcome: "failed",
        error: describeFailure(unreadable, "closeWalk"),
      };
    const stillOpen = (rows ?? []).some((row) => row.duration_minutes === null);
    if (stillOpen)
      return { outcome: "refused", error: CLOSE_SHARED_WALK_REFUSED };
    forgetReads();
    return { outcome: "done", error: null };
  } catch (cause) {
    return { outcome: "failed", error: describeFailure(cause, "closeWalk") };
  }
}

/**
 * Writes a stop the phone has been holding, and says which of three things
 * happened to it. This is the writer `flushPending` is handed; the rules
 * about what to do with each answer are in `lib/pending.ts`.
 *
 * **A close is conditional on the walk still being open**, which is the whole
 * of the two-tutor rule: `is("duration_minutes", null)` means the other
 * phone's close, if it landed first, is not overwritten by ours twenty
 * minutes later. Whichever close landed first wins, and nothing has to guess
 * which of the two was right.
 *
 * **A write that matches no row is not an error**, in Postgrest or anywhere
 * else — the update simply touches nothing. So the answer has to be read from
 * what came back, and when nothing did, the two reasons have to be told
 * apart: the row has a length already (the intent holds, silently) or the row
 * is gone (the intent can never hold, and the tutor is told). That second
 * read is the only extra round trip here and it happens in neither of the
 * ordinary cases.
 *
 * **A delete needs none of that.** Deleting a row that is already gone is the
 * intent fulfilled, not a rejection: what was asked for is true.
 *
 * The sentences `describeFailure` builds are thrown away on purpose — the
 * replay is silent, because a retry that fails is not news and the mark on
 * the row already says an upload is outstanding. The call is kept for the
 * console line, which is where a diagnostic belongs.
 *
 * **Only `done` forgets the search's read**: it is the one answer that says
 * the server holds the intent now. `gone` is a row another phone deleted —
 * not a write from here — and `failed` changed nothing.
 */
export async function replayStop(stop: PendingStop): Promise<StopOutcome> {
  const outcome = await writeStop(stop);
  if (outcome === "done") forgetReads();
  return outcome;
}

async function writeStop(stop: PendingStop): Promise<StopOutcome> {
  if (stop.kind === "delete") {
    try {
      const { error } = await withTimeout(
        supabase.from("pet_events").delete().eq("id", stop.id),
        "deleteEvent",
      );
      if (error) {
        describeFailure(error, "deleteEvent");
        return "failed";
      }
      return "done";
    } catch (cause) {
      describeFailure(cause, "deleteEvent");
      return "failed";
    }
  }

  try {
    const { data, error } = await withTimeout(
      supabase
        .from("pet_events")
        .update({
          duration_minutes: stop.minutes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", stop.id)
        .is("duration_minutes", null)
        .select("id"),
      "closeWalk",
    );
    if (error) {
      describeFailure(error, "closeWalk");
      return "failed";
    }
    if ((data?.length ?? 0) > 0) return "done";

    const { data: row, error: unreadable } = await withTimeout(
      supabase.from("pet_events").select("id").eq("id", stop.id),
      "closeWalk",
    );
    if (unreadable) {
      describeFailure(unreadable, "closeWalk");
      return "failed";
    }
    return (row?.length ?? 0) > 0 ? "done" : "gone";
  } catch (cause) {
    describeFailure(cause, "closeWalk");
    return "failed";
  }
}

/**
 * The day's rows, and any walk still open from before the day began.
 *
 * **The carry is what a walk across midnight needed, measured on 18-12-2026:**
 * Loki went out at 23:32, and after midnight this read only the 19th — so the
 * diary found no open walk, offered to start one, dropped the device's note,
 * and the row on the 18th, read as a finished entry, opened with its start in
 * the HASTA field. One request rather than a second one, because every request
 * on this screen is a draw on Supabase's latency tail (see `e2e/AGENTS.md`).
 *
 * **Carried rows are returned apart, never mixed into `events`**: they are not
 * in this day's log and their minutes are not this day's. Only open walks are
 * carried, and only as far back as one can still be running — `now` less
 * `MAX_WALK_MINUTES` — so a past day asks for nothing it did not already.
 */
export async function eventsForDay(
  petId: string,
  day: Date,
  now: Date = new Date(),
  // **`retry: false` for a read nobody waits on the answer of**: postgrest-js
  // retries a failed GET three times, after 1, 2 and 4 s, which put seven
  // seconds between «Empezar paseo» offline and its toast once the press
  // began with a read (`start` in the day view). The diary's own read keeps
  // the retries; a blip there is worth riding out.
  options: { retry?: boolean } = {},
): Promise<{
  events: PetEventRow[];
  carried: PetEventRow[];
  error: string | null;
}> {
  const { from, to } = dayBounds(day);
  const since = new Date(
    now.getTime() - MAX_WALK_MINUTES * 60_000,
  ).toISOString();

  const ordered = supabase
    .from("pet_events")
    .select("*")
    .eq("pet_id", petId)
    .lt("occurred_at", to)
    .or(
      `occurred_at.gte.${from},and(kind.eq.walk,duration_minutes.is.null,occurred_at.gte.${since})`,
    )
    // Chronological, earliest first: the day view is read as a diary of what
    // has happened so far, and a diary runs forwards. Newest-first is the
    // right order for a feed the reader dips into, which this is not — the
    // list is short, bounded by one day, and read whole.
    .order("occurred_at", { ascending: true });
  const query = options.retry === false ? ordered.retry(false) : ordered;

  try {
    const { data, error } = await withTimeout(query, "eventsForDay");
    if (error)
      return {
        events: [],
        carried: [],
        error: describeFailure(error, "eventsForDay"),
      };
    const rows = data ?? [];
    const start = new Date(from).getTime();
    return {
      events: rows.filter(
        (row) => new Date(row.occurred_at).getTime() >= start,
      ),
      carried: rows.filter(
        (row) => new Date(row.occurred_at).getTime() < start,
      ),
      error: null,
    };
  } catch (cause) {
    return {
      events: [],
      carried: [],
      error: describeFailure(cause, "eventsForDay"),
    };
  }
}

/**
 * Every entry in a window of months, for the calendar's marks.
 *
 * One read for the whole window rather than one per month, let alone one per
 * day: thirty round trips to draw one calendar is the kind of thing that
 * works on a desk and not in a vet's waiting room — and a per-month fetch
 * cannot know when to run again, which is what `monthsBackBounds` explains.
 *
 * **A read, not a request**: the Data API caps a response at 1,000 rows and
 * truncates without an error, so twelve busy months silently lost their
 * marks. `readAllPages` asks a page at a time, in a total order (`id` breaks
 * the ties) so a row on a boundary is neither repeated nor skipped.
 *
 * **The rows, not the summary.** The summary is `summariseMonth`'s job and it
 * also needs the treatments, which come from another table and arrive on
 * their own schedule: summarising here would mean fetching again whenever
 * they landed, and the calendar would flicker through a month it had already
 * drawn.
 */
export async function eventsForMonths(
  petId: string,
  month: Date,
  monthsBack: number,
): Promise<{ events: PetEventRow[]; error: string | null }> {
  const { from, to } = monthsBackBounds(month, monthsBack);

  // A builder is one request, so each page gets its own.
  const { rows, error } = await readAllPages<PetEventRow>(
    (start, end) =>
      supabase
        .from("pet_events")
        .select("*")
        .eq("pet_id", petId)
        .gte("occurred_at", from)
        .lt("occurred_at", to)
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, end),
    "eventsForMonths",
  );
  return { events: rows, error };
}

/**
 * The whole diary of a ficha, newest first, for the search screen.
 *
 * `select("*")` like every other read of `pet_events`, so the rows are
 * `PetEventRow` and not a trimmed type: what weighs is the note, and the
 * search reads that anyway. Paged for the reason `eventsForMonths` gives — the
 * Data API stops at 1,000 rows without saying so, and a search that silently
 * lost the oldest entries would answer «no hay» for something written.
 */
export async function allEventsFor(
  petId: string,
): Promise<{ events: PetEventRow[]; error: string | null }> {
  const { rows, error } = await readAllPages<PetEventRow>(
    (start, end) =>
      supabase
        .from("pet_events")
        .select("*")
        .eq("pet_id", petId)
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, end),
    "allEventsFor",
  );
  return { events: rows, error };
}

/**
 * One of an entry's per-kind specifics, when it has one.
 *
 * `details` is `jsonb`, so everything in it arrives as `unknown` and a blank
 * string is the same as nothing — a field somebody opened and left empty is
 * not a value.
 */
export function eventDetail(event: PetEventRow, key: string): string | null {
  const details = event.details as Record<string, unknown> | null;
  const value = details?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

export async function deleteEvent(
  id: string,
): Promise<{ error: string | null }> {
  const query = supabase.from("pet_events").delete().eq("id", id);

  try {
    const { error } = await withTimeout(query, "deleteEvent");
    if (error) return { error: describeFailure(error, "deleteEvent") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "deleteEvent") };
  }
}
