import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { withTimeout } from "./failures";
import { listMyPets, pickActivePet } from "./pets";
import { signedPhotoUrl } from "./photos";

/**
 * Which of the household's pets this phone is looking at, kept on the phone.
 *
 * **Per device, for the same reason the display formats are.** Two tutors share
 * the dogs but each carries their own phone, and one may be walking Luna while
 * the other fills in Toby's diary on the sofa. Whom a person is attending to
 * right now is a fact about the person holding the device, not about the
 * animal, so a choice written to a row would make one tutor's tap move the
 * other's screen. Nothing is stored server-side, and so nothing to migrate.
 *
 * **What is kept on disk is the id as it was chosen, not the pet it points
 * at** — plus the name, which is a cache and nothing else. The pet may have
 * been deleted since, and `pickActivePet` in `lib/pets.ts` is still what
 * decides who is active.
 *
 * **This provider does ask the database, and it did not use to.** The tab bar
 * shows the active pet's face and name on every screen, so somebody has to
 * hold that row above the screens rather than inside one of them — and the
 * only alternative was every screen resolving it and the bar reading whichever
 * one happened to be mounted. So the provider resolves the row itself and
 * publishes it as `activePet`. The screens that already resolve their own pet
 * keep doing it: they need the whole row and the whole list, not this summary,
 * and routing them through here would make the bar's needs decide what a
 * screen can see.
 *
 * **The stored name is what stops the label flickering.** It is written back
 * on every resolve, so a cold start can put the name in the bar the moment the
 * disk answers instead of waiting for the network — the photo arrives a moment
 * later. A blob written before this change carries no name, which reads as
 * `null` and simply means the bar waits for the row that first time.
 *
 * **`null` means two things, and `loading` is what tells them apart.**
 * - `loading` true: the disk has not been read yet. `null` here says nothing
 *   about the tutor, so a screen must not fall back to the first pet or
 *   conclude that nobody chose — it waits. A non-null id is already a real
 *   choice (made this session, before the read landed) and can be trusted.
 * - `loading` false and `null`: the read is over and there is no choice on
 *   record — a tutor who never picked, a blob that could not be understood, or
 *   storage that could not be read. This is when falling back to the first pet
 *   is right.
 */

/** Versioned like the settings key, so a future shape can leave this one alone. */
export const ACTIVE_PET_STORAGE_KEY = "petfile.pet.v1";

/** Reads a stored blob without trusting it: anything unintelligible is no pet. */
export function parseActivePetId(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { id?: unknown } | null;
    return typeof value?.id === "string" && value.id !== "" ? value.id : null;
  } catch {
    // A corrupt blob is not worth an error message: with no choice on record
    // the screens fall back to the first pet, which is right for everyone who
    // never picked one.
    return null;
  }
}

/** The one shape `parseActivePetId` reads, so the pair cannot drift apart. */
export function serializeActivePetId(id: string): string {
  return JSON.stringify({ id });
}

/**
 * The same blob, read for the name as well as the id.
 *
 * It wraps the pair above rather than replacing it: the id is read by the
 * function that already decides what a trustworthy id is, so the two cannot
 * come to different answers about the same blob. The key is unversioned on
 * purpose — a blob written before the name existed is not corrupt, it is a
 * blob without a name, and the first resolve rewrites it with one.
 *
 * A name is only a name if it is a string and there is an id for it to belong
 * to. Anything else is `null`, which the bar reads as "wait for the row".
 */
export function parseActivePet(raw: string | null): {
  id: string | null;
  name: string | null;
} {
  if (!raw) return { id: null, name: null };
  const id = parseActivePetId(raw);
  if (id === null) return { id: null, name: null };

  let name: unknown = null;
  try {
    name = (JSON.parse(raw) as { name?: unknown } | null)?.name;
  } catch {
    // Unreachable while there is an id — `parseActivePetId` only returns one
    // from a blob it managed to parse — and cheaper than owing the reader a
    // proof of that.
  }
  return { id, name: typeof name === "string" ? name : null };
}

/** What `parseActivePet` reads, so that pair cannot drift apart either. */
export function serializeActivePet(id: string, name: string | null): string {
  return name === null
    ? serializeActivePetId(id)
    : JSON.stringify({ id, name });
}

/**
 * How long the disk may take before the app stops waiting for it.
 *
 * **Five seconds and not the network's twelve, because this is a local
 * read and the price of waiting is the whole app.** Every screen that shows
 * a pet holds a `LoadingScreen` until this flag comes down, so an
 * `AsyncStorage.getItem` that never settles is not a slow preference — it
 * is a hang with no error and no way out but killing the app.
 * `lib/settings.tsx` has the same unbounded read and it is genuinely
 * harmless there: unanswered settings leave the formats at their defaults
 * and the app works.
 *
 * **It is short because firing early is cheap.** A read cut off here
 * resolves to "no choice on record", which is the same answer a phone that
 * has never picked gives, so the worst case is the oldest sheet instead of
 * the chosen one for one launch — the stored value is never written over,
 * so the next launch has it back. Twelve seconds of spinner to avoid that
 * is the wrong trade; twelve is a ceiling on a radio in a vet's waiting
 * room, and this is SQLite on the same device.
 */
export const ACTIVE_PET_READ_TIMEOUT_MS = 5_000;

/**
 * What the first read resolves to: whether to set an id at all, and which.
 *
 * Pure, and separate from the provider, because the three ways this can go
 * converge on one line and none of them was reachable from a test. **A read
 * that failed and a read that never came back are the same answer** — no
 * choice on record — and `resolveInitial(null, …)` is where they meet, so
 * the `catch` has nothing of its own to get wrong.
 *
 * `chosen` is the other half: a pick made in this session before the disk
 * answered is a real choice by a tutor who is already looking at that dog,
 * and the stale value landing a moment later must not pull the screen back.
 */
export function resolveInitial(
  raw: string | null,
  chosen: boolean,
): { apply: boolean; id: string | null } {
  if (chosen) return { apply: false, id: null };
  return { apply: true, id: parseActivePetId(raw) };
}

/**
 * The active pet as everything above the screens needs it: who it is, what to
 * call it, and a picture that is ready to render.
 *
 * `photoUri` is a signed URL rather than the column's object path, because
 * the bucket is private and an `<Image>` cannot sign anything. Null is a
 * complete answer — the pet has no photo, or signing failed — and the avatar
 * falls back to the initial.
 */
export type ActivePetSummary = {
  id: string;
  name: string;
  photoUri: string | null;
};

type ActivePetContext = {
  /** The id last chosen on this device. Null is ambiguous while `loading`. */
  activePetId: string | null;
  /** True until the stored value has been read, so `null` is not yet an answer. */
  loading: boolean;
  setActivePetId: (id: string) => void;
  /** Null while the row has not been resolved, and when there is no pet. */
  activePet: ActivePetSummary | null;
  /** Reads the row again. Called by whoever changed it. */
  refresh: () => void;
};

const Context = createContext<ActivePetContext>({
  activePetId: null,
  loading: false,
  setActivePetId: () => {},
  activePet: null,
  refresh: () => {},
});

export function ActivePetProvider({ children }: { children: ReactNode }) {
  const [activePetId, setId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activePet, setActivePet] = useState<ActivePetSummary | null>(null);
  // Bumped by `refresh()`, and depended on by the resolve effect below — the
  // same counter `app/(tabs)/profile.tsx` uses to re-read after a save.
  const [attempt, setAttempt] = useState(0);
  // A pick made before the stored value has been read must not be overwritten
  // when the read lands a moment later.
  const chosen = useRef(false);

  useEffect(() => {
    let cancelled = false;
    // **Bounded, like every request in the app and for a worse reason.** A
    // network call that hangs costs one screen's content; this one costs the
    // app, because five screens wait on the flag below. See
    // `ACTIVE_PET_READ_TIMEOUT_MS`. The `catch` folds the timeout and an
    // unreadable store into the same `null`: both are "no choice on record",
    // said silently, and `resolveInitial` is where they meet.
    withTimeout(
      AsyncStorage.getItem(ACTIVE_PET_STORAGE_KEY),
      "activePet",
      ACTIVE_PET_READ_TIMEOUT_MS,
    )
      .catch(() => null)
      .then((raw) => {
        if (cancelled) return;
        const initial = resolveInitial(raw, chosen.current);
        if (initial.apply) {
          setId(initial.id);
          // The cached name goes up before the network is asked, so the bar
          // reads the pet's name from the first frame instead of appearing a
          // second later. The photo cannot be cached this way — a signed URL
          // outlives its hour — so it arrives with the row.
          const stored = parseActivePet(raw);
          if (initial.id !== null && stored.name !== null) {
            setActivePet({
              id: initial.id,
              name: stored.name,
              photoUri: null,
            });
          }
        }
        // The flag comes down on every path, including the two failures —
        // leaving it up is the hang this timeout exists to prevent, arriving
        // by the other door.
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * The row behind the id, resolved here so the tab bar has one to read.
   *
   * **It waits while the stored choice is still being read**, for the reason
   * the ambiguity of `null` is documented at the top of this file: resolving
   * on a `null` that only means "the disk has not answered" would put the
   * oldest pet in the bar and swap it a moment later. A non-null id is
   * already a real choice and is safe to resolve on.
   *
   * **`cancelled` is what keeps the answers in order**, and it guards the
   * write as well as the state. Switching pets fires a second request while
   * the first is in flight, and the slower of the two would otherwise both
   * paint the pet the tutor just left and persist it as their choice.
   */
  useEffect(() => {
    if (loading && activePetId === null) return;

    let cancelled = false;

    void (async () => {
      const { pets, error } = await listMyPets();
      if (cancelled) return;
      // A request that failed is not an answer about which pet is active, so
      // it is not a reason to blank a name that is already on screen. Only a
      // list that actually arrived gets to say there is no pet.
      if (error) return;

      const row = pickActivePet(pets, activePetId);
      if (!row) {
        // The pet was deleted, here or on the other phone. Keeping the last
        // summary would leave the bar naming an animal that no longer exists.
        setActivePet(null);
        return;
      }

      const photoUri = await signedPhotoUrl(row.photo_url);
      if (cancelled) return;
      setActivePet({ id: row.id, name: row.name, photoUri });

      // Rewritten on every resolve, so the next cold start has the name the
      // row carries now rather than the one it carried when it was chosen.
      void AsyncStorage.setItem(
        ACTIVE_PET_STORAGE_KEY,
        serializeActivePet(row.id, row.name),
      ).catch(() => {});
    })();

    return () => {
      cancelled = true;
    };
  }, [activePetId, loading, attempt]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  const setActivePetId = useCallback(
    (id: string) => {
      chosen.current = true;
      setId(id);
      // Optimistic on purpose: the screen has already switched, and a failed
      // write costs a choice rather than data. The name goes with it only
      // when the summary in hand is that pet's — writing another dog's name
      // beside this id is worse than writing none, which the resolve above
      // fills in a moment later anyway.
      void AsyncStorage.setItem(
        ACTIVE_PET_STORAGE_KEY,
        serializeActivePet(id, activePet?.id === id ? activePet.name : null),
      ).catch(() => {});
    },
    [activePet],
  );

  const value = useMemo(
    () => ({ activePetId, loading, setActivePetId, activePet, refresh }),
    [activePetId, loading, setActivePetId, activePet, refresh],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useActivePet(): ActivePetContext {
  return useContext(Context);
}
