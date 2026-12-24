import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { illnessesFor, illnessesOn, type PetIllnessRow } from "./illnesses";

/**
 * The pet's illnesses, for the diary: the day's section and the calendar.
 *
 * **The treatments' read, in its own file.** The whole history, on focus and
 * on every return to the app, because it is written two tabs away and on the
 * other phone. A failed read draws no section, and keeps the rows it had for
 * the calendar.
 *
 * **Whose rows these are is carried inside the state and derived where it is
 * read**: the illnesses of the pet just left must not sit under the new
 * header, not even for a frame.
 */
export function useDayIllnesses({
  petId,
  day,
  unasked,
}: {
  petId: string | null;
  day: Date;
  /** The diary's counter of returns to the app: each one reads again. */
  unasked: number;
}): {
  /** This pet's, every one of them: what the calendar marks from. */
  all: PetIllnessRow[];
  /** The ones that started on `day`; none while unread or after a failure. */
  onDay: PetIllnessRow[];
  /** The pull and Reintentar. */
  reread: () => void;
} {
  const [read, setRead] = useState<{
    petId: string;
    rows: PetIllnessRow[];
    error: string | null;
  } | null>(null);

  const load = useCallback(
    async (isCancelled: () => boolean) => {
      if (!petId) return;
      const { illnesses, error } = await illnessesFor(petId);
      if (isCancelled()) return;
      setRead((held) => ({
        petId,
        rows: error && held?.petId === petId ? held.rows : illnesses,
        error,
      }));
    },
    [petId],
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void load(() => cancelled);
      return () => {
        cancelled = true;
      };
    }, [load]),
  );

  // Zero is the mount, which the focus effect has covered; the timeout is
  // `readTreatments`'s, for the reason written there.
  useEffect(() => {
    if (unasked === 0) return;
    let cancelled = false;
    const soon = setTimeout(() => void load(() => cancelled), 0);
    return () => {
      cancelled = true;
      clearTimeout(soon);
    };
  }, [unasked, load]);

  const reread = useCallback(() => void load(() => false), [load]);

  const held = read && read.petId === petId ? read : null;

  return {
    all: held?.rows ?? [],
    onDay: held && !held.error ? illnessesOn(held.rows, day) : [],
    reread,
  };
}
