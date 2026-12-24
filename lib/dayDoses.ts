import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { settledBefore, type Press } from "./dayMeals";
import {
  dayDoses,
  dosesFor,
  giveDose,
  medicinesFor,
  type Dose,
  type Medicine,
} from "./doses";
import { dayKey, type PetEventRow } from "./events";
import { MEDICINE_GONE } from "./failures";

/** A press is one dose of one pet: it cannot follow the tutor elsewhere. */
function pressKey(petId: string, dose: Dose): string {
  return `${petId}|${dose.day}|${dose.medicineId}|${dose.slot}`;
}

/**
 * The day's doses of medicine, for the diary.
 *
 * **`useDayMeals`'s shape**: the courses are read on focus, the doses given by
 * day and pet, and only for a pet that has a course. The courses are read again
 * after a dose is written or deleted, since a counted one may have finished or
 * come back, and another day's page asks from them. Whose rows these are is
 * carried inside each state and derived where it is read.
 *
 * **With one difference that matters: a failed read of what was given draws no
 * dose at all.** An unanswered meal drawn by mistake is a meal; a pending dose
 * drawn over one already given invites giving it twice.
 */
export function useDayDoses({
  petId,
  day,
  unasked,
}: {
  petId: string | null;
  day: Date;
  /** The diary's counter of returns to the app: each one reads again. */
  unasked: number;
}): {
  /** Null: not known. Empty: no course, or a read that failed. */
  doses: Dose[] | null;
  /**
   * The pet's courses. Null while unread; empty with none, or with a read that
   * failed and nothing held.
   */
  medicines: Medicine[] | null;
  /** Whether this pet has any course, once that is known. */
  expecting: boolean;
  /** Minutes since midnight, as of the last read: what «Sin confirmar» reads. */
  nowMinutes: number;
  /** Everything read again: the pull, Reintentar. */
  reread: () => void;
  /** After something here touched a dose. */
  rereadDoses: () => void;
  give: (
    dose: Dose,
    at: Date,
    note: string | null,
  ) => Promise<{
    error: string | null;
    already: PetEventRow | null;
    conflict: boolean;
  }>;
} {
  const key = dayKey(day);
  const [coursesRead, setCoursesRead] = useState<{
    petId: string;
    medicines: Medicine[];
  } | null>(null);
  const [givenRead, setGivenRead] = useState<{
    petId: string;
    day: string;
    given: PetEventRow[];
    error: string | null;
  } | null>(null);
  const [coursesAsked, setCoursesAsked] = useState(0);
  const [givenAsked, setGivenAsked] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [pressed, setPressed] = useState<Record<string, Press>>({});
  /** How many reads of the doses have been sent: what orders a press. */
  const issued = useRef(0);

  const readCourses = useCallback(
    async (isCancelled: () => boolean) => {
      if (!petId) return;
      const { medicines, error } = await medicinesFor(petId);
      if (isCancelled()) return;
      setCoursesRead((held) => ({
        petId,
        medicines: error
          ? held?.petId === petId
            ? held.medicines
            : []
          : medicines,
      }));
    },
    [petId],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void readCourses(() => cancelled);
      return () => {
        cancelled = true;
      };
    }, [readCourses]),
  );

  // Zero is the mount, which the focus effect has covered; the timeout is
  // `useDayMeals`'s, for the reason written there.
  useEffect(() => {
    if (unasked === 0 && coursesAsked === 0) return;
    let cancelled = false;
    const soon = setTimeout(() => void readCourses(() => cancelled), 0);
    return () => {
      cancelled = true;
      clearTimeout(soon);
    };
  }, [unasked, coursesAsked, readCourses]);

  const medicines = coursesRead?.petId === petId ? coursesRead.medicines : null;
  const expecting = medicines !== null && medicines.length > 0;

  useEffect(() => {
    if (!petId || !expecting) return;
    let cancelled = false;
    const seq = ++issued.current;
    void dosesFor(petId, key).then(({ given, error }) => {
      if (cancelled) return;
      setGivenRead({ petId, day: key, given, error });
      setPressed((held) => settledBefore(held, seq));
      setNow(new Date());
    });
    return () => {
      cancelled = true;
    };
  }, [petId, key, expecting, unasked, givenAsked]);

  const reread = useCallback(() => {
    setCoursesAsked((n) => n + 1);
    setGivenAsked((n) => n + 1);
  }, []);

  const give = useCallback(
    async (dose: Dose, at: Date, note: string | null) => {
      const unsent = { error: null, already: null, conflict: false };
      if (!petId) return unsent;
      const press = pressKey(petId, dose);
      if (pressed[press]) return unsent;
      setPressed((held) => ({
        ...held,
        [press]: { to: "on", settledAt: null },
      }));

      const result = await giveDose(petId, dose, at, note);

      if (result.error) {
        setPressed((held) => {
          const { [press]: _dropped, ...rest } = held;
          return rest;
        });
        if (result.error === MEDICINE_GONE) {
          reread();
          return result;
        }
        setCoursesAsked((n) => n + 1);
        // **A write that timed out may have landed**, so the day is asked
        // again. Only an answer replaces what is held: a failure here, with no
        // connection, would take away the circle the press has to give back.
        const seq = ++issued.current;
        void dosesFor(petId, dose.day).then(({ given, error }) => {
          if (error || seq !== issued.current) return;
          setGivenRead((held) =>
            held?.petId === petId && held.day === dose.day
              ? { petId, day: dose.day, given, error: null }
              : held,
          );
        });
        return result;
      }

      // A conflict lands here too: the read below shows the other phone's.
      const settledAt = issued.current;
      setPressed((held) =>
        held[press]
          ? { ...held, [press]: { ...held[press], settledAt } }
          : held,
      );
      reread();
      return result;
    },
    [petId, pressed, reread],
  );

  const read =
    givenRead && givenRead.petId === petId && givenRead.day === key
      ? givenRead
      : null;

  let doses: Dose[] | null;
  if (!petId || medicines === null) doses = null;
  else if (!expecting) doses = [];
  else if (read === null) doses = null;
  else if (read.error) doses = [];
  else {
    doses = dayDoses(medicines, read.given, key).map((dose) =>
      pressed[pressKey(petId, dose)] ? { ...dose, pending: true } : dose,
    );
  }

  return {
    doses,
    medicines,
    expecting,
    nowMinutes: now.getHours() * 60 + now.getMinutes(),
    reread,
    rereadDoses: reread,
    give,
  };
}
