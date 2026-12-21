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
import { AppState } from "react-native";

import { useAuth } from "./auth";
import { withTimeout } from "./failures";
import { listMyPets, pickActivePet } from "./pets";
import { isPhotoUrlStale, signedPhotoUrl } from "./photos";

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
 * screen can see. **So a photo is signed twice on Perfil** — once here for
 * the bar, once there for the portrait and the strip — and that is a known
 * duplication rather than an oversight: the screens' own signatures are
 * theirs, and a tutor switching pets hands this provider the face it already
 * has (see `setActivePetId`) rather than waiting on a third one.
 *
 * **The stored name is what stops the label flickering.** It is written back
 * on every resolve, so a cold start can put the name in the bar the moment the
 * disk answers instead of waiting for the network — the photo arrives a moment
 * later. A blob written before this change carries no name, which reads as
 * `null` and simply means the bar waits for the row that first time.
 *
 * **And it is the one thing here that is tied to a tutor, not to the phone.**
 * A cached name is rendered before anything is verified, so it is written with
 * the user id that wrote it and read back only by that user — otherwise a
 * phone that changes hands greets the second tutor with the first one's dog by
 * name. The id beside it is not gated, because it costs nothing when it is
 * wrong: see `parseActivePet`.
 *
 * **`null` means two things, and `loading` is what tells them apart.**
 * - `loading` true: the disk has not been read yet **for whoever is signed in
 *   now** — which is also the state while nobody is, and after a different
 *   tutor signs in on the same phone. `null` here says nothing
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
 * come to different answers about the same blob. A name is only a name if it
 * is a string and there is an id for it to belong to.
 *
 * **The name belongs to whoever was signed in when it was written, and that
 * is why `uid` is here.** This blob is one file on one phone and the phone can
 * change hands — two tutors share these dogs. The name is rendered before the
 * network answers, so without this check the bar would greet the new tutor
 * with the previous one's dog by name. A blob whose `uid` is not the caller's,
 * and an old blob that has none, both yield `name: null`: the bar waits for
 * the row, which is exactly what it did before this field existed, so nothing
 * has to be migrated.
 *
 * **The id crosses accounts harmlessly, so the key is not versioned and must
 * not be.** A stored id that names no row of the new session is handled where
 * it always was — `pickActivePet` falls back to the account's first pet, and
 * the next resolve rewrites the blob. Renaming or version-bumping the key to
 * "harden" this would throw away the chosen pet of every tutor who has one, to
 * fix something that does not happen. Only the name leaked, and only the name
 * is gated.
 */
export function parseActivePet(
  raw: string | null,
  uid: string | null,
): { id: string | null; name: string | null; uid: string | null } {
  const nobody = { id: null, name: null, uid: null };
  if (!raw) return nobody;
  const id = parseActivePetId(raw);
  if (id === null) return nobody;

  let blob: { name?: unknown; uid?: unknown } | null = null;
  try {
    blob = JSON.parse(raw) as { name?: unknown; uid?: unknown } | null;
  } catch {
    // Unreachable while there is an id — `parseActivePetId` only returns one
    // from a blob it managed to parse — and cheaper than owing the reader a
    // proof of that.
  }

  const storedUid = typeof blob?.uid === "string" ? blob.uid : null;
  const name = typeof blob?.name === "string" ? blob.name : null;
  // No session is nobody's name either: with no id to compare against there is
  // nothing to tell the two tutors apart.
  const mine = uid !== null && storedUid === uid;
  return { id, name: mine ? name : null, uid: storedUid };
}

/**
 * What `parseActivePet` reads, so that pair cannot drift apart either.
 *
 * A name with no tutor beside it is a name nobody can attribute, so it is not
 * written at all: the blob falls back to the id-only shape, which every
 * version of this app has understood.
 */
export function serializeActivePet(
  id: string,
  name: string | null,
  uid: string | null,
): string {
  return name === null || uid === null
    ? serializeActivePetId(id)
    : JSON.stringify({ id, name, uid });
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

/**
 * What it takes to sign a pet's photo again, and when it was last signed.
 *
 * Kept beside the summary rather than inside it: the path is not something
 * anything above the provider should see (it is a storage detail, and the
 * summary is the contract), and the instant is bookkeeping that no render
 * reads — so it lives in a ref, which also keeps a renewal from being a reason
 * to rebuild anything but the URL.
 */
type PhotoSignature = { petId: string; path: string; signedAt: number };

/**
 * The one place a photo is signed, and so the one place the instant is taken.
 *
 * **The instant is read before the request goes out, not after it answers.**
 * The hour is counted from when the server signs, which is somewhere inside
 * the round trip; stamping the start can only make the app think the URL is
 * older than it is, and so renew a little early. Stamping the end could make
 * it think a URL is younger than it is — on a slow radio, by up to the
 * request's timeout — which is the direction that serves a dead image.
 *
 * **A signature that failed is stamped `0`**, which `isPhotoUrlStale` always
 * reads as long ago. `signedPhotoUrl` folds every failure into `null`, and a
 * `null` stamped "now" would be believed for the next 55 minutes: the avatar
 * would stay an initial for the whole of them, when the next return to the
 * app could simply try again.
 *
 * Both the resolve below and the renewal on foreground go through here, so
 * there is exactly one call to `signedPhotoUrl` in this file and no path that
 * paints a URL without recording when it was made.
 */
async function signPhoto(
  path: string | null,
): Promise<{ uri: string | null; signedAt: number }> {
  const startedAt = Date.now();
  const uri = await signedPhotoUrl(path);
  return { uri, signedAt: uri === null ? 0 : startedAt };
}

type ActivePetContext = {
  /** The id last chosen on this device. Null is ambiguous while `loading`. */
  activePetId: string | null;
  /** True until the stored value has been read, so `null` is not yet an answer. */
  loading: boolean;
  /**
   * Points the phone at another pet, with that pet's summary when the caller
   * already has it.
   *
   * **The summary is not an optimisation, it is the fix for a flash.** The id
   * moves the instant the face is tapped and the row is two round trips
   * behind, and `activePet` publishes nothing in between — so the tab bar
   * falls back to the paw and the word "Perfil" for as long as that takes,
   * which is exactly what §6.1 of the design forbids. The screens that switch
   * pets are holding the name and the signed face already (that is what they
   * drew the control with), so handing them over costs nothing and the bar
   * never goes blank. A summary for another id is ignored rather than
   * trusted: publishing one pet's name against another's id is the defect
   * this provider exists to prevent.
   */
  /**
   * `photo` is the signature behind `summary.photoUri`: what it signs and
   * when it was minted. Handing it over is what lets the resolve that
   * follows keep that URL instead of minting another — see the reuse in the
   * resolver, and `isPhotoUrlStale` for when it stops counting.
   */
  setActivePetId: (
    id: string,
    summary?: ActivePetSummary,
    photo?: { path: string; signedAt: number },
  ) => void;
  /**
   * The pet named by `activePetId`, or null — while its row has not been
   * resolved yet, while a pet just switched to is still being resolved, and
   * when the account has no pet at all. **Never another pet's summary:** what
   * is published is always either the pet on screen or nothing.
   */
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
  // Nested inside `AuthProvider` (see `app/_layout.tsx`), so the tutor holding
  // the phone is knowable here — and has to be, because what is cached on the
  // disk is cached per phone and the phone is shared.
  const { session } = useAuth();
  const uid = session?.user.id ?? null;

  const [activePetId, setId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<ActivePetSummary | null>(null);
  // Bumped by `refresh()`, and depended on by the resolve effect below — the
  // same counter `app/(tabs)/profile.tsx` uses to re-read after a save.
  const [attempt, setAttempt] = useState(0);
  const [tutor, setTutor] = useState<string | null>(uid);

  // A pick made before the stored value has been read must not be overwritten
  // when the read lands a moment later.
  const chosen = useRef(false);
  /**
   * The pet being attended to as of **now**, and the last summary resolved for
   * it — not as of the last commit, which is what the state above says.
   *
   * Both halves exist for the gap between a tap and React committing the
   * re-render it causes. The effect cleanup that raises a request's
   * `cancelled` flag only runs after that commit, so a resolve for the pet
   * being left can land inside the gap, see `cancelled === false`, and both
   * paint that pet and persist it as the choice — over a choice made a
   * millisecond earlier. `setActivePetId` writes this ref synchronously, and
   * every continuation checks it before it touches anything.
   *
   * The summary rides along so `setActivePetId` can write the name it already
   * has without taking `activePet` as a dependency, which would rebuild it on
   * every resolve — and its callers' callbacks with it.
   */
  const latest = useRef<{
    id: string | null;
    summary: ActivePetSummary | null;
  }>({ id: null, summary: null });
  /**
   * How the photo now on screen was signed, for the renewal on foreground.
   * Null when there is no photo to renew, or no resolved row to say. Replaced
   * — never mutated — by every resolve, so a renewal can tell by identity
   * whether a newer answer landed while it was waiting.
   */
  const signature = useRef<PhotoSignature | null>(null);

  if (tutor !== uid) {
    // **A different tutor is holding the phone.** Nothing on screen belongs to
    // them: not the id, not the row it resolved to, and not the fact that the
    // disk has been read — it was read for somebody else. Adjusting state
    // during render rather than in an effect is deliberate; an effect that
    // syncs state to state is what `react-hooks/set-state-in-effect` exists to
    // catch, and this is that shape. Signing in from nothing resets nothing,
    // because at that point there is nothing: the read below waits for a
    // session before it runs at all.
    setTutor(uid);
    setId(null);
    setSummary(null);
    setLoading(true);
  }

  useEffect(() => {
    // Nobody is signed in, so there is nobody whose choice this would be. The
    // flag stays up, which is honest: the disk has not been read for this
    // tutor. No screen that reads it renders without a session.
    if (uid === null) return;

    chosen.current = false;
    latest.current = { id: null, summary: null };
    signature.current = null;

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
          // second later — and only if this tutor is the one who cached it.
          // The photo cannot be cached this way: a signed URL outlives its
          // hour, so it arrives with the row.
          const stored = parseActivePet(raw, uid);
          const seeded =
            initial.id !== null && stored.name !== null
              ? { id: initial.id, name: stored.name, photoUri: null }
              : null;
          latest.current = { id: initial.id, summary: seeded };
          setSummary(seeded);
        }
        // The flag comes down on every path, including the two failures —
        // leaving it up is the hang this timeout exists to prevent, arriving
        // by the other door.
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  /**
   * The row behind the id, resolved here so the tab bar has one to read.
   *
   * **It waits while the stored choice is still being read**, for the reason
   * the ambiguity of `null` is documented at the top of this file: resolving
   * on a `null` that only means "the disk has not answered" would put the
   * oldest pet in the bar and swap it a moment later. A non-null id is
   * already a real choice and is safe to resolve on.
   *
   * **Two guards keep the answers in order**, and they guard the write as
   * much as the state. Switching pets fires a second request while the first
   * is in flight: `cancelled` discards the slower one once React has
   * committed the switch, and `latest.current.id` discards it in the window
   * before that commit, where `cancelled` is still false.
   */
  useEffect(() => {
    if (uid === null) return;
    if (loading && activePetId === null) return;

    let cancelled = false;
    /** Whether this request is still about the pet it was started for. */
    const current = () => !cancelled && latest.current.id === activePetId;

    void (async () => {
      const { pets, error } = await listMyPets();
      if (!current()) return;
      // A request that failed is not an answer about which pet is active, so
      // it is not a reason to blank a name that is already on screen. Only a
      // list that actually arrived gets to say there is no pet — and only
      // about the pet this request was started for, which `current()` above
      // has just confirmed.
      if (error) return;

      const row = pickActivePet(pets, activePetId);
      if (!row) {
        // The pet was deleted, here or on the other phone. Keeping the last
        // summary would leave the bar naming an animal that no longer exists.
        latest.current = { id: latest.current.id, summary: null };
        signature.current = null;
        setSummary(null);
        return;
      }

      // **A signature still in hand is reused rather than minted again.**
      // `createSignedUrl` returns a new token every call, so re-signing
      // hands the `<Image>` a URL it has never seen: a cache miss, a fresh
      // download, and the initial standing in while it arrives. This
      // resolver runs on every switch of pet, so the bar's face blinked
      // photo, initial, photo each time — reported from the phone, and
      // invisible in the browser and in the suite. The profile screen had
      // the same defect for the same reason and is fixed the same way.
      //
      // The seed is what makes this reachable: a switch made on Perfil
      // hands the summary over with the URL that screen already holds, so
      // there is usually a good one here before the row even arrives.
      const held = signature.current;
      const seeded = latest.current.summary;
      const reusable =
        row.photo_url !== null &&
        held !== null &&
        held.petId === row.id &&
        held.path === row.photo_url &&
        !isPhotoUrlStale(held.signedAt, Date.now()) &&
        seeded !== null &&
        seeded.id === row.id &&
        seeded.photoUri !== null;

      const { uri: photoUri, signedAt } = reusable
        ? { uri: seeded.photoUri, signedAt: held.signedAt }
        : await signPhoto(row.photo_url);
      if (!current()) return;

      const resolved = { id: row.id, name: row.name, photoUri };
      // **The pointer follows the row when it named another pet, and only
      // then.** Nothing is published unless the summary is the pet the id
      // names, so an id that matches no row — the pet was deleted from the
      // other phone, or the id came from the other tutor's blob — would
      // otherwise leave the bar with no pet at all while every screen shows
      // the fallback. The pointer is stale, not the row: reconciling it is
      // what makes the two agree again.
      //
      // **A `null` pointer is not stale, and moving it cost three reads.**
      // `null` already means "the oldest" to every screen and to the bar
      // (see `activePet` below), so writing that same dog into it changed
      // nothing anybody saw — but every screen keys its read on this id, so
      // the move from `null` sent the diary and this resolver to read the
      // same dog again, the diary's first read cancelled in flight. Five
      // reads of the list on a first launch where three answer everything;
      // `e2e/pets.spec.ts` counts them. It also stops being a move nobody
      // made, which is what once reset Perfil's form under a tutor's typing.
      const pointer = activePetId === null ? null : row.id;
      latest.current = { id: pointer, summary: resolved };
      signature.current = row.photo_url
        ? { petId: row.id, path: row.photo_url, signedAt }
        : null;
      setSummary(resolved);
      if (pointer !== activePetId) setId(pointer);

      // Rewritten on every resolve, so the next cold start has the name the
      // row carries now rather than the one it carried when it was chosen.
      //
      // **With no id stored, or a stored id nobody answers to, this writes
      // the fallback as if it were a pick — on disk always, and in memory
      // only for the stale id, as above. Intended.** `pickActivePet` chose
      // the oldest sheet for a tutor who has never chosen, or whose choice
      // has gone; recording it changes nothing about which pet they see, and
      // it is what lets the next launch show the name before the network
      // answers. A tutor who then picks another dog overwrites it in the same
      // breath.
      //
      // **`chosen` stays false through all of it**, because nobody chose: the
      // app reconciled a pointer. That flag answers one question only — did
      // the tutor pick a pet before the disk answered — and a reconciliation
      // that claimed to be a pick would stop the stored choice from being
      // applied when the read lands a moment later.
      void AsyncStorage.setItem(
        ACTIVE_PET_STORAGE_KEY,
        serializeActivePet(row.id, row.name, uid),
      ).catch(() => {});
    })();

    return () => {
      cancelled = true;
    };
  }, [uid, activePetId, loading, attempt]);

  /**
   * **A signed URL lives an hour and the tab bar lives the session**, so
   * without this the face in the bar turns back into an initial an hour after
   * the app was opened, on every screen at once, with nothing to say why. The
   * screens that sign their own photo never had the problem — they sign again
   * whenever they mount — but nothing above them does.
   *
   * **It listens for the app coming forward and asks the clock then**, which
   * is the same event the diary uses to read the day again. Backgrounded is
   * when an hour actually goes by on a phone, and a timer would be both
   * throttled while it did and a reason to keep the radio busy for a photo
   * nobody is looking at. The cost is a tutor who stares at the same screen
   * for an hour without ever leaving the app: they are not covered, and this
   * does not pretend to.
   *
   * **It signs the photo and nothing else.** The row is not read again: the
   * name, the id and the path are what the last resolve found, and a foreground
   * event is not a reason to read the list — the diary already does that for
   * the data other people write, and a renewal should not cost a query. The
   * flip side is that a photo changed on the other phone is not seen here
   * either; that is `refresh()`'s job, and it signs again as part of it.
   *
   * **Three things say the answer is no longer wanted when it lands**, and any
   * one is enough to drop it: the listener was torn down (the tutor changed,
   * and the render-time reset has already emptied the summary — painting then
   * would put the previous tutor's dog back); the pet on screen is no longer
   * the one this was signed for; or a full resolve has replaced the signature
   * in the meantime, which is newer than anything signed here. A failed
   * signature changes nothing — the old URL stays up for whatever is left of
   * its hour, and the stamp stays old so the next return tries again.
   */
  useEffect(() => {
    if (uid === null) return;

    let cancelled = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const held = signature.current;
      if (held === null || !isPhotoUrlStale(held.signedAt, Date.now())) return;

      void (async () => {
        const { uri, signedAt } = await signPhoto(held.path);
        const onScreen = latest.current.summary;
        if (
          cancelled ||
          uri === null ||
          signature.current !== held ||
          // A `null` pointer is the oldest dog, which is the summary on
          // screen — the next line is the check that answers for it.
          (latest.current.id !== null && latest.current.id !== held.petId) ||
          onScreen === null ||
          onScreen.id !== held.petId
        ) {
          return;
        }

        const renewed = { ...onScreen, photoUri: uri };
        // The pointer as it was: `null` stays `null`, or the next resolve's
        // `current()` would discard itself.
        latest.current = { id: latest.current.id, summary: renewed };
        signature.current = { ...held, signedAt };
        setSummary(renewed);
      })();
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [uid]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  const setActivePetId = useCallback(
    (
      id: string,
      known?: ActivePetSummary,
      photo?: { path: string; signedAt: number },
    ) => {
      chosen.current = true;
      // **The summary the caller handed over, when it is this pet's.** It
      // seeds the published row the same way the cold-start path seeds it
      // from disk, so the bar carries the new dog's name and face from the
      // first frame after the tap instead of emptying until the list and the
      // signature come back. Anything else — no summary, or one for another
      // pet — leaves the last resolved one in the ref exactly as before, and
      // the derived `activePet` below publishes nothing until the resolve
      // lands. That null is the honest answer there; here it was a flash.
      const seeded = known !== undefined && known.id === id ? known : null;
      // Before `setId`, because this is what a resolve already in flight
      // checks — the cleanup that would cancel it does not run until React
      // commits the line below.
      const held = seeded ?? latest.current.summary;
      latest.current = { id, summary: held };
      // The signature that belongs to the URL just seeded. Without it the
      // resolve has nothing to compare against and signs again, which costs
      // the face a round trip and a blink through its own initial.
      if (seeded !== null && photo !== undefined) {
        signature.current = {
          petId: id,
          path: photo.path,
          signedAt: photo.signedAt,
        };
      }
      if (seeded !== null) setSummary(seeded);
      setId(id);
      // Optimistic on purpose: the screen has already switched, and a failed
      // write costs a choice rather than data. The name goes with it only
      // when the summary in hand is that pet's — writing another dog's name
      // beside this id is worse than writing none, which the resolve above
      // fills in a moment later anyway.
      void AsyncStorage.setItem(
        ACTIVE_PET_STORAGE_KEY,
        serializeActivePet(id, held?.id === id ? held.name : null, uid),
      ).catch(() => {});
    },
    [uid],
  );

  /**
   * Derived, not stored: the summary is published only while it is the
   * summary of the pet on screen.
   *
   * A tap on another dog moves `activePetId` at once and leaves the resolved
   * row a round trip behind — two, with the photo, and a failed list leaves it
   * behind for good. Publishing the state as it is would put the previous
   * dog's face and name against the new dog's screens for as long as that
   * takes. Null is the honest answer in that window, and what the bar is built
   * to handle. With no id chosen the row itself is the answer, since
   * `pickActivePet` picked it with nothing to match against.
   */
  const activePet =
    summary !== null && (activePetId === null || summary.id === activePetId)
      ? summary
      : null;

  const value = useMemo(
    () => ({ activePetId, loading, setActivePetId, activePet, refresh }),
    [activePetId, loading, setActivePetId, activePet, refresh],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useActivePet(): ActivePetContext {
  return useContext(Context);
}
