import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { dayKey } from "./events";
import {
  canUntick,
  dayTomas,
  deleteMealMark,
  markMeal,
  mealMarksFor,
  mealPlansFor,
  planOn,
  type MealMarkRow,
  type MealPlan,
  type Toma,
} from "./meals";

/**
 * The day's meals, for the diary.
 *
 * **Two reads on two schedules.** The plans are the pet's whole history and
 * change a few times a year, in another tab: they are read when the diary
 * comes into focus, like the treatments. The marks are one day's, and are
 * read when the day or the pet changes.
 *
 * **A pet with no plan costs one request, once.** No plan ever means no mark
 * ever, so the marks are not asked for at all — the diary of a household that
 * never filled the plan in is the diary it was before this file.
 *
 * **A failed read draws nothing and says nothing**, the treatments' rule: the
 * meals are simply absent, and the rest of the day does not answer for them.
 * A plans read that fails keeps the plans it had.
 *
 * **Whose rows these are is carried inside each state and derived where it is
 * read**, never cleared by an effect — the shape `log` has in the diary, for
 * the same reason: the meals of the pet or the day just left must not sit
 * under the new header while its own arrive.
 */
export function useDayMeals({
  petId,
  day,
  unasked,
}: {
  petId: string | null;
  day: Date;
  /** The diary's counter of returns to the app: each one reads again. */
  unasked: number;
}): {
  /** Null while it is not known yet; empty with no plan or a failed read. */
  tomas: Toma[] | null;
  /** Whether this pet has ever had a plan, once that is known. */
  expecting: boolean;
  /** Minutes since midnight, as of the last read: what «Sin confirmar» reads. */
  nowMinutes: number;
  /** Everything read again: the pull, Reintentar. */
  reread: () => void;
  /** The marks alone, after something here wrote one. */
  rereadMarks: () => void;
  /**
   * The circle was pressed. Answers «done» when it marked or unmarked,
   * «open-sheet» when the mark carries something a tap must not throw away.
   */
  tick: (toma: Toma) => Promise<"done" | "open-sheet" | { error: string }>;
} {
  const key = dayKey(day);
  const [plansRead, setPlansRead] = useState<{
    petId: string;
    plans: MealPlan[];
  } | null>(null);
  const [marksRead, setMarksRead] = useState<{
    petId: string;
    day: string;
    marks: MealMarkRow[];
    error: string | null;
  } | null>(null);
  const [plansAsked, setPlansAsked] = useState(0);
  const [marksAsked, setMarksAsked] = useState(0);
  const [now, setNow] = useState(() => new Date());
  /**
   * What the circle shows between the press and the server's answer.
   *
   * One tap has to feel like one tap, and a round trip is a third of a
   * second. Keyed by pet, day and meal so a press cannot follow the tutor to
   * another day; emptied whenever the marks are read again, which is what
   * every press ends in.
   */
  const [pressed, setPressed] = useState<Record<string, Press>>({});
  /** How many reads of the marks have been sent: what orders a press against one. */
  const issued = useRef(0);

  const readPlans = useCallback(
    async (isCancelled: () => boolean) => {
      if (!petId) return;
      const { plans, error } = await mealPlansFor(petId);
      if (isCancelled()) return;
      setPlansRead((held) => ({
        petId,
        // A failed read keeps this pet's plans; with none held it is «no
        // plan», which draws the diary as it was.
        plans: error ? (held?.petId === petId ? held.plans : []) : plans,
      }));
    },
    [petId],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void readPlans(() => cancelled);
      return () => {
        cancelled = true;
      };
    }, [readPlans]),
  );

  // Coming back to the app, the pull and Reintentar. Zero is the mount, which
  // the focus effect has covered; the timeout is `readTreatments`'s, for the
  // reason written there.
  useEffect(() => {
    if (unasked === 0 && plansAsked === 0) return;
    let cancelled = false;
    const soon = setTimeout(() => void readPlans(() => cancelled), 0);
    return () => {
      cancelled = true;
      clearTimeout(soon);
    };
  }, [unasked, plansAsked, readPlans]);

  const plans = plansRead?.petId === petId ? plansRead.plans : null;
  const expecting = plans !== null && plans.length > 0;

  useEffect(() => {
    if (!petId || !expecting) return;
    let cancelled = false;
    const seq = ++issued.current;
    void mealMarksFor(petId, key).then(({ marks, error }) => {
      if (cancelled) return;
      setMarksRead({ petId, day: key, marks, error });
      // Only the presses the server had answered before this read left: it
      // is the first one that can show them. Emptying the lot took a second
      // press, on another meal and still on its way, back to an empty circle
      // — and a third tap then marked that meal twice.
      setPressed((held) => settledBefore(held, seq));
      setNow(new Date());
    });
    return () => {
      cancelled = true;
    };
  }, [petId, key, expecting, unasked, marksAsked]);

  const reread = useCallback(() => {
    setPlansAsked((n) => n + 1);
    setMarksAsked((n) => n + 1);
  }, []);
  const rereadMarks = useCallback(() => setMarksAsked((n) => n + 1), []);

  const tick = useCallback(
    async (toma: Toma) => {
      if (!petId) return "done" as const;
      const mark = toma.mark;
      if (mark && !canUntick(toma)) return "open-sheet" as const;

      const press = `${petId}|${key}|${toma.slot}`;
      // A press still on its way owns the circle: a second one would race it
      // to the server and could land the meal on the answer nobody meant.
      if (pressed[press]) return "done" as const;
      setPressed((held) => ({
        ...held,
        [press]: { to: mark ? "off" : "on", settledAt: null },
      }));

      const { error } = mark
        ? await deleteMealMark(mark.id, petId)
        : await markMeal(petId, key, toma, "eaten", null);

      if (error) {
        setPressed((held) => {
          const { [press]: _dropped, ...rest } = held;
          return rest;
        });
        return { error };
      }
      // A conflict lands here too: the other phone answered first, and the
      // read below shows what it said.
      const settledAt = issued.current;
      setPressed((held) =>
        held[press]
          ? { ...held, [press]: { ...held[press], settledAt } }
          : held,
      );
      setMarksAsked((n) => n + 1);
      return "done" as const;
    },
    [petId, key, pressed],
  );

  const marks =
    marksRead && marksRead.petId === petId && marksRead.day === key
      ? marksRead
      : null;

  let tomas: Toma[] | null;
  if (!petId || plans === null) tomas = null;
  else if (!expecting) tomas = [];
  else if (marks === null) tomas = null;
  else if (marks.error) tomas = [];
  else {
    tomas = dayTomas(planOn(plans, key), marks.marks).map((toma) => {
      const was = pressed[`${petId}|${key}|${toma.slot}`]?.to;
      if (!was) return toma;
      if (was === "on" && !toma.mark) {
        return { ...toma, mark: pressedMark(petId, key, toma), pending: true };
      }
      if (was === "off" && toma.mark) {
        return { ...toma, mark: null, pending: true };
      }
      return { ...toma, pending: true };
    });
  }

  return {
    tomas,
    expecting,
    nowMinutes: now.getHours() * 60 + now.getMinutes(),
    reread,
    rereadMarks,
    tick,
  };
}

/**
 * A press on a circle, from the tap until a read of the marks can show it.
 *
 * `settledAt` is how many reads had been sent when the server answered the
 * write; any read sent after that one has the answer in it.
 */
export type Press = { to: "on" | "off"; settledAt: number | null };

/** The presses a read numbered `seq` cannot yet vouch for. */
export function settledBefore(
  held: Record<string, Press>,
  seq: number,
): Record<string, Press> {
  return Object.fromEntries(
    Object.entries(held).filter(
      ([, press]) => press.settledAt === null || press.settledAt >= seq,
    ),
  );
}

/** A bare «sí», standing in until the marks are read again. */
function pressedMark(petId: string, day: string, toma: Toma): MealMarkRow {
  return {
    // Never sent anywhere: the row is `pending` and opens nothing meanwhile.
    id: "pressed",
    pet_id: petId,
    day,
    slot: toma.slot,
    status: "eaten",
    slot_name: toma.name,
    ration: toma.ration,
    note: null,
    created_by: null,
    created_at: "",
  };
}
