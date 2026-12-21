import { useRouter } from "expo-router";
import {
  Mars,
  Pencil,
  Settings,
  SquarePen,
  Trash2,
  Venus,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import {
  Avatar,
  AvatarEditor,
  BreedField,
  Button,
  Checkbox,
  Chip,
  ChipGroup,
  colors,
  DateField,
  ErrorNote,
  Group,
  LoadingScreen,
  MealPlanSection,
  NavRow,
  PetSwitcher,
  Screen,
  Sheet,
  Text,
  TextField,
  TOUCH_TARGET,
  type PetChoice,
  useAvatarFlight,
  useCelebration,
  useToast,
} from "../../components/ui";
import { describeAge, leadingCase } from "../../lib/age";
import { useActivePet } from "../../lib/pet";
import { useSettings } from "../../lib/settings";
import { birthdayOn, daysUntilBirthday } from "../../lib/dates";
import {
  DURATION_HINT,
  formatDuration,
  parseDuration,
} from "../../lib/duration";
import {
  deletePet,
  isMixedShown,
  listMyPets,
  pickActivePet,
  petEditFromRow,
  updatePet,
  updatePetPhoto,
  validatePetDraft,
  withApproximateBirthDate,
  withMixed,
  type PetEdit,
  type PetRow,
} from "../../lib/pets";
import {
  cropToSquare,
  pickPetPhoto,
  removePetPhoto,
  isPhotoUrlStale,
  signedPhotoUrl,
  uploadPetPhoto,
} from "../../lib/photos";

type ActivityLevel = NonNullable<PetEdit["activityLevel"]>;

const ACTIVITY: { value: ActivityLevel; label: string }[] = [
  { value: "low", label: "Bajo" },
  { value: "moderate", label: "Moderado" },
  { value: "high", label: "Alto" },
];

const NEUTERED: { value: boolean | null; label: string; testId: string }[] = [
  { value: true, label: "Sí", testId: "yes" },
  { value: false, label: "No", testId: "no" },
  { value: null, label: "No sé", testId: "unknown" },
];

/** Which block is open for editing. Only ever one. */
type Section = "main" | "health" | null;

/**
 * One line of the file: what it is called, and what it says.
 *
 * Announced as a single item — "Esterilizado: Sí" — because a screen reader
 * moving through two nodes per row reads a list of labels and then a list of
 * answers.
 */
function Row({
  label,
  value,
  muted = false,
  testID,
}: {
  label: string;
  value: string;
  /** For a value that is an absence rather than an answer. */
  muted?: boolean;
  testID?: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      className="mb-4 flex-row items-baseline justify-between gap-4"
    >
      <Text className="font-semibold text-xs tracking-[0.05em] text-text-tertiary uppercase">
        {label}
      </Text>
      <Text
        testID={testID}
        numberOfLines={2}
        className={`flex-1 text-right ${muted ? "text-text-tertiary" : "text-text-primary"}`}
      >
        {value}
      </Text>
    </View>
  );
}

/**
 * The pet's file: a page that presents the animal, with the form behind a door.
 *
 * **A CV, not a form.** The screen a tutor opens to look at their dog should
 * read like a record — photo, name, breed, age — and not like eight inputs
 * waiting to be corrected. A permanently editable form makes every visit feel
 * like data entry, puts a save button on a screen nobody came to save, and
 * gives the most destructive action in the app a permanent seat. So the data
 * is presented, and each block carries its own "Editar…" button that swaps
 * that block — and only that block — for its fields.
 *
 * **One block open at a time.** Two open forms mean two dirty states and two
 * save buttons disagreeing about what is unsaved, for no gain: an edit here is
 * one deliberate correction.
 *
 * **The header is where missing data shows.** The four fields it presents are
 * all optional except the name and the birth date, so a thin file is a real
 * outcome — and the honest response is to drop the line and offer the door,
 * not to draw an empty row or caption the hole. A missing breed simply is not
 * there; the initial stands in for the photo; and one link invites whatever is
 * left. See `components/ui/Avatar.tsx` on why the initial is a complete answer
 * rather than a gap.
 *
 * **The portrait is the way the photo changes.** Tapping it opens
 * `AvatarEditor`, which frames the picture against the circle it will appear
 * in. That is why the photo is not among the fields behind the edit door: it
 * has a better affordance of its own, and two paths to one action is the
 * ambiguity this screen is trying to remove.
 *
 * **Explicit save, not per-field autosave.** The same contract the onboarding
 * form uses: validate on submit, forgive on input. Autosave reads as less
 * friction until the required field is empty (what would it save?) or the
 * network drops (six requests, six separate failures to explain).
 *
 * **The form's layout is duplicated from onboarding; its behaviour is not.**
 * What must never drift between the two screens — validation, the mixed-breed
 * coupling, the payload — lives in `lib/pets.ts` and is unit-tested. The JSX
 * around it is inert, and pulling it into a shared component is a job for
 * `/impeccable extract` rather than something to invent here.
 */
/** A signed photo URL, what it signs, and when it was minted. */
type SignedFace = { path: string; url: string; signedAt: number };

export default function Profile() {
  const { settings } = useSettings();
  const router = useRouter();
  const toast = useToast();
  const { celebrate } = useCelebration();
  const {
    activePetId,
    loading: activePetLoading,
    setActivePetId,
    refresh: refreshActivePet,
  } = useActivePet();
  const { fly, flying } = useAvatarFlight();
  /**
   * The portrait a flight lands in, so it can be measured and hidden while
   * one is on its way. `Avatar` forwards no ref, hence the wrapper below.
   */
  const heroRef = useRef<View | null>(null);

  /** Every sheet this account can reach, oldest first — the switcher's list. */
  const [pets, setPets] = useState<PetRow[]>([]);
  const [pet, setPet] = useState<PetRow | null>(null);
  const [edit, setEdit] = useState<PetEdit | null>(null);
  /**
   * One signed URL per pet id, so the portrait above and every face in the
   * switcher come from the same read rather than from two.
   *
   * Keyed rather than a list because it is written once per load and read by
   * id in two places; a missing key is a pet with no photo, which `Avatar`
   * already answers with the initial.
   */
  const [faces, setFaces] = useState<Record<string, string | null>>({});
  /**
   * The signatures already obtained, with what they are for and when.
   *
   * A ref rather than state: nothing renders from it, and putting it in
   * state would make the effect that fills it depend on its own output.
   */
  const signedFaces = useRef<Record<string, SignedFace>>({});
  /**
   * Which dog the form on screen belongs to, so a re-read can tell a
   * reconciled pointer from a real change of animal. Written from the
   * effect below, never during a render.
   */
  const shownPetId = useRef<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /**
   * Which fields have been submitted, not what is wrong with them.
   *
   * **Forgive on input, derived rather than synchronised.** This used to be a
   * map of messages plus an effect that pruned it on every keystroke, which is
   * a cascading render for something that is not state at all: the messages
   * are a pure function of the draft, and what the tutor's submit actually
   * changed is *which fields are allowed to speak*. Keeping the keys and
   * deriving the messages is the same behaviour with nothing to keep in step —
   * an error still cannot appear for a field nobody submitted, and it still
   * clears the moment that field becomes valid.
   */
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [editing, setEditing] = useState<Section>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  /**
   * What the goal field shows while it is being typed into.
   *
   * The stored value is a number of minutes and the field speaks hours, so the
   * text cannot be derived from the number on every keystroke — "5h" would
   * become "5 min" halfway through typing it. The buffer holds what was typed
   * and is tidied when the field loses focus.
   */
  const [goalText, setGoalText] = useState("");
  const [goalError, setGoalError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [typedName, setTypedName] = useState("");
  const [attempt, setAttempt] = useState(0);

  /**
   * The list, and which of it this phone is looking at.
   *
   * **It waits while the stored choice is still being read.** `activePetId`
   * is `null` in two different ways (see the docblock in `lib/pet.tsx`): while
   * `loading` is up it only means the disk has not answered yet, and resolving
   * on it would show the oldest pet and then swap the screen out from under
   * the tutor a moment later. A non-null id is already a real choice — made
   * this session, before the read landed — and is safe to resolve on, which is
   * why the guard tests both.
   *
   * **`cancelled` is what keeps the answers in order.** With `activePetId` in
   * the dependencies, a switch fires a second request while the first is in
   * flight, and the slower of the two would otherwise paint the pet the tutor
   * just left over the one they chose.
   */
  useEffect(() => {
    if (activePetLoading && activePetId === null) return;

    let cancelled = false;

    listMyPets().then(async ({ pets: rows, error }) => {
      if (cancelled) return;
      if (error) {
        setLoadError(error);
        return;
      }
      const row = pickActivePet(rows, activePetId);
      if (!row) {
        setLoadError("Todavía no hay ninguna mascota que editar");
        return;
      }
      setPets(rows);
      setPet(row);
      // **The form is rebuilt only when it belongs to a different dog.**
      //
      // This effect re-runs whenever `activePetId` moves, and that can be a
      // move nobody made: a stored id that names no row is reconciled by
      // `ActivePetProvider` to the real one a round trip later. (A `null` id
      // used to be moved the same way on every first launch; since v0.33.3 it
      // stays `null`, which already means this same dog — see `lib/pet.tsx`.)
      // Rebuilding on that reconciliation threw away
      // whatever had been typed since the form opened — silently, only on
      // the first visit from a device, and only if the tutor was quick.
      //
      // It surfaced as `profile-save` going disabled mid-test, in whichever
      // profile spec happened to be typing when the second read landed: one
      // run in three, never the same test twice, and never when a test was
      // run on its own. A re-read is still right; resetting the form around
      // it is not. A real switch to another dog does move this id, and that
      // form does belong to the other animal.
      if (shownPetId.current !== row.id) setEdit(petEditFromRow(row));
      shownPetId.current = row.id;
      // The column holds an object path, so it has to be signed before an
      // <Image> can read it. A failure here is silent on purpose: the initial
      // is a complete answer.
      //
      // **A signature already in hand is reused, and that is not an
      // optimisation.** `createSignedUrl` mints a new token every call, so
      // re-signing hands the `<Image>` a URL it has never seen: a cache
      // miss, a fresh download, and the initial standing in while it
      // arrives. This effect re-runs on every switch of pet, so every
      // switch was re-downloading every face — which is what the portrait
      // in flight made visible as photo, initial, photo. Measured on the
      // device: after a switch the strip drew "L" for a dog whose picture
      // had been on screen a moment earlier.
      //
      // `isPhotoUrlStale` is the same margin the tab bar refreshes on, and
      // the path is compared too: a replaced photo upserts to the same
      // object path, so `savePhoto` and `dropPhoto` drop their entry rather
      // than relying on the path to have changed.
      const now = Date.now();
      const held = signedFaces.current;
      const fresh: Record<string, SignedFace> = {};
      const signed = await Promise.all(
        rows.map(async (r) => {
          const path = r.photo_url;
          if (!path) return [r.id, null] as const;

          const kept = held[r.id];
          if (
            kept &&
            kept.path === path &&
            !isPhotoUrlStale(kept.signedAt, now)
          ) {
            fresh[r.id] = kept;
            return [r.id, kept.url] as const;
          }

          const url = await signedPhotoUrl(path);
          if (url) fresh[r.id] = { path, url, signedAt: Date.now() };
          return [r.id, url] as const;
        }),
      );
      if (cancelled) return;
      signedFaces.current = fresh;
      setFaces(Object.fromEntries(signed));
    });

    return () => {
      cancelled = true;
    };
  }, [attempt, activePetId, activePetLoading]);

  const dirty =
    !!pet &&
    !!edit &&
    JSON.stringify(edit) !== JSON.stringify(petEditFromRow(pet));

  /**
   * Opens a block, from the stored row rather than from whatever is in state.
   *
   * Closing without saving and opening again has to show the file as it is —
   * otherwise the CV above and the form below would disagree about the same
   * dog.
   */
  const openSection = useCallback(
    (section: Exclude<Section, null>) => {
      if (!pet) return;
      setEdit(petEditFromRow(pet));
      setSubmitted([]);
      setGoalText(
        pet.exercise_goal_minutes
          ? formatDuration(pet.exercise_goal_minutes, settings.durationFormat)
          : "",
      );
      setGoalError(null);
      setEditing(section);
    },
    [pet, settings.durationFormat],
  );

  const closeSection = useCallback(() => {
    if (pet) setEdit(petEditFromRow(pet));
    setSubmitted([]);
    setGoalError(null);
    setEditing(null);
  }, [pet]);

  /**
   * Reads "5h", "90", "1h 30m" — whatever a tutor types — into the column's
   * minutes. An unparseable string leaves the stored number alone and says so,
   * rather than silently writing a null over a target somebody set.
   */
  const editGoal = useCallback((text: string) => {
    setGoalText(text);
    if (!text.trim()) {
      setGoalError(null);
      setEdit((d) => d && { ...d, exerciseGoalMinutes: null });
      return;
    }
    const minutes = parseDuration(text);
    if (minutes === null) {
      setGoalError(DURATION_HINT);
      return;
    }
    setGoalError(null);
    setEdit((d) => d && { ...d, exerciseGoalMinutes: minutes });
  }, []);

  const save = useCallback(async () => {
    if (!pet || !edit) return false;

    const errors = validatePetDraft(edit);
    if (Object.keys(errors).length > 0) {
      setSubmitted(Object.keys(errors));
      return false;
    }

    const { error } = await updatePet(pet.id, edit);
    if (error) {
      toast.show({ variant: "error", message: error });
      return false;
    }

    // Re-reading is what makes the CV catch up: `dirty` compares the form
    // against the stored row, so the row has to move.
    setAttempt((n) => n + 1);
    // **And the provider holds its own copy, which this screen's re-read does
    // not touch.** The tab bar draws the name and the face from
    // `useActivePet`, so a rename saved here left the tab saying the old name
    // until something else happened to re-resolve it. Whoever changed the row
    // tells it; that is the whole contract of `refresh`.
    refreshActivePet();
    setEditing(null);
    toast.show({
      variant: "success",
      message: `Guardado. ${edit.name.trim()} está al día.`,
    });
    return true;
  }, [pet, edit, refreshActivePet, toast]);

  const pickPhoto = useCallback(async () => {
    const { uri, error } = await pickPetPhoto();
    if (error) {
      toast.show({ variant: "error", message: error });
      return null;
    }
    return uri;
  }, [toast]);

  /** Crop, upload, then the column — in that order, so nothing half-lands. */
  const savePhoto = useCallback(
    async (
      uri: string,
      rect: { originX: number; originY: number; size: number },
    ) => {
      if (!pet) return false;

      const { uri: cropped, error: cropError } = await cropToSquare(uri, rect);
      if (cropError || !cropped) {
        toast.show({
          variant: "error",
          message: cropError ?? "No hemos podido recortar la foto",
        });
        return false;
      }

      const { path, error } = await uploadPetPhoto(pet.id, cropped);
      if (error || !path) {
        toast.show({
          variant: "error",
          message: error ?? "No hemos podido guardar la foto",
        });
        return false;
      }

      // Only the photo column: an unsaved edit on screen stays unsaved.
      const { error: columnError } = await updatePetPhoto(pet.id, path);
      if (columnError) {
        toast.show({ variant: "error", message: columnError });
        return false;
      }

      setEditingPhoto(false);
      // **The held signature is for the picture that was there.** A
      // replacement upserts to the same object path, so nothing about the
      // row says the bytes changed; without this the reload would reuse the
      // URL it already had and show the old photo back.
      delete signedFaces.current[pet.id];
      setAttempt((n) => n + 1);
      // The tab bar carries this face too, and signs it nowhere else.
      refreshActivePet();
      toast.show({ variant: "success", message: "Foto actualizada" });
      return true;
    },
    [pet, refreshActivePet, toast],
  );

  const dropPhoto = useCallback(async () => {
    if (!pet?.photo_url) return true;

    const { error } = await removePetPhoto(pet.photo_url);
    if (error) {
      toast.show({ variant: "error", message: error });
      return false;
    }
    const { error: columnError } = await updatePetPhoto(pet.id, null);
    if (columnError) {
      toast.show({ variant: "error", message: columnError });
      return false;
    }
    // Nothing left to sign, and a signature for a deleted object would
    // outlive it until the margin expired.
    delete signedFaces.current[pet.id];
    setFaces((f) => ({ ...f, [pet.id]: null }));
    setEditingPhoto(false);
    setAttempt((n) => n + 1);
    // Same as the save above: a photo taken away here has to stop being the
    // tab's face too, and the provider only looks when it is told.
    refreshActivePet();
    return true;
  }, [pet, refreshActivePet, toast]);

  const confirmDelete = useCallback(async () => {
    if (!pet) return false;

    // **The record goes first, and the order is the whole correctness of
    // this.** It used to run the other way round, and the two halves are not
    // the same permission: since `0009_role_aware_policies.sql` removing the
    // photo is `pet_role(...) in ('owner','tutor')` while deleting the ficha
    // is `pet_role(id) = 'owner'`, so the household's second tutor exercised
    // the one they keep before the one they lost. The dog's photo was really
    // gone, the row was not, and the screen said «Borrada».
    //
    // Nothing here asks who the tutor is — the database already answers
    // that, and a second copy of the rule in a screen is a second place for
    // it to drift. Hiding the action from a tutor is a later phase's job.
    const { error } = await deletePet(pet.id);
    if (error) {
      toast.show({ variant: "error", message: error });
      return false;
    }

    // Past this line the row is gone, and so is the membership it cascaded
    // — which used to make this call refused too, leaving the object in a
    // bucket where nothing could read it or sign it. Since
    // `0011_orphaned_photos.sql` the SELECT *and* DELETE policies permit an
    // object whose first path segment is no pet's id, so the removal lands
    // here and the file really goes. Both of them: the Storage API has to
    // find an object before it can delete it. It stays *after* the row and not before: the
    // branch that permits it is "there is no ficha with this id", which only
    // becomes true once the line above has succeeded.
    //
    // **The result is dropped on purpose.** The ficha is already deleted, so
    // there is nothing left to undo and nothing the tutor could do about a
    // failure; a toast here would report a housekeeping detail over a screen
    // that is about to navigate away. What a failure leaves behind is one
    // abandoned object, which the policy above keeps collectable.
    if (pet.photo_url) await removePetPhoto(pet.photo_url);

    setConfirmingDelete(false);
    setEditing(null);
    // **Before either branch, because both of them leave the provider holding
    // a dog that no longer exists.** Pointing the id at the survivor below
    // re-resolves on its own, but the last sheet in the account does not move
    // the id anywhere — and a tab still wearing the deleted dog's face is the
    // one thing on screen while onboarding loads.
    refreshActivePet();

    const survivor = pets.find((row) => row.id !== pet.id);
    if (survivor) {
      // Another sheet is left, so there is nowhere to navigate to — and the
      // choice has to be *moved*, not merely reloaded.
      //
      // **Reloading only ever fixed this screen.** `pickActivePet` falls back
      // to the oldest of what remains, so Perfil recovers the moment its list
      // comes back whatever the stored id says. The other four screens never
      // ask again: their reads hang off `activePetId`, and the tabs of Expo
      // Router stay mounted behind this one, so an id still naming the
      // deleted dog leaves the Diario headed "Nala" with a FAB writing
      // against a `pet_id` the server no longer has. Measured by reading:
      // nothing throws and nothing reloads until the app next comes back to
      // the foreground.
      //
      // **So this points the id at the survivor, which is the one thing all
      // five screens listen to.** Not the same act as leaving it alone: the
      // fallback answers "who is active" for whoever asks again, and this
      // answers it for everyone, now. The survivor is the oldest sheet left
      // — `pets` is ordered oldest first — which is the same dog the
      // fallback would have chosen, so nothing about Perfil changes.
      //
      // `setAttempt` stays beside it: both land in one render, so the list is
      // re-read once, and the reload no longer depends on the id having
      // moved to do its work.
      //
      // The survivor's summary rides along for the same reason the strip's
      // does: the provider would otherwise publish nothing until it had
      // re-listed and re-signed, and the tab would read "Perfil" over a paw
      // print in the seconds after a deletion — the one moment a tutor is
      // most entitled to be told which dog is left.
      setActivePetId(survivor.id, {
        id: survivor.id,
        name: survivor.name.trim(),
        photoUri: faces[survivor.id] ?? null,
      });
      setAttempt((n) => n + 1);
      return true;
    }

    // Nothing left. Straight to registration, not to "/". Both `app/index.tsx`
    // and `app/(tabs)/index.tsx` answer to "/", and the tab group wins that
    // race — measured: deleting the pet landed on the day view with no pet
    // behind it. Onboarding is the honest destination anyway, and its own
    // guard sends the tutor away again if a pet somehow exists, which also
    // covers the case where the list in hand was a moment out of date.
    router.replace("/onboarding");
    return true;
  }, [faces, pet, pets, refreshActivePet, router, setActivePetId, toast]);

  if (loadError) {
    return (
      <Screen center edges={["top"]}>
        <ErrorNote message={loadError} />
        <Button
          testID="profile-retry"
          label="Reintentar"
          loadingLabel="Reconectando…"
          onPress={() => {
            setLoadError(null);
            setAttempt((n) => n + 1);
          }}
        />
      </Screen>
    );
  }

  if (!pet || !edit) return <LoadingScreen />;

  const photoUri = faces[pet.id] ?? null;
  /**
   * The switcher's list. A pet whose face has not been signed yet simply has
   * none, which is the same answer as a pet with no photo.
   */
  const choices: PetChoice[] = pets.map((row) => ({
    id: row.id,
    name: row.name.trim(),
    photoUri: faces[row.id] ?? null,
  }));

  const name = pet.name.trim();
  const nameMatches =
    typedName.trim().toLocaleLowerCase() === name.toLocaleLowerCase();

  const SexIcon =
    pet.sex === "male" ? Mars : pet.sex === "female" ? Venus : null;
  const sexLabel = pet.sex === "male" ? "Macho" : "Hembra";
  const breed = pet.breed_primary?.trim() || null;
  const age = describeAge(pet.birth_date, pet.birth_date_approximate);
  /**
   * **The birthday is said on the age line, not badged on the portrait.**
   *
   * The portrait's lower-right corner is already the camera — the whole point
   * of the `Avatar` badge is that the picture is how the picture is changed —
   * and a second badge on a 96dp circle would be two markers arguing. The age
   * is the fact a birthday actually changes, and it is already on the screen.
   */
  const birthdayYears = birthdayOn(new Date(), pet.birth_date);
  const isBirthday = birthdayYears !== null && birthdayYears > 0;
  /**
   * **The fortnight before is a countdown; before that it is trivia.**
   *
   * Fifteen days is long enough to buy something and short enough that the
   * line is never just decoration on a screen a tutor opens to look at their
   * dog. It escalates rather than repeats: an extra line while it approaches,
   * and on the day the age line itself is rewritten — so the two never appear
   * together and the arrival is a change of voice rather than one more line.
   */
  const daysToBirthday = daysUntilBirthday(new Date(), pet.birth_date);
  const countdown =
    daysToBirthday !== null && daysToBirthday > 0 && daysToBirthday <= 15
      ? daysToBirthday === 1
        ? "Mañana es su cumpleaños"
        : `Quedan ${daysToBirthday} días para su cumpleaños`
      : null;
  // The photo is not in this list: it has its own affordance on the portrait,
  // and a link promising to complete the file would open a form without it.
  const incomplete = !pet.sex || !breed;

  const goal = pet.exercise_goal_minutes;

  // Only the fields the tutor has already submitted may speak, and each says
  // whatever is wrong with it *now*.
  const validation = validatePetDraft(edit);
  const fieldErrors: Record<string, string> = {};
  for (const key of submitted) {
    if (validation[key]) fieldErrors[key] = validation[key];
  }
  const saveErrorLabel =
    Object.keys(fieldErrors).length > 0
      ? "Faltan datos por rellenar"
      : "No se ha podido guardar";

  return (
    <Screen scroll edges={["top"]}>
      {/* **The header row: whose file this is, and the one thing on this page
          that is not about the dog.**

          The switcher is above the file because a control that changes
          everything below it cannot sit under the thing it changes. The gear
          is beside it because Ajustes is about the phone and the person, and
          a full-width button in the footer gave it the same weight as the
          dog's own data — three equal buttons for three different subjects
          was the whole complaint.

          The row is unconditional where the switcher block was not: **the
          gear is drawn for a one-dog household too**, since it is the only
          route to Ajustes. The switcher still draws nothing below two pets,
          so with one dog this row is 48dp holding a single control.

          **The `flex-1` wrapper is load-bearing.** `PetSwitcher` measures its
          container and has no width of its own; hugged against the gear it
          would measure zero, never learn a width, and draw no face at all —
          see its docblock.

          **`items-end`, not `items-center`.** Since the strip gained its
          "Otras mascotas" label it is taller than the gear, and centring put
          the gear 9.8dp above the faces it sits beside — measured on the
          device: the gear's box at y 88.0–136.0 against the face's at
          97.8–145.8. Both controls are 48dp and the faces are the last row
          of the strip, so aligning the bottoms lands them on the same line.

          `activeId` is `pet.id` and never `activePetId`: the stored id can be
          null on a first run or name a sheet deleted from another phone, and
          the row has to mark the pet this screen is actually showing. */}
      <View className="mb-6 flex-row items-end gap-2">
        <View className="min-w-0 flex-1">
          <PetSwitcher
            pets={choices}
            activeId={pet.id}
            onSelect={(id, from) => {
              // The open block belongs to the pet that is leaving. Its draft
              // is about to be replaced by the load, and its submitted fields
              // and goal text would be left describing a dog that is no
              // longer on screen.
              closeSection();
              const chosen = choices.find((choice) => choice.id === id);
              // The signature behind that face, handed over with it: the
              // provider then keeps this URL instead of minting another,
              // which is what used to make the tab's face blink through its
              // initial on every switch.
              const signed = signedFaces.current[id];
              // The chosen face, handed to the provider with the tap. The
              // strip was drawn from this very list, so the name and the
              // signed photo are already here — and without them the tab bar
              // spends the two round trips of the resolve saying "Perfil"
              // under a paw print, which §6.1 of the design forbids as
              // plainly on a switch as on a cold start.
              const pick = () =>
                setActivePetId(
                  id,
                  chosen,
                  signed && { path: signed.path, signedAt: signed.signedAt },
                );

              // **The portrait flies, and the switch waits for the measure.**
              // Everything on this page changes at once and faster than it
              // can be read, so a tap answered instantly reads as a tap that
              // did nothing. The face that was pressed becoming the portrait
              // is the change explaining itself — see `AvatarFlight`.
              //
              // No rect, no hero on screen, or a tutor who asked for less
              // movement: the switch happens on its own, exactly as before.
              const hero = heroRef.current;
              if (!from || !hero) return pick();
              hero.measureInWindow((x, y, width) => {
                fly({
                  from,
                  to: { x, y, size: width },
                  uri: chosen?.photoUri ?? null,
                  name: chosen?.name ?? "",
                });
                pick();
              });
            }}
          />
        </View>
        <Pressable
          testID="profile-settings"
          onPress={() => router.push("/settings")}
          accessibilityRole="button"
          accessibilityLabel="Ajustes"
          // A literal square, never `h-12 w-12`: those are 3rem, which native
          // resolves to 42dp. And a plain object, never a callback — given
          // both a `className` and a callback `style`, native drops the
          // callback and the control loses its touch floor silently.
          style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
          className="items-center justify-center active:opacity-70"
        >
          {/* Frost Grey, matching the pencil below — see the note there for
              why neither of these two takes the accent. */}
          <Settings size={22} color={colors.textSecondary} />
        </Pressable>
      </View>

      {/* The file's cover: who this is, at a glance, before any control. */}
      <View className="mb-8 flex-row items-center gap-5">
        {/* **Hidden while a portrait is in the air, and measured through
            this wrapper.** `Avatar` forwards no ref, and the copy has to
            land exactly here — so the frame it lands in cannot also be
            showing the dog that just arrived, or the flight would end with
            two of them a pixel apart. */}
        <View ref={heroRef} style={{ opacity: flying ? 0 : 1 }}>
          <Avatar
            testID="profile-avatar"
            uri={photoUri}
            name={name}
            onPress={() => setEditingPhoto(true)}
            accessibilityLabel={
              pet.photo_url
                ? `Cambiar la foto de ${name}`
                : `Añadir una foto de ${name}`
            }
          />
        </View>
        {/* `min-w-0` beside `flex-1`: a flex child's floor is its content, so
            without it a long name would push the pencil off the row instead
            of ellipsising. */}
        <View className="min-w-0 flex-1">
          <View className="mb-1 flex-row items-center gap-2">
            <Text
              testID="profile-title"
              accessibilityRole="header"
              numberOfLines={1}
              className="shrink font-bold text-2xl text-text-primary"
            >
              {name}
            </Text>
            {SexIcon ? (
              // The glyph is the only place the sex appears, so it carries a
              // name: an unlabelled icon is decoration, and this is data.
              <View
                accessible
                accessibilityLabel={sexLabel}
                className="shrink-0"
              >
                <SexIcon
                  size={18}
                  strokeWidth={2.5}
                  color={colors.textSecondary}
                />
              </View>
            ) : null}
          </View>
          {/* Only when there is one: a line saying nobody has written the
              breed down is a hole with a caption, and the age below carries
              the file on its own. The invitation link covers the gap. */}
          {breed ? (
            <Text
              testID="profile-breed"
              numberOfLines={2}
              className="text-text-secondary"
            >
              {breed}
            </Text>
          ) : null}
          {age ? (
            <View className="mt-0.5 flex-row items-center gap-1.5">
              {/* **An emoji, and it is a control.**
                  The No-Glyph Rule bans a character standing in for an icon,
                  and this is the other thing: a cake nobody has to read,
                  which does something when you press it. Lucide's `Cake` was
                  here first and was correct and flat; an emoji is the one
                  ornament a birthday earns, and pressing it throws the
                  confetti again — the day has already fired it once, and on
                  the one day a year that it is offered, doing it again on
                  purpose is the whole point.

                  It sits at 48dp like every other control even though the
                  glyph is 20, and it is not on the portrait: that corner is
                  the camera, and two badges on a 96dp circle argue. */}
              {isBirthday ? (
                <Pressable
                  testID="profile-birthday"
                  // Wrapped, not passed: `celebrate` takes an optional
                  // palette and `onPress` hands it a gesture event.
                  onPress={() => celebrate()}
                  accessibilityRole="button"
                  accessibilityLabel="Celebrarlo otra vez"
                  style={{ minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET }}
                  className="-my-3 -ml-3 items-center justify-center active:opacity-70"
                >
                  <Text style={{ fontSize: 20, lineHeight: 26 }}>🎂</Text>
                </Pressable>
              ) : null}
              <Text
                testID="profile-age"
                // **`leadingCase` only where the age starts the line.** The
                // approximate ages are fragments in lower case, because the
                // birthday branch puts them mid-sentence ("Hoy cumple un
                // año"); standing alone they need the capital a line starts
                // with. The exact ones begin with a digit and come back
                // untouched.
                accessibilityLabel={
                  isBirthday
                    ? `Hoy cumple ${age.text}, ${age.stageLabel}`
                    : `${leadingCase(age.text)}, ${age.stageLabel}`
                }
                numberOfLines={1}
                className={`shrink text-sm ${
                  isBirthday ? "text-accent-focus" : "text-text-tertiary"
                }`}
              >
                {isBirthday
                  ? `Hoy cumple ${age.text} · ${age.stageLabel}`
                  : `${leadingCase(age.text)} · ${age.stageLabel}`}
              </Text>
            </View>
          ) : null}
          {countdown ? (
            // **Aqua Glaciar, and at regular weight on purpose.** It was Mist
            // Grey and disappeared into the age line above it, which is the
            // wrong outcome for something that shows on fifteen days of the
            // year. The secondary accent is already this screen's colour for
            // the birthday, so before and on the day it is one subject in one
            // colour — and on a profile whose only other hues are the dog's
            // own photo, it is the thing the eye finds.
            //
            // The weight is what keeps it from lying: `Button variant="link"`
            // is aqua *semibold*, and the link it would impersonate —
            // "Completa su ficha" — sits in this very block. Regular weight
            // says "notable" without saying "tappable".
            <Text
              testID="profile-countdown"
              className="mt-1 text-sm text-accent-focus"
            >
              {countdown}
            </Text>
          ) : null}
          {incomplete && editing !== "main" ? (
            <Button
              testID="profile-complete"
              variant="link"
              label="Completa su ficha"
              accessibilityLabel={`Completar la ficha de ${name}`}
              onPress={() => openSection("main")}
            />
          ) : null}
        </View>
        {/* **The edit door, on the thing it edits.** It was a full-width
            «Editar datos de Loki» below the header — one of three outlined
            buttons of equal weight for three unrelated subjects. A pencil
            beside the portrait says the same thing about the block it is
            attached to and takes no row of its own.

            **With the form open it closes it.** Hiding it would take away the
            control the tutor just pressed, and leaving it inert would be a
            button that answers nothing; Cancelar stays where it is for
            whoever is already down in the form.

            **And it says which of the two it is doing.** `Button` settled
            this for the whole app: a control that keeps announcing what it no
            longer does describes a control that is no longer there. The glyph
            tells a sighted tutor nothing either way — it is the same pencil —
            so the name is the only thing that can. */}
        <Pressable
          testID="profile-edit-main"
          onPress={() =>
            editing === "main" ? closeSection() : openSection("main")
          }
          accessibilityRole="button"
          accessibilityLabel={
            editing === "main"
              ? `Dejar de editar la ficha de ${name}`
              : `Editar la ficha de ${name}`
          }
          style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
          className="items-center justify-center active:opacity-70"
        >
          {/* **Frost Grey, the same as the gear.** It was Aqua Glaciar, on
              the reading that DESIGN.md gives that hue to everything
              interactive — which left the two controls in this header
              arguing about which one the screen invites. They do not differ
              in importance, they differ in subject: the pencil acts on the
              dog whose file this is, the gear leaves for the phone and the
              person. Neither of those is "the" action, so neither takes the
              colour that would claim to be. */}
          <SquarePen size={21} color={colors.textSecondary} />
        </Pressable>
      </View>

      {/* Open or absent, with nothing in between: no read-only frame for the
          identity block, because the header above already presents the name,
          the sex, the breed and the age, and a section holding one date and a
          button was a box around a door. The door is the pencil up there. */}
      {editing === "main" ? (
        <Group testID="profile-group-main">
          <TextField
            testID="profile-name"
            label="Nombre"
            required
            value={edit.name}
            onChangeText={(next) => setEdit((d) => d && { ...d, name: next })}
            placeholder={pet.name}
            error={fieldErrors.name}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={40}
          />

          {/* The icons were on the registration form and not on this one —
              the same two chips, drifted. They carry the selected/unselected
              signal alongside the weight change, so the form that edits the
              value should not be the quieter of the two. */}
          <ChipGroup label="Sexo" className="mb-5">
            {(
              [
                { value: "male", label: "Macho", icon: Mars },
                { value: "female", label: "Hembra", icon: Venus },
              ] as const
            ).map(({ value, label, icon }) => (
              <Chip
                key={value}
                testID={`profile-sex-${value}`}
                label={label}
                icon={icon}
                selected={edit.sex === value}
                onPress={() => setEdit((d) => d && { ...d, sex: value })}
              />
            ))}
          </ChipGroup>

          <DateField
            title="Fecha de nacimiento"
            testID="profile-birthdate"
            label="Fecha de nacimiento"
            required
            value={edit.birthDate}
            approximate={edit.birthDateApproximate}
            onChange={(iso) => setEdit((d) => d && { ...d, birthDate: iso })}
            error={fieldErrors.birthDate}
          />
          <View className="-mt-3 mb-5">
            <Checkbox
              testID="profile-birthdate-approx"
              label="Aproximado"
              accessibilityLabel="Fecha de nacimiento aproximada"
              checked={edit.birthDateApproximate}
              onChange={(approximate) =>
                setEdit((d) =>
                  d ? withApproximateBirthDate(d, approximate) : d,
                )
              }
            />
          </View>

          <BreedField
            testID="profile-breed-input"
            label="Raza"
            value={edit.breedPrimary}
            onChange={(next) =>
              setEdit((d) => d && { ...d, breedPrimary: next })
            }
            placeholder="Husky Siberiano"
            error={fieldErrors.breedPrimary}
          />
          <View className="-mt-3 mb-5">
            <Checkbox
              testID="profile-mixed"
              label="Es mestizo"
              accessibilityLabel="Es mestizo, sin raza concreta"
              checked={isMixedShown(edit)}
              onChange={(next) => setEdit((d) => d && withMixed(d, next))}
            />
          </View>

          <SectionActions
            dirty={dirty}
            errorLabel={saveErrorLabel}
            onSave={save}
            onCancel={closeSection}
          />

          {/* Behind the same door as the rest of the editing, and at the
                bottom of it: the action that ends the file should not be
                reachable from a screen someone opened to look at their dog.
                Outlined rather than filled — it is available, not invited. */}
          <View className="mt-8 mb-5 border-t border-border-default pt-6">
            <Button
              testID="profile-delete"
              variant="outlined"
              tone="danger"
              icon={Trash2}
              // **The name is spoken, not printed.** It used to be in the
              // visible label, which put a 40-character field inside a
              // button: «Borrar la ficha de Wolfgang Amadeus Montenegro»
              // overflowed its own red outline on the device. Truncating it
              // would be worse than leaving it out — a half-written name on
              // the one control that cannot be undone. The sheet that opens
              // next asks «¿Borrar la ficha de …?» in a heading that has the
              // room, and the accessible name keeps it for a reader who has
              // no other way to tell which dog this button is about.
              label="Borrar esta ficha"
              accessibilityLabel={`Borrar la ficha de ${name}`}
              onPress={() => {
                setTypedName("");
                setConfirmingDelete(true);
              }}
            />
          </View>
        </Group>
      ) : null}

      <Group testID="profile-group-health" title="Salud y actividad">
        {editing === "health" ? (
          <>
            <ChipGroup label="¿Esterilizado?">
              {NEUTERED.map(({ value, label, testId }) => (
                <Chip
                  key={testId}
                  testID={`profile-neutered-${testId}`}
                  label={label}
                  selected={edit.spayedNeutered === value}
                  onPress={() =>
                    setEdit((d) => d && { ...d, spayedNeutered: value })
                  }
                />
              ))}
            </ChipGroup>

            <ChipGroup label="Nivel de actividad">
              {ACTIVITY.map(({ value, label }) => (
                <Chip
                  key={value}
                  testID={`profile-activity-${value}`}
                  label={label}
                  selected={edit.activityLevel === value}
                  onPress={() =>
                    setEdit((d) => d && { ...d, activityLevel: value })
                  }
                />
              ))}
            </ChipGroup>

            <TextField
              testID="profile-exercise-goal"
              label="Objetivo diario de paseo"
              value={goalText}
              onChangeText={editGoal}
              onBlur={() =>
                setGoalText(
                  edit.exerciseGoalMinutes
                    ? formatDuration(
                        edit.exerciseGoalMinutes,
                        settings.durationFormat,
                      )
                    : "",
                )
              }
              placeholder="1h"
              // The alphabetic keyboard here, unlike in the walk sheet: this
              // is a target set once, "5h" is the shape a tutor reaches for,
              // and a number pad could not type it.
              error={goalError ?? fieldErrors.exerciseGoalMinutes}
              maxLength={10}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text className="-mt-3 mb-5 text-xs text-text-tertiary">
              El diario compara con esto los paseos del día.
            </Text>

            <SectionActions
              dirty={dirty}
              errorLabel={saveErrorLabel}
              onSave={save}
              onCancel={closeSection}
            />
            <View className="mb-4" />
          </>
        ) : (
          <>
            <Row
              label="Esterilizado"
              testID="profile-neutered-value"
              muted={pet.spayed_neutered === null}
              value={
                pet.spayed_neutered === null
                  ? "No lo sabemos"
                  : pet.spayed_neutered
                    ? "Sí"
                    : "No"
              }
            />
            <Row
              label="Actividad"
              testID="profile-activity-value"
              muted={!pet.activity_level}
              value={
                ACTIVITY.find((a) => a.value === pet.activity_level)?.label ??
                "Sin definir"
              }
            />
            <Row
              label="Paseo al día"
              testID="profile-goal-value"
              muted={goal === null}
              value={
                goal === null
                  ? "Sin objetivo"
                  : formatDuration(goal, settings.durationFormat)
              }
            />
            <EditButton
              testID="profile-edit-health"
              label="Editar salud y actividad"
              onPress={() => openSection("health")}
            />
          </>
        )}
      </Group>

      {/* **Its own block with its own save**, not a third section of this
          screen's form: the plan is not a column of the pet's row, so it has
          no part in `edit` or `dirty`. `key` gives each dog its own form, so a
          half-typed plan cannot follow the switcher to another animal. */}
      <MealPlanSection key={pet.id} petId={pet.id} />

      {/* **Always here, even with one pet** — with a single dog it is the only
          way a second one can ever exist, and hiding it until there are two
          would be a door that opens once you are already through it.

          A row rather than a button: adding a pet navigates instead of
          acting, and a full-width button here would read as the third equal
          action on a page whose subject is this dog. `another=1` is what tells
          onboarding that this visit was asked for rather than stumbled into.

          **The margin is the wrapper's, because the row has none.** The
          button it replaced carried `py-3` and sat in the rhythm the other
          controls keep; a `NavRow` is 48dp of touch target and nothing else,
          so without this it begins the moment the health group's own `mb-5`
          ends and finishes flush against the end of the page. `mt-3` on top
          of that `mb-5` is 32dp — the same separation the header takes from
          the file below it, which is the right size for a change of subject
          from the dog to what is not the dog. (28dp on the device, where the
          native compiler resolves 1rem as 14: both halves scale together, so
          the two gaps still agree.) */}
      <View className="mt-3 mb-5">
        <NavRow
          testID="profile-add-pet"
          label="Añadir otra mascota"
          onPress={() => router.push("/onboarding?another=1")}
        />
      </View>

      {editingPhoto ? (
        <AvatarEditor
          name={name}
          currentUri={photoUri}
          onPick={pickPhoto}
          onSave={savePhoto}
          onRemove={dropPhoto}
          onClose={() => setEditingPhoto(false)}
        />
      ) : null}

      {confirmingDelete ? (
        <Sheet
          onClose={() => setConfirmingDelete(false)}
          scrimTestID="profile-delete-scrim"
          className="border-error"
        >
          <>
            {/* The file is what gets deleted, and the wording says so. A tutor
                reaching this screen may have lost the animal, and "borrar a
                Loki" asks them to confirm a sentence about their dog rather
                than about a record in an app. */}
            <Text
              accessibilityRole="header"
              className="mb-2 font-bold text-xl text-text-primary"
            >
              {`¿Borrar la ficha de ${name}?`}
            </Text>
            <Text className="mb-5 text-text-secondary">
              Se borra su ficha y todo lo que has registrado. No hay vuelta
              atrás.
            </Text>
            {/* The name goes in the label as a request, not as an example: the
                label is uppercased by the type scale, so "ESCRIBE LOKI" next
                to a field holding "Loki" read like a mismatch the tutor had to
                fix. The comparison ignores case either way. */}
            <TextField
              testID="profile-delete-name"
              label="Escribe el nombre de la mascota que quieres borrar"
              value={typedName}
              onChangeText={setTypedName}
              autoCapitalize="words"
              autoCorrect={false}
              className="mb-5"
            />
            <View className="flex-row gap-3">
              <Pressable
                testID="profile-delete-cancel"
                onPress={() => setConfirmingDelete(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancelar"
                style={{ minHeight: TOUCH_TARGET }}
                className="flex-1 items-center justify-center rounded-xl border border-border-strong py-4 active:opacity-70"
              >
                <Text className="text-text-secondary">Cancelar</Text>
              </Pressable>
              <View className="flex-1">
                <Button
                  testID="profile-delete-confirm"
                  variant="primary"
                  tone="danger"
                  label="Borrar la ficha"
                  accessibilityLabel={`Borrar la ficha de ${name} definitivamente`}
                  disabled={!nameMatches}
                  successLabel="Borrada"
                  errorLabel="No se ha podido borrar"
                  onPress={confirmDelete}
                />
              </View>
            </View>
          </>
        </Sheet>
      ) : null}
    </Screen>
  );
}

/**
 * A door into a block. Outlined, so it reads as available rather than urgent.
 *
 * It used to take an icon, for the one caller that was a door out to Ajustes
 * rather than into a section. That caller is the gear in the header now, and
 * the identity block's door is the pencil, so this is down to one use and
 * one glyph.
 */
function EditButton({
  testID,
  label,
  onPress,
}: {
  testID: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <View className="mb-5">
      <Button
        testID={testID}
        variant="outlined"
        icon={Pencil}
        label={label}
        onPress={onPress}
      />
    </View>
  );
}

/**
 * Save and cancel for an open block.
 *
 * The primary stays disabled until the form differs from the stored row, which
 * is the same promise the button made when it was the only one on the screen:
 * it says "there is nothing to save" instead of inviting an empty write.
 */
function SectionActions({
  dirty,
  errorLabel,
  onSave,
  onCancel,
}: {
  dirty: boolean;
  /** Names the failure: a rejected field reads differently from a lost request. */
  errorLabel: string;
  onSave: () => Promise<boolean>;
  onCancel: () => void;
}) {
  return (
    <View className="mt-1 flex-row items-center gap-4">
      <View className="flex-1">
        <Button
          testID="profile-save"
          variant="primary"
          label="Guardar cambios"
          disabled={!dirty}
          successLabel="Guardado"
          errorLabel={errorLabel}
          onPress={onSave}
        />
      </View>
      <Button
        testID="profile-cancel"
        variant="link"
        label="Cancelar"
        onPress={onCancel}
      />
    </View>
  );
}
