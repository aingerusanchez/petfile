import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Mars, Plus, Venus, X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View, type ScrollView } from "react-native";
import {
  BreedField,
  Button,
  Checkbox,
  Chip,
  ChipGroup,
  DateField,
  ErrorNote,
  Group,
  LoadingScreen,
  Screen,
  Sheet,
  spacing,
  Text,
  TextField,
  TOUCH_TARGET,
  useCelebration,
  useToast,
} from "../components/ui";
import { colors } from "../components/ui/tokens";
import { useAuth } from "../lib/auth";
import { useActivePet } from "../lib/pet";
import {
  createPet,
  getMyPet,
  isMixedShown,
  validatePetDraft,
  withApproximateBirthDate,
  withMixed,
  type PetDraft,
} from "../lib/pets";

type ActivityLevel = NonNullable<PetDraft["activityLevel"]>;

/**
 * What a visit starts with — and, compared against, what tells an untouched
 * form from one somebody has begun filling in.
 *
 * Module-level rather than inline so the comparison cannot drift from the
 * initial state when a field is added to either one.
 */
const EMPTY_DRAFT: PetDraft = {
  name: "",
  sex: null,
  breedPrimary: null,
  breedSecondary: null,
  isMixed: false,
  birthDate: null,
  birthDateApproximate: false,
  spayedNeutered: null,
  // Null, not "moderate": a pre-selected default is indistinguishable from
  // an answer, and this feeds weight and nutrition later.
  activityLevel: null,
};

/**
 * Each level carries a line the tutor can hold against their own dog.
 *
 * The point is contrast, not instruction: "Moderado" means nothing on its own,
 * and a tutor guessing between three abstractions will pick the middle one —
 * which is exactly the fabricated "moderate" this field used to record by
 * default. A concrete walk count is checkable in a second.
 *
 * The numbers are pitched at what most breeds and ages actually get in Spain:
 * two or three walks a day is the norm, not the high end, so "moderado" sits
 * there rather than above three. The voice is plural — the tutor and the dog
 * go out together.
 */
const ACTIVITY: {
  value: ActivityLevel;
  /** The chip label: the scale itself, short enough for a 3-up row. */
  label: string;
  /**
   * Kept apart from the sentence rather than written into it: a screen reader
   * announces 😴 as "cara durmiendo", so the emoji carries tone for the eye
   * and noise for the ear. The hint is spoken without it.
   */
  emoji: string;
  /** Shown only for the chosen option, below the row. */
  hint: string;
}[] = [
  {
    value: "low",
    label: "Bajo",
    emoji: "😴",
    hint: "Dormilón. Salimos una o dos veces al día, paseos cortos. Con eso va servido.",
  },
  {
    value: "moderate",
    label: "Moderado",
    emoji: "🎾",
    hint: "Juguetón. Dos o tres paseos, alguno de media hora, y jugamos un rato.",
  },
  {
    value: "high",
    label: "Alto",
    emoji: "💪",
    hint: "Incansable. Tres o más paseos largos, o alguno de una hora. Necesita quemar.",
  },
];

/** Shown while nothing is chosen: an invitation, not a description. */
const ACTIVITY_PROMPT = "Elige el que más se acerque a vuestro día a día.";

export default function Onboarding() {
  const { session, loading } = useAuth();
  const userId = session?.user.id ?? null;
  const router = useRouter();
  const toast = useToast();
  const { celebrate } = useCelebration();
  const { setActivePetId } = useActivePet();
  /**
   * Whether this form was asked for or arrived at.
   *
   * `Añadir otra mascota` in Perfil is the only thing that sets it, and it is
   * the whole difference between the two ways of reaching this route: a tutor
   * who pressed that wants a second sheet, and a tutor who got here by going
   * back or following an old link does not. Everything the has-pet check below
   * exists for is about the second of those.
   */
  const { another } = useLocalSearchParams<{ another?: string }>();
  const deliberate = another === "1";
  const [draft, setDraft] = useState<PetDraft>(EMPTY_DRAFT);
  // spayedNeutered is a true boolean | null tri-state where null is itself a
  // legitimate answer ("no lo sé"), so the draft's initial null can't double
  // as "untouched" — this flag is what keeps no chip pre-selected until the
  // user actually picks one.
  const [neuteredTouched, setNeuteredTouched] = useState(false);
  /** Whether the confirmation before abandoning a started form is up. */
  const [leaving, setLeaving] = useState(false);
  /**
   * **Where the X goes — declared up here with the other hooks.**
   *
   * An early `return` sits between this and the screen that uses it, and a
   * hook below one is a `rules-of-hooks` error in this repo rather than a
   * warning.
   *
   * `canGoBack` is the whole of it: `Añadir otra mascota` pushes this route,
   * so there is a screen behind it — but a reload of the URL on the web
   * leaves the stack empty, and `back()` there does nothing at all. The tabs
   * are where a tutor with a pet belongs either way.
   */
  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }, [router]);
  // The optional tier stays collapsed by default. Its fields exist to feed
  // weight tracking and future nutrition guidance, and the intended path is to
  // ask for each one when a flow that needs it starts — not at signup.
  const [showOptional, setShowOptional] = useState(false);
  /**
   * Which fields have been submitted, not what is wrong with them.
   *
   * **Forgive on input, derived rather than synchronised.** This was a map of
   * messages plus an effect that pruned it on every keystroke — a cascading
   * render for something that is not state at all. The messages are a pure
   * function of the draft; what a submit changes is *which fields are allowed
   * to speak*. Same behaviour, nothing to keep in step: a message still never
   * appears for a field nobody submitted, and it still clears the moment that
   * field becomes valid.
   */
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  /**
   * The has-pet check, tagged with the account it was made for.
   *
   * Tagged rather than reset inside the effect, for the reason `app/index.tsx`
   * records: the reset was a cascading render, and it also left the previous
   * account's answer readable until the new request resolved.
   */
  const [check, setCheck] = useState<{
    for: string | null;
    hasPet: boolean | null;
    error: string | null;
  }>({ for: null, hasPet: null, error: null });

  const fresh = check.for === userId;
  /**
   * Answered rather than asked when the visit was deliberate.
   *
   * `false` is not a claim that the account has no pet — it says the question
   * does not arise. The check is not run in that case (see the effect), so
   * reading `check` here would leave `hasPet` null forever and the screen on
   * its spinner; and an error from a check nobody needed would put a
   * `Reintentar` between a tutor and the form they asked for.
   */
  const hasPet = deliberate ? false : fresh ? check.hasPet : null;
  const petCheckError = deliberate ? null : fresh ? check.error : null;

  // Only the fields the tutor has already submitted may speak, and each says
  // whatever is wrong with it *now*.
  const validation = validatePetDraft(draft);
  const fieldErrors: Record<string, string> = {};
  for (const key of submitted) {
    if (validation[key]) fieldErrors[key] = validation[key];
  }

  /**
   * Scroll-to-error plumbing.
   *
   * `onLayout` reports a view's offset within its *parent*, so a field's
   * position in the scroll content is the group's offset plus the field's
   * offset inside it. One group holds every field that can fail, which keeps
   * this to a single extra term rather than a walk up the tree.
   */
  const scrollRef = useRef<ScrollView>(null);
  const groupY = useRef(0);
  const fieldY = useRef<Record<string, number>>({});
  const scrollOffset = useRef(0);
  const viewportHeight = useRef(0);
  /**
   * The status-bar band the scroll target has to clear.
   *
   * A scrolled ScrollView runs under the status bar, and this device's inset
   * (40dp) is larger than the margin below — so without it, scrolling to the
   * first error landed the field's label under the clock, which is the one
   * thing that margin exists to prevent.
   */
  const topInset = useRef(0);

  /** Visual order, which is the order a tutor reads and fixes them in. */
  const FIELD_ORDER = ["name", "birthDate", "breedPrimary"];

  function scrollToFirstError(errors: Record<string, string>) {
    const first = FIELD_ORDER.find((key) => errors[key]);
    if (!first) return;

    // Deferred a frame on purpose. Scrolling in the same tick as
    // `setFieldErrors` scrolls the pre-error layout, and then the error
    // messages mount and the browser's scroll anchoring adjusts the offset to
    // preserve what was on screen — which cancels the scroll. Measured: the
    // jump landed at the original offset plus exactly one message's height.
    // Waiting for the frame lets the messages lay out first, so the offsets
    // below are the ones the tutor will actually see.
    requestAnimationFrame(() => {
      const y = fieldY.current[first];
      if (y === undefined || !scrollRef.current) return;

      // A margin above the field so its label comes with it. An error you can
      // see but whose field name you cannot is half an answer.
      const target = Math.max(
        groupY.current + y - spacing.lg - topInset.current,
        0,
      );

      // Only move if the field is not already comfortably on screen. Yanking
      // the view when the tutor could already see the field costs them their
      // place — and on this form the first required field is near the top, so
      // scrolling unconditionally hid the headline for nothing.
      const top = scrollOffset.current;
      const bottom = top + viewportHeight.current;
      const fieldTop = groupY.current + y;
      const alreadyVisible =
        viewportHeight.current > 0 &&
        fieldTop >= top &&
        fieldTop + spacing.xl <= bottom;
      if (alreadyVisible) return;

      scrollRef.current.scrollTo({ y: target, animated: true });
    });
  }

  /**
   * "Es mestizo" and the breed field are two faces of one fact.
   *
   * They used to be two controls saying the same thing, plus a third path — a
   * suggestion row — that offered to translate between them. Ticking the box
   * now writes "Mestizo" into the field, and typing it ticks the box, so
   * whichever one the tutor reaches for, the screen ends up in a single state
   * they can see. Untick clears the word again.
   *
   * The second breed is gone from the form with it. Naming the halves of a
   * cross is a real thing to collect and a worse thing to ask for here, so it
   * waits for the profile's edit surface — `breed_secondary` stays in the
   * schema, unwritten, rather than being dropped.
   *
   * What reaches the database is unchanged and still honest: the boundary in
   * `lib/pets.ts` recognises the word, sets `is_mixed` and stores no breed, so
   * "Mestizo" is a thing the screen says and never a thing the record claims.
   */
  const mixed = isMixedShown(draft);

  function setMixed(next: boolean) {
    setDraft((d) => withMixed(d, next));
  }

  /**
   * Brings a field to the top of the viewport.
   *
   * For the breed fields, which open a suggestion list *below* themselves.
   * Under edge-to-edge the keyboard does not resize the window, so a field
   * sitting low on the page has its list open behind the keyboard — measured
   * on device, all six suggestions were off screen with nothing on screen
   * changing, which reads as the field having no autocomplete at all. Moving
   * the field up gives the list the whole band above the keyboard.
   *
   * Unconditional, unlike `scrollToFirstError`: here the point is not to
   * reveal the field, which the tutor is already looking at, but to clear
   * room under it.
   */
  function revealField(key: string) {
    requestAnimationFrame(() => {
      const y = fieldY.current[key];
      if (y === undefined || !scrollRef.current) return;
      const target = Math.max(
        groupY.current + y - spacing.sm - topInset.current,
        0,
      );
      scrollRef.current.scrollTo({ y: target, animated: true });
    });
  }

  const retry = useCallback(() => {
    setCheck({ for: null, hasPet: null, error: null });
    setAttempt((n) => n + 1);
  }, []);

  // Onboarding is reachable directly (deep link, back navigation), so it needs
  // the same has-pet check `app/index.tsx` does — otherwise a user who already
  // has a pet gets the creation form again and can make a duplicate. That is
  // still exactly true for everyone who arrives without asking.
  //
  // It is not true for `Añadir otra mascota`, which is a tutor saying they
  // want a second sheet: a second pet is the feature, not the duplicate the
  // guard was built to prevent. So the request is not made at all in that
  // case — there is nothing to learn from it, and a failed check would only
  // stand in the way.
  useEffect(() => {
    if (!userId || deliberate) return;

    let cancelled = false;
    getMyPet()
      .then(({ pet, error: failure }) => {
        if (cancelled) return;
        setCheck({
          for: userId,
          hasPet: failure ? null : pet !== null,
          error: failure ?? null,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCheck({
          for: userId,
          hasPet: null,
          error:
            err instanceof Error
              ? err.message
              : "No hemos podido encontrar a tu compi",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [userId, attempt, deliberate]);

  // A failed check must not fall through to the form (that would risk a
  // duplicate pet) or leave the spinner spinning forever.
  if (petCheckError) {
    return (
      <Screen center>
        <ErrorNote message={petCheckError} />
        <Button
          testID="onboarding-retry"
          label="Reintentar"
          loadingLabel="Reconectando…"
          onPress={retry}
        />
      </Screen>
    );
  }

  if (loading || (session && hasPet === null)) return <LoadingScreen />;

  if (!session) return <Redirect href="/login" />;
  if (hasPet) return <Redirect href="/(tabs)" />;

  /**
   * Ticking "only the month and year" rewrites any day already chosen to the
   * 1st, so the stored value can never carry a day the tutor did not mean.
   * Unticking leaves the value alone — the picker will ask for a day next.
   */
  function setApproximate(next: boolean) {
    setDraft((d) => withApproximateBirthDate(d, next));
  }

  /**
   * Reports its own outcome: `Button` runs the loading state, blocks a second
   * press for the whole cycle, and shows a check or an alert from what this
   * resolves to. Throwing counts as failure, so there is no `finally` needed
   * to unstick a busy flag any more — the button owns that.
   */
  async function submit(): Promise<boolean> {
    // Validate here first so every invalid field gets its own message. Going
    // straight to createPet would surface one error at a time, at the bottom
    // of the form, for a field that may be scrolled off-screen.
    const errors = validatePetDraft(draft);
    setSubmitted(Object.keys(errors));
    if (Object.keys(errors).length > 0) {
      // Always the first error, never the last one reported: with several
      // invalid fields the tutor should land on the topmost one and work down.
      scrollToFirstError(errors);
      // No toast here on purpose: each invalid field already says what is
      // wrong right where it is wrong, and a toast repeating "revisa el
      // formulario" would add noise without adding information. The button's
      // alert icon is the only extra signal needed.
      // Any invalid field in the collapsed tier must be visible to be fixed.
      if (errors.spayedNeutered || errors.activityLevel) setShowOptional(true);
      return false;
    }

    // The button shows an alert icon on failure, but an icon is not a reason.
    // A throw has to become a sentence too: `createPet` returns its error for
    // an expected failure and throws for an unexpected one (an RPC returning
    // no row, a constraint the app did not anticipate), and letting the throw
    // escape would leave the user with a red flash and no explanation.
    try {
      const { petId, error: failure } = await createPet(draft);
      if (petId) {
        /**
         * **The pet you just filled in is the pet you land on.**
         *
         * Without this the choice stays unmade and every screen falls back to
         * the oldest sheet, so a tutor who had just registered Toby arrived at
         * Luna's diary — the wrong-dog defect this whole change exists to
         * remove, coming in through the one door nobody had looked at.
         *
         * **Unconditional, not only for the second pet.** On the very first
         * registration there is one sheet and `pickActivePet` would land on it
         * anyway, so the call changes nothing visible — it records the choice
         * instead of leaning on the fallback to guess right, and it leaves one
         * path to understand here rather than two. A branch that is not needed
         * is a branch somebody will break.
         */
        // **With the name, so the bar never says "Perfil" over the dog that
        // was just registered.** A sheet created a moment ago has no photo,
        // so `photoUri` is null and the avatar falls to the initial — which
        // is what the tab would show anyway once the row arrived.
        setActivePetId(petId, { id: petId, name: petName, photoUri: null });
        // The toast host lives above the Stack, so this survives the
        // navigation that immediately unmounts this screen — which is the
        // whole reason the flow no longer has to stall to be understood.
        // Once per pet, which is as rare as it sounds: a household registers
        // one dog, and a second only when a second arrives. That is what earns
        // the effect — it can never become the repeated noise that usually
        // ruins one.
        celebrate();
        toast.show({
          variant: "success",
          message: `¡${petName} ya está contigo!`,
        });
        router.replace("/(tabs)");
        return true;
      }
      // A failed write is something the tutor must deal with, not something
      // to glance at, so it carries the retry and gets the eight seconds a
      // failure gets rather than the four a confirmation gets. **It used to
      // persist, and the retry is what made that the closest call of the
      // lot:** a toast that goes away takes its action with it. It still
      // goes, because the screen behind it is the form, with the button that
      // opened the whole exchange still under the tutor's thumb — the retry
      // here is a shortcut, not the only road back.
      toast.show({
        variant: "error",
        // The failure stays inside the recall metaphor the button opened, and
        // the retry keeps it actionable — a joke that left the tutor without a
        // way forward would not be worth the charm.
        message:
          failure ??
          `Parece que ${petName} no contesta a su nombre... ¡vuelve a intentarlo!`,
        action: { label: "Reintentar", onPress: () => void submit() },
      });
      return false;
    } catch (err) {
      toast.show({
        variant: "error",
        message:
          err instanceof Error
            ? err.message
            : "Algo ha ido mal por nuestro lado. Vuelve a intentarlo.",
      });
      return false;
    }
  }

  /**
   * The primary action calls the animal by name as soon as there is one, and
   * the success toast answers it: "¡Vamos, Loki!" → "¡Loki ya está contigo!"
   *
   * The pair is a recall — the call on a walk and the dog arriving — which is
   * the product's own world rather than decoration borrowed from elsewhere. It
   * also makes the confirmation read as an answer instead of a log line, and
   * it is the only place in the flow the tutor sees their input read back.
   */
  const petName = draft.name.trim();
  // The recall only works while the name fits inside it. "¡Vamos, Condesa
  // Eufrasia de los Montes Nevados!" filled the button edge to edge at
  // font_scale 1.0 and would be cut at 1.3, and a truncated name in a recall
  // reads worse than not using one — so past this length the neutral label
  // takes over. Twenty characters covers every name that fits at the largest
  // scale the screen supports, which is every name a dog actually answers to.
  const CALLABLE_NAME_LENGTH = 20;
  const submitLabel =
    petName && petName.length <= CALLABLE_NAME_LENGTH
      ? `¡Vamos, ${petName}!`
      : "Añadir mascota";
  /**
   * Whether anything has been typed, which is what decides if leaving asks.
   *
   * **Entering by mistake is the case the X is for, and that case has an
   * empty form** — putting a question in front of it would charge a toll to
   * exactly the person who already said they were going. Ten filled fields
   * thrown away without a word is the other failure, so the question appears
   * only once there is something to lose.
   *
   * `neuteredTouched` is part of it because `spayedNeutered` is a tri-state
   * where `null` is a real answer: the draft alone cannot tell "no lo sé"
   * from "not asked yet".
   */
  const started =
    neuteredTouched || JSON.stringify(draft) !== JSON.stringify(EMPTY_DRAFT);

  const chosenActivity = ACTIVITY.find((a) => a.value === draft.activityLevel);

  return (
    <Screen
      scroll
      scrollRef={scrollRef}
      onScrollOffset={(y) => {
        scrollOffset.current = y;
      }}
      onViewportHeight={(h) => {
        viewportHeight.current = h;
      }}
      onTopInset={(inset) => {
        topInset.current = inset;
      }}
    >
      {/* "Compi" over "mascota": the animal is someone the tutor lives with,
          not something they own. The emoji is a deliberate fallback to the
          system emoji font, which is a different thing from The No-Glyph Rule
          — that bans text glyphs expected to match Outfit, like the ♂/♀ the
          sex chips used to carry. */}
      <View className="mb-8 flex-row items-start justify-between gap-2">
        <Text
          accessibilityRole="header"
          // No emoji in an accessible name: a screen reader reads 🐶 out as
          // "cara de perro", which turns the screen's title into a description
          // of its own decoration.
          accessibilityLabel="Preséntame a tu compi"
          // `flex-1` so a long headline wraps instead of pushing the X off
          // the row — the same lesson the danger button learnt with a long
          // name: in React Native a label does not shrink by default.
          className="flex-1 font-bold text-3xl text-text-primary"
        >
          {/* The space before the emoji is a non-breaking one (U+00A0). With an
              ordinary space the headline wrapped between "compi" and the emoji,
              leaving it orphaned on a line of its own. */}
          {"Preséntame a tu compi\u00A0🐶"}
        </Text>
        {/* **Only on a visit that was asked for.** At first run there is
            nowhere to go: the gate in `app/index.tsx` would see an account
            with no pet and send the tutor straight back here, so an X would
            be a door onto the room you are already in.

            Android's Back already works on both paths, because the row in
            Perfil pushes rather than replaces. This is that same exit made
            visible — for the web, where there is no gesture, and for anyone
            who does not think to use it. */}
        {deliberate ? (
          <Pressable
            testID="onboarding-cancel"
            onPress={() => (started ? setLeaving(true) : leave())}
            accessibilityRole="button"
            accessibilityLabel="Salir sin añadir una mascota"
            // A literal square, and **no negative margin**: the optical
            // alignment the sheet headers reach for cost those two Xs their
            // touch target, because the pixels it pushes past the content box
            // get clipped and a clipped pixel takes no touch.
            style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
            className="items-center justify-center rounded-xl active:opacity-70"
          >
            <X size={20} color={colors.textTertiary} />
          </Pressable>
        ) : null}
      </View>

      {/* Everything visible at start lives in one group on purpose: the tutor
          should read these as one set of facts about their animal, of equal
          standing, even though breed is skippable. The tiering shows in what
          blocks a save and in the `opcional` marker, not in the grouping. */}
      <Group
        testID="onboarding-group-main"
        onLayout={(e) => {
          groupY.current = e.nativeEvent.layout.y;
        }}
      >
        <TextField
          testID="onboarding-name"
          onLayout={(e) => {
            fieldY.current.name = e.nativeEvent.layout.y;
          }}
          label="Nombre"
          required
          value={draft.name}
          onChangeText={(name) => setDraft((d) => ({ ...d, name }))}
          placeholder="Loki"
          error={fieldErrors.name}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="next"
          maxLength={40}
        />

        <ChipGroup label="Sexo" className="mb-5">
          {(
            [
              { value: "male", label: "Macho", icon: Mars },
              { value: "female", label: "Hembra", icon: Venus },
            ] as const
          ).map(({ value, label, icon }) => (
            <Chip
              key={value}
              testID={`onboarding-sex-${value}`}
              label={label}
              icon={icon}
              selected={draft.sex === value}
              onPress={() => setDraft((d) => ({ ...d, sex: value }))}
            />
          ))}
        </ChipGroup>
        <DateField
          title="Fecha de nacimiento"
          testID="onboarding-birthdate"
          onLayout={(e) => {
            fieldY.current.birthDate = e.nativeEvent.layout.y;
          }}
          label="Fecha de nacimiento"
          required
          value={draft.birthDate}
          onChange={(iso) => setDraft((d) => ({ ...d, birthDate: iso }))}
          approximate={draft.birthDateApproximate}
          error={fieldErrors.birthDate}
        />
        <View className="-mt-3 mb-5">
          <Checkbox
            testID="onboarding-birthdate-approx"
            label="Aproximado"
            accessibilityLabel="Fecha de nacimiento aproximada"
            checked={draft.birthDateApproximate}
            onChange={setApproximate}
          />
        </View>

        <BreedField
          testID="onboarding-breed"
          onLayout={(e) => {
            fieldY.current.breedPrimary = e.nativeEvent.layout.y;
          }}
          label="Raza"
          value={draft.breedPrimary}
          onChange={(breed) => setDraft((d) => ({ ...d, breedPrimary: breed }))}
          onFocus={() => revealField("breedPrimary")}
          placeholder="Husky Siberiano"
          error={fieldErrors.breedPrimary}
        />
        <View className="-mt-3 mb-4">
          <Checkbox
            testID="onboarding-mixed"
            label="Es mestizo"
            accessibilityLabel="Es mestizo, sin raza concreta"
            checked={mixed}
            onChange={setMixed}
          />
        </View>
      </Group>

      {/* The deferrable fields get their own group rather than joining the one
          above: they are a different kind of fact — what the app will use for
          weight and nutrition later — and they arrive at a different moment. */}
      {showOptional ? (
        <Group testID="onboarding-optional" title="Salud y actividad">
          <ChipGroup label="¿Esterilizado?">
            {(
              [
                { value: true, label: "Sí", testId: "yes" },
                { value: false, label: "No", testId: "no" },
                { value: null, label: "No sé", testId: "unknown" },
              ] as const
            ).map(({ value, label, testId }) => (
              <Chip
                key={testId}
                testID={`onboarding-neutered-${testId}`}
                label={label}
                selected={neuteredTouched && draft.spayedNeutered === value}
                onPress={() => {
                  setNeuteredTouched(true);
                  setDraft((d) => ({ ...d, spayedNeutered: value }));
                }}
              />
            ))}
          </ChipGroup>

          <ChipGroup label="Nivel de actividad" className="mb-2">
            {ACTIVITY.map(({ value, label }) => (
              <Chip
                key={value}
                testID={`onboarding-activity-${value}`}
                label={label}
                selected={draft.activityLevel === value}
                onPress={() =>
                  setDraft((d) => ({ ...d, activityLevel: value }))
                }
              />
            ))}
          </ChipGroup>
          {/* One hint at a time, for the chosen option only. Printing all
              three at once explains in bulk what the tutor has not chosen,
              which is the load this app deliberately does not charge. With
              nothing chosen the line invites a choice rather than describing
              options that are not active. */}
          <Text
            testID="onboarding-activity-hint"
            accessibilityLabel={
              chosenActivity ? chosenActivity.hint : ACTIVITY_PROMPT
            }
            className="mb-5 text-xs text-balance text-text-tertiary"
          >
            {chosenActivity
              ? `${chosenActivity.emoji} ${chosenActivity.hint}`
              : ACTIVITY_PROMPT}
          </Text>
        </Group>
      ) : (
        <Button
          testID="onboarding-more"
          variant="link"
          icon={Plus}
          label="Añadir salud y actividad"
          onPress={() => setShowOptional(true)}
        />
      )}

      <View className="mt-10">
        <Button
          testID="onboarding-submit"
          variant="primary"
          label={submitLabel}
          // The visible label is the app's voice; the accessible name is the
          // action. "¡Vamos, Loki!" only reads as a control next to the form
          // it submits.
          accessibilityLabel="Registrar mascota"
          successLabel="¡Ya estáis dentro!"
          // Two different failures reach the same button, so it says which:
          // fields left blank, or a write that did not go through. The toast
          // carries the detail for the second; this is the headline.
          errorLabel={
            Object.keys(fieldErrors).length > 0
              ? "Faltan datos por rellenar"
              : "No se ha podido guardar"
          }
          onPress={submit}
        />
      </View>

      {/* The ordinary sheet, with the ordinary four ways out — the scrim,
          Android's Back, and the two buttons. There is no X in its header
          because `Seguir aquí` is that X said in words, and two of them
          would be two ways to do nothing. */}
      {leaving ? (
        <Sheet
          onClose={() => setLeaving(false)}
          testID="onboarding-leave"
          scrimTestID="onboarding-leave-scrim"
        >
          <>
            <Text
              accessibilityRole="header"
              className="mb-2 font-bold text-xl text-text-primary"
            >
              ¿Lo dejas aquí?
            </Text>
            {/* What is lost, not what was done. "Se perderán los cambios"
                describes a mechanism; this says the thing the tutor would
                have to do again. */}
            <Text className="mb-5 text-balance text-text-secondary">
              Tendrás que volver a escribir lo que llevas.
            </Text>
            <Button
              testID="onboarding-leave-confirm"
              variant="outlined"
              tone="danger"
              label="Salir"
              onPress={leave}
            />
            <View className="mt-2">
              <Button
                testID="onboarding-leave-cancel"
                variant="secondary"
                label="Seguir aquí"
                onPress={() => setLeaving(false)}
              />
            </View>
          </>
        </Sheet>
      ) : null}
    </Screen>
  );
}
