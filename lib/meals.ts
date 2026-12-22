import { formatClock, parseClock } from "./clock";
import type { Database } from "./database.types";
import type { Dose } from "./doses";
import { dayKey, formatTimeOfDay, type PetEventRow } from "./events";
import {
  MARK_MEAL_REFUSED,
  describeFailure,
  isAccessRefusal,
  withTimeout,
} from "./failures";
import { readAllPages } from "./paging";
import { forgetReads } from "./searchCache";
import { supabase } from "./supabase";

/**
 * The meal plan, and the day's meals.
 *
 * **The household says once what the animal eats and when; the diary asks
 * about each of those meals.** Until this file a meal was a free entry
 * somebody remembered to log, and a day with one meal could not tell a
 * forgotten dinner from a dog that did not eat. The spec is
 * `docs/specs/2026-12-21-comidas-por-tomas-design.md`.
 *
 * **A meal of the plan is not a `pet_events` row, and carries no hour.** Its
 * place in the day is the plan's approximate hour, which only orders it; what
 * is stored is whether somebody answered for it and how. `0016_meal_plans.sql`
 * says why it has its own table.
 *
 * **An unmarked meal claims nothing.** «Sin confirmar» is not «no ha comido»:
 * that one a person has to say, with a note.
 */

export type MealKind = "kibble" | "mixed" | "fresh";
export type MealStatus = "eaten" | "partial" | "skipped";

/** A meal of a plan. `at` is the house clock, `HH:MM`, and only orders it. */
export type MealSlot = { position: number; name: string; at: string };

export type MealPlan = {
  id: string;
  /** The local day it starts on, `YYYY-MM-DD`. Never moved backwards. */
  startsOn: string;
  kind: MealKind;
  kibbleName: string | null;
  kibbleGrams: number | null;
  freshName: string | null;
  freshGrams: number | null;
  /** None is how a household says «no plan from this day on». */
  slots: MealSlot[];
};

export type MealMarkRow = Database["public"]["Tables"]["pet_meal_marks"]["Row"];

/** One food of a meal: which it is, how much of it, and its name. */
export type Food = {
  kind: Exclude<MealKind, "mixed">;
  grams: number;
  name: string;
};

/** One meal of one day: what the plan expects, and what was answered. */
export type Toma = {
  /** The meal's position in the plan, which is what a mark points at. */
  slot: number;
  name: string;
  /** Minutes from midnight; null for a mark whose meal the plan lost. */
  at: number | null;
  /** What the mark copied when there is one; the plan's otherwise. */
  ration: string | null;
  /** The diet of the plan in force that day; null for a meal the plan lost. */
  kind: MealKind | null;
  mark: MealMarkRow | null;
  /** What the plan puts in it; none for a meal the plan lost. */
  foods: Food[];
  /**
   * A press on its circle is still on its way to the server. Only the diary's
   * hook sets it: the row is drawn as answered already, and waits.
   */
  pending?: boolean;
};

/** Matches the tables' CHECK constraints. */
export const MAX_SLOTS = 4;
export const MAX_DAILY_GRAMS = 5000;
export const SLOT_NAME_LIMIT = 40;
export const FOOD_NAME_LIMIT = 60;

/** How long after its hour an unanswered meal, or dose, starts saying so. */
export const GRACE_MINUTES = 60;

export const MEAL_KIND_LABELS: Record<MealKind, string> = {
  kibble: "Pienso",
  // One word: «Pienso + comida» did not fit a third of the selector on a phone.
  mixed: "Mezcla",
  fresh: "Comida",
};

/** The row's words. A confirmed meal shows none: the check says it. */
export const MEAL_STATUS_LABELS: Record<MealStatus, string> = {
  eaten: "Ha comido",
  partial: "Ha comido poco",
  skipped: "No ha comido",
};

/** A meal past its hour that nobody has answered for. */
export const MEAL_UNCONFIRMED = "Sin confirmar";

/** The sheet's, under «¿Ha comido?»: three long labels do not fit a row. */
export const MEAL_STATUS_SHORT: Record<MealStatus, string> = {
  eaten: "Sí",
  partial: "Poco",
  skipped: "No",
};

/** Eating one food of a mixed diet. The words open the mark's ration. */
const ONLY: Record<Food["kind"], string> = {
  kibble: "Solo pienso",
  fresh: "Solo comida",
};

const hasKibble = (kind: MealKind) => kind !== "fresh";
const hasFresh = (kind: MealKind) => kind !== "kibble";

function minutesOf(at: string): number | null {
  const clock = parseClock(at);
  return clock ? clock.hour * 60 + clock.minute : null;
}

/** The plan's meals in the order of the day. */
function byHour(slots: MealSlot[]): MealSlot[] {
  return [...slots].sort(
    (a, b) =>
      (minutesOf(a.at) ?? 0) - (minutesOf(b.at) ?? 0) ||
      a.position - b.position,
  );
}

/**
 * The plan a day runs on: the latest one that had started by then.
 *
 * **Null for a plan with no meals**, which is «no plan from that day on» and
 * not an older plan showing through: the household took it away on purpose.
 */
export function planOn(plans: MealPlan[], day: string): MealPlan | null {
  let found: MealPlan | null = null;
  for (const plan of plans) {
    if (plan.startsOn > day) continue;
    if (!found || plan.startsOn > found.startsOn) found = plan;
  }
  return found && found.slots.length > 0 ? found : null;
}

/**
 * What goes in the bowl at one meal: the day's grams shared out evenly.
 *
 * Food before kibble, which is the order the household writes it in. A
 * component with no name is called by what it is.
 */
export function slotRation(plan: MealPlan): string | null {
  return rationOf(slotFoods(plan));
}

/** The same meal as a list, for the sheet that corrects its grams. */
function slotFoods(plan: MealPlan): Food[] {
  const meals = plan.slots.length;
  if (meals === 0) return [];

  const share = (daily: number) => Math.max(1, Math.round(daily / meals));
  const foods: Food[] = [];
  if (hasFresh(plan.kind) && plan.freshGrams) {
    foods.push({
      kind: "fresh",
      grams: share(plan.freshGrams),
      name: plan.freshName ?? "de comida",
    });
  }
  if (hasKibble(plan.kind) && plan.kibbleGrams) {
    foods.push({
      kind: "kibble",
      grams: share(plan.kibbleGrams),
      name: plan.kibbleName ?? "de pienso",
    });
  }
  return foods;
}

/**
 * Foods as the text a mark keeps: «200 g Food for Joe + 70 g Select Picart»,
 * or «Solo pienso: 140 g Select Picart» when the other one was at zero.
 *
 * **Those words travel in the text** because the mark copies the text: it
 * still says what was missing after the plan changes, with no column to read
 * it from. A plan's ration always starts with a number, so none begins so.
 */
export function rationOf(foods: Food[]): string | null {
  const served = foods.filter((food) => food.grams > 0);
  if (served.length === 0) return null;
  const text = served.map(({ grams, name }) => `${grams} g ${name}`);
  const only = served.length < foods.length ? `${ONLY[served[0].kind]}: ` : "";
  return only + text.join(" + ");
}

/** A mark's ration without those words, and the food they name. */
export function readRation(ration: string | null): {
  only: Food["kind"] | null;
  /** What to show under the name. */
  food: string | null;
} {
  for (const kind of ["kibble", "fresh"] as const) {
    const words = `${ONLY[kind]}: `;
    if (ration?.startsWith(words)) {
      return { only: kind, food: ration.slice(words.length) };
    }
  }
  return { only: null, food: ration };
}

/**
 * The grams a mark already has, food by food, for the sheet to correct.
 *
 * **The mark's own names and amounts, not the plan's**, which may have moved
 * on since. A text that does not hold the foods the plan has — a plan changed
 * from one diet to another the same day — gives the plan's, as if unmarked.
 */
export function readFoods(ration: string | null, planned: Food[]): Food[] {
  const { only, food } = readRation(ration);
  const parts = (food ?? "").split(/ \+ (?=\d+ g )/).map((part) => {
    const [, grams, name] = /^(\d+) g (.+)$/.exec(part) ?? [];
    return grams ? { grams: Number(grams), name } : null;
  });
  if (parts.includes(null)) return planned;

  if (only) {
    if (!planned.some((one) => one.kind === only)) return planned;
    return planned.map((one) =>
      one.kind === only ? { ...one, ...parts[0] } : { ...one, grams: 0 },
    );
  }
  if (parts.length !== planned.length) return planned;
  return planned.map((one, index) => ({ ...one, ...parts[index] }));
}

/**
 * What is out of the ordinary in an answer, for beside the meal's name: «ha
 * comido poco», «solo pienso», both, or null for a plain «sí».
 */
export function markState(mark: MealMarkRow): string | null {
  const { only } = readRation(mark.ration);
  const words = [
    mark.status === "eaten"
      ? null
      : MEAL_STATUS_LABELS[mark.status as MealStatus],
    only && ONLY[only],
  ].filter((word) => word !== null);
  return words.length > 0 ? words.join(", ").toLowerCase() : null;
}

/**
 * The day's meals: the plan's, by hour, each with its mark.
 *
 * **A marked meal reads from the mark.** It copied the name and the ration
 * when it was made, so correcting the plan later does not reword an answer
 * already given.
 *
 * **A mark with no meal behind it still shows**, after the others and with no
 * hour: three meals became two the same day, or the plan was taken away after
 * breakfast was answered. Somebody said it, so it stays said.
 */
export function dayTomas(plan: MealPlan | null, marks: MealMarkRow[]): Toma[] {
  const bySlot = new Map(marks.map((mark) => [mark.slot, mark]));
  const ration = plan ? slotRation(plan) : null;
  const planned = byHour(plan?.slots ?? []);
  const foods = plan ? slotFoods(plan) : [];

  const tomas: Toma[] = planned.map((slot) => {
    const mark = bySlot.get(slot.position) ?? null;
    bySlot.delete(slot.position);
    return {
      slot: slot.position,
      name: mark?.slot_name ?? slot.name,
      at: minutesOf(slot.at),
      ration: mark ? mark.ration : ration,
      kind: plan?.kind ?? null,
      foods,
      mark,
    };
  });

  const orphans = [...bySlot.values()].sort((a, b) => a.slot - b.slot);
  for (const mark of orphans) {
    tomas.push({
      slot: mark.slot,
      name: mark.slot_name,
      at: null,
      ration: mark.ration,
      kind: null,
      foods: [],
      mark,
    });
  }
  return tomas;
}

export type LogRow =
  | { type: "event"; event: PetEventRow }
  | { type: "toma"; toma: Toma }
  | { type: "dose"; dose: Dose };

/**
 * The day's entries with its meals and its pending doses among them.
 *
 * Each goes in front of the first entry later than its hour, so an entry at
 * that same minute stays ahead of it; a dose goes behind the meal of its
 * minute. `events` arrive oldest first, which is how `eventsForDay` reads them.
 */
export function mergeLog(
  events: PetEventRow[],
  tomas: Toma[],
  doses: Dose[] = [],
): LogRow[] {
  // Meals first and a stable sort: that is the whole tie-break.
  const timed: { at: number; row: LogRow }[] = [];
  for (const toma of tomas) {
    if (toma.at !== null) {
      timed.push({ at: toma.at, row: { type: "toma", toma } });
    }
  }
  for (const dose of doses) {
    timed.push({ at: dose.at, row: { type: "dose", dose } });
  }
  timed.sort((a, b) => a.at - b.at);

  const rows: LogRow[] = [];
  let next = 0;

  for (const event of events) {
    const at = new Date(event.occurred_at);
    const minutes = at.getHours() * 60 + at.getMinutes();
    while (next < timed.length && timed[next].at < minutes) {
      rows.push(timed[next].row);
      next += 1;
    }
    rows.push({ type: "event", event });
  }

  for (const { row } of timed.slice(next)) rows.push(row);
  for (const toma of tomas) {
    if (toma.at === null) rows.push({ type: "toma", toma });
  }
  return rows;
}

/**
 * What a meal's row says: a state beside its name, and one line under it.
 *
 * **The state goes with the name and not with the ration.** They shared a
 * line at first, and with a real diet in it — «200 g Food for Joe + 70 g
 * Select Picart» — the three words pushed the ration onto a second line on
 * every unanswered meal. The ration is the plan's and reads the same all
 * day; the state is the row's, so it sits where the row is named.
 *
 * **Only what is out of the ordinary gets words.** A confirmed meal is nearly
 * every meal, and the check already says it. An unanswered one says nothing
 * either until an hour after its own, and on any past day: before that the
 * empty circle is the whole message. `unconfirmed` is that same fact for the
 * circle, which draws it as a question.
 *
 * `note` is the tutor's own text, kept apart because it renders its Markdown
 * like every other note in the diary. **It goes under the ration and not in
 * its place**: the grams can be corrected, and a note over them hid that they
 * had been. Only «no ha comido» drops the ration, which would say it had.
 */
export function tomaLine(
  toma: Toma,
  when: { past: boolean; nowMinutes: number },
): {
  state: string | null;
  unconfirmed: boolean;
  ration: string | null;
  note: string | null;
} {
  const { mark, ration } = toma;

  if (!mark) {
    const unconfirmed =
      when.past ||
      (toma.at !== null && when.nowMinutes >= toma.at + GRACE_MINUTES);
    return {
      state: unconfirmed ? MEAL_UNCONFIRMED.toLowerCase() : null,
      unconfirmed,
      ration,
      note: null,
    };
  }

  const note = mark.note?.trim() || null;
  return {
    state: markState(mark),
    unconfirmed: false,
    ration: mark.status === "skipped" ? null : readRation(ration).food,
    note,
  };
}

/**
 * A ration as the row draws it: one line per thing in the bowl.
 *
 * A mixed diet's ration is one string, «200 g Food for Joe + 70 g Select
 * Picart», because that is what a mark copies and keeps. On a phone it broke
 * wherever the width ran out, mid-name; split where it was joined, each food
 * keeps its own line. **Split here and not in the table**: the marks already
 * made hold the joined text, and a list is how it is shown, not what it is.
 */
export function rationLines(ration: string | null): string[] {
  return ration ? ration.split(" + ") : [];
}

/**
 * Whether the circle may undo this meal's mark on its own.
 *
 * Only what has nothing to lose: a bare «sí» to the plan's own ration. A note,
 * corrected grams, or either of the other two states, is something somebody
 * wrote, and a second tap on the circle opens the sheet instead of throwing it
 * away. A mark whose meal the plan lost has no ration to be compared with.
 */
export function canUntick({ mark, foods }: Toma): boolean {
  return (
    mark !== null &&
    markState(mark) === null &&
    !mark.note?.trim() &&
    (foods.length === 0 || mark.ration === rationOf(foods))
  );
}

/** Proposed in the order of the day, by how many meals there are. */
const PROPOSED: Record<number, [string, string][]> = {
  1: [["Comida", "09:00"]],
  2: [
    ["Desayuno", "09:00"],
    ["Cena", "21:00"],
  ],
  3: [
    ["Desayuno", "09:00"],
    ["Comida", "14:00"],
    ["Cena", "21:00"],
  ],
  4: [
    ["Desayuno", "09:00"],
    ["Comida", "14:00"],
    ["Merienda", "18:00"],
    ["Cena", "21:00"],
  ],
};

export function defaultSlots(count: number): MealSlot[] {
  const clamped = Math.min(Math.max(Math.round(count), 1), MAX_SLOTS);
  return PROPOSED[clamped].map(([name, at], index) => ({
    position: index + 1,
    name,
    at,
  }));
}

/**
 * The form's meals after its count changed.
 *
 * What was typed stays; a meal that is added is proposed from the names the
 * others do not already use, so two meals growing to three get «Comida» and
 * not a second «Cena».
 */
export function withSlotCount(slots: MealSlot[], count: number): MealSlot[] {
  const kept = slots.slice(0, count);
  const used = new Set(kept.map((slot) => slot.name.trim()));
  const proposals = defaultSlots(count);
  const fresh = proposals.filter((slot) => !used.has(slot.name));

  while (kept.length < count) {
    const proposal = fresh.shift() ?? proposals[kept.length];
    kept.push({ ...proposal, position: kept.length + 1 });
  }
  return kept.map((slot, index) => ({ ...slot, position: index + 1 }));
}

/** The form: grams as typed, because a half-typed number is not an error. */
export type MealPlanDraft = {
  kind: MealKind;
  kibbleName: string;
  kibbleGrams: string;
  freshName: string;
  freshGrams: string;
  slots: MealSlot[];
};

export function draftFromPlan(plan: MealPlan | null): MealPlanDraft {
  if (!plan) {
    return {
      kind: "kibble",
      kibbleName: "",
      kibbleGrams: "",
      freshName: "",
      freshGrams: "",
      slots: defaultSlots(2),
    };
  }
  return {
    kind: plan.kind,
    kibbleName: plan.kibbleName ?? "",
    kibbleGrams: plan.kibbleGrams === null ? "" : String(plan.kibbleGrams),
    freshName: plan.freshName ?? "",
    freshGrams: plan.freshGrams === null ? "" : String(plan.freshGrams),
    slots: plan.slots.length > 0 ? plan.slots : defaultSlots(2),
  };
}

/** Whole grams a day, within the table's bounds; null for anything else. */
export function parseGrams(text: string): number | null {
  const cleaned = text.trim();
  if (!/^\d{1,4}$/.test(cleaned)) return null;
  const grams = Number(cleaned);
  return grams >= 1 && grams <= MAX_DAILY_GRAMS ? grams : null;
}

/** The grams of one food at one meal: zero is «none of it». */
export function parseServed(text: string): number | null {
  return /^0{1,4}$/.test(text.trim()) ? 0 : parseGrams(text);
}

const GRAMS_ASKED = "¿Cuántos gramos al día?";

/**
 * Keyed by field: `kibbleGrams`, `freshGrams`, `slot-<n>-name`, `slot-<n>-at`.
 * A component the kind does not carry is not asked about.
 */
export function validateMealPlan(draft: MealPlanDraft): Record<string, string> {
  const errors: Record<string, string> = {};

  if (hasKibble(draft.kind) && parseGrams(draft.kibbleGrams) === null) {
    errors.kibbleGrams = GRAMS_ASKED;
  }
  if (hasFresh(draft.kind) && parseGrams(draft.freshGrams) === null) {
    errors.freshGrams = GRAMS_ASKED;
  }
  if (draft.slots.length < 1 || draft.slots.length > MAX_SLOTS) {
    errors.slots = "Entre una y cuatro tomas";
  }
  for (const slot of draft.slots) {
    if (!slot.name.trim()) {
      errors[`slot-${slot.position}-name`] = "¿Cómo se llama esta toma?";
    }
    if (minutesOf(slot.at) === null) {
      errors[`slot-${slot.position}-at`] = "Escríbela como 09:15";
    }
  }
  return errors;
}

type SavePlanArgs = Database["public"]["Functions"]["save_meal_plan"]["Args"];

/**
 * What `save_meal_plan` takes, from a valid draft.
 *
 * **The meals go in the order of the day**, because their position is what a
 * mark points at: breakfast is the first meal whichever row of the form it
 * was typed in. Only the components the kind carries are sent; the table
 * refuses the others.
 */
export function planArgs(
  petId: string,
  draft: MealPlanDraft,
  today: Date,
): SavePlanArgs {
  const kibble = hasKibble(draft.kind);
  const fresh = hasFresh(draft.kind);

  return {
    p_pet_id: petId,
    p_starts_on: dayKey(today),
    p_kind: draft.kind,
    p_kibble_name: kibble ? draft.kibbleName.trim() || null : null,
    p_kibble_grams: kibble ? parseGrams(draft.kibbleGrams) : null,
    p_fresh_name: fresh ? draft.freshName.trim() || null : null,
    p_fresh_grams: fresh ? parseGrams(draft.freshGrams) : null,
    p_slots: byHour(draft.slots).map((slot) => {
      const clock = parseClock(slot.at);
      return {
        name: slot.name.trim(),
        at: clock ? formatClock(clock) : slot.at,
      };
    }),
  };
}

/** The plan as the profile reads it, with the hours in the reader's clock. */
export function describePlan(
  plan: MealPlan,
  timeFormat: "24h" | "12h",
): {
  kind: string;
  kibble: string | null;
  fresh: string | null;
  /** One meal each, to be read as a list: four of them do not fit a line. */
  slots: string[];
} {
  const part = (grams: number | null, name: string | null) =>
    grams === null
      ? null
      : [`${grams} g al día`, name].filter(Boolean).join(" · ");

  return {
    kind: MEAL_KIND_LABELS[plan.kind],
    kibble: hasKibble(plan.kind)
      ? part(plan.kibbleGrams, plan.kibbleName)
      : null,
    fresh: hasFresh(plan.kind) ? part(plan.freshGrams, plan.freshName) : null,
    slots: byHour(plan.slots).map((slot) => {
      const minutes = minutesOf(slot.at) ?? 0;
      const at = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
      return `${slot.name} · ${formatTimeOfDay(at, timeFormat)}`;
    }),
  };
}

type PlanRow = Database["public"]["Tables"]["pet_meal_plans"]["Row"] & {
  pet_meal_plan_slots:
    Database["public"]["Tables"]["pet_meal_plan_slots"]["Row"][] | null;
};

function toPlan(row: PlanRow): MealPlan {
  return {
    id: row.id,
    startsOn: row.starts_on,
    kind: row.kind as MealKind,
    kibbleName: row.kibble_name,
    kibbleGrams: row.kibble_grams,
    freshName: row.fresh_name,
    freshGrams: row.fresh_grams,
    slots: (row.pet_meal_plan_slots ?? [])
      .map((slot) => ({
        position: slot.position,
        name: slot.name,
        // A Postgres `time` reads back with its seconds: "10:00:00".
        at: slot.eats_at.slice(0, 5),
      }))
      .sort((a, b) => a.position - b.position),
  };
}

/**
 * Every plan the pet has had, newest first.
 *
 * **The whole history in one read**, like the treatments: a plan changes a
 * few times a year, and the diary needs the one in force on whichever day is
 * on screen without asking again at every ‹.
 */
export async function mealPlansFor(
  petId: string,
): Promise<{ plans: MealPlan[]; error: string | null }> {
  const query = supabase
    .from("pet_meal_plans")
    .select("*, pet_meal_plan_slots(*)")
    .eq("pet_id", petId)
    .order("starts_on", { ascending: false });

  try {
    const { data, error } = await withTimeout(query, "mealPlansFor");
    if (error) {
      return { plans: [], error: describeFailure(error, "mealPlansFor") };
    }
    return { plans: (data ?? []).map(toPlan), error: null };
  } catch (cause) {
    return { plans: [], error: describeFailure(cause, "mealPlansFor") };
  }
}

async function callSavePlan(
  args: SavePlanArgs,
): Promise<{ error: string | null }> {
  const query = supabase.rpc("save_meal_plan", args);
  try {
    const { error } = await withTimeout(query, "saveMealPlan");
    return { error: error ? describeFailure(error, "saveMealPlan") : null };
  } catch (cause) {
    return { error: describeFailure(cause, "saveMealPlan") };
  }
}

/**
 * Saves the plan, from today.
 *
 * **Never backwards, and there is no date to choose.** Saving twice on one
 * day corrects that day's plan; saving on another day starts a new one there
 * and leaves every earlier day expecting what it expected.
 */
export async function saveMealPlan(
  petId: string,
  draft: MealPlanDraft,
  today: Date,
): Promise<{ error: string | null }> {
  const firstError = Object.values(validateMealPlan(draft))[0];
  if (firstError) return { error: firstError };
  return callSavePlan(planArgs(petId, draft, today));
}

/**
 * Takes the plan away from today: the same plan, with no meals.
 *
 * It is a plan row rather than a delete so the days before today keep theirs.
 */
export async function clearMealPlan(
  petId: string,
  plan: MealPlan,
  today: Date,
): Promise<{ error: string | null }> {
  return callSavePlan(
    planArgs(petId, { ...draftFromPlan(plan), slots: [] }, today),
  );
}

/** The answers given for one day's meals. `day` is the local `YYYY-MM-DD`. */
export async function mealMarksFor(
  petId: string,
  day: string,
): Promise<{ marks: MealMarkRow[]; error: string | null }> {
  const query = supabase
    .from("pet_meal_marks")
    .select("*")
    .eq("pet_id", petId)
    .eq("day", day);

  try {
    const { data, error } = await withTimeout(query, "mealMarksFor");
    if (error) {
      return { marks: [], error: describeFailure(error, "mealMarksFor") };
    }
    return { marks: data ?? [], error: null };
  } catch (cause) {
    return { marks: [], error: describeFailure(cause, "mealMarksFor") };
  }
}

/**
 * Every answer ever given on a ficha, newest day first, for the search screen.
 *
 * `allEventsFor`'s shape, for its reasons: the Data API stops at 1,000 rows
 * without saying so — a year and a half of two meals a day — and `day` alone
 * is not a total order, because a day has as many marks as meals.
 */
export async function allMealMarksFor(
  petId: string,
): Promise<{ marks: MealMarkRow[]; error: string | null }> {
  const { rows, error } = await readAllPages<MealMarkRow>(
    (start, end) =>
      supabase
        .from("pet_meal_marks")
        .select("*")
        .eq("pet_id", petId)
        .order("day", { ascending: false })
        .order("id", { ascending: false })
        .range(start, end),
    "allMealMarksFor",
  );
  return { marks: rows, error };
}

/** «No ha comido» always says why — the sheet's rule and the table's. */
export const SKIPPED_NEEDS_NOTE = "Cuenta qué ha pasado";

/**
 * Answers for a meal nobody had answered for.
 *
 * **An insert, never an upsert, and a conflict is not a failure.** Two phones
 * may answer the same meal; the table keeps the first and tells the second
 * `23505`. That phone had a stale screen, so `conflict` says «somebody already
 * did» and the caller re-reads the day — letting it win instead would let a
 * bare «sí» overwrite a «no ha comido» and its note.
 *
 * **A conflict forgets the search's read too**: it says this phone's copy of
 * the marks was already old.
 */
export async function markMeal(
  petId: string,
  /** The local day, `YYYY-MM-DD`. */
  day: string,
  toma: Toma,
  status: MealStatus,
  note: string | null,
): Promise<{ error: string | null; conflict: boolean }> {
  const cleaned = note?.trim() || null;
  if (status === "skipped" && !cleaned) {
    return { error: SKIPPED_NEEDS_NOTE, conflict: false };
  }

  const query = supabase.from("pet_meal_marks").insert({
    pet_id: petId,
    day,
    slot: toma.slot,
    status,
    slot_name: toma.name,
    ration: toma.ration,
    note: cleaned,
  });

  try {
    const { error } = await withTimeout(query, "markMeal");
    if (!error || error.code === "23505") {
      forgetReads();
      return { error: null, conflict: Boolean(error) };
    }
    if (isAccessRefusal(error)) {
      return { error: MARK_MEAL_REFUSED, conflict: false };
    }
    return { error: describeFailure(error, "markMeal"), conflict: false };
  } catch (cause) {
    return { error: describeFailure(cause, "markMeal"), conflict: false };
  }
}

/**
 * Corrects an answer already given.
 *
 * Filtered by the pet as well as the id, like `updateTreatment`: the caller
 * is the perimeter and this is the door.
 *
 * `ration` only when what was eaten changed: the mark's own copy stands
 * otherwise, whatever the plan says by now.
 */
export async function updateMealMark(
  id: string,
  petId: string,
  status: MealStatus,
  note: string | null,
  ration?: string | null,
): Promise<{ error: string | null }> {
  const cleaned = note?.trim() || null;
  if (status === "skipped" && !cleaned) return { error: SKIPPED_NEEDS_NOTE };

  const query = supabase
    .from("pet_meal_marks")
    .update({
      status,
      note: cleaned,
      ...(ration === undefined ? {} : { ration }),
    })
    .eq("id", id)
    .eq("pet_id", petId);

  try {
    const { error } = await withTimeout(query, "updateMealMark");
    if (error) return { error: describeFailure(error, "updateMealMark") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "updateMealMark") };
  }
}

/** Takes an answer back: the meal is unanswered again. */
export async function deleteMealMark(
  id: string,
  petId: string,
): Promise<{ error: string | null }> {
  const query = supabase
    .from("pet_meal_marks")
    .delete()
    .eq("id", id)
    .eq("pet_id", petId);

  try {
    const { error } = await withTimeout(query, "deleteMealMark");
    if (error) return { error: describeFailure(error, "deleteMealMark") };
    forgetReads();
    return { error: null };
  } catch (cause) {
    return { error: describeFailure(cause, "deleteMealMark") };
  }
}
